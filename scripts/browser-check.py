"""Check the entry routes and offline itinerary in headless Chromium."""

import argparse
import os
from pathlib import Path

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
    for control in page.locator("a:visible, button:visible, input:visible, select:visible").all():
        box = control.bounding_box()
        assert box and box["width"] >= 44 and box["height"] >= 44, (control, box)
        if control.evaluate("el => !el.closest('.day-picker')"):
            assert box["x"] >= 0 and box["x"] + box["width"] <= width, (control, box)
    for node in page.locator(".postcard-country, .ticket-dates, .ticket-duration, .photo-slots figure, .finished-nav button").all():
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
    if width == 320 and language == "en":
        check_long_country_name(page)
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
        page.screenshot(path=args.screenshots / f"itinerary-{width}-{language}.png", full_page=True)
    print(f"{language} {width}px: entry routes, demo filtering, navigation, focus, target sizes, and layout passed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:4173/")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    with sync_playwright() as runner:
        browser = runner.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for width, height in [(320, 720), (360, 800), (1280, 900)]:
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
        browser.close()


if __name__ == "__main__":
    main()
