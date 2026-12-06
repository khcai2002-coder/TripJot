"""Check entry, the offline itinerary and optionally the proposal picker in headless Chromium."""

import argparse
import os
import re
import struct
import zlib
from email import policy
from email.parser import BytesParser
from urllib.parse import parse_qs, quote, urlparse
import time
from pathlib import Path
from datetime import datetime, timedelta, timezone

from playwright.sync_api import expect, sync_playwright

COPY = {
    "zh": {
        "lang": "zh-CN", "title": "旅伴", "toggle": "中 / EN · 英文界面",
        "create": "创建旅行小组", "groups": "我的小组", "join": "加入旅行小组",
        "demo": "葡萄牙之旅", "sample": "示例", "all": "全部", "day": "第1天",
        "tabs": ("行程", "讨论", "时间线"),
    },
    "en": {
        "lang": "en", "title": "旅伴 | Travel Buddies", "toggle": "中 / EN · English interface",
        "create": "Create a trip group", "groups": "My groups", "join": "Join a trip group",
        "demo": "Portugal getaway", "sample": "Sample", "all": "All", "day": "Day 1",
        "tabs": ("Itinerary", "Discussion", "Timeline"),
    },
}


def check_layout(page, width):
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), page.url
    if width == 1280:
        expect(page.locator(".app-shell")).to_have_css("max-width", "820px")
        assert page.locator("main").bounding_box()["width"] == 820
    for control in page.locator("a:visible, button:visible, input:visible:not(.discussion-check input):not([type=\"file\"]), select:visible, textarea:visible").all():
        box = control.bounding_box()
        assert box and box["width"] >= 44 and box["height"] >= 44, (control, box)
        if control.evaluate("el => !el.closest('.day-picker, .notebook-tabs')"):
            assert box["x"] >= 0 and box["x"] + box["width"] <= width, (control, box)
    for node in page.locator(".postcard-country, .ticket-dates, .ticket-fields > div, .ticket-fields dd, .photo-slots figure, .finished-nav button").all():
        assert node.evaluate("el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1"), node


def check_long_country_name(page):
    name = page.locator(".postcard .postcard-country")
    # Exercise the live postcard layout with a long label while keeping the demo offline.
    assert name.evaluate("""label => {
        const original = label.textContent;
        label.textContent = new Intl.DisplayNames('en', {type: 'region'}).of('GS');
        try {
            const range = document.createRange();
            range.selectNodeContents(label);
            const text = [...range.getClientRects()];
            const postcard = label.closest('.postcard').getBoundingClientRect();
            return text.length > 1 && text.every(line =>
                line.left >= postcard.left && line.right <= postcard.right &&
                line.top >= postcard.top && line.bottom <= postcard.bottom
            ) && document.documentElement.scrollWidth === innerWidth;
        } finally {
            label.textContent = original;
        }
    }"""), "Long English country name wraps within the 320 px postcard"
    print("en 320px: long English country name wraps inside the postcard")


def check_countdown_bounds(page, percent, returning=False):
    suitcase = page.locator(".countdown-marker svg.suitcase")
    expect(suitcase).to_be_visible()
    expect(suitcase).to_have_attribute("aria-hidden", "true")
    end_icon = page.locator(".countdown-flight svg.home" if returning else ".countdown-flight svg.airplane")
    expect(end_icon).to_be_visible()
    expect(end_icon).to_have_attribute("aria-hidden", "true")
    other_icon = ".airplane" if returning else ".home"
    expect(page.locator(f".countdown-flight svg{other_icon}")).to_have_count(0)
    assert page.locator(".countdown-label").evaluate("""label => {
        const typography = [label, ...label.children].every(element => {
            const style = getComputedStyle(element);
            return Number(style.fontWeight) >= 700 && parseFloat(style.fontSize) >= 18;
        });
        const range = document.createRange();
        range.selectNodeContents(label);
        const bounds = label.getBoundingClientRect();
        const card = label.closest('.countdown').getBoundingClientRect();
        return typography && [...range.getClientRects()].every(line =>
            line.left >= bounds.left - 1 && line.right <= bounds.right + 1
            && line.top >= card.top && line.bottom <= card.bottom);
    }"""), "Countdown text must be large, bold, and fully visible"
    card = page.locator(".countdown").bounding_box()
    assert card["height"] <= (92 if page.viewport_size["width"] < 768 else 104), card
    expect(page.get_by_role("progressbar")).to_have_attribute("aria-valuenow", str(percent))
    expect(page.locator(".countdown .percent")).to_have_text(f"{percent}%")
    assert page.locator(".countdown").evaluate("""(card, percent) => {
        const bounds = card.getBoundingClientRect();
        const label = card.querySelector('.countdown-label').getBoundingClientRect();
        const row = card.querySelector('.progress-row').getBoundingClientRect();
        const marker = card.querySelector('.countdown-marker').getBoundingClientRect();
        const track = card.querySelector('.countdown-track').getBoundingClientRect();
        const progressX = track.left + 1 + (track.width - 2) * percent / 100;
        const plane = card.querySelector('.countdown-flight').getBoundingClientRect();
        return row.left >= label.right - 1 && row.top < label.bottom && row.bottom > label.top
            && [marker, plane].every(box => box.left >= bounds.left && box.right <= bounds.right
                && box.top >= bounds.top && box.bottom <= bounds.bottom)
            && marker.right <= plane.left + 1 && marker.left >= label.right - 1
            && Math.abs(marker.left + marker.width / 2 - progressX) < 1;
    }""", percent), f"countdown artwork overlaps or is misplaced at {percent}%"


def check_tab_size(tab, width):
    box = tab.bounding_box()
    if width < 768:
        assert 56 <= box["width"] <= 60 and 80 <= box["height"] <= 84, box
    else:
        assert 56 <= box["width"] <= 64 and 88 <= box["height"] <= 100, box
    assert 1.36 <= box["height"] / box["width"] <= 1.56, box
    assert tab.evaluate("""button => {
        const bounds = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        return [...range.getClientRects()].every(rect =>
            rect.left >= bounds.left && rect.right <= bounds.right
            && rect.top >= bounds.top && rect.bottom <= bounds.bottom);
    }"""), tab
    return box


def check_ticket_text(page, width):
    page.evaluate("document.fonts.ready")
    expect(page.locator(".ticket-dates time b")).to_have_count(2)
    fields = page.locator(".ticket-dates span, .ticket-dates time b, .ticket-dates time small, "
                          ".ticket-fields dt, .ticket-duration dd strong, .ticket-fields dd")
    for field in fields.all():
        if not field.text_content().strip() or field.locator("strong").count():
            continue
        assert field.evaluate("""field => {
            const bounds = field.getBoundingClientRect();
            const column = field.closest('.ticket-start, .ticket-end, .ticket-fields > div').getBoundingClientRect();
            const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
            const fragments = [];
            while (walker.nextNode()) {
                const range = document.createRange();
                range.selectNodeContents(walker.currentNode);
                fragments.push(...range.getClientRects());
            }
            const wraps = field.matches('.ticket-fields dd') && field.textContent.length === 20;
            return fragments.length > 0
                && (wraps || Math.max(...fragments.map(rect => rect.top)) - Math.min(...fragments.map(rect => rect.top)) < 1)
                && fragments.every(rect => rect.left >= Math.max(bounds.left, column.left) - 1
                    && rect.right <= Math.min(bounds.right, column.right) + 1
                    && rect.top >= bounds.top - 3 && rect.bottom <= bounds.bottom + 3);
        }"""), (width, field.text_content())
    assert page.locator(".ticket-fields dd").evaluate_all(
        """nodes => nodes.every(node => getComputedStyle(node).overflowX === 'visible'
            && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1)""")


def check_airplanes(page, width, returning=False):
    expected = {320: (36, 32), 345: (36, 32), 360: (36, 32), 768: (45, 38), 1280: (56, 44)}
    assert page.locator(".heading-flight svg path").evaluate_all(
        "paths => paths.every(path => getComputedStyle(path).strokeDasharray === 'none')")
    for wrapper, expected_width in zip((".heading-flight", ".countdown-flight"), expected[width]):
        icon = "home" if wrapper == ".countdown-flight" and returning else "airplane"
        airplane = page.locator(f"{wrapper} svg.{icon}")
        expect(airplane).to_be_visible()
        expect(airplane).to_have_attribute("aria-hidden", "true")
        actual = airplane.bounding_box()["width"]
        assert abs(actual - expected_width) <= 1, (width, wrapper, actual, expected_width)
    heading_plane = page.locator(".ticket-main h2 > svg.airplane")
    expect(heading_plane).to_be_visible()
    expect(heading_plane).to_have_attribute("aria-hidden", "true")
    expect(page.locator(".ticket-dates .airplane")).to_have_count(0)


def check_ticket_arrow(page):
    arrow = page.locator(".ticket-direction")
    expect(arrow).to_be_visible()
    expect(arrow).to_have_attribute("aria-hidden", "true")
    expect(arrow.locator(".ticket-direction-tail")).to_have_css("border-top-style", "dashed")
    head = arrow.locator("svg")
    expect(head).to_be_visible()
    assert head.get_attribute("preserveAspectRatio") != "none"
    head_box = head.bounding_box()
    assert abs(head_box["width"] - head_box["height"]) < 1 and head_box["width"] >= 8, head_box
    expect(head.locator("path")).to_have_css("stroke-linecap", "round")
    bounds = arrow.bounding_box()
    start = page.locator(".ticket-start").bounding_box()
    end = page.locator(".ticket-end").bounding_box()
    left, right = start["x"] + start["width"], end["x"]
    free = right - left
    assert free > 0 and bounds["width"] >= free * .7, (free, bounds)
    assert bounds["x"] >= left and bounds["x"] + bounds["width"] <= right + .1, (start, bounds, end)
    assert head_box["x"] >= bounds["x"] and head_box["x"] + head_box["width"] <= right + .1
    return bounds["width"], free, head_box["width"]


def check_compact_controls(page, width, language):
    controls = page.locator(".itinerary-controls").bounding_box()
    count = page.locator(".countdown").bounding_box()
    picker = page.locator(".day-picker")
    tabs = picker.bounding_box()
    tab = check_tab_size(picker.locator("button").first, width)
    normal = picker.locator("button").nth(1)
    expect(normal.locator("time span")).not_to_be_empty()
    check_tab_size(normal, width)
    ticket = page.locator(".boarding-pass").bounding_box()
    stub = page.locator(".postcard").bounding_box()
    if width < 768:
        assert 78 <= count["height"] <= 92 and 82 <= tabs["height"] <= 96, (count, tabs)
        assert count["width"] == tabs["width"] == controls["width"]
        assert count["y"] + count["height"] < tabs["y"]
        expect(picker).to_have_css("overflow-x", "auto")
        assert picker.evaluate("el => el.scrollWidth > el.clientWidth")
        assert ticket["height"] <= 125, ticket
    else:
        assert 88 <= controls["height"] <= 104 and count["height"] == controls["height"]
        assert count["y"] == tabs["y"] and count["x"] + count["width"] < tabs["x"]
        assert 148 <= ticket["height"] <= (156 if width == 768 else 180), ticket
    arrow, gap, head = check_ticket_arrow(page)
    print(f"{language} {width}px compact: ticket={ticket['height']:.1f}, stub={stub['width']:.1f}×{stub['height']:.1f}, "
          f"countdown={count['height']:.1f}, controls={controls['height']:.1f}, tab={tab['width']:.1f}×{tab['height']:.1f}, arrow={arrow:.1f}/{gap:.1f}, head={head:.1f}")


def check_postcard_lightbox(page, width, language, screenshots=None, fallback=False):
    open_name, close_name = {
        "zh": ("放大查看国家图片", "关闭图片"),
        "en": ("View country image larger", "Close image"),
    }[language]
    trigger = page.get_by_role("button", name=open_name)
    selector = ".boarding-pass, .countdown, .day-picker"
    trigger.scroll_into_view_if_needed()
    page.evaluate("document.fonts.ready")
    rects = "nodes => nodes.map(node => node.getBoundingClientRect().toJSON())"
    original = page.locator(selector).evaluate_all(rects)
    start_scroll = page.evaluate("scrollY")
    if page.evaluate("navigator.maxTouchPoints > 0"):
        trigger.tap()
    else:
        trigger.click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    expect(dialog).to_have_attribute("aria-modal", "true")
    close = dialog.get_by_role("button", name=close_name)
    expect(close).to_be_focused()
    assert close.bounding_box()["width"] >= 44 and close.bounding_box()["height"] >= 44
    assert page.locator(selector).evaluate_all(rects) == original, "The itinerary moved when the overlay opened"
    artwork = dialog.locator(".postcard-dialog-image")
    frame = artwork.bounding_box()
    height = page.viewport_size["height"]
    assert 0 < frame["x"] and frame["x"] + frame["width"] < width
    assert 0 < frame["y"] and frame["y"] + frame["height"] < height
    assert frame["height"] <= height * .85 + 1 and frame["width"] <= width * .9 + 1
    assert abs(frame["width"] * 4 / 3 - frame["height"]) < 1
    expect(artwork).to_have_css("border-top-color", "rgb(30, 30, 30)")
    if page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"):
        assert dialog.evaluate("el => el.getAnimations({ subtree: true }).length === 0")
    if fallback:
        expect(artwork.locator(".postcard-art")).to_be_visible()
        expect(artwork.locator(".postcard-country")).not_to_be_empty()
    else:
        image = artwork.get_by_role("img")
        expect(image).to_have_css("object-fit", "contain")
        assert image.evaluate("""async img => {
            await img.decode();
            const {width, height} = img.getBoundingClientRect();
            return Math.abs(width / height - img.naturalWidth / img.naturalHeight) < .02;
        }""")
    assert page.evaluate("getComputedStyle(document.documentElement).overflowY === 'hidden'")
    page.mouse.move(4, 4)
    page.mouse.wheel(0, 350)
    page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    assert page.evaluate("scrollY") == start_scroll
    page.keyboard.press("Tab")
    expect(artwork).to_be_focused()
    page.keyboard.press("Escape")
    expect(dialog).not_to_be_visible()
    expect(trigger).to_be_focused()
    trigger.press("Enter")
    expect(close).to_be_focused()
    if screenshots and not fallback:
        page.screenshot(path=screenshots / f"lightbox-{width}-{language}.png")
    page.mouse.click(4, 4)
    expect(dialog).not_to_be_visible()
    expect(trigger).to_be_focused()
    trigger.click()
    artwork.click()
    expect(dialog).not_to_be_visible()
    expect(trigger).to_be_focused()
    trigger.click()
    close.click()
    expect(dialog).not_to_be_visible()
    expect(trigger).to_be_focused()
    assert page.evaluate("scrollY") == start_scroll
    assert page.evaluate("getComputedStyle(document.documentElement).overflowY !== 'hidden'")
    print(f"{language} {width}px: postcard overlay fits, keeps layout stable and restores focus")


def check_map(page, width, language, screenshots=None):
    local = {
        "zh": ("全程地图", "当天地图", "查看当天行程", "旅行待办", "当天时间线", "地图标记", "里斯本", "贝伦塔"),
        "en": ("Trip map", "Day map", "View this day", "Checklist", "Timeline for this day", "Map marker", "Lisbon", "Belém Tower"),
    }[language]
    all_map, day_map, jump, task, timeline, label, first, second = local
    route_map = page.get_by_role("region", name=all_map)
    route_map.scroll_into_view_if_needed()
    visual = route_map.locator(".route-map-visual")
    expect(visual).to_have_attribute("data-state", "illustrated")
    expect(visual.locator(".sketch-landscape")).to_be_visible()
    expect(visual.locator(".route-country-shape").first).to_be_visible()
    expect(visual.locator(".route-map-dashed")).to_be_visible()
    expect(route_map.get_by_role("button", name=re.compile(r"^" + label))).to_have_count(7)
    panels = page.locator(".direct-trip-lists")
    expect(panels).to_be_visible()
    if width >= 1080:
        assert panels.bounding_box()["x"] > route_map.bounding_box()["x"] + route_map.bounding_box()["width"] - 1
    elif width < 760:
        assert panels.bounding_box()["y"] > route_map.bounding_box()["y"]
    if screenshots and width in (360, 1280):
        page.locator(".sketch-itinerary").screenshot(path=screenshots / f"illustrated-all-{width}-{language}.png")
    route_map.get_by_role("button", name="查看详细地图" if language == "zh" else "View detailed map").click()
    expect(visual).to_have_attribute("data-state", "offline", timeout=12000)
    route_map.get_by_role("button", name="返回手绘地图" if language == "zh" else "Back to illustrated map").click()
    expect(visual).to_have_attribute("data-state", "illustrated")
    expect(page.locator(".photo-slots")).to_have_count(0)
    expect(page.locator(".item-card")).to_have_count(0)
    marker = route_map.get_by_role("button", name=re.compile(r"^" + label + ".*" + first))
    assert min(marker.bounding_box()["width"], marker.bounding_box()["height"]) >= 44
    marker.press("Enter")
    expect(route_map.get_by_role("button", name=jump)).to_be_visible()
    route_map.get_by_role("button", name=jump).press("Enter")
    day = page.get_by_role("region", name=day_map)
    expect(day).to_be_visible()
    expect(page.locator(".item-card")).to_have_count(0)
    expect(page.locator('.day-picker button').nth(1)).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("region", name=task)).to_have_count(0)
    day.locator(".route-map-places summary").click()
    expect(day.locator(".route-map-list").get_by_role("button")).to_have_count(2)
    expect(day.locator(".route-map-list").get_by_role("button", name=re.compile(second))).to_be_visible()
    expect(page.get_by_role("heading", name=timeline)).to_be_visible()
    frames = page.locator(".trip-photo-frame")
    expect(frames).to_have_count(3)
    frames.first.click()
    gallery = page.get_by_role("dialog", name="旅行相册" if language == "zh" else "Trip photo gallery")
    expect(gallery).to_be_visible()
    gallery.press("Escape")
    expect(gallery).not_to_be_visible()
    expect(frames.first).to_be_focused()
    expect(day).to_be_visible()
    expect(page.locator('.day-picker button').nth(1)).to_have_attribute("aria-pressed", "true")
    check_layout(page, width)
    page.locator(".day-picker button").first.click()
    expect(route_map).to_be_visible()
    tab = page.locator(".day-picker button").nth(3)
    tab.click()
    expect(day.get_by_text("罗卡角" if language == "zh" else "Cabo da Roca", exact=True).first).to_be_visible()
    expect(page.get_by_text("09:00", exact=True)).to_be_visible()
    if screenshots and width in (360, 1280):
        page.locator(".sketch-itinerary").screenshot(path=screenshots / f"illustrated-day-{width}-{language}.png")
    page.locator(".day-picker button").first.click()
    print(f"{language} {width}px: illustration, layout, detail fallback, seven-stage route, marker jump, Day 3 and gallery passed")


def check_discussion(page, width, language, screenshots=None):
    local = {
        "zh": ("旅行待办", "预算清单", "新增安排", "标题", "发起投票", "直接加入", "送交投票",
               "投票中的提议", "已结束的提议", "检查护照"),
        "en": ("Checklist", "Estimated budget", "Add arrangement", "Title", "Start a vote", "Add directly",
               "Submit for voting", "Open proposals", "Closed proposals", "Check passports"),
    }[language]
    checklist, budget, new, title, as_proposal, direct, publish, opened, closed, task_name = local
    # Short notebook tab labels; the open tab also carries a count badge.
    tab_open, tab_closed, tab_checklist, tab_budget = (
        (r"^投票中", r"^已结束", r"^待办", r"^预算") if language == "zh" else (r"^Voting", r"^Closed", r"^To-dos", r"^Budget"))
    extras = "时间、地点、费用和图片（选填）" if language == "zh" else "Time, place, cost and photos (optional)"

    def open_sheet():
        page.get_by_role("button", name=new).click()
        sheet = page.get_by_role("dialog", name=new)
        expect(sheet).to_be_visible()
        return sheet.get_by_role("form", name=new)

    def show_extras(form):
        fold = form.locator("details.notebook-extras")
        if fold.get_attribute("open") is None:
            fold.locator("summary").click()
    rename = page.get_by_role("heading", name=COPY[language]["demo"]).get_by_role("button")
    reopen = "重新开始规划" if language == "zh" else "Reopen planning"
    more = page.get_by_role("button", name="更多操作" if language == "zh" else "More actions")
    more.click()
    expect(page.get_by_role("menuitem", name=reopen)).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.get_by_role("menuitem", name=reopen)).to_have_count(0)
    rename.click()
    edit_name = page.get_by_role("dialog", name="修改小组名称" if language == "zh" else "Rename group")
    expect(edit_name).to_be_visible()
    page.keyboard.press("Escape")
    expect(edit_name).to_have_count(0)
    expect(rename).to_be_focused()
    copy = COPY[language]
    nav = page.get_by_role("navigation")
    checklist_panel = page.get_by_role("region", name=checklist)
    expect(checklist_panel).to_be_visible()
    budget_panel = page.get_by_role("region", name=budget)
    expect(budget_panel).to_be_visible()
    add_task, add_budget, other_task, other_avatar = (("添加待办", "添加预算", "保存住宿确认单", "已勾选：佳怡")
        if language == "zh" else ("Add checklist item", "Add budget entry", "Save accommodation confirmation", "Ticked by Jia"))
    expect(checklist_panel.get_by_role("button", name=add_task)).to_be_visible()
    expect(page.get_by_role("button", name=add_budget)).to_have_count(0)
    other_toggle = checklist_panel.get_by_role("button", name=re.compile(r"^(?:Tick|Untick|勾选|取消勾选): " + re.escape(other_task) + "$"))
    expect(other_toggle).to_have_attribute("aria-pressed", "false")
    expect(other_toggle.locator(".direct-trip-unticked")).to_be_visible()
    expect(checklist_panel.get_by_role("img", name=other_avatar)).to_be_visible()
    other_toggle.click()
    expect(other_toggle).to_have_attribute("aria-pressed", "true")
    expect(checklist_panel.get_by_role("img", name=other_avatar)).to_be_visible()
    other_toggle.click()
    expect(other_toggle).to_have_attribute("aria-pressed", "false")
    expect(checklist_panel.get_by_role("img", name=other_avatar)).to_be_visible()
    tick = checklist_panel.get_by_role("button", name=re.compile(r"^(?:Tick|Untick|勾选|取消勾选): " + re.escape(task_name) + "$"))
    tick.click()
    expect(tick).to_have_attribute("aria-pressed", "true")
    day = page.locator(".day-picker button").nth(1)
    day.click()
    expect(checklist_panel).to_have_count(0)
    expect(page.get_by_role("region", name=budget)).to_have_count(0)
    page.locator(".day-picker button").first.click()
    expect(tick).to_have_attribute("aria-pressed", "true")
    tick.click()
    nav.get_by_role("button", name=copy["tabs"][1]).click()
    tabs = page.get_by_role("tablist").get_by_role("tab")
    expect(tabs).to_have_count(4)
    page.get_by_role("tab", name=re.compile(tab_checklist)).click()
    expect(page.get_by_role("button", name=add_task)).to_be_visible()
    reminder = checklist_panel.get_by_role("button", name=re.compile(r"^(?:设置提醒|Set reminder): " + re.escape(task_name) + "$"))
    reminder.click()
    future = (datetime.now() + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M")
    checklist_panel.get_by_label(re.compile("提醒时间|Reminder time")).fill(future)
    checklist_panel.get_by_role("combobox").select_option("members")
    recipients = checklist_panel.get_by_role("group", name=re.compile("选择要提醒|Choose members"))
    names = ("佳怡", "伟杰") if language == "zh" else ("Jia", "Wei")
    for name in names:
        recipients.get_by_role("checkbox", name=name).check()
    checklist_panel.get_by_role("button", name="保存" if language == "zh" else "Save", exact=True).click()
    expect(checklist_panel.get_by_text(re.compile("已设置提醒|Reminder scheduled"))).to_be_visible()
    expect(checklist_panel.locator(".direct-trip-tick")).to_have_count(0)
    page.get_by_role("tab", name=re.compile(tab_budget)).click()
    expect(page.get_by_role("button", name=add_budget)).to_have_count(0)
    expect(budget_panel.get_by_role("button", name=re.compile("修改|Edit")).first).to_be_visible()
    page.get_by_role("tab", name=re.compile(tab_closed)).click()
    expect(page.get_by_role("region", name=closed)).to_be_visible()
    form = open_sheet()
    check_layout(page, width)
    if screenshots and width in (360, 1280):
        page.screenshot(path=screenshots / f"discussion-{width}-{language}.png", full_page=True)
    expect(form).to_have_count(1)
    radios = form.get_by_role("radio")
    expect(radios).to_have_count(7)
    boxes = [radio.bounding_box() for radio in radios.all()]
    assert all(box and box["width"] >= 44 and box["height"] >= 44 for box in boxes), boxes
    assert len({round(box["y"]) for box in boxes[:4]}) == 1 and boxes[4]["y"] > boxes[0]["y"], boxes
    expect(page.locator(".discussion-timeline-editor")).to_have_count(0)
    place_label, search, type_label, bound, query, match, time_label = (
        ("地点", "搜索地点", "类型", "已在地图上定位", "里斯", "里斯本", "时间") if language == "zh"
        else ("Place", "Search places", "Type", "Place located on the map", "Lis", "Lisbon", "Time"))
    expect(form.get_by_label(type_label, exact=True)).to_have_count(0)
    expect(form.get_by_label(re.compile(r"纬度|经度|Latitude|Longitude"))).to_have_count(0)
    checkbox = form.get_by_role("checkbox", name=as_proposal)
    expect(checkbox).not_to_be_checked()
    assert checkbox.locator("xpath=..").bounding_box()["height"] >= 44
    form.get_by_label(title, exact=True).fill("Easy afternoon walk")
    expect(form.get_by_role("button", name=direct)).to_be_disabled()
    form.get_by_role("radio", name="第1天" if language == "zh" else "Day 1").check()
    form.get_by_role("button", name=direct).click()
    expect(page.get_by_role("dialog", name=new)).not_to_be_visible()
    expect(page.get_by_role("region", name=opened).get_by_text("Easy afternoon walk")).to_have_count(0)
    form = open_sheet()
    form.get_by_label(title, exact=True).fill("Try the old town")
    details = "说明" if language == "zh" else "Details"
    xhs = "https://xhslink.com/a/copied"
    instagram = "https://www.instagram.com/p/sample/?igsh=" + "abc123" * 18 + "&from=share"
    facebook = "https://www.facebook.com/share/r/test/?mibextid=abc"
    direct_note = f"小红书：{xhs}，收藏后见！\n（{instagram}）。"
    form.get_by_label(details, exact=True).fill(direct_note)
    form.get_by_role("radio", name="第1天" if language == "zh" else "Day 1").check()
    show_extras(form)
    form.get_by_label(time_label, exact=True).fill("08:15")
    cost_label, currency_label = ("预计费用", "货币代码") if language == "zh" else ("Estimated cost", "Currency code")
    form.get_by_label(cost_label, exact=True).fill("15.50")
    form.get_by_label(currency_label, exact=True).fill("EUR")
    form.get_by_label(place_label, exact=True).fill(query)
    expect(form.get_by_role("button", name=search)).to_be_visible()
    form.get_by_role("button", name=match, exact=True).click()
    expect(form.get_by_text(bound)).to_be_visible()
    expect(form.get_by_label(place_label, exact=True)).to_have_value(query)
    form.get_by_role("button", name=direct).click()
    expect(page.get_by_role("dialog", name=new)).not_to_be_visible()
    form = open_sheet()
    expect(form.get_by_label(title, exact=True)).to_have_value("")
    form.get_by_role("radio", name="第1天" if language == "zh" else "Day 1").check()
    form.get_by_label(title, exact=True).fill("Voted museum stop")
    form.get_by_label(details, exact=True).fill(f"See ({facebook}).")
    show_extras(form)
    form.get_by_label(time_label, exact=True).fill("16:00")
    form.get_by_label(cost_label, exact=True).fill("99")
    form.get_by_label(currency_label, exact=True).fill("EUR")
    form.get_by_role("checkbox", name=as_proposal).check()
    form.get_by_role("button", name=publish).click()
    expect(page.get_by_role("dialog", name=new)).not_to_be_visible()
    page.get_by_role("tab", name=re.compile(tab_open)).click()
    voted = page.get_by_role("article", name="Voted museum stop")
    expect(voted).to_be_visible()
    expect(voted.get_by_text("16:00", exact=False)).to_be_visible()
    expect(voted.get_by_role("link", name=facebook)).to_have_attribute("href", facebook)
    check_layout(page, width)
    cruise = "乘坐杜罗河游船" if language == "zh" else "Take a Douro River cruise"
    card = page.get_by_role("article", name=cruise)
    expect(page.get_by_role("region", name=opened).get_by_role("article", name=cruise)).to_be_visible()
    expect(card.locator(".arrangement-photo-stack img")).to_have_count(3)
    card.get_by_role("button", name="采纳 (2)" if language == "zh" else "Adopt (2)", exact=True).click()
    page.get_by_role("tab", name=re.compile(tab_closed)).click()
    expect(page.get_by_role("region", name=closed).get_by_role("article", name=cruise)).to_be_visible()
    nav.get_by_role("button", name=copy["tabs"][0]).click()
    expect(checklist_panel).to_be_visible()
    estimates = budget_panel.locator(".direct-trip-arrangement-estimate")
    expect(estimates.filter(has_text="Try the old town")).to_contain_text("15.50")
    expect(estimates.filter(has_text=cruise)).to_have_count(1)
    expect(estimates.filter(has_text=cruise)).to_contain_text("28.00")
    expect(budget_panel.locator(".direct-trip-total")).to_contain_text("433.50")
    expect(estimates.filter(has_text="Voted museum stop")).to_have_count(0)
    expect(estimates.filter(has_text="Easy afternoon walk")).to_have_count(0)
    page.locator(".day-picker button").nth(1).click()
    day_timeline = page.locator(".phase4-timeline-compact")
    expect(day_timeline.get_by_text("Easy afternoon walk")).to_be_visible()
    expect(day_timeline.get_by_text("Voted museum stop")).to_have_count(0)
    expect(day_timeline.locator("li").first.get_by_text("Try the old town")).to_be_visible()
    expect(day_timeline.get_by_text("08:15")).to_be_visible()
    expect(day_timeline.get_by_text(query, exact=True)).to_be_visible()
    xhs_link = day_timeline.get_by_role("link", name=xhs)
    expect(xhs_link).to_have_attribute("href", xhs)
    expect(xhs_link).to_have_attribute("rel", "noopener noreferrer")
    expect(day_timeline.get_by_role("link", name=instagram)).to_have_attribute("href", instagram)
    assert xhs_link.locator("xpath=..").text_content() == direct_note
    check_layout(page, width)
    if width == 360:
        page.context.route("https://xhslink.com/**", lambda route: route.fulfill(body="Mock share page"))
        with page.expect_popup() as popup:
            xhs_link.tap()
        expect(popup.value).to_have_url(xhs)
        popup.value.close()
        page.context.unroute("https://xhslink.com/**")
    page.locator(".day-picker button").nth(7).click()
    approved_link = "https://www.visitportugal.com/en"
    expect(day_timeline.get_by_role("link", name=approved_link)).to_have_attribute("href", approved_link)
    expect(day_timeline.locator("li").filter(has_text=cruise).locator(".arrangement-photo-stack img")).to_have_count(3)
    page.locator(".day-picker button").first.click()
    print(f"{language} {width}px: one arrangement form, optional time/place, direct vs vote, Day layout, checklist, budget and tappable share links passed")


def check_photo_demo(page, width, language, screenshots):
    name = "旅行相册" if language == "zh" else "Trip photo gallery"
    frames = page.locator(".trip-photo-frame")
    expect(frames).to_have_count(0)
    page.locator(".day-picker button").nth(1).click()
    expect(frames).to_have_count(3)
    captions = ["梦想照片", "住宿照片", "旅途风景"] if language == "zh" else ["Dream photo", "Where we stay", "Along the way"]
    expect(frames.locator(".trip-photo-frame-caption")).to_have_count(3)
    assert set(frames.all_inner_texts()) == set(captions)
    for frame in frames.all():
        assert frame.locator("img").bounding_box()["y"] < frame.locator(".trip-photo-frame-caption").bounding_box()["y"]
    check_layout(page, width)
    if screenshots and width in (360, 1280):
        page.locator(".trip-photo-wall").screenshot(path=screenshots / f"photo-wall-captions-{width}-{language}.png")
    frame = frames.first
    expect(frame).to_have_accessible_name("打开当天相册 1" if language == "zh" else "Open day gallery 1")
    assert frame.bounding_box()["width"] >= 44 and frame.bounding_box()["height"] >= 44
    frame.scroll_into_view_if_needed()
    ticket_before = page.locator(".boarding-pass").bounding_box()
    scroll_before = page.evaluate("scrollY")
    frame.click()
    gallery = page.get_by_role("dialog", name=name)
    expect(gallery).to_be_visible()
    assert page.locator(".boarding-pass").bounding_box() == ticket_before
    assert page.evaluate("scrollY") == scroll_before
    check_layout(page, width)
    expect(gallery.locator('input[type="file"]:enabled')).to_have_count(0)
    expect(gallery.get_by_role("button", name="从相册选择照片" if language == "zh" else "Choose photo files")).to_be_disabled()
    gallery.get_by_role("button", name=re.compile(r"^(?:Open photo|查看照片)")).first.click()
    page.keyboard.press("ArrowRight")
    if screenshots and width in (360, 1280):
        page.screenshot(path=screenshots / f"photos-{width}-{language}.png")
    page.keyboard.press("Escape")
    expect(gallery).not_to_be_visible()
    expect(frame).to_be_focused()
    frame.click()
    expect(gallery).to_be_visible()
    page.evaluate("history.back()")
    expect(gallery).not_to_be_visible()
    expect(frame).to_be_focused()
    page.locator(".day-picker button").first.click()
    expect(frames).to_have_count(0)
    print(f"{language} {width}px: three Day frames, offline gallery, no All wall, focus/scroll/back passed")


def check_photo_wall_rotation(browser, base_url, reduced):
    page = browser.new_page(viewport={"width": 360, "height": 800},
                            reduced_motion="reduce" if reduced else "no-preference", has_touch=True)
    page.clock.install()
    page.goto(base_url + "#/demo")
    page.locator(".day-picker button").nth(1).click()
    pictures = page.locator(".trip-photo-frame img")
    expect(pictures).to_have_count(3)

    def sources():
        return pictures.evaluate_all("(imgs) => imgs.map(img => img.getAttribute('src'))")

    def captions_by_image():
        frames = page.locator(".trip-photo-frame")
        return dict(frames.evaluate_all("rows => rows.map(f => [f.querySelector('img').getAttribute('src'), f.textContent])"))

    initial = sources()
    original_captions = captions_by_image()
    assert len(set(initial)) == 3 and len(set(original_captions.values())) == 3
    page.clock.run_for(6_100)
    next_sources = sources()
    assert len(set(next_sources)) == 3
    assert captions_by_image() == original_captions, "the caption must follow its own photo"
    if reduced:
        assert next_sources == initial
    else:
        assert next_sources != initial
        page.locator(".trip-photo-frame").first.click()
        expect(page.get_by_role("dialog")).to_be_visible()
        page.clock.run_for(6_100)
        assert sources() == next_sources, "wall must pause behind an open gallery"
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.clock.run_for(6_100)
        assert sources() != next_sources
    page.close()
    print(f"photo wall: {'reduced motion stays static' if reduced else 'cycles without duplicate images and pauses for gallery'}")


def fixture_png():
    width, height = 180, 110

    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    raw = b"".join(b"\x00" + bytes(
        n for x in range(width) for n in ((x + y) % 256, (x * 3) % 256, (y * 2) % 256)
    ) for y in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def check_authenticated_photo_flow(browser, base_url):
    group = "20000000-0000-4000-8000-000000000001"
    member = "30000000-0000-4000-8000-000000000001"
    seed = fixture_png()
    rows, blobs, downloads = [], {}, []
    state = {"sign_calls": 0, "deleted_rows": 0, "uploaded": 0}
    context = browser.new_context(viewport={"width": 360, "height": 800}, has_touch=True, accept_downloads=True)
    context.add_init_script("localStorage.setItem('tripmate-language', 'en')")
    page = context.new_page()
    cors = {"access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
            "access-control-allow-headers": "*"}

    def respond(route):
        req = route.request
        url = urlparse(req.url)
        path = url.path
        params = parse_qs(url.query)
        endpoint = path.rsplit("/", 1)[-1]
        method = req.method
        if method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        if path.startswith("/storage/v1/"):
            sign = "/storage/v1/object/sign/trip-photos"
            upload = "/storage/v1/object/trip-photos"
            if path == sign and method == "POST":
                req_json = req.post_data_json
                assert req_json["expiresIn"] == 300
                state["sign_calls"] += 1
                return route.fulfill(json=[{"path": p, "error": None, "signedURL":
                    f"/object/sign/trip-photos/{p}?token=local-test"}
                    for p in req_json["paths"]], headers=cors)
            if path.startswith(sign + "/"):
                key = path[len(sign) + 1:]
                assert key in blobs
                if method == "POST":
                    assert req.post_data_json["expiresIn"] == 300
                    return route.fulfill(json={"signedURL": f"/object/sign/trip-photos/{key}?token=local-test"}, headers=cors)
                filename = params.get("download", [""])[0]
                headers = {**cors, "content-type": "image/png"}
                if filename:
                    downloads.append(filename)
                    headers["content-disposition"] = "attachment; filename*=UTF-8''" + quote(filename)
                return route.fulfill(body=blobs[key], headers=headers)
            if path.startswith(upload + "/") and method == "POST":
                key = path[len(upload) + 1:]
                assert key.startswith(f"{group}/{member}/") and key.endswith(".png")
                raw = req.post_data_buffer
                typ = req.headers.get("content-type", "")
                if typ.startswith("multipart/"):
                    marker = f"Content-Type: {typ}\r\nMIME-Version: 1.0\r\n\r\n".encode()
                    parts = BytesParser(policy=policy.default).parsebytes(marker + raw).iter_parts()
                    raw = next(part.get_payload(decode=True) for part in parts if part.get_content_type() == "image/png")
                assert raw == seed, "upload must preserve the original bytes"
                state["uploaded"] += 1
                blobs[key] = raw
                return route.fulfill(json={"Key": key}, headers=cors)
            if path == upload and method == "DELETE":
                keys = req.post_data_json["prefixes"]
                for key in keys:
                    assert key in blobs
                    del blobs[key]
                return route.fulfill(json=[{"name": key} for key in keys], headers=cors)
            raise AssertionError(f"Unexpected storage request: {method} {path}")
        if endpoint == "photos":
            if method == "POST":
                row = req.post_data_json
                assert row["storage_path"] in blobs and row["day_date"] == "2026-12-16" and row["width"] == 180 and row["height"] == 110
                assert row.get("caption") == "Dream photo"
                rows.append({**row, "created_at": "2026-12-03T00:00:00Z"})
                return route.fulfill(status=201, body="", headers=cors)
            if method == "DELETE":
                photo_id = params["id"][0].removeprefix("eq.")
                found = [row for row in rows if row["id"] == photo_id]
                assert found and found[0]["storage_path"] not in blobs
                state["deleted_rows"] += 1
                rows[:] = [row for row in rows if row["id"] != photo_id]
                return route.fulfill(json=[{"id": photo_id}], headers=cors)
            return route.fulfill(json=[row for row in rows if "eq." + row["day_date"] in params["day_date"]], headers=cors)
        response = {
            "signup": {"access_token": "local-test", "refresh_token": "local-test-refresh",
                       "expires_at": int(time.time()) + 3600, "user": {"id": "local-device"}},
            "groups": [{"id": group, "title": "Photo test trip", "status": "confirmed", "creator_member_id": member,
                        "invite_code": "e" * 32, "confirmed_proposal_id": "plan", "confirmed_at": "2026-12-01T12:00:00Z"}],
            "proposals": [{"id": "plan", "country_code": "PT", "start_date": "2026-12-15", "end_date": "2026-12-17"}],
            "my_member": member, "members": [{"id": member, "display_name": "Ming"}], "votes": [],
            "read_arrangement_photos": [],
            "discussion_read": {key: [] for key in ("proposals", "votes", "comments", "checklist", "budget", "items")},
        }
        return route.fulfill(json=response[endpoint], headers=cors)

    for glob in ("**/auth/v1/**", "**/rest/v1/**", "**/storage/v1/**"):
        context.route(glob, respond)
    page.goto(base_url + "#/groups/" + group)
    expect(page.get_by_role("heading", name="Photo test trip", level=1)).to_be_visible()
    page.locator(".day-picker button").nth(2).click()
    page.locator(".trip-photo-frame").first.click()
    gallery = page.get_by_role("dialog", name="Trip photo gallery")
    expect(gallery).to_be_visible()
    library = gallery.locator('input[type=file][multiple]')
    camera = gallery.locator('input[type=file][capture=environment]')
    expect(camera).to_have_count(1)
    library.set_input_files({"name": "original.png", "mimeType": "image/png", "buffer": seed})
    assert not state["uploaded"], "selecting files must not upload before adding a caption"
    gallery.get_by_role("textbox", name="Caption for original.png (optional)").fill("Dream photo")
    gallery.get_by_role("button", name="Upload photos").click()
    expect(gallery.get_by_role("button", name="Open photo 1")).to_be_visible()
    gallery.get_by_role("button", name="Open photo 1").click()
    expect(gallery.locator(".trip-photo-caption")).to_have_text("Dream photo")
    page.keyboard.press("Escape")
    expect(page.locator(".trip-photo-wall .trip-photo-frame-caption")).to_have_text("Dream photo")
    page.locator(".trip-photo-frame").first.click()
    assert state["uploaded"] == 1 and state["sign_calls"] > 0
    assert len(rows) == 1 and len(blobs) == 1
    with page.expect_download() as captured:
        gallery.get_by_role("button", name=re.compile("^Download")).first.click()
    assert captured.value.suggested_filename == "旅伴-day2-1.png", captured.value.suggested_filename
    assert downloads == ["旅伴-day2-1.png"]
    gallery.get_by_role("button", name=re.compile("^Delete")).first.click()
    gallery.get_by_role("button", name=re.compile("^(?:Confirm delete)$")).last.click()
    expect(gallery.get_by_role("button", name="Open photo 1")).to_have_count(0)
    assert not rows and not blobs and state["deleted_rows"] == 1
    context.close()
    print("Authenticated Storage HTTP mock: byte-identical original upload, Day 2 metadata, signed 300s download filename, and delete passed")


def check_arrangement_photos(page, width, language, screenshots):
    zh = language == "zh"
    form_name = "新增安排" if zh else "Add arrangement"
    nav = page.get_by_role("navigation")
    nav.get_by_role("button", name=COPY[language]["tabs"][0], exact=True).click()
    day_picker = page.locator(".day-picker button")
    day_picker.first.click()
    expect(page.locator(".trip-photo-wall")).to_have_count(0)
    day_picker.nth(3).click()
    timeline = page.locator(".phase4-timeline")
    stack = timeline.locator(".arrangement-photo-stack").first
    expect(stack.locator("img")).to_have_count(3)
    assert stack.bounding_box()["x"] > stack.locator("xpath=../..").locator(".arrangement-timeline-text").bounding_box()["x"]
    stack.evaluate("""el => {
      function touch(type, x) {
        const point = new Touch({identifier: 1, target: el, clientX: x, clientY: 14})
        el.dispatchEvent(new TouchEvent(type, {bubbles: true, touches: type === 'touchstart' ? [point] : [], changedTouches: [point]}))
      }
      touch('touchstart', 72); touch('touchend', 6);
    }""")
    expect(stack).to_have_attribute("aria-label", re.compile(r"2 / 3"))
    stack.press("Enter")
    dialog = page.locator(".arrangement-photo-dialog[open]")
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("img")).to_have_attribute("alt", re.compile(r"2 / 3"))
    page.keyboard.press("ArrowRight")
    expect(dialog.get_by_role("img")).to_have_attribute("alt", re.compile(r"3 / 3"))
    check_layout(page, width)
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(stack).to_be_focused()
    if screenshots and width in (360, 1280):
        page.locator(".sketch-itinerary-side").screenshot(path=screenshots / f"arrangement-and-wall-{width}-{language}.png")
    nav.get_by_role("button", name=COPY[language]["tabs"][1], exact=True).click()
    form = page.get_by_role("form", name=form_name)
    form.get_by_label("标题" if zh else "Title").fill("Photo diary")
    form.get_by_role("radio", name="第6天" if zh else "Day 6").check()
    form.get_by_label("图片（选填）" if zh else "Photos (optional)").set_input_files(
        [{"name": "one.png", "mimeType": "image/png", "buffer": fixture_png()},
         {"name": "two.png", "mimeType": "image/png", "buffer": fixture_png()}])
    form.get_by_role("button", name="直接加入" if zh else "Add directly").click()
    expect(form.get_by_role("status")).to_be_visible()
    nav.get_by_role("button", name=COPY[language]["tabs"][0], exact=True).click()
    day_picker.nth(6).click()
    entry = page.locator(".phase4-timeline li").filter(has_text="Photo diary")
    expect(entry.locator(".arrangement-photo-stack img")).to_have_count(2)
    check_layout(page, width)
    print(f"{language} {width}px: right-side photo stack, swipe, enlarge, optional upload passed")

def check_language(page, width, language, args):
    copy = COPY[language]
    page.clock.set_fixed_time(datetime(2026, 12, 3, 12, tzinfo=timezone.utc))

    def route(path, title):
        page.goto(f"{args.base_url}#{path}")
        expect(page.get_by_role("heading", name=title, level=1)).to_be_visible()
        expect(page.locator("html")).to_have_attribute("lang", copy["lang"])
        expect(page).to_have_title(copy["title"])
        check_layout(page, width)

    route("/", copy["create"])
    page.reload()
    expect(page.get_by_role("heading", name=copy["create"], level=1)).to_be_visible()
    expect(page.get_by_role("textbox")).to_have_count(2)
    expect(page.get_by_role("navigation")).to_have_count(0)
    page.keyboard.press("Tab")
    expect(page.get_by_role("link").first).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.get_by_role("button", name=copy["toggle"])).to_be_focused()
    page.get_by_role("link", name=copy["groups"]).click()
    expect(page.get_by_role("heading", name=copy["groups"], level=1)).to_be_visible()
    route("/join/" + "e" * 32, copy["join"])

    route("/demo", copy["demo"])
    check_ticket_text(page, width)
    check_airplanes(page, width)
    check_postcard(page, "PT", copy["lang"])
    expect(page.locator(".trip-footer img")).to_have_attribute("src", page.locator(".postcard img").get_attribute("src"))
    check_countdown_bounds(page, 50)
    check_compact_controls(page, width, language)
    check_postcard_lightbox(page, width, language, args.screenshots)
    empty_values = page.locator(".ticket-fields > div:not(.ticket-duration)")
    expect(empty_values.locator("dt")).to_have_count(3)
    assert all(empty_values.locator("dt").all_text_contents())
    assert empty_values.locator("dd").all_text_contents() == ["", "", ""]
    assert page.locator(".trip-footer").evaluate("""footer => {
        const strip = footer.getBoundingClientRect();
        const body = document.querySelector('.sketch-itinerary').getBoundingClientRect();
        return strip.top >= body.bottom && strip.width === innerWidth
            && Math.abs(strip.bottom + scrollY - document.documentElement.scrollHeight) <= 1;
    }""")
    expect(page.locator(".day-picker button")).to_have_count(8)
    expect(page.locator('.day-picker [aria-pressed="true"]')).to_have_text(copy["all"])
    expect(page.get_by_text(copy["sample"], exact=True)).to_be_visible()
    expect(page.locator(".item-cards, .item-card")).to_have_count(0)
    page.locator(".day-picker button").nth(1).click()
    expect(page.locator(".item-cards, .item-card")).to_have_count(0)
    page.get_by_role("button", name=copy["all"], exact=True).click()
    expect(page.locator(".item-cards, .item-card")).to_have_count(0)
    nav = page.get_by_role("navigation")
    for section in copy["tabs"][1:]:
        nav.get_by_role("button", name=section).click()
        heading = section if section == copy["tabs"][1] else ("历史旅行" if language == "zh" else "Past trips")
        expect(page.get_by_role("heading", name=heading, level=2)).to_be_visible()
        expect(nav.locator('[aria-current="page"]')).to_have_text(section)
        check_layout(page, width)
    nav.get_by_role("button", name=copy["tabs"][0]).click()
    expect(page.locator(".item-cards, .item-card")).to_have_count(0)
    check_map(page, width, language, args.screenshots)
    check_discussion(page, width, language, args.screenshots)
    check_photo_demo(page, width, language, args.screenshots)
    check_arrangement_photos(page, width, language, args.screenshots)
    if args.screenshots:
        if width in (360, 768, 1280):
            page.locator(".boarding-pass").screenshot(path=args.screenshots / f"postcard-pt-{width}-{language}.png")
        page.screenshot(path=args.screenshots / f"itinerary-{width}-{language}.png", full_page=True)
    for day, zh_label, en_label, state in [
        (None, "12天后出发", "12Days to go", "before"),
        ("2026-12-18", "还剩 3 天", "3 days left", "in-trip"),
        ("2026-12-21", "今天返程", "Return today", "last-day"),
        ("2026-12-25", "旅程已结束", "Trip ended", "ended"),
        ("2026-02-30", "12天后出发", "12Days to go", "invalid"),
    ]:
        url = args.base_url + (f"?today={day}" if day else "") + "#/demo"
        page.goto(url)
        expect(page.locator(".countdown-label")).to_have_text(zh_label if language == "zh" else en_label)
        returning = state not in ("before", "invalid")
        aria_name = ("返程倒计时" if returning else "出发倒计时") if language == "zh" else (
            "Return countdown" if returning else "Departure countdown"
        )
        expect(page.get_by_role("region", name=aria_name)).to_be_visible()
        expect(page.get_by_role("progressbar", name=aria_name)).to_be_visible()
        check_airplanes(page, width, returning=returning)
        if args.screenshots and width in (360, 1280) and state != "invalid":
            page.screenshot(path=args.screenshots / f"{state}-{width}-{language}.png")
    page.goto(args.base_url + "#/demo")
    nav.get_by_role("button", name=copy["tabs"][2]).click()
    history = page.get_by_role("region", name="历史旅行" if language == "zh" else "Past trips")
    title = "葡萄牙秋日之旅" if language == "zh" else "Autumn in Portugal"
    expect(history.get_by_role("link")).to_have_count(1)
    past_trip = history.get_by_role("link", name=re.compile(title))
    expect(past_trip).to_have_attribute("href", "#/demo/past/portugal")
    check_layout(page, width)
    past_trip.click()
    expect(page.get_by_role("heading", name=title, level=1)).to_be_visible()
    expect(page.get_by_role("button", name="制作回忆视频" if language == "zh" else "Make a memory video")).to_have_count(0)
    expect(page.locator(".ticket-start time")).to_have_attribute("datetime", "2025-10-04")
    expect(page.locator(".countdown-label")).to_have_text("旅程已结束" if language == "zh" else "Trip ended")
    expect(nav).to_have_count(0)
    expect(page.get_by_role("region", name="预算清单" if language == "zh" else "Estimated budget")).to_be_visible()
    expect(page.get_by_role("region", name="旅行待办" if language == "zh" else "Checklist")).to_be_visible()
    page.locator(".day-picker button").nth(1).click()
    expect(page.locator(".phase4-timeline-compact")).to_be_visible()
    expect(page.locator(".trip-photo-frame")).to_have_count(3)
    page.locator(".trip-photo-frame").first.click()
    archive_gallery = page.get_by_role("dialog", name="旅行相册" if language == "zh" else "Trip photo gallery")
    expect(archive_gallery).to_be_visible()
    page.keyboard.press("Escape")
    expect(archive_gallery).not_to_be_visible()
    check_layout(page, width)
    back = page.get_by_role("link", name="返回历史旅行" if language == "zh" else "Back to past trips", exact=True)
    expect(back).to_have_attribute("href", "#/demo?tab=history")
    back.click()
    expect(history).to_be_visible()
    expect(nav.locator('[aria-current="page"]')).to_have_text(copy["tabs"][2])
    check_layout(page, width)
    print(f"{language} {width}px: past trips open itinerary without discussion and return via the in-page link")


def check_postcard(page, country, language):
    postcard = page.locator(".postcard")
    expect(postcard).to_be_visible()
    stub = postcard.bounding_box()
    card = page.locator(".boarding-pass").bounding_box()
    assert stub and card
    assert abs(stub["width"] - stub["height"] * 3 / 4) <= 1, stub
    assert abs(card["height"] - stub["height"] - 4) < 1, (card, stub)
    assert abs(card["x"] + card["width"] - (stub["x"] + stub["width"]) - 2) < 1, (card, stub)
    assert postcard.evaluate("""stub => {
        const pass = stub.closest('.boarding-pass');
        const card = getComputedStyle(pass);
        const inner = getComputedStyle(stub);
        const lowerCutout = getComputedStyle(pass.querySelector('.ticket-main'), '::after');
        return card.borderRightWidth === '2px' && card.borderRightWidth === card.borderLeftWidth
            && card.borderRightColor === 'rgb(30, 30, 30)'
            && lowerCutout.borderBottomWidth === '0px'
            && lowerCutout.boxShadow === `${lowerCutout.backgroundColor} 0px 2px 0px 0px`
            && parseFloat(card.borderTopRightRadius) > 0
            && card.borderTopRightRadius === card.borderTopLeftRadius
            && card.borderBottomRightRadius === card.borderBottomLeftRadius
            && parseFloat(inner.borderTopRightRadius) + 2 === parseFloat(card.borderTopRightRadius)
            && parseFloat(inner.borderBottomRightRadius) + 2 === parseFloat(card.borderBottomRightRadius)
            && inner.overflow === 'hidden';
    }""")
    expect(page.locator(".barcode")).to_have_count(0)
    expected_name = page.evaluate(
        "([language, country]) => new Intl.DisplayNames(language, {type: 'region'}).of(country)",
        [language, country],
    )
    if country == "NZ":
        expect(postcard.locator("img")).to_have_count(0)
        expect(postcard.locator(".postcard-art")).to_be_visible()
        expect(postcard.locator(".postcard-country")).to_have_text(expected_name)
        return

    image = postcard.get_by_role("img", name=expected_name)
    expect(image).to_be_visible()
    expect(postcard.locator(":scope > *")).to_have_count(1)
    expect(image).to_have_css("object-fit", "contain")
    assert image.evaluate("""async (img, code) => {
        await img.decode();
        const rendered = img.getBoundingClientRect();
        const stub = img.parentElement.getBoundingClientRect();
        const scale = Math.min(rendered.width / img.naturalWidth, rendered.height / img.naturalHeight);
        return img.naturalWidth === 600 && img.naturalHeight === 800
            && rendered.width < stub.width && rendered.height < stub.height
            && getComputedStyle(img).borderRadius === '0px'
            && Math.abs(rendered.width / rendered.height - 3 / 4) < .015
            && (() => {
                const r = parseFloat(getComputedStyle(img.parentElement).borderTopRightRadius);
                const x = stub.right - rendered.right;
                const y = rendered.top - stub.top;
                return Math.hypot(Math.max(0, r - x), Math.max(0, r - y)) < r;
            })()
            && rendered.width - img.naturalWidth * scale <= 1
            && rendered.height - img.naturalHeight * scale <= 1
            && new URL(img.src).pathname.split('/').at(-1).startsWith(code.toLowerCase() + '-');
    }""", country)


def check_country_postcards(browser, width, height, language, base_url, screenshots):
    group_id = "20000000-0000-4000-8000-000000000001"
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=width < 400)
    context.add_init_script(f"localStorage.setItem('tripmate-language', '{language}')")
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2028, 2, 1, 12, tzinfo=timezone.utc))
    assets = Path(__file__).resolve().parents[1] / "src/assets/countries"
    audited = sorted(path.stem.upper() for path in assets.glob("*.webp")) if language == "zh" and width in (320, 1280) else []
    if audited:
        assert len(audited) == 23
    metadata = (
        {"flight": "TP1234567890ABCDEF12", "seat": "28ABCDEFGHIJKLMNO123", "gate": "B42-NORTH-TERMINAL-7"}
        if width in (320, 345, 360, 768) else {"flight": "TP123456", "seat": "128ABC", "gate": "B42-NORTH"}
    )
    if width in (320, 345, 360, 768):
        assert all(len(value) == 20 for value in metadata.values())
    for country in ("JP", "NZ", *(code for code in audited if code != "JP")):
        values = {"flight": "W" * 20, "seat": "航" * 20, "gate": "M" * 20} if country == "NZ" and width == 320 else metadata

        def respond(route):
            endpoint = route.request.url.split("?")[0].split("/")[-1]
            data = {
                "signup": {"access_token": "local-test", "refresh_token": "local-test-refresh",
                           "expires_at": int(time.time()) + 3600, "user": {"id": "local-device"}},
                "groups": [{"id": group_id, "title": "Test trip", "status": "confirmed",
                            "creator_member_id": "local-member", "invite_code": "e" * 32,
                            "confirmed_proposal_id": "plan", "confirmed_at": "2028-02-01T12:00:00Z" if country == "JP" else "2026-12-01T12:00:00Z"}],
                "proposals": [{"id": "plan", "country_code": country,
                               "start_date": "2026-12-28" if country == "NZ" else "2028-03-01",
                               "end_date": "2027-02-25" if country == "NZ" else "2028-03-02"}],
                "my_member": "local-member",
                "members": [], "votes": [], "items": [{
                    "id": "flight", "type": "transport", "title": "Flight", "body": None,
                    "day_date": None, "cost_estimate": None, "currency": None,
                    "meta": values,
                }],
            }
            data["discussion_read"] = {key: [] for key in ("proposals", "votes", "comments", "checklist", "budget")}
            data["discussion_read"]["items"] = [{**row, "time": None} for row in data["items"]]
            route.fulfill(json=data[endpoint], headers={"access-control-allow-origin": "*"})

        patterns = ("**/auth/v1/**", "**/rest/v1/**")
        for pattern in patterns:
            context.route(pattern, respond)
        page.goto(f"{base_url}?today=2026-12-25#/groups/{group_id}")
        page.reload()
        expect(page.get_by_role("heading", name="Test trip", level=1)).to_be_visible()
        expect(page.locator("html")).to_have_attribute("lang", COPY[language]["lang"])
        check_postcard(page, country, COPY[language]["lang"])
        if screenshots and country in audited:
            page.locator(".postcard").screenshot(path=screenshots / f"stub-{country.lower()}-{width}.png")
        if country not in ("JP", "NZ"):
            for pattern in patterns:
                context.unroute(pattern, respond)
            continue
        check_layout(page, width)
        check_ticket_text(page, width)
        arrow, gap, head = check_ticket_arrow(page)
        print(f"{language} {width}px {country}, long values: arrow={arrow:.1f}/{gap:.1f}, head={head:.1f}")
        if country == "NZ":
            day_60 = page.locator(".day-picker button").last
            expect(page.locator(".day-picker button")).to_have_count(61)
            expect(day_60).to_contain_text("第60天" if language == "zh" else "Day 60")
            expect(day_60.locator("time span")).not_to_be_empty()
            day_60.scroll_into_view_if_needed()
            check_tab_size(day_60, width)
            if width == 320:
                expected = ("2026年12月28日", "2027年2月25日") if language == "zh" else ("Dec 28, 2026", "Feb 25, 2027")
                for selector, date in zip((".ticket-start", ".ticket-end"), expected):
                    expect(page.locator(f"{selector} time b")).to_have_text(date)
                    expect(page.locator(f"{selector} time small")).not_to_be_empty()
        footer = page.locator(".trip-footer")
        expect(footer).to_have_attribute("aria-hidden", "true")
        expect(footer).to_have_css("pointer-events", "none")
        expect(footer.locator("img")).to_have_count(1 if country == "JP" else 0)
        check_countdown_bounds(page, 0 if country == "JP" else 100, returning=country == "NZ")
        if country == "NZ":
            expect(page.locator(".countdown-label")).to_have_text("旅程已结束" if language == "zh" else "Trip ended")
            states = [
                ("2026-12-28", "还剩 59 天", "59 days left", 0),
                ("2027-01-27", "还剩 29 天", "29 days left", 50),
                ("2027-02-24", "还剩 1 天", "1 day left", 97),
                ("2027-02-25", "今天返程", "Return today", 100),
            ]
            for date, zh_text, en_text, percent in states:
                page.clock.set_fixed_time(datetime.fromisoformat(f"{date}T12:00:00+00:00"))
                page.reload()
                expect(page.locator(".countdown-label")).to_have_text(zh_text if language == "zh" else en_text)
                check_countdown_bounds(page, percent, returning=True)
                check_airplanes(page, width, returning=True)
                assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
                if screenshots and percent == 50:
                    page.locator(".countdown").screenshot(path=screenshots / f"countdown-return-{width}-{language}.png")
            page.clock.set_fixed_time(datetime(2028, 2, 1, 12, tzinfo=timezone.utc))
        elif screenshots:
            page.locator(".countdown").screenshot(path=screenshots / f"countdown-before-{width}-{language}.png")
        expect(page.locator(".ticket-fields > div:not(.ticket-duration) dd")).to_have_text(list(values.values()))
        if screenshots and country == "JP" and width in (360, 768, 1280):
            page.locator(".boarding-pass").screenshot(path=screenshots / f"postcard-jp-{width}-{language}.png")
        if country == "NZ" and language == "en" and width == 320:
            check_long_country_name(page)
        if country == "NZ" and width in (320, 1280):
            check_postcard_lightbox(page, width, language, fallback=True)
        for pattern in patterns:
            context.unroute(pattern, respond)
        print(f"{language} {width}px: {country} postcard, overlay, and layout passed")
    if audited:
        print(f"{width}px: full artwork verified for all {len(audited)} country images")
    context.close()


def check_country_picker(browser, width, height, language, base_url):
    group_id = "20000000-0000-4000-8000-000000000001"
    copy = {
        "zh": ("国家或地区", "选择国家或地区", "添加提议", "请从列表中选择国家或地区。", "葡萄牙"),
        "en": ("Country or region", "Choose a country or region", "Add proposal", "Choose a country or region from the list.", "Portugal"),
    }[language]
    label, placeholder, submit, error, portugal = copy
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=width < 400)
    context.add_init_script(f"localStorage.setItem('tripmate-language', '{language}')")
    page = context.new_page()
    writes = []

    def respond(route):
        endpoint = route.request.url.split("?")[0].split("/")[-1]
        if endpoint == "signup":
            payload = {
                "access_token": "local-test", "refresh_token": "local-test-refresh",
                "expires_at": int(time.time()) + 3600, "user": {"id": "local-device"},
            }
        elif endpoint == "groups":
            payload = {"id": group_id, "title": "Test trip", "status": "planning", "invite_code": "e" * 32,
                       "creator_member_id": "local-member"}
        elif endpoint == "my_member":
            payload = "local-member"
        elif endpoint == "proposals" and route.request.method == "POST":
            writes.append(route.request.post_data_json)
            payload = None
        elif endpoint in ("members", "proposals", "votes"):
            payload = []
        else:
            raise AssertionError(endpoint)
        route.fulfill(json=payload, headers={"access-control-allow-origin": "*"})

    for pattern in ("**/auth/v1/**", "**/rest/v1/**"):
        context.route(pattern, respond)

    page.goto(f"{base_url}#/groups/{group_id}")
    picker = page.get_by_role("combobox", name=label, exact=True)
    expect(picker).to_have_value("")
    expect(picker).to_have_attribute("placeholder", placeholder)
    expect(picker).to_have_attribute("aria-expanded", "false")
    picker.click()
    expect(page.get_by_role("option")).to_have_count(249)
    expect(page.get_by_role("option", selected=True)).to_have_count(0)
    picker.fill("South Georgia")
    option = page.get_by_role("option")
    expect(option).to_have_count(1)
    check_layout(page, width)
    box = option.bounding_box()
    assert box and box["height"] >= 44 and box["width"] >= 44
    assert option.evaluate("""el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight""")
    if width == 320 and language == "en":
        assert option.evaluate("""el => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getClientRects().length > 1;
        }""")
    (option.tap if width < 400 else option.click)()
    expect(picker).to_have_attribute("aria-expanded", "false")
    expect(picker).not_to_have_value("South Georgia")

    picker.fill("Atlantis")
    page.get_by_role("button", name=submit, exact=True).click()
    expect(page.get_by_role("alert")).to_have_text(error)
    expect(picker).to_have_attribute("aria-invalid", "true")
    expect(picker).to_be_focused()
    assert not writes
    picker.fill("Portugal")
    picker.press("ArrowDown")
    expect(picker).to_have_attribute("aria-activedescendant", page.get_by_role("option", name=portugal).get_attribute("id"))
    picker.press("Escape")
    expect(picker).to_have_attribute("aria-expanded", "false")
    picker.press("ArrowUp")
    picker.press("Enter")
    expect(picker).to_have_value(portugal)
    expect(picker).to_have_attribute("aria-expanded", "false")
    expect(page.get_by_role("alert")).to_have_count(0)
    assert not writes
    for endpoint, day in (("start", "01"), ("end", "02")):
        page.locator(f'input[name="{endpoint}-month"]').fill("03")
        page.locator(f'input[name="{endpoint}-day"]').fill(day)
    with page.expect_response(lambda response: response.url.split("?")[0].endswith("/proposals")
                              and response.request.method == "POST"):
        page.get_by_role("button", name=submit, exact=True).click()
    assert len(writes) == 1 and writes[0]["country_code"] == "PT", writes
    expect(picker).to_have_value("")
    check_layout(page, width)
    context.close()
    print(f"{language} {width}px: country placeholder, 249 options, wrapping, pointer and keyboard selection, and required validation passed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:4173/")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--check-country", action="store_true", help="Also check the picker and country postcards using intercepted Supabase requests")
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as runner:
        browser = runner.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for width, height in [(320, 720), (345, 780), (360, 800), (768, 900), (1280, 900)]:
            page = browser.new_page(viewport={"width": width, "height": height}, locale="en-US", has_touch=width < 400,
                                    reduced_motion="reduce" if width == 360 else "no-preference")
            page.route("https://tiles.openfreemap.org/**", lambda route: route.abort())
            errors = []
            calls = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda request: calls.append(request.url) if request.resource_type in ("fetch", "xhr") else None)
            check_language(page, width, "zh", args)
            page.get_by_role("button", name=COPY["zh"]["toggle"]).click()
            check_language(page, width, "en", args)
            assert not errors, errors
            assert all("country-outlines" in url or "tiles.openfreemap.org" in url for url in calls), calls
            page.close()
            if args.check_country:
                for language in COPY:
                    check_country_picker(browser, width, height, language, args.base_url)
                    check_country_postcards(browser, width, height, language, args.base_url, args.screenshots)
        check_photo_wall_rotation(browser, args.base_url, False)
        check_photo_wall_rotation(browser, args.base_url, True)
        if args.check_country:
            check_authenticated_photo_flow(browser, args.base_url)
        browser.close()


if __name__ == "__main__":
    main()
