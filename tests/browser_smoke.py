"""Exercise the forecast archive at a project subpath in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "example-tool")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/")
                page.select_option("#provider", "noaa-gfs")
                page.wait_for_function("document.querySelector('#example').textContent.includes('airport measured')")
                page.locator("#example-link").click()
                page.wait_for_function("document.querySelector('#history-result').textContent.includes('airport measured')")
                page.wait_for_function("document.activeElement.id === 'valid-hour'")
                page.wait_for_selector("#rows tr")
                assert 38 <= page.locator("#rows tr").count() <= 40
                page.wait_for_selector("#hour-rows tr")
                page.locator("#valid-hour").select_option(index=1)
                page.wait_for_selector("#hour-rows tr")
                assert page.locator("#hour-rows a").first.get_attribute("href").startswith("./data/receipts/")
                assert page.locator("#station option").count() == 13
                for station, climate_id in [("toronto", "6158731"), ("iqaluit", "2402596")]:
                    page.select_option("#station", station)
                    page.wait_for_function("id => document.querySelector('#station-note').textContent.includes(id)", arg=climate_id)
                    page.wait_for_selector("#rows tr")
                    assert page.locator("#history-start").is_visible()
                    assert "2026" in page.locator("#history-start").inner_text()
                    assert "noaa-gfs" in page.locator("#download").get_attribute("href")
                page.select_option("#station", "halifax")
                page.wait_for_function("document.querySelector('#station-note').textContent.includes('8202251')")
                page.select_option("#day", "5")
                assert page.locator("#matched").inner_text().isdigit()
                page.select_option("#period", "Morning")
                page.select_option("#provider", "openweather")
                page.wait_for_function("document.querySelector('#receipt-info').textContent.includes('OpenWeather') || document.querySelector('#receipt-info').textContent.includes('no saved receipt')")
                assert page.locator("#ow-credit .ow").is_visible()
                assert "openweather-logo.png" in page.locator("#ow-credit .ow").evaluate(
                    "link => getComputedStyle(link, '::before').backgroundImage")
                page.select_option("#provider", "noaa-gfs")
                page.wait_for_selector("#rows tr")
                page.wait_for_selector("#ow-credit", state="hidden")
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                page.set_viewport_size({"width":320,"height":800})
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/airports/halifax/")
                page.locator('a[href*="noaa-gfs"]').first.click()
                page.wait_for_selector('#graph g')
                assert page.locator('#station').input_value() == 'halifax'
                assert 'CYHZ' in page.locator('#flight-link').get_attribute('href')
                page.select_option('#group','lead')
                assert page.locator('#day').input_value() == ''
                page.select_option('#month','2026-11')
                assert page.locator('#graph g').count() == 5
                assert '0.82' in page.locator('#chart-rows').text_content()
                page.select_option('#metric','bias')
                page.goto(page.locator('#share-chart').get_attribute('href'))
                page.wait_for_selector('#graph g')
                assert page.locator('#metric').input_value() == 'bias'
                assert page.locator('#month').input_value() == '2026-11'
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.locator('#accuracy').screenshot(path=str(screenshots/'errors.png'))
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/?station=halifax&provider=noaa-gfs&capture=2026-12-06T07%3A26%3A49Z&lead=1&limit=0&rule=below&cell=miss#threshold")
                page.wait_for_selector('#paired-hours button')
                assert page.locator('#outcomes b').all_text_contents() == ['5','1','0','2']
                for fragment in ['0.6 °C','-0.4 °C','2026-12-06 12:00 UTC']:
                    assert fragment in page.locator('#paired-hours').inner_text()
                assert 'CYHZ' in page.locator('#threshold-flight').get_attribute('href')
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.locator('#threshold').screenshot(path=str(screenshots/'threshold.png'))
                page.locator('#paired-hours button').click()
                assert page.locator('#valid-hour').input_value() == '2026-12-06T12:00:00Z'
                page.click('[data-result=hit]')
                assert page.locator('#paired-hours button').count() == 5
                page.select_option('#threshold-rule','above')
                page.fill('#limit','2.5')
                page.select_option('#threshold-day','2')
                page.goto(page.locator('#share-threshold').get_attribute('href'))
                page.wait_for_selector('#outcomes b')
                assert page.locator('#threshold-day').input_value() == '2'
                assert page.locator('#threshold-rule').input_value() == 'above'
                assert page.locator('#limit').input_value() == '2.5'
                day_url = (f"http://127.0.0.1:{server.server_port}/example-tool/"
                           "?station=halifax&climate=8202251&provider=noaa-gfs&on=2026-12-06#hour-panel")
                page.goto(day_url)
                page.wait_for_selector("#day-explanation",timeout=4000)
                assert page.locator('#valid-hour').input_value() == '2026-12-06T15:00:00Z'
                assert "a=8202251&from=2026-12-06&through=2026-12-06" in page.locator("#archive-day").get_attribute("href")
                page.goto(day_url.replace("8202251", "8202252"))
                page.wait_for_selector("#day-missing",timeout=4000)
                assert page.locator("#day-explanation").is_hidden()
                assert not errors, errors
                browser.close()
            print("Browser checks passed: project subpath, source, station, filters, receipts and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
