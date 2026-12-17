---
name: handdrawn-story-production
description: 以既有 renderer 為目標，將中文故事分句成 story beats、建立 storyboard contract、準備單張彩色 master 與 FFmpeg 派生黑白層，實作文字→黑白→彩色 reveal 與靜音畫面軌。當使用者要求中文故事手繪動畫、storyboard contract、ImageGen/Image2 接線、現有 Remotion renderer 整合或後製音訊流程時使用；不複製 upstream src、不安裝依賴。
---

# 手繪故事製作

## 目的

把中文故事整理成可交給現有 renderer 的 beats、彩色 master、對齊黑白層與 storyboard JSON。這是 production profile 與 adapter contract，不是 upstream renderer 的複製品。

上游基準是 [gnipbao/story-to-handdrawn-video](https://github.com/gnipbao/story-to-handdrawn-video)：其根目錄是 Remotion renderer，`skill-package/` 是 Agent Skill；本 skill 只引用其契約與行為，不複製 `src/`。MIT 程式碼、OFL 字型與 repo-adapted style recipe 的邊界見[授權說明](https://github.com/gnipbao/story-to-handdrawn-video/blob/main/LICENSE)、[Ma Shan Zheng OFL](https://github.com/gnipbao/story-to-handdrawn-video/blob/main/public/fonts/OFL-MaShanZheng.txt)與[風格授權](https://github.com/gnipbao/story-to-handdrawn-video/blob/main/references/handdrawn-styles-LICENSE.txt)。

## 執行流程

### 1. 解析故事

保留使用者原文；依 `。！？!?；;` 分句，長句在逗號、頓號或自然敘事轉折處拆成 beat。每個 beat 是一幕、一個視覺動作與一張彩色 master；字幕最多 3 行、每幕文字不超過 45 個字元。完成條件：每幕都有穩定的 `id`、`narration`、`text`、`visual` 與正數 `duration_sec`。

### 2. 建立 storyboard contract

讀取 [references/storyboard-contract.md](references/storyboard-contract.md)，只產生其最小欄位與不變量。預設為 `3:4`、`1080×1440`、`30fps`、`mode: speed`、`derive_bw: local`、`enable_detail: false`、靜音後製。完成條件：JSON 能被現有 renderer 的 storyboard adapter 直接讀取，不引入新的 renderer schema。

### 3. 生成單張彩色 master

以 `colored-pencil-diary`／彩鉛日記漫畫作為預設視覺鎖定；固定角色 reference、角色比例、畫面留白與安全邊界。ImageGen 是可替換的圖片供應器：可用 ImageGen、上游 Image2 或其他已授權 provider，但每幕只交付一張彩色 master；不要為黑白層再次生圖。完成條件：每個 scene 有一張完整、未裁切、可派生黑白層的 color asset。

### 4. 派生黑白層

對同一張 color master 使用 FFmpeg 本地派生灰階層，保持尺寸與幾何完全對齊。可沿用上游的最小濾鏡語意：`format=gray`、適度 `eq` 對比/亮度、`unsharp`；不要讓 ImageGen 或 H3 重新猜線稿。完成條件：`bw` 與 `color` 同尺寸、同場景、同 asset set。

### 5. 接現有 renderer

使用目前專案已存在的 renderer root 與其 public asset root；不要 clone、安裝、複製或重建 upstream `src/`。已知的上游 Remotion 邊界是：`src/Root.tsx` 註冊 composition，`src/StoryVideo.tsx` 組合 scene，`src/Scene.tsx` 選 layer，`src/TextWipe.tsx` 與 `src/LayerWipe.tsx` 做左至右 clip reveal。新程式只應做 adapter 或餵入 contract；若找不到既有 renderer 路徑，先回報缺少路徑，不自行 scaffold。

direct-cut 的 layer 順序固定為 `text → bw_full → color`；`text_image` 為 `null` 時由 renderer 用字型畫字幕，只有明確選擇 Image2 手寫字幕時才填 plate 路徑。完成條件：renderer 能產生無音訊 H.264 畫面軌，且不把文字交給 H3 生成。

### 6. 音訊後製

保持 `audio.voiceover: post`、`audio.bgm: optional_bed_only`、`audio.bgm_follows_text: false`。旁白、BGM、音效、字幕最終合成留給 CapCut 或其他後製工具；H3 若使用，只處理無文字彩色插畫的逐幕微動態，不能取代 deterministic reveal。完成條件：交付靜音畫面軌與每幕 asset/時長資訊。

## Renderer adapter 與授權邊界

- 只把本 skill 的 JSON contract、既有 renderer 的入口與實際 asset paths 接起來；不要將 [gnipbao/story-to-handdrawn-video](https://github.com/gnipbao/story-to-handdrawn-video) 的 `src/`、完整 scripts 或 package tree 複製進來。
- 若直接移植 upstream 程式碼，MIT 允許修改與再散布，但必須保留其 copyright/permission notice；這不會覆蓋字型、圖片、音樂或其他第三方依賴的授權。
- `public/fonts/MaShanZheng-Regular.ttf` 與其授權是 SIL OFL 1.1；不可把字型當作 MIT 內容重新授權。repo-adapted 風格配方另有 MIT attribution。
- 沒有既有 renderer 時，輸出 contract、asset manifest 與缺口，不安裝、不 clone、不建立替代 renderer。

## 交付格式

回報：story beat 數、每幕時長、color/bw asset 路徑、renderer root、輸出畫面軌路徑，以及音訊留後製。若只完成 plan/contract，明確標記尚未渲染。
