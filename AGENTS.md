# AGENTS.md — shand (StagentHand)

AI short drama pipeline: Go CLI that defaults to xAI OAuth video generation with HyperFrames timeline rendering and FFmpeg/ffprobe finalization; legacy image/TTS/Remotion paths remain explicit backends.

## Skills

Workflow knowledge lives in `.agents/skills/` (a few, e.g. `remotion`, are also symlinked under `.claude/skills/` for Claude Code). Load `shand-pipeline` before any pipeline work; load `shand-video-core` with static, I2V, or provider-specific video workflows. `aiark-pipeline` remains only as a compatibility wrapper pointing at the `shand-*` skills. Load `remotion` before legacy Remotion/video work.

## Project map

- `cmd/` — cobra CLI entrypoints (stdin/stdout JSON commands) plus `cmd/ccimg`, `cmd/ccimgd` (clipboard bridge client/daemon)
- `internal/domain/` — pure data structs
- `internal/pipeline/` — orchestration (`orchestrator.go` input auto-detection, `adapters.go` checkpoint/asset adapters)
- `internal/{llm,image,audio,video,store,server,character,postprod,series,pronunciation,hyperframes,notify,clipboardbridge,render}/` — provider and support packages, one per domain
- `config/` — viper loader (`config/loader.go`)
- `remotion-template/` — React + Remotion composition `ShortDrama`
- `scripts/` — smoke/validation shell scripts used by CI and manual xAI-native checks
- `docs/xai-native-pipeline-plan.md` — rewrite plan for the dedicated xAI-native pipeline

<important if="你要建置、測試、lint，或執行 pipeline dry-run／smoke 檢查">

```bash
go build -o shand .                     # build binary
go test ./...                           # all tests
go test -cover ./...                    # coverage (CI threshold ≥ 70%)
go test -run TestFunctionName ./internal/store/  # single test
go vet ./...                            # required before tests in CI
golangci-lint run                       # config: .golangci.yml; CI pins v1.64.5

# Pipeline dry-run (no API calls):
echo "一個程序員愛上了咖啡師的故事" | ./shand pipeline --skip-hitl --dry-run

# Validate single stage:
echo '{"title":"test"}' | ./shand story-to-outline --dry-run

# CI smoke test:
cat test_storyboard.json | ./shand storyboard-to-remotion-props | ./shand remotion-render --output /tmp/test.mp4 --dry-run

# xAI-native production validation:
./shand xai inspect --strict outputs/story-a
./shand xai validate outputs/story-a
OUT_DIR=outputs/story-a scripts/validate-xai-native-live.sh
scripts/smoke-xai-live-validation-gate.sh
scripts/smoke-xai-native-dry-run.sh
```
</important>

<important if="你要用 git push 或設定這個 repo 的 git 遠端認證（多組 SSH key 環境）">

```bash
GIT_SSH_COMMAND="ssh -i ~/.ssh/github-baochen10luo -o IdentitiesOnly=yes" git push
git config core.sshCommand "ssh -i ~/.ssh/github-baochen10luo -o IdentitiesOnly=yes"
```
</important>

<important if="你在改 xAI OAuth 影片生成路徑、HyperFrames 時間軸渲染，或 FFmpeg/ffprobe 最終化邏輯">

Data flow:
```
stdin → [xAI OAuth shot plan] → [xAI OAuth video shots]
  → [HyperFrames timeline] → [FFmpeg finalization] → mp4
```

The default pipeline is xAI OAuth first: LLM uses `llm.provider: xai-oauth`,
video uses `video.provider: xai_oauth` (`xai-oauth` is accepted as an alias), and image/TTS/BGM/Remotion static
rendering are skipped unless a non-xAI video backend is selected.
For the xAI-native path, HyperFrames owns timeline rendering and FFmpeg/ffprobe
owns normalization, silent finalization, validation metadata, and preview
extraction. Do not add Remotion, browser automation, or FFmpeg-only concat as an
implicit fallback for this path.
Use `shand xai validate <output-dir>` for production validation; it requires a
complete xAI-native artifact set, FFmpeg/ffprobe-compatible final MP4, silent
output, and per-shot `xai_request_id` / `xai_status=done` metadata.
The rewrite plan for a dedicated xAI-native pipeline is documented in
`docs/xai-native-pipeline-plan.md`.

`Orchestrator` (`internal/pipeline/orchestrator.go`) auto-detects input: raw text, Outline JSON, Storyboard JSON, or RemotionProps — routes to correct starting stage.
</important>

<important if="你在新增或修改 pipeline 模式旗標（--verbatim、--narration、--panels、--video-backend 等）">

| Flag | Behavior |
|---|---|
| `--verbatim` | Single-pass: segment text exactly, skip outline/storyboard |
| `--narration` | Single-pass: rewrite as narrator voice, all `speaker: ""` |
| `--faithful` | LLM only splits original text, no invention |
| `--multi-speaker` | Per-character voice routing via character registry |
| `--format portrait` | Vertical 9:16 (TikTok/Reels); default |
| `--panels N` | In xAI-native mode, maps one-to-one to exactly N xAI video shots |
| `--episodes N` | Batch production; `--batch-concurrency` (default 2) |
| `--max-retries N` | AI Critic auto-retry on REJECT |
| `--video-backend` | `xai_oauth` (default; `xai-oauth` alias) or `remotion` / `nova_reel` / `grok_browser` (deprecated) / `hyperframes` |
</important>

<important if="你要在 cmd/、internal/domain/、internal/pipeline/，或新的 internal/<provider> 套件裡加程式碼">

- `cmd/` — thin cobra wrappers: stdin IO, dep injection, call internals, write stdout. No biz logic.
- `internal/domain/` — pure data structs, zero external deps. No side-effect methods.
- `internal/pipeline/` — orchestration only. Depends on interfaces, never concrete providers.
- `internal/{llm,image,audio,video,store,server,character,postprod,series,pronunciation,hyperframes,notify}/` — each has a `Client`/`Repository` interface + concrete impl(s) + `mock.go` (not in `_test.go`).
- `config/` — viper loader. Priority: flag > `SHAND_*` env > `~/.shand/config.yaml` > defaults. Auto-loads `.env` then `~/.shand/.env`.
- `remotion-template/` — React + Remotion (composition `ShortDrama`). TS typecheck in CI via `npx tsc --noEmit`.
</important>

<important if="你在改 CLI 的 stdout/stderr 輸出格式，或任何 exit code 邏輯">

- **stdout**: pure JSON only
- **stderr**: logs (slog, `--verbose`) + structured JSON errors
- **exit codes**: `0` success, `1` failure (see `cmd/root.go` `writeStderrError` + `os.Exit(1)`)
</important>

<important if="你在動 HITL checkpoint 流程、checkpoint approve/reject 指令，或 :28080 HTTP server">

Four pause points: `outline → storyboard → images → final` (+ `series_summary`). Approval via:
- CLI: `shand checkpoint approve <id>`
- HTTP: `POST :28080/checkpoints/:id/approve` (also `GET /checkpoints/:id`, `POST /checkpoints/:id/reject`)
- Bypass: `--skip-hitl`

`CheckpointGateAdapter.CreateAndWait` (`internal/pipeline/adapters.go`) blocks in-process, polling the checkpoint repo every 5s via a ticker until approved, rejected, or the context is cancelled — it does not return a distinct exit code while waiting.
</important>

<important if="你在動 asset 快取、resume 邏輯，或 image/audio 重新生成判斷">

Asset-aware caching: skips image/audio generation if `projects/<id>/images/scene_X_panel_Y.png` exists and is non-empty. Reruns only call paid APIs for missing assets. Format detected by magic bytes (PNG/JPEG/WebP) in `internal/pipeline/adapters.go`.
</important>

<important if="你在新增或修改 config 鍵值、環境變數，或 provider 憑證讀取邏輯">

- **Env prefix**: `SHAND_` (e.g. `SHAND_LLM_PROVIDER`, `SHAND_IMAGE_API_KEY`)
- **Shared AWS creds**: `aws.access_key_id` etc. — used by ALL AWS-backed providers (Bedrock, Polly, Nova, Titan, Stability)
- **Old `llm.aws_*` keys** backfilled into `aws.*` for backward compat
</important>

<important if="你在改 CI workflow 步驟，或在查 CI 失敗原因（.github/workflows/ci.yml）">

Three jobs:
- **Go Test & Build**: `go vet ./...` → `go test -coverprofile=coverage.out ./...` (≥70%, env `COVERAGE_THRESHOLD`) → `go build` → smoke test (`storyboard-to-remotion-props | remotion-render --dry-run`) → smoke test (`scripts/smoke-xai-native-dry-run.sh`) → smoke test (`scripts/smoke-xai-live-validation-gate.sh`)
- **Go Lint**: `golangci-lint` v1.64.5 (pinned via `golangci-lint-action@v6`)
- **Remotion TypeScript Check**: `npm ci` then `npx tsc --noEmit` in `remotion-template/`

Go version 1.23, Node 20 (both pinned as workflow env vars; note the repo's `go.mod` targets Go 1.25 for local builds).
</important>

<important if="你在寫或改測試，或在新增一個 Client/Repository 介面">

- Every interface has a hand-crafted `mock.go` in the same package (not in `_test.go`). Mocks expose function fields (e.g. `GenerateFunc`) and a `CallCount`.
- Table-driven tests with `testify`. No real API calls in tests.
- Package-level tests use `package foo_test` (external test package).
- `internal/store/mock.go` has in-memory `MockJobRepository` / `MockCheckpointRepository`.
</important>

<important if="你要先了解某個 internal 套件的用途，再去擴充它">

| Package | Purpose |
|---|---|
| `internal/character` | Persistent reference image store under `~/.shand/characters/<name>/ref.png` |
| `internal/pronunciation` | Dictionary + homophone map + STT audit for subtitle accuracy |
| `internal/series` | Sliding-window series continuity memory across episodes |
| `internal/hyperframes` | I2V (image-to-video) via browser-based template |
| `internal/postprod` | Agentic post-production: evaluate → plan → apply → rerender loop |
| `internal/render` | `VideoFormat` (landscape 16:9 / portrait 9:16) dimension helpers |
| `internal/clipboardbridge` | Local clipboard-image bridge server (used by `cmd/ccimg`/`cmd/ccimgd`) |
| `internal/notify` | `Notifier` interface + Discord webhook (exponential backoff) |
</important>

<important if="你在定義新的 provider Client 介面，或替新型別命名">

- `Client` interfaces in provider packages; consumer defines its own interface per DIP (e.g. `pipeline.Transformer`)
- `ClientWithExt` in `audio/` for providers that output non-MP3 formats
- Go 1.25 (per `go.mod`). Use `slog` not `log`.
</important>
