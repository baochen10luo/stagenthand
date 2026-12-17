# Storyboard Contract

這是 skill 與既有 renderer 之間的最小邊界。欄位與預設行為依官方
[`gnipbao/story-to-handdrawn-video`](https://github.com/gnipbao/story-to-handdrawn-video)
的 README、Skill、`src/types.ts` 與 Remotion 實作整理；本 profile 不複製 upstream `src/`。

## 最小格式

```json
{
  "project": {
    "title": "紙上的夏天",
    "mode": "speed",
    "images_per_scene": 1,
    "derive_bw": "local",
    "enable_detail": false,
    "export_size": [1080, 1440],
    "ratio": "3:4",
    "width": 1080,
    "height": 1440,
    "fps": 30,
    "transition": "cut",
    "transition_sec": 0.7,
    "style_lock": "colored-pencil-diary",
    "character_lock": "主角外觀、服裝配色與身體比例在各幕保持一致。",
    "audio": {
      "voiceover": "post",
      "bgm": "optional_bed_only",
      "bgm_follows_text": false
    }
  },
  "scenes": [
    {
      "id": "01",
      "duration_sec": 4.8,
      "text": "夏天到了。",
      "narration": "夏天到了。",
      "visual": "單一、清楚、可畫的夏日故事場景。",
      "shot": "story_beat",
      "layers": ["text", "bw_full", "color"],
      "color_hint": "白底、低飽和彩鉛、充足留白。",
      "detail_hint": null,
      "assets": {
        "text_image": null,
        "bw": "assets/story/01_bw.png",
        "detail": null,
        "color": "assets/story/01_color.png"
      }
    }
  ]
}
```

## 欄位規則

### `project`

- `mode` 固定為 `speed`；每幕只用一張彩色 master，`images_per_scene` 固定為 `1`。
- `derive_bw` 固定為 `local`；`enable_detail` 固定為 `false`，避免額外生成層。
- 預設輸出為 1080×1440、3:4、30 fps；只有既有 renderer 已明確定義其他契約時才改動。
- `transition` 使用 `cut`；若既有 renderer 已提供 page-flip，可沿用其既有實作，但不得在 profile 內重寫 renderer。
- `style_lock` 預設 `colored-pencil-diary`；`character_lock` 必須描述跨幕不變的角色特徵。
- 音訊一律後製：`voiceover: post`、`bgm: optional_bed_only`、`bgm_follows_text: false`。

### `scenes[]`

- `id` 為唯一兩位數字；`duration_sec` 必須為正數，建議每幕 4.4–6.2 秒。
- `text` 是畫面字幕，須與 beat 對應，最多三行、建議不超過 45 個中文字；`narration` 保留原始口播句。
- `visual` 只描述一個可畫的 story beat；不要把多個事件塞進同一幕。
- `layers` 固定為 `text → bw_full → color`；這是文字先出現、黑白筆觸揭露、彩色覆蓋的直接切層順序。
- `text_image: null` 代表 renderer 字型模式；只有使用 Image2 生成字幕牌時才填圖片路徑，並接受中文字形可能失真的風險。
- `color` 必須是該幕唯一彩色 master；`bw` 必須由同一張 color 以 FFmpeg 派生，不能另行生成；`detail` 固定為 `null`。

## 資產與 renderer 不變量

- 路徑相對於既有 renderer 的 `public/`；不得寫入絕對路徑、機密或使用者憑證。
- 彩色 master 是唯一畫面來源；黑白層只做對齊的灰階派生，保持相同尺寸、構圖、場景 id 與資產集合。
- reveal 必須按 `text → bw_full → color`，不做 cover crop 或幾何漂移。
- storyboard contract 不含音訊檔路徑；旁白、BGM、混音交給 CapCut 或其他後製工具。

## 輸出契約

既有 renderer 應讀取本 JSON 與 `assets`，輸出靜音 H.264 畫面軌；上游預設命名可為
`out/picture_silent.mp4`，預覽與實際輸出路徑由現有專案決定。官方 Remotion 邊界可對照
`src/Root.tsx`、`src/StoryVideo.tsx`、`src/Scene.tsx`、`src/TextWipe.tsx`、
`src/LayerWipe.tsx`；本 skill 只提供 adapter/contract，不複製或重建這些檔案。

## ImageGen / Image2 替換邊界

ImageGen、Image2 或其他獲授權 provider 只負責可替換的角色參考與每幕一張彩色 master；
provider 更換不應改變 beats、JSON、資產命名或 reveal 層順序。若要讓模型直接畫字幕，
才使用 `text_image`；預設採 renderer 字型模式，以降低中文字形與可讀性風險。

## 授權邊界

- upstream 程式碼依官方 [`LICENSE`](https://github.com/gnipbao/story-to-handdrawn-video/blob/main/LICENSE)
  為 MIT；若直接移植程式碼，須保留 copyright 與 permission notice。不要把 upstream `src/`、
  scripts 或 package tree 複製進本 skill。
- Ma Shan Zheng 字型的 [`OFL-MaShanZheng.txt`](https://github.com/gnipbao/story-to-handdrawn-video/blob/main/public/fonts/OFL-MaShanZheng.txt)
  依 SIL OFL 1.1，不能改標為 MIT；實際散布時維持 OFL 條件。
- repo 的手繪風格說明另有 [`handdrawn-styles-LICENSE.txt`](https://github.com/gnipbao/story-to-handdrawn-video/blob/main/references/handdrawn-styles-LICENSE.txt)
  的 MIT 邊界；ImageGen/Image2、H3、音樂、圖片與其他第三方素材仍各自受其授權約束。
