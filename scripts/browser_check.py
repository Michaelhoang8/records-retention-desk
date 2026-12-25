"""Uses both pages like a person would, on a computer and on a phone.

  python -m http.server 8000 -d docs &
  python scripts/browser_check.py http://localhost:8000/
  FILM=docs/media/records.webp python scripts/browser_check.py http://localhost:8000/
"""

import io
import os
import sys

from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip("/") + "/"


def look(page, width):
    wrong = []
    page.on("pageerror", lambda e: wrong.append(str(e)))
    page.goto(base)
    page.wait_for_selector(".spine")
    assert page.locator(".spine").count() == 2599
    for tab in ("intake", "review", "holds", "plan", "checks", "log", "find"):
        page.click(f"#t-{tab}")
        assert page.is_visible(f"#p-{tab}")
        assert page.evaluate("document.documentElement.scrollWidth") <= width, tab
    page.fill("#q", "TFSATGT14K0022")
    page.click("#find-table tbody tr")
    assert page.is_visible("#drawer")
    page.click("#d-close")
    page.click("#t-review")
    page.fill("#reviewer", "A tester")
    page.locator("#review-table tbody input").first.check()
    page.click("#destroy")
    page.wait_for_selector("#cert[open]")
    page.goto(base + "boxes.html")
    page.locator("#month").fill("384")
    assert [x.inner_text() for x in page.locator(".room output b").all()] == ["6", "39"]
    page.locator("#hold").fill("10")
    assert "10 files can stop" in page.inner_text("#holdresult")
    page.fill("#own", "Rent, 2024-01-31, 6")
    assert "2030-01-31" in page.inner_text("#ownlist")
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert not wrong, wrong


def film(browser, path):
    from PIL import Image
    frames, page = [], browser.new_page(viewport={"width": 1180, "height": 800})

    def shoot(n, wait=60):
        for _ in range(n):
            frames.append(Image.open(io.BytesIO(page.screenshot(type="jpeg", quality=92))).convert("RGB").resize((920, 624)))
            page.wait_for_timeout(wait)
    page.goto(base)
    page.wait_for_selector(".spine")
    page.wait_for_timeout(500)
    shoot(8)
    page.evaluate("document.querySelector('.room').scrollIntoView()")
    shoot(3)
    for v in range(36, 110, 4):
        page.evaluate("v => { const d = document.getElementById('asof'); d.value = v; d.dispatchEvent(new Event('input')); }", v)
        shoot(1, 120)
    page.goto(base + "boxes.html")
    page.evaluate("document.getElementById('play').click(); document.getElementById('play').click(); document.getElementById('race').scrollIntoView()")
    page.wait_for_timeout(300)
    shoot(4)
    for v in range(324, 420, 4):
        page.evaluate("v => { const d = document.getElementById('month'); d.value = v; d.dispatchEvent(new Event('input')); }", v)
        shoot(1, 90)
    page.wait_for_timeout(400)
    shoot(1)
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=[140] * (len(frames) - 1) + [2000], loop=0, quality=58, method=5)
    print(path, os.path.getsize(path) // 1024, "KB", len(frames), "frames")


with sync_playwright() as p:
    browser = p.chromium.launch()
    for width, height in ((1280, 900), (390, 844)):
        look(browser.new_page(viewport={"width": width, "height": height}), width)
        print(f"{width} wide: fine")
    if os.environ.get("FILM"):
        film(browser, os.environ["FILM"])
    browser.close()
