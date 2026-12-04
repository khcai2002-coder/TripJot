"""Verify the private history demo and export a real MP4 to a temporary test directory."""
import argparse
import json
import pathlib
import subprocess
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("url")
parser.add_argument("--chromium-path")
parser.add_argument("--output", type=pathlib.Path, required=True)
args = parser.parse_args()
base = args.url.rstrip('/') + '/'
assert urlsplit(base).hostname in ('localhost', '127.0.0.1', '::1')

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chromium_path, args=['--no-sandbox', '--disable-dev-shm-usage'])
    for width in (320, 345, 360, 768, 1280):
        for en in (False, True):
            page = browser.new_page(viewport={'width': width, 'height': 820})
            # No map tiles, database requests, third-party APIs or analytics during memory generation.
            requests = []
            page.on('request', lambda req: requests.append(req.url))
            local = lambda url: url.startswith((base, 'blob:' + base, 'data:'))
            page.route('**/*', lambda route: route.continue_() if local(route.request.url) else route.abort())
            page.goto(base + '#/demo/past/portugal')
            if en:
                page.locator('.language-toggle').click()
            action = page.get_by_role('button', name='Make a memory video' if en else '制作回忆视频')
            action.click()
            dialog = page.get_by_role('dialog')
            expect(dialog).to_be_visible()
            grid = dialog.locator('.memory-grid')
            select = grid.get_by_role('button')
            generate = dialog.get_by_role('button', name='Make video' if en else '生成视频', exact=True)
            expect(generate).to_be_disabled()
            select.nth(0).click()
            select.nth(1).click()
            first = select.nth(0).get_attribute('aria-label')
            second = select.nth(1).get_attribute('aria-label')
            order = dialog.locator('.memory-order').get_by_role('listitem')
            expect(order.nth(0)).to_contain_text(first)
            dialog.get_by_role('button', name=('Move photo up · ' if en else '上移照片 · ') + second).click()
            expect(order.nth(0)).to_contain_text(second)
            expect(select.nth(1)).to_have_attribute('aria-pressed','true')
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            assert dialog.evaluate('d=>d.scrollWidth <= d.clientWidth + 1')
            assert dialog.get_by_role('button').evaluate_all('ns=>ns.every(n=>n.getBoundingClientRect().height>=44)')

            quality = dialog.get_by_role('combobox', name='Export quality' if en else '导出画质')
            orientation = dialog.get_by_role('combobox', name='Video orientation' if en else '视频方向')
            expect(quality).to_have_value('1080p')
            expect(orientation).to_have_value('portrait')
            assert all(control.evaluate('n=>n.getBoundingClientRect().height>=44') for control in (quality, orientation))
            if width == 360 and not en:
                for preset, direction, dimensions in (
                    ('1080p', 'portrait', (1080, 1920)),
                    ('1080p', 'landscape', (1920, 1080)),
                    ('4k', 'portrait', (2160, 3840)),
                    ('4k', 'landscape', (3840, 2160)),
                ):
                    quality.select_option(preset)
                    orientation.select_option(direction)
                    generate.click()
                    download = dialog.get_by_role('link', name='下载 MP4')
                    expect(download).to_be_visible(timeout=150000)
                    expect(dialog.locator('video')).to_be_visible()
                    page.wait_for_function('w => document.querySelector(".memory-result video")?.videoWidth === w', arg=dimensions[0])
                    with page.expect_download() as event:
                        download.click()
                    filename = args.output.with_stem(f'{args.output.stem}-{preset}-{direction}')
                    event.value.save_as(filename)
                    metadata = json.loads(subprocess.check_output([
                        'ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(filename)
                    ]))
                    video = metadata['streams'][0]
                    assert (video['codec_name'], video['width'], video['height'], video['avg_frame_rate']) == ('h264', *dimensions, '24/1')
                    assert 15 <= float(metadata['format']['duration']) <= 30
                    subprocess.run(['ffmpeg','-v','error','-threads','2','-i',str(filename),'-f','null','-'],check=True)
                    print('MP4 verified:', preset, direction, dimensions, metadata['format']['duration'], filename.stat().st_size, flush=True)
            page.keyboard.press('Escape')
            expect(dialog).to_have_count(0)
            expect(action).to_be_focused()
            assert all(local(url) for url in requests), requests
            print(f'passed {width} '+('en' if en else 'zh'),flush=True)
            page.close()
