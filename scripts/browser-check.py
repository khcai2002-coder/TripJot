"""Check the production preview in Chromium and optionally capture screenshots."""

import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

TABS = {
    "/plan": "行程",
    "/budget": "预算",
    "/pack": "清单",
    "/scraps": "相册",
    "/notes": "讨论",
    "/timeline": "时间线",
}
ROUTES = {"/": "旅行提议", **TABS, "/profile": "我的资料"}


def check_route(page, base_url, route, title):
    page.goto(f"{base_url}#{route}")
    expect(page.get_by_role("heading", name=title, level=1)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === window.innerWidth"), route
    assert page.locator("html").get_attribute("lang") == "zh-CN"
    if route in TABS:
        current = page.get_by_role("navigation", name="旅行导航").locator('[aria-current="page"]')
        expect(current).to_have_text(title)
        expect(current).to_have_css("background-color", "rgb(255, 226, 119)")


def check_keyboard_and_targets(page, base_url):
    page.goto(base_url)
    page.reload()
    for role, label in [
        ("link", "旅伴"), ("link", "我的资料"), ("button", "查看行程示例")
    ]:
        page.keyboard.press("Tab")
        expect(page.get_by_role(role, name=label)).to_be_focused()

    nav = page.get_by_role("navigation", name="旅行导航")
    previous = None
    for title in TABS.values():
        tab = nav.get_by_role("link", name=title, exact=True)
        page.keyboard.press("Tab")
        expect(tab).to_be_focused()
        expect(tab).to_have_css("outline-style", "solid")
        box = tab.bounding_box()
        assert box and box["width"] >= 44 and box["height"] >= 44, (title, box)
        assert tab.evaluate("element => element.scrollWidth <= element.clientWidth"), title
        if previous:
            gap = box["x"] - (previous["x"] + previous["width"])
            assert gap >= 4 and box["y"] == previous["y"], (title, gap)
        previous = box

    page.keyboard.press("Enter")
    expect(page.get_by_role("heading", name="时间线", level=1)).to_be_visible()


def check_viewport(browser, width, height, args):
    page = browser.new_page(viewport={"width": width, "height": height})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    for route, title in ROUTES.items():
        check_route(page, args.base_url, route, title)
    check_route(page, args.base_url, "/unknown-route", "页面未找到")
    page.get_by_role("link", name="返回旅行提议").click()
    expect(page.get_by_role("heading", name="旅行提议", level=1)).to_be_visible()
    check_keyboard_and_targets(page, args.base_url)

    page.goto(args.base_url)
    page.get_by_role("button", name="查看行程示例").click()
    page.reload()
    expect(page.get_by_role("article", name="示例站点")).to_be_visible()
    page.evaluate("document.fonts.ready")
    assert page.evaluate(
        "[...document.fonts].some(font => "
        "font.family.includes('Ma Shan Zheng') && font.status === 'loaded')"
    )
    if args.screenshots and width in (360, 1280):
        page.screenshot(path=args.screenshots / f"plan-{width}.png", full_page=True)
    assert not errors, errors
    print(f"{width}×{height}: 8 routes, unknown-route recovery, keyboard navigation, "
          "44×44 px targets with ≥4 px gaps, and no horizontal overflow passed.")
    page.close()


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
