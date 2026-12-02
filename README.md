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

## 浏览器检查

使用 Python 3 和 Playwright 检查中英界面在 320、360 和 1280 像素宽度下的语言切换、导航、键盘焦点、触控目标、标签显示和横向溢出。

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install playwright
python -m playwright install chromium
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

预览运行后，在另一个终端中激活同一个虚拟环境并运行 `python scripts/browser-check.py`。加上 `--screenshots <目录>` 可保存中英界面在 360 和 1280 像素宽度下的行程截图。可用 `CHROMIUM_PATH` 指定已安装的 Chromium 可执行文件。

## 标题字体

标题使用系统字体，按以下顺序回退：`"Songti SC", "Noto Serif CJK SC", SimSun, Georgia, serif`。
