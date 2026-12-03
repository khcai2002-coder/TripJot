"""Browser validation for Canvas photo compression; run beside a local Vite dev server."""

from __future__ import annotations

import argparse
import json
import os

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:4177")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"))
        page = browser.new_page(viewport={"width": 360, "height": 800}, is_mobile=True, has_touch=True)
        fixture = args.base_url.rstrip("/") + "/__photo_qa__"
        page.route(fixture, lambda route: route.fulfill(body="<!doctype html><title>Photo compression fixture</title>",
                                                        content_type="text/html"))
        page.goto(fixture)
        results = page.evaluate("""async () => {
          const { compressPhoto } = await import('/src/trips/photos/compressPhoto.ts');
          const makeBlob = (canvas, type = 'image/jpeg') => new Promise(resolve => canvas.toBlob(resolve, type, 0.95));
          function canvasOf(width, height) {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            return canvas;
          }
          function verify(ok, label) {
            if (!ok) throw new Error(label);
          }
          function randomPixels(canvas) {
            const ctx = canvas.getContext('2d');
            const image = ctx.createImageData(canvas.width, canvas.height);
            let random = 157394;
            for (let i = 0; i < image.data.length; i += 4) {
              random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
              image.data[i] = random & 255;
              image.data[i + 1] = (random >>> 8) & 255;
              image.data[i + 2] = (random >>> 16) & 255;
              image.data[i + 3] = 255;
            }
            ctx.putImageData(image, 0, 0);
          }
          async function verifyOutput(name, raw, result) {
            verify(result.blob !== raw && result.blob.type === 'image/jpeg' && result.extension === 'jpg', name + ' output type');
            verify(result.blob.size > 0 && result.blob.size <= 200 * 1024, name + ' output bytes');
            verify(Math.max(result.width, result.height) <= 1600, name + ' output dimensions');
            const bytes = new Uint8Array(await result.blob.arrayBuffer());
            const exifPrefix = [69, 120, 105, 102, 0, 0];
            verify(!bytes.some((_, at) => exifPrefix.every((value, i) => bytes[at + i] === value)), name + ' strips EXIF');
            return { name, inputBytes: raw.size, outputBytes: result.blob.size, width: result.width, height: result.height };
          }

          const data = [];
          for (const [width, height, mime] of [[960, 540, 'image/png'], [2400, 1800, 'image/jpeg'], [560, 410, 'image/webp']]) {
            const canvas = canvasOf(width, height);
            randomPixels(canvas);
            const raw = new File([await makeBlob(canvas, mime)], 'fixture', { type: mime });
            const compressed = await compressPhoto(raw);
            verify(compressed.blob.size < raw.size, mime + ' noisy fixture compressed');
            data.push({ source: [width, height], ...await verifyOutput(mime, raw, compressed) });
          }

          const source = canvasOf(920, 520);
          const context = source.getContext('2d');
          const colors = [[240, 30, 30], [38, 225, 51], [29, 54, 233], [238, 213, 27]];
          colors.forEach((color, n) => {
            context.fillStyle = 'rgb(' + color.join(',') + ')';
            context.fillRect(n % 2 * 460, Math.floor(n / 2) * 260, 460, 260);
          });
          const original = new Uint8Array(await (await makeBlob(source)).arrayBuffer());
          const exif6 = new Uint8Array([
            255, 225, 0, 34, 69, 120, 105, 102, 0, 0,
            73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
          ]);
          const tagged = new File([original.subarray(0, 2), exif6, original.subarray(2)],
                                  'orientation-6.jpg', { type: 'image/jpeg' });
          const create = window.createImageBitmap;
          for (const domFallback of [false, true]) {
            let result;
            try {
              if (domFallback) window.createImageBitmap = undefined;
              result = await compressPhoto(tagged);
            } finally {
              window.createImageBitmap = create;
            }
            verify(result.width === 520 && result.height === 920, 'EXIF 6 rotated dimensions');
            const converted = await create(result.blob);
            const rotated = canvasOf(converted.width, converted.height);
            const ctx = rotated.getContext('2d');
            ctx.drawImage(converted, 0, 0);
            const corners = [[100, 100], [420, 100], [100, 820], [420, 820]];
            corners.forEach(([x, y], i) => {
              const pixel = ctx.getImageData(x, y, 1, 1).data;
              verify(colors[[2, 0, 3, 1][i]].every((value, j) => Math.abs(value - pixel[j]) <= 25),
                     'EXIF 6 rotated pixel ordering, corner ' + i);
            });
            converted.close();
            const label = domFallback ? 'JPEG EXIF 6 / HTMLImageElement fallback' : 'JPEG EXIF 6 / ImageBitmap';
            data.push({ source: [920, 520], ...await verifyOutput(label, tagged, result) });
          }
          return data;
        }""")
        print(json.dumps({"chromium": browser.version, "fixtures": results}, indent=2))
        browser.close()


if __name__ == "__main__":
    main()
