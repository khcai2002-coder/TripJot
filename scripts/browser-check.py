"""Check the production preview in Chromium and optionally capture screenshots."""

import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

TAB_ROUTES = ("/plan", "/budget", "/pack", "/scraps", "/notes", "/timeline")
LANGUAGES = {
    "zh": {
        "lang": "zh-CN",
        "title": "旅伴",
        "toggle": "中 / EN · 英文界面",
        "nav": "旅行导航",
        "tabs": ("行程", "预算", "清单", "相册", "讨论", "时间线"),
        "home": "旅行提议",
        "profile": "我的资料",
        "not_found": "页面未找到",
        "back": "返回旅行提议",
        "view_sample": "查看行程示例",
        "sample_stop": "示例站点",
        "sample_label": "示例",
        "estimate": "预估",
    },
    "en": {
        "lang": "en",
        "title": "旅伴 | Travel Buddies",
        "toggle": "中 / EN · English interface",
        "nav": "Trip navigation",
        "tabs": ("Plan", "Budget", "Pack", "Scraps", "Notes", "Timeline"),
        "home": "Trip proposals",
        "profile": "My profile",
        "not_found": "Page not found",
        "back": "Back to trip proposals",
        "view_sample": "View sample itinerary",
        "sample_stop": "Sample stop",
        "sample_label": "Sample",
        "estimate": "Estimates only",
    },
}


def check_route(page, base_url, route, title, copy):
    page.goto(f"{base_url}#{route}")
    expect(page.get_by_role("heading", name=title, level=1)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === window.innerWidth"), route
    expect(page.locator("html")).to_have_attribute("lang", copy["lang"])
    if route in TAB_ROUTES:
        current = page.get_by_role("navigation", name=copy["nav"]).locator('[aria-current="page"]')
        expect(current).to_have_text(title)
        expect(current).to_have_css("background-color", "rgb(255, 226, 119)")
    if route == "/budget":
        expect(page.get_by_text(copy["estimate"], exact=True)).to_be_visible()


def check_keyboard_and_targets(page, base_url, copy):
    page.goto(base_url)
    page.reload()
    for role, label in [
        ("link", "旅伴"), ("button", copy["toggle"]),
        ("link", copy["profile"]), ("button", copy["view_sample"]),
    ]:
        page.keyboard.press("Tab")
        expect(page.get_by_role(role, name=label)).to_be_focused()

    nav = page.get_by_role("navigation", name=copy["nav"])
    previous = None
    for title in copy["tabs"]:
        tab = nav.get_by_role("link", name=title, exact=True)
        page.keyboard.press("Tab")
        expect(tab).to_be_focused()
        expect(tab).to_have_css("outline-style", "solid")
        box = tab.bounding_box()
        assert box and box["width"] >= 44 and box["height"] >= 44, (title, box)
        assert tab.evaluate("""element => {
            const range = document.createRange();
            range.selectNodeContents(element.querySelector('span'));
            const label = range.getBoundingClientRect();
            const bounds = element.getBoundingClientRect();
            return label.left >= bounds.left && label.right <= bounds.right
                && label.top >= bounds.top && label.bottom <= bounds.bottom;
        }"""), title
        if previous:
            gap = box["x"] - (previous["x"] + previous["width"])
            assert gap >= 4 and box["y"] == previous["y"], (title, gap)
        previous = box

    page.keyboard.press("Enter")
    expect(page.get_by_role("heading", name=copy["tabs"][-1], level=1)).to_be_visible()


def check_language(page, width, height, args, language):
    copy = LANGUAGES[language]
    expect(page).to_have_title(copy["title"])
    toggle = page.get_by_role("button", name=copy["toggle"], pressed=language == "en")
    box = toggle.bounding_box()
    assert box and box["width"] >= 44 and box["height"] >= 44, box

    routes = {"/": copy["home"], **dict(zip(TAB_ROUTES, copy["tabs"])), "/profile": copy["profile"]}
    for route, title in routes.items():
        check_route(page, args.base_url, route, title, copy)
    check_route(page, args.base_url, "/unknown-route", copy["not_found"], copy)
    page.get_by_role("link", name=copy["back"]).click()
    expect(page.get_by_role("heading", name=copy["home"], level=1)).to_be_visible()
    check_keyboard_and_targets(page, args.base_url, copy)

    page.goto(args.base_url)
    page.get_by_role("button", name=copy["view_sample"]).click()
    page.reload()
    sample = page.get_by_role("article", name=copy["sample_stop"])
    expect(sample.get_by_text(copy["sample_label"], exact=True)).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", copy["lang"])
    page.evaluate("document.fonts.ready")
    if language == "zh":
        assert page.evaluate(
            "[...document.fonts].some(font => "
            "font.family.includes('Ma Shan Zheng') && font.status === 'loaded')"
        )
    if args.screenshots and width in (360, 1280):
        page.screenshot(path=args.screenshots / f"plan-{width}-{language}.png", full_page=True)
    print(f"{language} {width}×{height}: 8 routes, unknown-route recovery, keyboard navigation, "
          "44×44 px targets, tab label fit and spacing, and no horizontal overflow passed.")


def check_viewport(browser, width, height, args):
    page = browser.new_page(viewport={"width": width, "height": height}, locale="en-US")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    page.goto(args.base_url)
    expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
    check_language(page, width, height, args, "zh")
    page.get_by_role("button", name=LANGUAGES["zh"]["toggle"], pressed=False).click()
    expect(page.get_by_role("heading", name="Plan", level=1)).to_be_visible()
    check_language(page, width, height, args, "en")

    page.get_by_role("button", name=LANGUAGES["en"]["toggle"], pressed=True).click()
    page.reload()
    expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
    expect(page.get_by_role("heading", name="行程", level=1)).to_be_visible()
    assert not errors, errors
    page.context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:4173/")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    with sync_playwright() as runner:
        browser = runner.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for width, height in [(320, 720), (360, 800), (1280, 900)]:
            check_viewport(browser, width, height, args)
        browser.close()


if __name__ == "__main__":
    main()
