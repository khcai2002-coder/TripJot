# 旅伴

与朋友一起规划旅行的中英双语站点，首次访问默认使用简体中文，语言选择保存在本地浏览器中。首页直接创建旅行小组。通过邀请链接加入后，成员可以提议和投票，小组创建者可以确认行程。打开 `#/demo` 可离线体验葡萄牙七日行程。

## 本地开发

使用 Node.js 22.22.2+（22.x）、24.15.0+（24.x）或 26+，以及 npm。

```sh
npm ci
npm run dev
npm run build
npm test
```

`npm run preview` 可在本地查看 `dist/` 的构建结果。站点采用哈希路由，静态服务器只需提供构建文件。

## 国家明信片

行程卡片从 `src/assets/countries/<code>.webp` 加载国家插画，文件名使用小写 ISO 3166-1 alpha-2 代码（如 `jp.webp`）。插画左上角已绘有中文和英文国名，使用插画时会隐藏卡片上的国名叠层。缺少插画的国家继续使用默认 SVG 明信片，并按当前界面语言叠加国名。

要添加国家插画，只需将带有中英文国名的 600 × 800 WebP 保存为 `src/assets/countries/<code>.webp`，无需修改代码。

## 浏览器检查

使用 Python 3 和 Playwright 检查中英界面在 320、360、768 和 1280 像素宽度下的语言切换、导航、键盘焦点、触控目标、标签显示和横向溢出。

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install playwright
python -m playwright install chromium
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

预览运行后，在另一个终端中激活同一个虚拟环境并运行 `python scripts/browser-check.py`。加上 `--screenshots <目录>` 可保存中英界面在 360、768 和 1280 像素宽度下的行程截图。可用 `CHROMIUM_PATH` 指定已安装的 Chromium 可执行文件。

使用配置了 Supabase 的构建时，可加上 `--check-country` 来检查国家选择器与日本、新西兰的明信片。浏览器检查会拦截这些测试的 Supabase 请求。

### 手帐视觉规范 / Scrapbook visual system

- 主内容区居中，最大宽度 820px，底部留出 140px。底纸为 `#FAF6EC`，配浅灰色 24px 方格。/ The centered shell caps at 820px with 140px of bottom clearance on warm 24px grid paper.
- 标准贴纸表面采用 `#2B2623` 的 2px 边线、14–18px 圆角和同色 3px 硬阴影。高亮色为 `#FDE068`，进度和旅行天数使用纸绿色。/ Sticker surfaces use a 2px ink outline, 14–18px corners and a 3px hard shadow. Yellow marks highlights and selections, and green marks progress and duration.
- Fredoka 500 与 Patrick Hand 400 的拉丁子集随应用构建，采用 SIL Open Font License。中文使用系统字体回退（幼圆、微软雅黑、Noto Sans CJK SC 等），无需运行时字体 CDN。/ The app bundles the OFL Latin subsets of Fredoka 500 and Patrick Hand 400. Chinese uses installed system fonts.
- 紧凑登机牌的票根保持 3:4 比例，宽度随票身高度变化，完整显示国家插画，无条形码。<768px 时倒计时在上，日期标签可横向滚动。/ The compact boarding pass uses a height-driven 3:4 stub that shows the full country artwork, with an SVG fallback. Below 768px the horizontal countdown sits above the scrollable tabs. The title and selected day use `#FDE047`.
- 拍立得相框、六张便签及角落贴纸保留原组件，只继承页面纸底、宽度和字体。/ The Polaroid frames, six note cards and corner stickers retain their component markup and styles and inherit the page backdrop, width and typography.

### Maps and place search (Phase 4b)

- Rendering: [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) (BSD-3-Clause) is dynamically loaded when a route map comes into view. [OpenFreeMap](https://openfreemap.org/) public Liberty vector tiles and [usage/attribution](https://openfreemap.org/quick_start/) require no account or API key; no tiles are prefetched or downloaded in bulk. OSM and OpenMapTiles attribution appears alongside the map.
- Offline fallback: [Natural Earth public-domain boundaries](https://www.naturalearthdata.com/about/terms-of-use/) are bundled locally. This is a planner’s point-to-point route, not a turn-by-turn or traffic service.
- Place search: [Photon's public-demo policy](https://github.com/komoot/photon#demo-server) permits reasonable use without a numerical quota or availability guarantee; [maintainer guidance](https://github.com/komoot/photon/discussions/822) advises against batches. The member must type 3+ characters in the place field; suggestions debounce for 800 ms, apply at least 1.1 s between sends, keep one in-flight request per app tab, cache only the parsed suggestions briefly in memory, ignore stale results and honor throttling without automatic retries. Browser requests use the ordinary User-Agent and origin referrer when browser settings permit. Demo place names never leave the browser. The form can also accept a pin or exact coordinates without the provider. Public [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) is not used because its public instance forbids client autocomplete.
- Older places without coordinates still appear in the itinerary list. New pins appear for adopted, dated place proposals after migration 0004; no raw geocoder result is persisted.

### Trip memory video

Open a completed trip through the timeline, then choose **Make a memory video**. The editor reads only the wall and published arrangement photos in that group's trip dates, reusing short-lived signed Storage URLs. The editor can reorder up to 12 photos. Exports are silent H.264 MP4 files, typically 15–30 seconds, in 1080p by default or optional 4K. Choose portrait (9:16) or landscape (16:9); portrait is the default. There is no automatic downgrade; unsupported 4K shows a prompt to choose 1080p. No AI, external upload, service key, server-side encoding or SQL change is required. The file stays in the browser until downloaded.

The export module lazy-loads [Mediabunny](https://github.com/Vanilagy/mediabunny) for MP4 packaging and WebCodecs integration. The unmodified dependency is MPL-2.0; its [license](public/licenses/mediabunny-MPL-2.0.txt) is included. If the browser cannot encode the needed format, the app explains this instead of exporting a different format as MP4. The closed Portugal demo can export using the bundled artwork without a backend.

`python scripts/browser-check-memory-video.py http://127.0.0.1:8810 --output /tmp/preview.mp4` checks both languages, phone and desktop layout, the keyboard close path, and the exported movie with FFmpeg/ffprobe. Use a Chromium browser with H.264 encoding available.
