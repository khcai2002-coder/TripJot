# 旅伴 · TripMate

一款手帐风格的多人旅行协作网站——和朋友一起选目的地、投票定行程、排每日路线、记待办与预算、存旅行照片，并在旅途结束后把回忆直接合成 MP4 视频。

A scrapbook-style collaborative group travel planner for friends to propose destinations, vote on plans, organize day-by-day itineraries and maps, track checklists and estimated budgets, save photos to Google Drive, and export in-browser MP4 memory videos.

- **多语言支持 / 6 Languages**：简体中文、繁體中文、English、日本語、한국어、Bahasa Melayu（顶部一键切换并自动记住偏好）
- **无需登录即可试玩 / Instant Offline Demo**：打开网站并在网址后加上 `#/demo`，即可离线体验完整的葡萄牙七日示例行程

---

## 核心功能 / What You Can Do

- **创建小组与邀请同行 / Group Planning & Invites**  
  支持**游客一键进入**、**邮箱 + 密码**（QQ / 163 / Outlook / iCloud 等）或 **Google 账号**登录，一键复制邀请链接发给朋友加入。
- **提议与投票 / Proposals & Voting**  
  成员可以提交目的地、日期、预算与备注，进行投票并由创建者锁定正式行程。
- **手帐登机牌与倒计时 / Boarding Pass & Countdown**  
  自动生成带国家明信片插画的登机牌、出发/返程倒计时进度条，以及按天筛选的每日日程。
- **手绘风格路线图与详细地图 / Illustrated & Interactive Route Maps**  
  支持手绘概览图与基于 OpenFreeMap / MapLibre GL 的交互式详细地图切换，并内置 Natural Earth 离线国界回退与 Photon 地点搜索。
- **讨论笔记本 / Discussion Notebook**  
  直接添加行程安排或发起 24 小时限时投票，支持粘贴小红书、Instagram 等分享链接，并附带评论与安排配图。
- **旅行待办与预算清单 / Shared Checklist & Estimated Budget**  
  支持多人各自勾选待办项、设置站内提醒，以及多币种行程费用估算与自动汇总。
- **旅行相册（Google Drive） / Trip Photo Gallery**  
  照片按行程日期整理，保存在用户自己的 Google Drive（`TripMate Photos` 文件夹）中，仅本组成员可见。
- **回忆视频制作 / In-Browser Memory Video**  
  从历史旅行中挑选最多 12 张照片并排序，直接在浏览器本机合成无声 H.264 MP4 手帐视频（支持 1080p / 4K、竖屏 9:16 / 横屏 16:9），不上传到任何第三方服务器。

---

## 界面预览 / Preview

<p>
  <img src=".github/tm-01/plan-1280.png" alt="TripMate desktop itinerary preview" width="720" />
</p>

---

## 技术栈 / Tech Stack

- **Frontend**：React 19 · TypeScript · Vite 8 · React Router
- **Backend & Auth**：Firebase Authentication（Anonymous Guest · Email/Password · Google Sign-In）· Cloud Firestore
- **Photo Storage**：Google Drive API（`https://www.googleapis.com/auth/drive.file`，仅访问应用自身创建的文件）
- **Maps & Geocoding**：MapLibre GL JS · OpenFreeMap · Photon · Natural Earth
- **Local Video Export**：Mediabunny（WebCodecs H.264 MP4）

---

## 本地开发 / Local Development

需要 Node.js 22+ 与 npm：

```sh
npm install
npm run dev
npm run build
npm test
```

- `npm run dev`：在 `http://localhost:3000` 启动本地开发服务器
- `npm run build`：构建生产版本至 `dist/`
- `npm test`：运行单元测试套件

### 国家明信片插画 / Country Postcards

行程登机牌会自动从 `src/assets/countries/<code>.webp` 加载对应国家的插画（使用小写 ISO 3166-1 alpha-2 代码，如 `jp.webp`、`pt.webp`）。新增 600 × 800 WebP 插画即可生效，未提供插画的国家会使用默认 SVG 明信片并按当前界面语言显示国名。

---

## 开源许可与致谢 / Credits & Licenses

- 字体：Fredoka、Patrick Hand（SIL Open Font License，见 `public/licenses/`）
- 地图数据与瓦片：[OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://www.openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Natural Earth](https://www.naturalearthdata.com/) · [Photon](https://github.com/komoot/photon)
- 视频导出：[Mediabunny](https://github.com/Vanilagy/mediabunny)（MPL-2.0，见 `public/licenses/mediabunny-MPL-2.0.txt`）
