# RedMuse Studio · 小红书对标博主 AI 创作工作台

一个本地运行的小红书对标学习与原创创作 Web 工作台：**输入喜欢的小红书博主主页或昵称 → 自动抓取代表作并拆解风格 DNA → 挖掘不撞题的超越式新选题 → 原创仿写并实时防抄袭查重 → 自动生成 3:4 实拍配图或干货卡片 → 手机端预览并一键导出/发布**。

---

## 界面预览

### 1. 创作总览
一目了然掌握对标博主库、风格 DNA 拆解状态、原创草稿及防抄袭平均原创度。

![创作总览](docs/screenshots/01-overview.png)

### 2. 对标博主库与风格 DNA 拆解
粘贴博主主页链接或昵称即可一键自动抓取高赞代表作（SSE 实时进度条），拆解人设视角、语气口癖、标题钩子公式、视觉色卡与「超越机会点」。

![对标博主库与风格 DNA](docs/screenshots/02-style-dna.png)

### 3. 超越式原创仿写与实时防抄袭查重
一键挖掘 5 个差异化新选题，注入自定义超越策略生成 3 个高点击候选标题、原创正文与逐页分镜，并基于中文 4-gram 实时计算防抄袭原创度。

![超越式原创仿写与防抄袭检测](docs/screenshots/03-writer-originality.png)

### 4. 配图工坊与小红书手机端预览
支持按博主赛道自动匹配「AI 实拍摄影风」或「1080×1440 高清干货卡片风」，右侧实时还原小红书手机端轮播与文案效果，支持一键批量导出 PNG 或本机 Chrome 创作者中心自动填表预览发布。

![配图工坊与发布中心](docs/screenshots/04-visual-studio.png)

### 5. 多模型配置与账号绑定中心
支持免 API Key 直接复用本机已登录的 Antigravity / Codex 订阅，也支持自由配置 Google Gemini / OpenAI（及兼容中转站）API Key，并可扫码绑定/切换自己的小红书发布账号。

![模型与发布配置](docs/screenshots/05-settings.png)

---

## 核心功能

1. **一键新增对标博主 & 实时进度抓取**
   * 只需粘贴小红书博主主页链接、分享口令或昵称，自动抓取博主昵称、小红书号、粉丝数、推算发帖频率及高赞代表作。
   * 复用本机 Chrome 持久化登录态（扫码一次即可本地保存，存于 `data/xhs-browser-profile/`，不会上传至仓库）。
   * 全流程通过 SSE 推送实时进度条与步骤日志。
2. **风格 DNA 拆解（学神不学形）**
   * 自动提炼对标博主的人设视角、语气口癖、标题钩子公式、段落结构节奏、视觉色卡与构图规则。
   * 专门输出「超越机会点」，指导如何做出信息密度更高、结构更清晰的原创内容。
3. **超越式原创仿写 & 防抄袭查重**
   * 一键挖掘 5 个避开原博主历史题目的高潜力新选题。
   * 生成 3 个高点击候选标题、完整原创正文、推荐标签及逐页 3:4 视觉分镜脚本。
   * 内置中文 4-gram 与最长连续公共片段查重引擎，实时给出原创度百分比与风险提示。
4. **配图工坊、手机预览与发布中心**
   * 支持 **AI 实拍生图**（按博主赛道自动匹配摄影风 / 干货卡片风）及 **1080×1440 高清 Canvas 轮播卡片渲染**（杂志封面 / 干货清单 / 双栏对比 / 深色金句）。
   * 还原小红书手机端图文预览，支持一键复制文案+标签、批量下载全部 PNG，以及本机 Chrome 创作者中心自动上传图文填表预览（也预留本地 `xiaohongshu-mcp` 通道）。
5. **多模型自由配置（支持免 Key 本地订阅 & 官方 API Key）**
   * **文本引擎**：支持 Antigravity 本地订阅 CLI（`agy`）、Codex 本地订阅 CLI（`codex`）、Google Gemini 官方 SDK（`@google/genai`）、OpenAI 及兼容中转接口。
   * **生图引擎**：支持 Antigravity 内置 Nano Banana、Google Gemini Nano Banana（2.1 / 3）、OpenAI Image（`gpt-image-1` / `dall-e-3`）。

## 快速开始

### 环境要求
* Node.js >= 20（推荐 Node 22+ / 24+）
* 本机已安装 Google Chrome（用于小红书登录态抓取与创作者中心预览填表）

### 安装与启动

```bash
# 1. 安装依赖
npm install

# 2. 编译并启动（生产模式，单端口 3847）
npm run build
npm start
```

或使用开发热更新模式（前端 `5173` + 后端 `3847`）：

```bash
npm run dev
```

启动后在浏览器访问 `http://127.0.0.1:3847` 即可使用。

## 隐私与安全说明

* 所有个人运行数据（API 密钥 `data/config.json`、小红书登录态 `data/xhs-browser-profile/`、博主样本 `data/creators.json`、草稿 `data/drafts.json` 及生成图片 `data/media/`）均仅保存在本地 `data/` 目录，并已在 `.gitignore` 中严格忽略，不会提交到 Git 仓库。
* 本项目仅供个人内容创作辅助、风格分析学习与工具研究，请遵守小红书平台社区规范与原创版权原则，切勿用于批量搬运、抄袭洗稿或恶意高频抓取。

## 技术栈

* **前端**：React 19 + TypeScript + Vite + HTML5 Canvas（1080×1440 卡片渲染）
* **后端**：Node.js + Express + TypeScript (`tsx`) + SSE 实时进度流
* **自动化与 AI**：`playwright-core`（驱动本机 Chrome）、`@google/genai`、OpenAI Compatible Fetch
