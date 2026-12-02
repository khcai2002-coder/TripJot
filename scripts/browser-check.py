"""Check entry, the offline itinerary and optionally the proposal picker in headless Chromium."""

import argparse
import os
import time
from pathlib import Path
from datetime import datetime, timezone

from playwright.sync_api import expect, sync_playwright

COPY = {
    "zh": {
        "lang": "zh-CN", "title": "旅伴", "toggle": "中 / EN · 英文界面",
        "create": "创建旅行小组", "groups": "我的小组", "join": "加入旅行小组",
        "demo": "葡萄牙之旅", "sample": "示例", "all": "全部", "day": "第1天",
        "stop": "参观贝伦塔", "tabs": ("行程", "讨论", "时间线"),
    },
    "en": {
        "lang": "en", "title": "旅伴 | Travel Buddies", "toggle": "中 / EN · English interface",
        "create": "Create a trip group", "groups": "My groups", "join": "Join a trip group",
        "demo": "Portugal getaway", "sample": "Sample", "all": "All", "day": "Day 1",
        "stop": "Visit Belém Tower", "tabs": ("Itinerary", "Discussion", "Timeline"),
    },
}


def check_layout(page, width):
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), page.url
    if width == 1280:
        expect(page.locator(".app-shell")).to_have_css("max-width", "820px")
        assert page.get_by_role("main").bounding_box()["width"] == 820
    for control in page.locator("a:visible, button:visible, input:visible, select:visible").all():
        box = control.bounding_box()
        assert box and box["width"] >= 44 and box["height"] >= 44, (control, box)
        if control.evaluate("el => !el.closest('.day-picker')"):
            assert box["x"] >= 0 and box["x"] + box["width"] <= width, (control, box)
    for node in page.locator(".postcard-country, .ticket-dates, .ticket-fields > div, .ticket-fields dd, .photo-slots figure, .finished-nav button").all():
        assert node.evaluate("el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1"), node


def check_long_country_name(page):
    name = page.locator(".postcard-country")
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


def check_countdown_bounds(page, percent):
    expect(page.get_by_role("progressbar")).to_have_attribute("aria-valuenow", str(percent))
    expect(page.locator(".countdown .percent")).to_have_text(f"{percent}%")
    assert page.locator(".countdown").evaluate("""card => {
        const bounds = card.getBoundingClientRect();
        const label = card.querySelector('.countdown-label').getBoundingClientRect();
        const row = card.querySelector('.progress-row').getBoundingClientRect();
        const marker = card.querySelector('.countdown-marker').getBoundingClientRect();
        const plane = card.querySelector('.countdown-flight').getBoundingClientRect();
        return row.left >= label.right - 1 && row.top < label.bottom && row.bottom > label.top
            && [marker, plane].every(box => box.left >= bounds.left && box.right <= bounds.right
                && box.top >= bounds.top && box.bottom <= bounds.bottom)
            && marker.right <= plane.left + 1 && marker.left >= label.right - 1;
    }"""), f"countdown artwork overlaps at {percent}%"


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
            const column = field.closest('.ticket-start, .ticket-end, .ticket-fields > div').getBoundingClientRect();
            const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
            const fragments = [];
            while (walker.nextNode()) {
                const range = document.createRange();
                range.selectNodeContents(walker.currentNode);
                fragments.push(...range.getClientRects());
            }
            return fragments.length > 0
                && Math.max(...fragments.map(rect => rect.top)) - Math.min(...fragments.map(rect => rect.top)) < 1
                && fragments.every(rect => rect.left >= column.left - 1 && rect.right <= column.right + 1);
        }"""), (width, field.text_content())
    assert page.locator(".ticket-fields dd").evaluate_all(
        "nodes => nodes.every(node => node.scrollWidth <= node.clientWidth + 1)")


def check_airplanes(page, width):
    placements = {".heading-flight": 24, ".ticket-dates": 24, ".countdown-flight": 22}
    for wrapper, min_width in placements.items():
        airplane = page.locator(f"{wrapper} svg.airplane")
        expect(airplane).to_be_visible()
        expect(airplane).to_have_attribute("aria-hidden", "true")
        assert airplane.bounding_box()["width"] >= min_width + (2 if width >= 768 else 0), wrapper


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
        assert 78 <= count["height"] <= 88 and 82 <= tabs["height"] <= 96, (count, tabs)
        assert count["width"] == tabs["width"] == controls["width"]
        assert count["y"] + count["height"] < tabs["y"]
        expect(picker).to_have_css("overflow-x", "auto")
        assert picker.evaluate("el => el.scrollWidth > el.clientWidth")
        assert ticket["height"] <= 125, ticket
    else:
        assert 88 <= controls["height"] <= 100 and count["height"] == controls["height"]
        assert count["y"] == tabs["y"] and count["x"] + count["width"] < tabs["x"]
        assert 148 <= ticket["height"] <= (153 if width == 768 else 175), ticket
    print(f"{language} {width}px compact: ticket={ticket['height']:.1f}, stub={stub['width']:.1f}×{stub['height']:.1f}, "
          f"countdown={count['height']:.1f}, controls={controls['height']:.1f}, tab={tab['width']:.1f}×{tab['height']:.1f}")


def check_language(page, width, language, args):
    copy = COPY[language]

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
    empty_values = page.locator(".ticket-fields > div:not(.ticket-duration)")
    expect(empty_values.locator("dt")).to_have_count(3)
    assert all(empty_values.locator("dt").all_text_contents())
    assert empty_values.locator("dd").all_text_contents() == ["", "", ""]
    assert page.locator(".trip-footer").evaluate("""footer => {
        const strip = footer.getBoundingClientRect();
        const notes = document.querySelector('.item-cards').getBoundingClientRect();
        return strip.top >= notes.bottom && strip.width === innerWidth
            && Math.abs(strip.bottom + scrollY - document.documentElement.scrollHeight) <= 1;
    }""")
    expect(page.locator(".day-picker button")).to_have_count(8)
    expect(page.locator('.day-picker [aria-pressed="true"]')).to_have_text(copy["all"])
    expect(page.get_by_text(copy["sample"], exact=True)).to_be_visible()
    expect(page.get_by_text(copy["stop"])).to_be_visible()
    page.get_by_role("button", name=copy["day"], exact=False).first.click()
    expect(page.get_by_text(copy["stop"])).to_have_count(0)
    page.get_by_role("button", name=copy["all"], exact=True).click()
    expect(page.get_by_text(copy["stop"])).to_be_visible()
    nav = page.get_by_role("navigation")
    for section in copy["tabs"][1:]:
        nav.get_by_role("button", name=section).click()
        expect(page.get_by_role("heading", name=section, level=2)).to_be_visible()
        expect(nav.locator('[aria-current="page"]')).to_have_text(section)
        check_layout(page, width)
    nav.get_by_role("button", name=copy["tabs"][0]).click()
    expect(page.get_by_text(copy["stop"])).to_be_visible()
    if args.screenshots:
        if width in (360, 768, 1280):
            page.locator(".boarding-pass").screenshot(path=args.screenshots / f"postcard-pt-{width}-{language}.png")
        page.screenshot(path=args.screenshots / f"itinerary-{width}-{language}.png", full_page=True)
    print(f"{language} {width}px: entry routes, demo filtering, navigation, focus, target sizes, and layout passed")


def check_postcard(page, country, language):
    postcard = page.locator(".postcard")
    expect(postcard).to_be_visible()
    stub = postcard.bounding_box()
    card = page.locator(".boarding-pass").bounding_box()
    assert stub and card
    assert abs(stub["width"] - stub["height"] * 3 / 4) <= 1, stub
    assert abs(card["height"] - stub["height"] - 4) < 1, (card, stub)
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
            && rendered.width === stub.width && rendered.height === stub.height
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
    for country in ("JP", "NZ", *(code for code in audited if code != "JP")):
        def respond(route):
            endpoint = route.request.url.split("?")[0].split("/")[-1]
            data = {
                "signup": {"access_token": "local-test", "refresh_token": "local-test-refresh",
                           "expires_at": int(time.time()) + 3600, "user": {"id": "local-device"}},
                "groups": [{"id": group_id, "title": "Test trip", "status": "confirmed",
                            "creator_member_id": "local-member", "invite_code": "e" * 32,
                            "confirmed_proposal_id": "plan", "confirmed_at": "2028-02-01T12:00:00Z" if country == "JP" else "2028-01-01T12:00:00Z"}],
                "proposals": [{"id": "plan", "country_code": country,
                               "start_date": "2026-12-28" if country == "NZ" else "2028-03-01",
                               "end_date": "2027-02-25" if country == "NZ" else "2028-03-02"}],
                "my_member": "local-member",
                "members": [], "votes": [], "items": [{
                    "id": "flight", "type": "transport", "title": "Flight", "body": None,
                    "day_date": None, "cost_estimate": None, "currency": None,
                    "meta": {"flight": "TP123456", "seat": "128ABC", "gate": "B42-NORTH"},
                }],
            }
            route.fulfill(json=data[endpoint], headers={"access-control-allow-origin": "*"})

        patterns = ("**/auth/v1/**", "**/rest/v1/**")
        for pattern in patterns:
            context.route(pattern, respond)
        page.goto(f"{base_url}#/groups/{group_id}")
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
        if width == 320:
            check_countdown_bounds(page, 0 if country == "JP" else 100)
        expect(page.locator(".ticket-fields dd").nth(1)).to_have_text("TP123456")
        expect(page.locator(".ticket-fields dd").nth(2)).to_have_text("128ABC")
        expect(page.locator(".ticket-fields dd").nth(3)).to_have_text("B42-NORTH")
        if screenshots and country == "JP" and width in (360, 768, 1280):
            page.locator(".boarding-pass").screenshot(path=screenshots / f"postcard-jp-{width}-{language}.png")
        if country == "NZ" and language == "en" and width == 320:
            check_long_country_name(page)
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
            page = browser.new_page(viewport={"width": width, "height": height}, locale="en-US")
            errors = []
            calls = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda request: calls.append(request.url) if request.resource_type in ("fetch", "xhr") else None)
            check_language(page, width, "zh", args)
            page.get_by_role("button", name=COPY["zh"]["toggle"]).click()
            check_language(page, width, "en", args)
            assert not errors, errors
            assert not calls, calls
            page.close()
            if args.check_country:
                for language in COPY:
                    check_country_picker(browser, width, height, language, args.base_url)
                    check_country_postcards(browser, width, height, language, args.base_url, args.screenshots)
        browser.close()


if __name__ == "__main__":
    main()
