package cmd

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/baochen10luo/stagenthand/config"
	"github.com/baochen10luo/stagenthand/internal/audio"
	xauth "github.com/baochen10luo/stagenthand/internal/auth/xai"
	"github.com/baochen10luo/stagenthand/internal/character"
	"github.com/baochen10luo/stagenthand/internal/domain"
	"github.com/baochen10luo/stagenthand/internal/hyperframes"
	"github.com/baochen10luo/stagenthand/internal/image"
	"github.com/baochen10luo/stagenthand/internal/llm"
	"github.com/baochen10luo/stagenthand/internal/pipeline"
	"github.com/baochen10luo/stagenthand/internal/pipelinedef"
	"github.com/baochen10luo/stagenthand/internal/remotion"
	"github.com/baochen10luo/stagenthand/internal/render"
	"github.com/baochen10luo/stagenthand/internal/series"
	"github.com/baochen10luo/stagenthand/internal/store"
	"github.com/baochen10luo/stagenthand/internal/video"
	xpipe "github.com/baochen10luo/stagenthand/internal/xaipipeline"
	"github.com/spf13/cobra"
)

var (
	pipelineSkipHITL        bool
	pipelineSkipLLM         bool
	pipelineOutputDir       string
	pipelineLanguage        string
	pipelineMaxRetries      int
	pipelineEpisodes        int
	pipelineBatchConc       int
	pipelineFormat          string // "landscape" or "portrait"
	pipelineMultiSpeaker    bool
	pipelineSeriesMemory    bool
	pipelineSeriesWindow    int
	pipelineVideoBackend    string // "xai_oauth" (default; "xai-oauth" alias), "remotion", "nova_reel", deprecated "grok_browser", or "hyperframes"
	pipelineImageDir        string // pre-existing image directory; skips image generation when set
	pipelineTargetPanels    int    // when > 0, LLM is instructed to generate exactly this many panels
	pipelineI2V             bool   // image-to-video mode: use --image-dir illustrations as I2V references
	pipelineFaithful        bool   // when true, LLM only splits original text — no invention or embellishment
	pipelineVerbatim        bool   // when true, single-pass LLM segments text verbatim; skips outline/storyboard
	pipelineNarration       bool   // when true, single-pass LLM rewrites story as narrator voice; all speaker: ""
	pipelineForceReplan     bool   // xAI-native: ignore matching manifest and call planner again
	pipelineForceRegenerate bool   // xAI-native: regenerate xAI shot videos even when cache is valid
	pipelineDef             string // pipeline_defs/*.yaml preset to apply before CLI validation
)

var pipelineCmd = &cobra.Command{
	Use:   "pipeline",
	Short: "Run the full AI short drama pipeline end-to-end",
	Long: `Reads a story prompt or storyboard JSON from stdin.
	Runs the complete pipeline: story → outline → storyboard → panels → xAI OAuth video shots → mp4.

Output files are written to --output-dir (default: ~/.shand/projects/<project-id>/).
Use --skip-hitl for a fully automated run without human checkpoints.
Use --dry-run to validate the full pipeline without calling external APIs or generating files.
Use --language to set the TTS/dialogue language (default: zh-TW).
Use --episodes N to produce multiple episodes in batch mode.`,
	RunE: runPipeline,
}

func runPipeline(cmd *cobra.Command, args []string) error {
	inputData, err := io.ReadAll(os.Stdin)
	if err != nil {
		return stageError("pipeline", "stdin_read_error", fmt.Sprintf("reading stdin: %v", err))
	}
	if err := applyPipelineDef(cmd); err != nil {
		return stageError("pipeline", "pipeline_def_error", err.Error())
	}

	videoBackend := resolveVideoBackend()
	xaiVideoBackend := videoBackend == "xai_oauth"

	if err := validatePipelineVideoMode(pipelineVideoModeOptions{
		Backend:          videoBackend,
		ImageDir:         pipelineImageDir,
		I2V:              pipelineI2V,
		SkipLLM:          pipelineSkipLLM,
		Episodes:         pipelineEpisodes,
		TargetPanels:     pipelineTargetPanels,
		Format:           pipelineFormat,
		BatchConcurrency: pipelineBatchConc,
		ForceReplan:      pipelineForceReplan,
		ForceRegenerate:  pipelineForceRegenerate,
		SeriesMemory:     pipelineSeriesMemory,
		MultiSpeaker:     pipelineMultiSpeaker,
		Faithful:         pipelineFaithful,
		Verbatim:         pipelineVerbatim,
		Narration:        pipelineNarration,
		MaxRetries:       pipelineMaxRetries,
	}); err != nil {
		return stageError("pipeline", "invalid_flag", err.Error())
	}

	if shouldUseXAINativeBatchPipeline(videoBackend) {
		result, runErr := runXAINativeBatchPipeline(cmd.Context(), inputData, cfg)
		if runErr != nil {
			return stageError("pipeline", "xai_pipeline_error", runErr.Error())
		}
		return json.NewEncoder(os.Stdout).Encode(xaiNativeBatchSummary(result, videoBackend, dryRun))
	}

	if shouldUseXAINativePipeline(videoBackend) {
		result, runErr := runXAINativePipeline(cmd.Context(), inputData, cfg)
		if runErr != nil {
			return stageError("pipeline", "xai_pipeline_error", runErr.Error())
		}
		return json.NewEncoder(os.Stdout).Encode(xaiNativeSummary(result, videoBackend, dryRun))
	}

	// Build LLM client
	provider := "mock"
	if cfg != nil && cfg.LLM.Provider != "" {
		provider = cfg.LLM.Provider
	}
	llmClient, err := llm.NewClient(provider, dryRun, cfg)
	if err != nil {
		return stageError("pipeline", "llm_init_error", err.Error())
	}

	shandHome, _ := os.UserHomeDir()
	shandHome = filepath.Join(shandHome, ".shand")

	// Build image batcher — use pre-existing images if --image-dir is set
	videoFormat := render.VideoFormat(pipelineFormat)
	var imgBatcher pipeline.ImageBatcher
	skipImageGeneration := xaiVideoBackend && pipelineImageDir == ""
	if skipImageGeneration {
		imgBatcher = nil
	} else if pipelineImageDir != "" {
		if pipelineI2V {
			imgBatcher = pipeline.NewPrebuiltImageBatcherWithOffset(pipelineImageDir, shandHome, 1)
		} else {
			imgBatcher = pipeline.NewPrebuiltImageBatcher(pipelineImageDir, shandHome)
		}
	} else {
		imgProvider := "mock"
		if cfg != nil && cfg.Image.Provider != "" {
			imgProvider = cfg.Image.Provider
		}
		imgClient, err := image.NewClientWithFormat(imgProvider, dryRun, cfg, videoFormat)
		if err != nil {
			return stageError("pipeline", "image_init_error", err.Error())
		}
		imgBatcher = pipeline.NewImageClientBatcher(imgClient, shandHome)
	}

	// Build checkpoint store
	db, err := store.New(cfg.Store.DBPath)
	if err != nil {
		return stageError("pipeline", "db_init_error", err.Error())
	}
	ckptRepo := store.NewGormCheckpointRepository(db)
	ckptGate := pipeline.NewCheckpointGate(ckptRepo)

	// Build critic evaluator if max retries > 0 and AWS credentials are available
	var criticEvaluator pipeline.VideoCriticEvaluator
	if shouldRenderStatic(videoBackend) && pipelineMaxRetries > 0 && cfg != nil && cfg.AWS.AccessKeyID != "" {
		criticClient, criticErr := llm.NewVideoCriticClient(cfg)
		if criticErr == nil {
			criticEvaluator = newVideoCriticAdapter(video.NewCritic(criticClient))
		}
	}

	// Build audio batcher: xAI video is self-contained, so it does not call TTS.
	var audioBatcher pipeline.AudioBatcher
	skipAudioGeneration := xaiVideoBackend
	if skipAudioGeneration {
		audioBatcher = nil
	} else if pipelineMultiSpeaker {
		reg := character.NewFileRegistry(shandHome)
		multiSpeakerClient, msErr := audio.NewMultiSpeakerTTSClientFromConfig(dryRun, cfg, pipelineLanguage, reg)
		if msErr != nil {
			return fmt.Errorf("failed to create multi-speaker TTS client: %w", msErr)
		}
		audioBatcher = pipeline.NewMultiSpeakerAudioBatcher(multiSpeakerClient, shandHome)
	} else {
		audioClient, audioErr := audio.NewTTSClient(dryRun, cfg, pipelineLanguage)
		if audioErr != nil {
			return fmt.Errorf("failed to create TTS client: %w", audioErr)
		}
		audioBatcher = pipeline.NewAudioClientBatcher(audioClient, shandHome)
	}

	var musicBatcher pipeline.MusicBatcher
	skipMusicGeneration := xaiVideoBackend
	if !skipMusicGeneration {
		musicClient, musicErr := audio.NewMusicClientFromConfig(dryRun, cfg)
		if musicErr != nil {
			return fmt.Errorf("failed to create music client: %w", musicErr)
		}
		musicBatcher = pipeline.NewMusicClientBatcher(musicClient, shandHome)
	}

	// Wire orchestrator
	deps := pipeline.OrchestratorDeps{
		LLM:                llmClient,
		Images:             imgBatcher,
		Audio:              audioBatcher,
		Music:              musicBatcher,
		Checkpoints:        ckptGate,
		PanelTextValidator: pipeline.NewLLMPanelTextValidator(llmClient),
		DryRun:             dryRun,
		SkipHITL:           pipelineSkipHITL,
		SkipImages:         skipImageGeneration,
		SkipAudio:          skipAudioGeneration,
		SkipMusic:          skipMusicGeneration,
		Language:           pipelineLanguage,
		TargetPanels:       pipelineTargetPanels,
		Format:             videoFormat,
		Faithful:           pipelineFaithful,
		Verbatim:           pipelineVerbatim,
		Narration:          pipelineNarration,
	}
	orch := pipeline.NewOrchestrator(deps)

	// Batch mode
	if pipelineEpisodes > 1 {
		batchCfg := pipeline.BatchConfig{
			Episodes:    pipelineEpisodes,
			Concurrency: pipelineBatchConc,
		}

		// Enable series continuity when --series-memory is set and we have > 1 episode
		if pipelineSeriesMemory {
			memoryPath := filepath.Join(pipelineOutputDir, "series_memory.json")
			if pipelineOutputDir == "" {
				home, _ := os.UserHomeDir()
				memoryPath = filepath.Join(home, ".shand", "series_memory.json")
			}
			batchCfg.SeriesRepo = series.NewFileRepository(memoryPath)
			batchCfg.Summarizer = series.NewLLMSummarizer(llmClient)
			batchCfg.WindowSize = pipelineSeriesWindow
			if !pipelineSkipHITL {
				batchCfg.CheckpointGate = ckptGate
			}
		}

		batchResult, err := pipeline.RunBatch(context.Background(), orch, inputData, batchCfg)
		if err != nil {
			return stageError("pipeline", "batch_error", err.Error())
		}
		return json.NewEncoder(os.Stdout).Encode(batchResult)
	}

	var result *pipeline.PipelineResult
	if pipelineSkipLLM {
		propsPath, resolveErr := resolveSkipLLMPropsPath()
		if resolveErr != nil {
			return stageError("pipeline", "skip_llm_props_error", resolveErr.Error())
		}

		projectID, panels, loadErr := loadPanelsFromProps(propsPath)
		if loadErr != nil {
			return stageError("pipeline", "skip_llm_props_error", loadErr.Error())
		}

		existingProps, propsErr := readRemotionProps(propsPath)
		if propsErr != nil {
			return stageError("pipeline", "skip_llm_props_error", propsErr.Error())
		}

		bgmURL := existingProps.BGMURL
		// Regenerate if the previously-recorded BGM file no longer exists on disk.
		if bgmURL != "" {
			absPath := filepath.Join(shandHome, bgmURL)
			if info, err := os.Stat(absPath); err != nil || info.Size() == 0 {
				bgmURL = ""
			}
		}
		if bgmURL == "" && !dryRun && deps.Music != nil {
			bgmTags := "cinematic"
			if existingProps.Directives != nil && existingProps.Directives.BGMTags != "" {
				bgmTags = existingProps.Directives.BGMTags
			}
			musicDir := fmt.Sprintf("projects/%s/audio", projectID)
			if bgm, bgmErr := deps.Music.GenerateProjectBGM(context.Background(), projectID, bgmTags, musicDir); bgmErr != nil {
				fmt.Fprintf(os.Stderr, "⚠️  [Warning] BGM generation skipped: %v\n", bgmErr)
			} else {
				bgmURL = bgm
			}
		}

		// Generate TTS audio for panels (skip-llm reuses images but regenerates audio).
		if !dryRun && deps.Audio != nil {
			audioDir := fmt.Sprintf("projects/%s/audio", projectID)
			if audioedPanels, audioErr := deps.Audio.BatchGenerateAudio(context.Background(), panels, audioDir); audioErr != nil {
				fmt.Fprintf(os.Stderr, "⚠️  [Warning] TTS generation failed: %v\n", audioErr)
			} else {
				panels = audioedPanels
				panels = pipeline.ApplyRealAudioDuration(panels)
				panels = pipeline.ApplySubtitleTimings(panels)
			}
		}

		result = &pipeline.PipelineResult{
			Storyboard: domain.Storyboard{
				ProjectID:  projectID,
				BGMURL:     bgmURL,
				Directives: existingProps.Directives,
			},
			Panels: panels,
			Props:  existingProps,
		}
	} else {
		result, err = orch.Run(context.Background(), inputData)
		if err != nil {
			return stageError("pipeline", "pipeline_error", err.Error())
		}
	}

	// Write storyboard manifest (post-image, pre-audio snapshot) if the pipeline produced one.
	if result.Manifest != nil && pipelineOutputDir != "" {
		// Resolve story title from --image-dir .txt filename; overrides projectID fallback.
		if resolved := resolveStoryTitle(pipelineImageDir, result.Manifest.ProjectID); resolved != result.Manifest.ProjectID {
			result.Manifest.StoryTitle = resolved
		}
		if err := os.MkdirAll(pipelineOutputDir, 0755); err == nil {
			manifestPath := filepath.Join(pipelineOutputDir, "storyboard_manifest.json")
			if manifestBytes, marshalErr := json.MarshalIndent(result.Manifest, "", "  "); marshalErr == nil {
				if writeErr := os.WriteFile(manifestPath, manifestBytes, 0644); writeErr == nil {
					fmt.Fprintf(os.Stderr, "[Info] 分鏡稿已儲存。執行以下指令推送 Notion 進行審核：\n  shand notion-push --output-dir %s\n", pipelineOutputDir)
				}
			}
		}
	}

	// Write remotion props
	props := remotion.PanelsToPropsWithFormat(result.Storyboard.ProjectID, result.Panels, cfg.Image.Width, cfg.Image.Height, 24, result.Storyboard.BGMURL, result.Storyboard.Directives, videoFormat)
	if err := writeResults(result, props); err != nil {
		return stageError("pipeline", "output_error", err.Error())
	}

	// Render + AI Critic loop (only when --max-retries > 0)
	var criticAttempts int
	var criticApproved bool
	var finalVideoPath string
	var retryStrategy string

	shandHomeDir, _ := os.UserHomeDir()
	shandHomeDir = filepath.Join(shandHomeDir, ".shand")
	executor := remotion.NewCLIExecutorWithPublicDir(dryRun, shandHomeDir)

	rawTemplatePath := ""
	if cfg != nil && cfg.Remotion.TemplatePath != "" {
		rawTemplatePath = cfg.Remotion.TemplatePath
	} else {
		rawTemplatePath = "./remotion-template"
	}
	templatePath, _ := filepath.Abs(rawTemplatePath)

	composition := "ShortDrama"
	if cfg != nil && cfg.Remotion.Composition != "" {
		composition = cfg.Remotion.Composition
	}

	propsPath := filepath.Join(pipelineOutputDir, "remotion_props.json")

	timestamp := time.Now().Format("20060102_150405")

	// Static render is skipped for xAI OAuth video because xAI generates the
	// final motion shots directly.
	if shouldRenderStatic(videoBackend) && pipelineMaxRetries == 0 {
		outputPath := filepath.Join(pipelineOutputDir, fmt.Sprintf("%s_%s_v1.mp4", result.Props.ProjectID, timestamp))
		if renderErr := executor.Render(cmd.Context(), templatePath, composition, propsPath, outputPath); renderErr != nil {
			fmt.Fprintf(os.Stderr, "[Warning] render failed: %v\n", renderErr)
		} else {
			finalVideoPath = outputPath
		}
	}

	if shouldRenderStatic(videoBackend) && pipelineMaxRetries > 0 {
		for attempt := 0; attempt <= pipelineMaxRetries; attempt++ {
			outputPath := filepath.Join(pipelineOutputDir, fmt.Sprintf("%s_%s_v%d.mp4", result.Props.ProjectID, timestamp, attempt+1))

			// Render mp4
			renderErr := executor.Render(cmd.Context(), templatePath, composition, propsPath, outputPath)
			if renderErr != nil {
				fmt.Fprintf(os.Stderr, "[Warning] render attempt %d failed: %v\n", attempt+1, renderErr)
				break
			}
			finalVideoPath = outputPath

			// Evaluate with critic (skip if no critic configured)
			if criticEvaluator == nil {
				break
			}

			propsJSON, _ := json.Marshal(props)
			eval, evalErr := criticEvaluator.Evaluate(cmd.Context(), outputPath, propsJSON)
			criticAttempts++
			if evalErr != nil {
				fmt.Fprintf(os.Stderr, "[Warning] critic evaluation failed: %v\n", evalErr)
				break
			}

			if eval.IsApproved() {
				criticApproved = true
				break
			}

			// REJECT: smart routing based on which dimension failed (only if more attempts remain)
			if attempt < pipelineMaxRetries {
				if props.Directives == nil {
					props.Directives = &domain.Directives{}
				}

				if eval.VisualScore < 8 {
					// 視覺路線：需要重生成圖片
					retryStrategy = "visual_regen"

					// 1. 調整 StylePrompt
					props.Directives.StylePrompt = "highly detailed, cinematic lighting, 8K, " + props.Directives.StylePrompt

					// 2. 刪除現有圖片讓 Smart Resume 強制重生成
					imagesDir := filepath.Join(shandHome, "projects", props.ProjectID, "images")
					os.RemoveAll(imagesDir)

					// 3. Marshal props 作為新的 orchestrator 輸入
					propsJSON, _ := json.Marshal(props)

					// 4. 重跑 orchestrator（重生成圖片，Smart Resume 跳過音頻）
					newResult, orchErr := orch.Run(cmd.Context(), propsJSON)
					if orchErr != nil {
						fmt.Fprintf(os.Stderr, "[Warning] visual retry failed: %v\n", orchErr)
						break
					}
					result = newResult

					// 5. 更新 props（含新的 image_url）
					props = remotion.PanelsToPropsWithFormat(result.Storyboard.ProjectID, result.Panels, cfg.Image.Width, cfg.Image.Height, 24, result.Storyboard.BGMURL, result.Storyboard.Directives, videoFormat)
					if err := writeResults(result, props); err != nil {
						fmt.Fprintf(os.Stderr, "[Warning] failed to write updated props after visual retry: %v\n", err)
						break
					}
				} else {
					// 快速路線：只改 props，不動圖片
					retryStrategy = "props_only"

					if eval.AudioSyncScore < 8 {
						depth := props.Directives.DuckingDepth - 0.1
						if depth < 0.1 {
							depth = 0.1
						}
						props.Directives.DuckingDepth = depth
					}
					if eval.ToneScore < 6 {
						for i := range props.Panels {
							props.Panels[i].DurationSec *= 1.2
						}
					}
					// AdherenceScore < 8：記錄在 feedback，暫不自動修（無法確定方向）

					// 重新寫入更新後的 props（不重跑 orchestrator）
					if err := writeResults(result, props); err != nil {
						fmt.Fprintf(os.Stderr, "[Warning] failed to write updated props: %v\n", err)
						break
					}
				}
			}
		}
	}

	// Stage 2: Dynamic video backend.
	var reelApprovedFlag bool
	if criticApproved && videoBackend == "nova_reel" && !dryRun {
		reelVideoPath, reelErr := runNovaReelStage(cmd.Context(), result.Panels, props, cfg, pipelineOutputDir)
		if reelErr != nil {
			// fallback: log warning, continue with Stage 1 static version
			fmt.Fprintf(os.Stderr, "[Warning] Nova Reel stage failed, using static video: %v\n", reelErr)
		} else {
			// Critic 2: motion-focused
			reelApproved, critic2Err := runReelCritic(cmd.Context(), reelVideoPath, props, cfg)
			if critic2Err != nil || !reelApproved {
				fmt.Fprintf(os.Stderr, "[Info] Reel Critic 2 did not approve, using static video as fallback\n")
			} else {
				finalVideoPath = reelVideoPath
				reelApprovedFlag = true
			}
		}
	} else if videoBackend == "grok_browser" && !dryRun {
		i2vImages := collectPipelineI2VImages()
		grokVideoPath, grokErr := runGrokBrowserStage(cmd.Context(), result.Panels, props, pipelineOutputDir, i2vImages)
		if grokErr != nil {
			fmt.Fprintf(os.Stderr, "[Warning] Grok Browser stage failed, using static video: %v\n", grokErr)
		} else {
			finalVideoPath = grokVideoPath
			reelApprovedFlag = true
		}
	} else if videoBackend == "hyperframes" {
		hfVideoPath, hfErr := runHyperframesStage(cmd.Context(), props, pipelineOutputDir, dryRun)
		if hfErr != nil {
			fmt.Fprintf(os.Stderr, "[Warning] HyperFrames stage failed, using static video: %v\n", hfErr)
		} else {
			finalVideoPath = hfVideoPath
			reelApprovedFlag = true
		}
	}

	// HITL: final checkpoint after render (only when a video was produced)
	if !pipelineSkipHITL && finalVideoPath != "" {
		if err := ckptGate.CreateAndWait(cmd.Context(), "pipeline", domain.StageFinal); err != nil {
			return stageError("pipeline", "hitl_final_rejected", err.Error())
		}
	}

	// Emit final summary to stdout (JSON)
	summary := map[string]any{
		"project_id":      props.ProjectID,
		"panels":          len(props.Panels),
		"dry_run":         dryRun,
		"critic_attempts": criticAttempts,
		"critic_approved": criticApproved,
		"output_video":    finalVideoPath,
		"retry_strategy":  retryStrategy,
		"reel_approved":   reelApprovedFlag,
	}
	return json.NewEncoder(os.Stdout).Encode(summary)
}

// writeResults writes pipeline artefacts to the output directory.
func writeResults(result *pipeline.PipelineResult, props domain.RemotionProps) error {
	if pipelineOutputDir == "" {
		home, _ := os.UserHomeDir()
		pipelineOutputDir = filepath.Join(home, ".shand", "projects", props.ProjectID)
	}

	if err := os.MkdirAll(pipelineOutputDir, 0755); err != nil {
		return fmt.Errorf("creating output dir %s: %w", pipelineOutputDir, err)
	}

	propsPath := filepath.Join(pipelineOutputDir, "remotion_props.json")
	f, err := os.Create(propsPath)
	if err != nil {
		return fmt.Errorf("creating props file: %w", err)
	}
	defer f.Close()
	return json.NewEncoder(f).Encode(props)
}

func resolveSkipLLMPropsPath() (string, error) {
	if pipelineOutputDir == "" {
		return "", fmt.Errorf("--skip-llm requires --output-dir to specify which project to reuse")
	}
	return filepath.Join(pipelineOutputDir, "remotion_props.json"), nil
}

func readRemotionProps(propsPath string) (domain.RemotionProps, error) {
	data, err := os.ReadFile(propsPath)
	if err != nil {
		return domain.RemotionProps{}, fmt.Errorf("read remotion_props.json: %w", err)
	}

	var props domain.RemotionProps
	if err := json.Unmarshal(data, &props); err != nil {
		return domain.RemotionProps{}, fmt.Errorf("parse remotion_props.json: %w", err)
	}

	return props, nil
}

func loadPanelsFromProps(propsPath string) (string, []domain.Panel, error) {
	props, err := readRemotionProps(propsPath)
	if err != nil {
		return "", nil, err
	}

	panels := make([]domain.Panel, len(props.Panels))
	copy(panels, props.Panels)

	return props.ProjectID, panels, nil
}

func init() {
	pipelineCmd.Flags().BoolVar(&pipelineSkipHITL, "skip-hitl", false, "skip all human-in-the-loop checkpoints")
	pipelineCmd.Flags().BoolVar(&pipelineSkipLLM, "skip-llm", false,
		"legacy remotion_props.json reuse mode; not xAI-native, use the same --output-dir for xAI-native resume")
	pipelineCmd.Flags().StringVar(&pipelineOutputDir, "output-dir", "", "output directory (default: ~/.shand/projects/<project-id>)")
	pipelineCmd.Flags().StringVar(&pipelineLanguage, "language", "zh-TW", "TTS/dialogue language (zh-TW, en-US, en-GB, ja-JP, ko-KR, cmn-CN)")
	pipelineCmd.Flags().IntVar(&pipelineMaxRetries, "max-retries", 0,
		"legacy AI Critic retry attempts; not xAI-native, also triggers automatic remotion render after props generation")
	pipelineCmd.Flags().IntVar(&pipelineEpisodes, "episodes", 1,
		"number of episodes to produce; xAI-native writes each episode under episode_###")
	pipelineCmd.Flags().IntVar(&pipelineBatchConc, "batch-concurrency", 2, "max concurrent workers in batch mode")
	pipelineCmd.Flags().StringVar(&pipelineFormat, "format", "portrait",
		"Output video format: landscape (1024×576) or portrait (576×1024 for TikTok/Reels/Shorts)")
	pipelineCmd.Flags().BoolVar(&pipelineMultiSpeaker, "multi-speaker", false,
		"legacy per-character TTS routing; not xAI-native, requires --language")
	pipelineCmd.Flags().BoolVar(&pipelineSeriesMemory, "series-memory", false,
		"legacy series continuity across episodes; not xAI-native, requires --episodes > 1")
	pipelineCmd.Flags().IntVar(&pipelineSeriesWindow, "series-window", 3,
		"Number of recent episodes to inject as context. (default: 3)")
	pipelineCmd.Flags().StringVar(&pipelineVideoBackend, "video-backend", "",
		"video backend: xai_oauth (default; xai-oauth alias), remotion, nova_reel, grok_browser (deprecated), or hyperframes")
	pipelineCmd.Flags().StringVar(&pipelineImageDir, "image-dir", "",
		"use pre-existing images from this directory (sorted by filename); skips image generation API")
	pipelineCmd.Flags().IntVar(&pipelineTargetPanels, "panels", 0,
		"target number of panels/shots (0 = auto); xAI-native maps this one-to-one as one xAI video shot per panel")
	pipelineCmd.Flags().BoolVar(&pipelineI2V, "i2v", false,
		"legacy grok_browser image-to-video mode: skip cover image, use remaining --image-dir illustrations as I2V references")
	pipelineCmd.Flags().BoolVar(&pipelineFaithful, "faithful", false,
		"legacy faithful mode; not xAI-native: LLM only splits original text into scenes/panels — no invention or embellishment")
	pipelineCmd.Flags().BoolVar(&pipelineVerbatim, "verbatim", false,
		"legacy verbatim mode; not xAI-native: single-pass LLM segments text only; dialogue is copied character-for-character from input")
	pipelineCmd.Flags().BoolVar(&pipelineNarration, "narration", false,
		"legacy narration mode; not xAI-native: single-pass LLM rewrites story as narrator voice; all dialogue becomes narration (speaker: '')")
	pipelineCmd.Flags().BoolVar(&pipelineForceReplan, "force-replan", false,
		"xAI-native only: ignore matching xai_manifest.json and call xAI planning again")
	pipelineCmd.Flags().BoolVar(&pipelineForceRegenerate, "force-regenerate", false,
		"xAI-native only: regenerate xAI shot videos even when cached shots are valid")
	pipelineCmd.Flags().StringVar(&pipelineDef, "pipeline-def", "",
		"pipeline definition name or path from pipeline_defs/*.yaml; CLI flags override manifest defaults")
	rootCmd.AddCommand(pipelineCmd)
}

func applyPipelineDef(cmd *cobra.Command) error {
	if strings.TrimSpace(pipelineDef) == "" {
		return nil
	}
	path, err := pipelinedef.Resolve(pipelineDef)
	if err != nil {
		return err
	}
	manifest, err := pipelinedef.Load(path)
	if err != nil {
		return err
	}
	defaults := manifest.Defaults
	if defaults.VideoBackend != "" && !cmd.Flags().Changed("video-backend") {
		pipelineVideoBackend = defaults.VideoBackend
	}
	if defaults.Format != "" && !cmd.Flags().Changed("format") {
		pipelineFormat = defaults.Format
	}
	if defaults.Language != "" && !cmd.Flags().Changed("language") {
		pipelineLanguage = defaults.Language
	}
	if defaults.Panels > 0 && !cmd.Flags().Changed("panels") {
		pipelineTargetPanels = defaults.Panels
	}
	if defaults.Episodes > 0 && !cmd.Flags().Changed("episodes") {
		pipelineEpisodes = defaults.Episodes
	}
	if defaults.BatchConcurrency > 0 && !cmd.Flags().Changed("batch-concurrency") {
		pipelineBatchConc = defaults.BatchConcurrency
	}
	return nil
}

// resolveVideoBackend returns the effective video backend: CLI flag > config > "xai_oauth".
func resolveVideoBackend() string {
	if strings.TrimSpace(pipelineVideoBackend) != "" {
		return normalizeVideoBackend(pipelineVideoBackend)
	}
	if cfg != nil && strings.TrimSpace(cfg.Video.Provider) != "" {
		return normalizeVideoBackend(cfg.Video.Provider)
	}
	return "xai_oauth"
}

func normalizeVideoBackend(provider string) string {
	provider = strings.ToLower(strings.TrimSpace(provider))
	if provider == "xai-oauth" {
		return "xai_oauth"
	}
	return provider
}

func shouldRenderStatic(videoBackend string) bool {
	return normalizeVideoBackend(videoBackend) != "xai_oauth"
}

func isSupportedPipelineVideoBackend(backend string) bool {
	switch normalizeVideoBackend(backend) {
	case "xai_oauth", "remotion", "nova_reel", "grok_browser", "hyperframes":
		return true
	default:
		return false
	}
}

type pipelineVideoModeOptions struct {
	Backend          string
	ImageDir         string
	I2V              bool
	SkipLLM          bool
	Episodes         int
	TargetPanels     int
	Format           string
	BatchConcurrency int
	ForceReplan      bool
	ForceRegenerate  bool
	SeriesMemory     bool
	MultiSpeaker     bool
	Faithful         bool
	Verbatim         bool
	Narration        bool
	MaxRetries       int
}

func validatePipelineVideoMode(opts pipelineVideoModeOptions) error {
	backend := normalizeVideoBackend(opts.Backend)
	if opts.Episodes <= 0 {
		return fmt.Errorf("--episodes must be greater than zero")
	}
	if opts.TargetPanels < 0 {
		return fmt.Errorf("--panels must be zero or greater")
	}
	if opts.MaxRetries < 0 {
		return fmt.Errorf("--max-retries must be zero or greater")
	}
	if opts.Episodes > 1 && opts.BatchConcurrency <= 0 {
		return fmt.Errorf("--batch-concurrency must be greater than zero")
	}
	if !isSupportedPipelineVideoBackend(backend) {
		return fmt.Errorf("unsupported --video-backend %q; want xai_oauth, remotion, nova_reel, grok_browser, or hyperframes", backend)
	}
	if backend != "xai_oauth" {
		if opts.ForceReplan {
			return fmt.Errorf("--force-replan is supported only by xAI-native xai_oauth")
		}
		if opts.ForceRegenerate {
			return fmt.Errorf("--force-regenerate is supported only by xAI-native xai_oauth")
		}
	}
	if backend == "xai_oauth" {
		format := strings.ToLower(strings.TrimSpace(opts.Format))
		if format != "" && format != "portrait" {
			return fmt.Errorf("--format %q is not supported by xAI-native xai_oauth; first stable xAI-native pipeline supports portrait only", format)
		}
		if opts.SkipLLM {
			return fmt.Errorf("--skip-llm is a legacy remotion_props.json reuse mode and is not supported by xAI-native xai_oauth; rerun with the same --output-dir to reuse xai_manifest.json and cached shots")
		}
		if opts.SeriesMemory {
			return fmt.Errorf("--series-memory is a legacy series-continuity mode and is not supported by xAI-native xai_oauth")
		}
		if opts.MultiSpeaker {
			return fmt.Errorf("--multi-speaker is a legacy TTS mode and is not supported by xAI-native xai_oauth")
		}
		if opts.Faithful {
			return fmt.Errorf("--faithful is a legacy story transformation mode and is not supported by xAI-native xai_oauth")
		}
		if opts.Verbatim {
			return fmt.Errorf("--verbatim is a legacy story transformation mode and is not supported by xAI-native xai_oauth")
		}
		if opts.Narration {
			return fmt.Errorf("--narration is a legacy story transformation mode and is not supported by xAI-native xai_oauth")
		}
		if opts.MaxRetries > 0 {
			return fmt.Errorf("--max-retries is a legacy AI Critic rerender mode and is not supported by xAI-native xai_oauth")
		}
		if opts.I2V {
			return fmt.Errorf("--i2v is not supported by xAI-native xai_oauth; omit --i2v to generate xAI video shots through HyperFrames/FFmpeg, or select legacy deprecated --video-backend grok_browser for image-reference I2V")
		}
		if strings.TrimSpace(opts.ImageDir) != "" {
			return fmt.Errorf("--image-dir is a legacy asset input and is not supported by xAI-native xai_oauth; omit --image-dir to generate xAI video shots through HyperFrames/FFmpeg, or select a non-xAI legacy backend")
		}
		return nil
	}
	if opts.I2V && backend != "grok_browser" {
		return fmt.Errorf("--i2v requires legacy deprecated --video-backend grok_browser")
	}
	return nil
}

func shouldUseXAINativePipeline(videoBackend string) bool {
	return normalizeVideoBackend(videoBackend) == "xai_oauth" &&
		!pipelineSkipLLM &&
		pipelineEpisodes <= 1 &&
		strings.TrimSpace(pipelineImageDir) == "" &&
		!pipelineI2V
}

func shouldUseXAINativeBatchPipeline(videoBackend string) bool {
	return normalizeVideoBackend(videoBackend) == "xai_oauth" &&
		!pipelineSkipLLM &&
		pipelineEpisodes > 1 &&
		strings.TrimSpace(pipelineImageDir) == "" &&
		!pipelineI2V
}

type xaiNativeRunner interface {
	Run(ctx context.Context, story []byte, opts xpipe.RunOptions) (*xpipe.Result, error)
}

var newXAINativePipelineRunner = newDefaultXAINativePipelineRunner

func runXAINativePipeline(ctx context.Context, inputData []byte, appCfg *config.Config) (*xpipe.Result, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	runner, err := resolveXAINativePipelineRunner(appCfg)
	if err != nil {
		return nil, err
	}
	format := xaiNativePipelineFormat()
	videoModel := xaiNativeVideoModel(appCfg)
	result, err := runner.Run(ctx, inputData, xpipe.RunOptions{
		OutputDir:       pipelineOutputDir,
		ShandHome:       defaultShandHome(),
		TargetShots:     pipelineTargetPanels,
		Format:          format,
		VideoModel:      videoModel,
		ForceReplan:     pipelineForceReplan,
		ForceRegenerate: pipelineForceRegenerate,
	})
	if err != nil {
		return nil, err
	}
	if result == nil {
		return nil, errors.New("xai-native result is nil")
	}
	return result, nil
}

func runXAINativeBatchPipeline(ctx context.Context, inputData []byte, appCfg *config.Config) (*xpipe.BatchResult, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	runner, err := resolveXAINativePipelineRunner(appCfg)
	if err != nil {
		return nil, err
	}
	result, err := xpipe.RunBatch(ctx, runner, inputData, xpipe.BatchOptions{
		Episodes:    pipelineEpisodes,
		Concurrency: pipelineBatchConc,
		RunOptions: xpipe.RunOptions{
			OutputDir:       xaiNativeBatchOutputRoot(),
			ShandHome:       defaultShandHome(),
			TargetShots:     pipelineTargetPanels,
			Format:          xaiNativePipelineFormat(),
			VideoModel:      xaiNativeVideoModel(appCfg),
			ForceReplan:     pipelineForceReplan,
			ForceRegenerate: pipelineForceRegenerate,
		},
	})
	if err != nil {
		return nil, err
	}
	if err := xaiNativeBatchFailureError(result); err != nil {
		return result, err
	}
	return result, nil
}

func resolveXAINativePipelineRunner(appCfg *config.Config) (xaiNativeRunner, error) {
	runner, err := newXAINativePipelineRunner(appCfg, dryRun)
	if err != nil {
		return nil, err
	}
	if runner == nil {
		return nil, errors.New("xai-native runner is nil")
	}
	return runner, nil
}

func xaiNativePipelineFormat() string {
	format := strings.ToLower(strings.TrimSpace(pipelineFormat))
	if format == "" {
		return "portrait"
	}
	return format
}

func xaiNativeSummary(result *xpipe.Result, videoBackend string, isDryRun bool) map[string]any {
	summary := map[string]any{
		"project_id":    result.Manifest.ProjectID,
		"shots":         len(result.Manifest.Shots),
		"dry_run":       isDryRun,
		"output_dir":    result.OutputDir,
		"output_video":  result.OutputVideo,
		"xai_manifest":  result.ManifestPath,
		"pipeline":      "xai_native",
		"story_hash":    result.Manifest.StoryHash,
		"video_backend": videoBackend,
		"video_model":   result.Manifest.VideoModel,
		"renderer":      "hyperframes_ffmpeg",
	}
	if result.RenderMetadataPath != "" {
		summary["render_metadata"] = result.RenderMetadataPath
	}
	if result.RunMetadataPath != "" {
		summary["run_metadata"] = result.RunMetadataPath
	}
	if result.PreviewFramePath != "" {
		summary["preview_frame"] = result.PreviewFramePath
	}
	return summary
}

func xaiNativeBatchSummary(result *xpipe.BatchResult, videoBackend string, isDryRun bool) map[string]any {
	summary := map[string]any{
		"pipeline":       "xai_native_batch",
		"video_backend":  videoBackend,
		"renderer":       "hyperframes_ffmpeg",
		"dry_run":        isDryRun,
		"output_dir":     result.OutputDir,
		"total_episodes": result.TotalEpisodes,
		"succeeded":      result.Succeeded,
		"failed":         result.Failed,
		"episodes":       result.Episodes,
	}
	if videoModel := xaiNativeBatchVideoModel(result); videoModel != "" {
		summary["video_model"] = videoModel
	}
	if storyHash := xaiNativeBatchStoryHash(result); storyHash != "" {
		summary["story_hash"] = storyHash
	}
	return summary
}

func xaiNativeBatchStoryHash(result *xpipe.BatchResult) string {
	if result == nil {
		return ""
	}
	for _, episode := range result.Episodes {
		if episode.Result == nil {
			continue
		}
		if storyHash := strings.TrimSpace(episode.Result.Manifest.StoryHash); storyHash != "" {
			return storyHash
		}
	}
	return ""
}

func xaiNativeBatchVideoModel(result *xpipe.BatchResult) string {
	if result == nil {
		return ""
	}
	for _, episode := range result.Episodes {
		if episode.Result == nil {
			continue
		}
		if videoModel := strings.TrimSpace(episode.Result.Manifest.VideoModel); videoModel != "" {
			return videoModel
		}
	}
	return ""
}

func xaiNativeBatchFailureError(result *xpipe.BatchResult) error {
	if result == nil {
		return errors.New("xai-native batch result is nil")
	}
	if result.Failed == 0 {
		return nil
	}
	message := fmt.Sprintf("xAI-native batch failed: %d/%d episodes failed", result.Failed, result.TotalEpisodes)
	for _, episode := range result.Episodes {
		if episode.Error != "" {
			return fmt.Errorf("%s; first failure episode %d: %s", message, episode.Episode, episode.Error)
		}
	}
	return errors.New(message)
}

func xaiNativeBatchOutputRoot() string {
	if strings.TrimSpace(pipelineOutputDir) != "" {
		return pipelineOutputDir
	}
	return filepath.Join(defaultShandHome(), "projects", "xai_batch_"+time.Now().Format("20060102_150405"))
}

func defaultShandHome() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".shand")
}

func newDefaultXAINativePipelineRunner(appCfg *config.Config, isDryRun bool) (xaiNativeRunner, error) {
	plannerCfg := xaiNativePlannerConfig(appCfg)
	llmClient, err := llm.NewClient("xai-oauth", isDryRun, plannerCfg)
	if err != nil {
		return nil, fmt.Errorf("create xai planner llm: %w", err)
	}

	var shotGenerator xpipe.ShotResultGenerator
	if isDryRun {
		shotGenerator = xpipe.NewDryRunShotGenerator()
	} else {
		baseURL := ""
		tokenPath := ""
		model := xaiNativeVideoModel(appCfg)
		if appCfg != nil {
			baseURL = appCfg.XAI.BaseURL
			tokenPath = appCfg.XAI.TokenPath
		}
		store := xauth.NewFileTokenStore(tokenPath)
		videoClient := video.NewXAIOAuthClient(baseURL, model, xauth.NewFileTokenSource(store), nil)
		shotGenerator = xpipe.NewVideoShotGenerator(xaiOAuthVideoAdapter{client: videoClient})
	}

	var finalizer xpipe.VideoFinalizer
	if isDryRun {
		finalizer = xpipe.DryRunFinalizer{}
	}
	renderer := xpipe.NewHyperFramesFFmpegRenderer(hyperframes.NewCLIExecutor(isDryRun), finalizer)
	if isDryRun {
		renderer = renderer.
			WithShotNormalizer(xpipe.DryRunShotNormalizer{}).
			WithOutputValidator(xpipe.DryRunOutputValidator{}).
			WithPreviewExtractor(xpipe.DryRunPreviewExtractor{})
	} else {
		renderer = renderer.
			WithShotNormalizer(xpipe.NewFFmpegShotNormalizer()).
			WithOutputValidator(xpipe.NewFFprobeOutputValidator()).
			WithPreviewExtractor(xpipe.NewFFmpegPreviewExtractor())
	}

	var shotValidator xpipe.ShotValidator
	if isDryRun {
		shotValidator = xpipe.DryRunShotValidator{}
	} else {
		shotValidator = xpipe.NewFFprobeShotValidator()
	}

	return xpipe.NewOrchestrator(xpipe.Deps{
		Planner:       xpipe.NewLLMPlanner(llmClient),
		ShotGenerator: shotGenerator,
		Renderer:      renderer,
		Validator:     shotValidator,
	}), nil
}

func xaiNativePlannerConfig(appCfg *config.Config) *config.Config {
	if appCfg == nil {
		return &config.Config{
			LLM: config.LLMConfig{Provider: "xai-oauth"},
			XAI: config.XAIConfig{
				Model:   "grok-4.3",
				BaseURL: "https://api.x.ai/v1",
			},
		}
	}

	plannerCfg := *appCfg
	plannerCfg.LLM.Provider = "xai-oauth"
	plannerCfg.LLM.Model = ""
	plannerCfg.LLM.BaseURL = ""
	plannerCfg.XAI.TokenPath = appCfg.XAI.TokenPath
	plannerCfg.XAI.Model = strings.TrimSpace(plannerCfg.XAI.Model)
	plannerCfg.XAI.BaseURL = strings.TrimSpace(plannerCfg.XAI.BaseURL)
	if plannerCfg.XAI.Model == "" {
		plannerCfg.XAI.Model = "grok-4.3"
	}
	if plannerCfg.XAI.BaseURL == "" {
		plannerCfg.XAI.BaseURL = "https://api.x.ai/v1"
	}
	return &plannerCfg
}

func xaiNativeVideoModel(appCfg *config.Config) string {
	const defaultModel = "grok-imagine-video"
	if appCfg == nil {
		return defaultModel
	}
	model := strings.TrimSpace(appCfg.Video.Model)
	if normalizeVideoBackend(appCfg.Video.Provider) == "xai_oauth" && model != "" {
		return model
	}
	return defaultModel
}

type xaiOAuthVideoOptionsClient interface {
	GenerateVideoWithOptions(ctx context.Context, imageURL string, prompt string, options video.GenerateVideoOptions) ([]byte, error)
}

type xaiOAuthVideoResultClient interface {
	GenerateVideoWithOptionsResult(ctx context.Context, imageURL string, prompt string, options video.GenerateVideoOptions) (video.GenerateVideoResult, error)
}

type xaiOAuthVideoClient interface {
	xaiOAuthVideoOptionsClient
	xaiOAuthVideoResultClient
}

type xaiOAuthVideoAdapter struct {
	client xaiOAuthVideoClient
}

func (a xaiOAuthVideoAdapter) GenerateVideo(ctx context.Context, imageURL string, prompt string, options xpipe.VideoOptions) ([]byte, error) {
	if a.client == nil {
		return nil, fmt.Errorf("xai oauth video adapter client is nil")
	}
	data, err := a.client.GenerateVideoWithOptions(ctx, imageURL, prompt, video.GenerateVideoOptions{
		DurationSec: options.DurationSec,
		AspectRatio: options.AspectRatio,
		Resolution:  options.Resolution,
	})
	if err != nil {
		return nil, err
	}
	if len(data) == 0 {
		return nil, fmt.Errorf("xai oauth video adapter returned empty video data")
	}
	return data, nil
}

func (a xaiOAuthVideoAdapter) GenerateVideoResult(ctx context.Context, imageURL string, prompt string, options xpipe.VideoOptions) (xpipe.VideoGenerationResult, error) {
	if a.client == nil {
		return xpipe.VideoGenerationResult{}, fmt.Errorf("xai oauth video adapter client is nil")
	}
	result, err := a.client.GenerateVideoWithOptionsResult(ctx, imageURL, prompt, video.GenerateVideoOptions{
		DurationSec: options.DurationSec,
		AspectRatio: options.AspectRatio,
		Resolution:  options.Resolution,
	})
	if err != nil {
		return xpipe.VideoGenerationResult{}, err
	}
	if len(result.Data) == 0 {
		return xpipe.VideoGenerationResult{}, fmt.Errorf("xai oauth video adapter returned empty video data")
	}
	return xpipe.VideoGenerationResult{
		Data:      result.Data,
		RequestID: result.RequestID,
		Status:    result.Status,
	}, nil
}

// runNovaReelStage generates a 6-second dynamic shot for each panel via Nova Reel I2V,
// then concatenates all shots into a single mp4.
func runNovaReelStage(ctx context.Context, panels []domain.Panel, props domain.RemotionProps, appCfg *config.Config, outputDir string) (string, error) {
	accessKey := appCfg.AWS.AccessKeyID
	secretKey := appCfg.AWS.SecretAccessKey
	region := appCfg.Video.Region
	if region == "" {
		region = appCfg.AWS.Region
	}
	s3Bucket := appCfg.Video.S3Bucket
	if s3Bucket == "" {
		return "", fmt.Errorf("video.s3_bucket is required for nova_reel backend")
	}

	reelClient, err := video.NewNovaReelClient(accessKey, secretKey, region, s3Bucket)
	if err != nil {
		return "", fmt.Errorf("create nova reel client: %w", err)
	}

	shotsDir := filepath.Join(outputDir, "shots")
	if err := os.MkdirAll(shotsDir, 0755); err != nil {
		return "", fmt.Errorf("create shots dir: %w", err)
	}

	var shotPaths []string
	for i, panel := range panels {
		if panel.ImageURL == "" {
			fmt.Fprintf(os.Stderr, "[Warning] Panel %d has no image, skipping reel shot\n", i+1)
			continue
		}

		shotPath := filepath.Join(shotsDir, fmt.Sprintf("shot_%03d.mp4", i+1))

		// Smart resume: skip if shot already exists and is non-empty
		if info, statErr := os.Stat(shotPath); statErr == nil && info.Size() > 0 {
			shotPaths = append(shotPaths, shotPath)
			continue
		}

		shotBytes, genErr := reelClient.GenerateShot(ctx, panel.ImageURL, panel.Description)
		if genErr != nil {
			return "", fmt.Errorf("generate reel shot for panel %d: %w", i+1, genErr)
		}

		if writeErr := os.WriteFile(shotPath, shotBytes, 0644); writeErr != nil {
			return "", fmt.Errorf("write shot %d: %w", i+1, writeErr)
		}
		shotPaths = append(shotPaths, shotPath)
	}

	if len(shotPaths) == 0 {
		return "", fmt.Errorf("no shots generated for reel")
	}

	reelOutputPath := filepath.Join(outputDir, "output_reel.mp4")
	if err := video.ConcatenateShots(ctx, shotPaths, reelOutputPath); err != nil {
		return "", fmt.Errorf("concatenate reel shots: %w", err)
	}

	return reelOutputPath, nil
}

// runGrokBrowserStage generates a video shot for each panel via opencli grok video (browser automation),
// then concatenates all shots into a single mp4.
func runGrokBrowserStage(ctx context.Context, panels []domain.Panel, props domain.RemotionProps, outputDir string, imagePaths []string) (string, error) {
	if outputDir == "" {
		home, _ := os.UserHomeDir()
		outputDir = filepath.Join(home, ".shand", "projects", props.ProjectID)
	}

	shotsDir := filepath.Join(outputDir, "shots")
	if err := os.MkdirAll(shotsDir, 0755); err != nil {
		return "", fmt.Errorf("create shots dir: %w", err)
	}

	var shotPaths []string
	for i, panel := range panels {
		shotPath := filepath.Join(shotsDir, fmt.Sprintf("shot_%03d.mp4", i+1))

		// Smart resume: skip if shot already exists and is non-empty
		if info, statErr := os.Stat(shotPath); statErr == nil && info.Size() > 0 {
			fmt.Fprintf(os.Stderr, "[Info] Grok shot %d already exists, skipping\n", i+1)
			shotPaths = append(shotPaths, shotPath)
			continue
		}

		prompt := panel.Description

		fmt.Fprintf(os.Stderr, "[Info] Generating Grok video for panel %d/%d: %s\n", i+1, len(panels), prompt)

		// Call opencli grok video; output goes to ~/Downloads/grok-videos/ by default
		// We use --output to write directly into our shots dir
		opencliArgs := []string{
			"grok", "video", prompt,
			"--output", shotsDir,
			"--timeout", "360",
		}
		if len(imagePaths) > i {
			opencliArgs = append(opencliArgs, "--image", imagePaths[i])
		}
		// Run opencli with up to 3 attempts per panel; on failure write log and hard-error
		const maxAttempts = 3
		var runOut []byte
		var panelErr error
		var attemptLogs []string
		for attempt := 0; attempt < maxAttempts; attempt++ {
			if attempt > 0 {
				fmt.Fprintf(os.Stderr, "[Info] Retrying Grok video panel %d (attempt %d/%d)\n", i+1, attempt+1, maxAttempts)
				time.Sleep(3 * time.Second)
			}
			execCmd := exec.CommandContext(ctx, "opencli", opencliArgs...)
			execCmd.Env = append(os.Environ(), "OPENCLI_BROWSER_COMMAND_TIMEOUT=420")
			runOut, panelErr = execCmd.CombinedOutput()
			outStr := string(runOut)
			if panelErr != nil {
				msg := fmt.Sprintf("attempt %d: exit error: %v\noutput:\n%s", attempt+1, panelErr, outStr)
				fmt.Fprintf(os.Stderr, "[Warning] opencli panel %d exit error (attempt %d): %v\n", i+1, attempt+1, panelErr)
				attemptLogs = append(attemptLogs, msg)
				panelErr = fmt.Errorf("exit error: %w", panelErr)
				continue
			}
			if strings.Contains(outStr, "[ERROR]") || strings.Contains(outStr, "[TIMEOUT]") {
				msg := fmt.Sprintf("attempt %d: adapter error\noutput:\n%s", attempt+1, outStr)
				fmt.Fprintf(os.Stderr, "[Warning] opencli panel %d adapter error (attempt %d): %s\n", i+1, attempt+1, strings.TrimSpace(outStr))
				attemptLogs = append(attemptLogs, msg)
				panelErr = fmt.Errorf("adapter error: %s", strings.TrimSpace(outStr))
				continue
			}
			panelErr = nil
			break
		}
		if panelErr != nil {
			// Write structured failure log (JSON)
			logPath := filepath.Join(shotsDir, fmt.Sprintf("shot_%03d_error.json", i+1))
			errLog := map[string]any{
				"panel":      i + 1,
				"status":     "failed",
				"reason":     classifyError(panelErr),
				"attempts":   maxAttempts,
				"last_error": panelErr.Error(),
				"prompt":     prompt,
				"timestamp":  time.Now().Format(time.RFC3339),
				"logs":       attemptLogs,
			}
			if logBytes, jsonErr := json.MarshalIndent(errLog, "", "  "); jsonErr == nil {
				_ = os.WriteFile(logPath, logBytes, 0644)
			} else {
				// Fallback to text
				logContent := fmt.Sprintf("panel %d failed after %d attempts\nprompt: %s\n\n%s\n",
					i+1, maxAttempts, prompt, strings.Join(attemptLogs, "\n---\n"))
				_ = os.WriteFile(logPath, []byte(logContent), 0644)
			}
			fmt.Fprintf(os.Stderr, "[Error] Grok video panel %d failed (%s) — log written to %s\n", i+1, classifyError(panelErr), logPath)
			return "", fmt.Errorf("grok video panel %d failed after %d attempts: %w", i+1, maxAttempts, panelErr)
		}

		// opencli writes to --output dir; find the latest mp4 in shotsDir that isn't already tracked
		entries, readErr := os.ReadDir(shotsDir)
		if readErr != nil {
			return "", fmt.Errorf("read shots dir: %w", readErr)
		}
		var latestMP4 string
		for _, e := range entries {
			if !e.IsDir() && filepath.Ext(e.Name()) == ".mp4" {
				candidate := filepath.Join(shotsDir, e.Name())
				tracked := false
				for _, sp := range shotPaths {
					if sp == candidate {
						tracked = true
						break
					}
				}
				if !tracked && candidate != shotPath {
					latestMP4 = candidate
				}
			}
		}

		// Rename to canonical shot name for deterministic ordering
		if latestMP4 != "" {
			if renameErr := os.Rename(latestMP4, shotPath); renameErr != nil {
				return "", fmt.Errorf("rename shot %d: %w", i+1, renameErr)
			}
		}

		if info, statErr := os.Stat(shotPath); statErr != nil || info.Size() == 0 {
			return "", fmt.Errorf("grok video panel %d: output file missing or empty after %d attempts", i+1, maxAttempts)
		}

		shotPaths = append(shotPaths, shotPath)
	}

	if len(shotPaths) == 0 {
		return "", fmt.Errorf("no shots generated for grok_browser")
	}

	outputPath := filepath.Join(outputDir, "output_grok.mp4")
	if err := video.ConcatenateShots(ctx, shotPaths, outputPath); err != nil {
		return "", fmt.Errorf("concatenate grok shots: %w", err)
	}

	return outputPath, nil
}

func collectPipelineI2VImages() []string {
	if !pipelineI2V || pipelineImageDir == "" {
		return nil
	}

	entries, err := os.ReadDir(pipelineImageDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[Warning] failed to read I2V image dir %s: %v\n", pipelineImageDir, err)
		return nil
	}

	var imagePaths []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		ext := strings.ToLower(filepath.Ext(e.Name()))
		if ext == ".png" || ext == ".jpg" || ext == ".jpeg" {
			imagePaths = append(imagePaths, filepath.Join(pipelineImageDir, e.Name()))
		}
	}
	naturalSortImages(imagePaths)
	if len(imagePaths) > 0 {
		imagePaths = imagePaths[1:] // skip cover (_1.png)
	}
	return imagePaths
}

// naturalSortImages sorts image paths by the trailing numeric part of the
// filename stem (e.g. "cover_10.png" < "cover_2.png" becomes false after
// natural sort). Falls back to lexicographic comparison when no number is found.
var reTrailingNum = regexp.MustCompile(`_(\d+)(\.[^.]+)?$`)

func naturalSortImages(paths []string) {
	sort.Slice(paths, func(i, j int) bool {
		mi := reTrailingNum.FindStringSubmatch(filepath.Base(paths[i]))
		mj := reTrailingNum.FindStringSubmatch(filepath.Base(paths[j]))
		if mi != nil && mj != nil {
			ni, _ := strconv.Atoi(mi[1])
			nj, _ := strconv.Atoi(mj[1])
			return ni < nj
		}
		return paths[i] < paths[j]
	})
}

// classifyError categorizes errors for structured logging
func classifyError(err error) string {
	if err == nil {
		return "unknown"
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "TIMEOUT") || strings.Contains(msg, "timeout"):
		return "TIMEOUT"
	case strings.Contains(msg, "exit error"):
		return "CLI_ERROR"
	case strings.Contains(msg, "adapter error"):
		return "ADAPTER_ERROR"
	case strings.Contains(msg, "connection") || strings.Contains(msg, "network"):
		return "NETWORK_ERROR"
	case strings.Contains(msg, "not found") || strings.Contains(msg, "404"):
		return "NOT_FOUND"
	default:
		return "UNKNOWN"
	}
}

// resolveStoryTitle looks for a .txt file in imageDir and uses its name
// (without extension) as the story title. Falls back to projectID.
func resolveStoryTitle(imageDir, projectID string) string {
	if imageDir != "" {
		entries, _ := os.ReadDir(imageDir)
		for _, e := range entries {
			if !e.IsDir() && strings.ToLower(filepath.Ext(e.Name())) == ".txt" {
				return strings.TrimSuffix(e.Name(), filepath.Ext(e.Name()))
			}
		}
	}
	return projectID
}

func collectCoverImage() string {
	if pipelineImageDir == "" {
		return ""
	}
	entries, err := os.ReadDir(pipelineImageDir)
	if err != nil {
		return ""
	}
	var imagePaths []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		ext := strings.ToLower(filepath.Ext(e.Name()))
		if ext == ".png" || ext == ".jpg" || ext == ".jpeg" {
			imagePaths = append(imagePaths, filepath.Join(pipelineImageDir, e.Name()))
		}
	}
	naturalSortImages(imagePaths)
	if len(imagePaths) == 0 {
		return ""
	}
	return imagePaths[0]
}

// runReelCritic evaluates the reel video with a motion-focused Critic 2 prompt.
func runReelCritic(ctx context.Context, videoPath string, props domain.RemotionProps, appCfg *config.Config) (bool, error) {
	if appCfg.AWS.AccessKeyID == "" {
		// No credentials for critic — assume approved to avoid blocking
		return true, nil
	}

	criticClient, err := llm.NewVideoCriticClient(appCfg)
	if err != nil {
		return false, fmt.Errorf("create critic client for reel critic: %w", err)
	}

	critic := video.NewMotionCritic(criticClient)
	propsJSON, _ := json.Marshal(props)
	eval, err := critic.Evaluate(ctx, videoPath, propsJSON)
	if err != nil {
		return false, fmt.Errorf("reel critic evaluation: %w", err)
	}

	return eval.CheckApproval(), nil
}

// runHyperframesStage renders a video using HyperFrames (HTML→headless Chrome→FFmpeg)
// and mixes TTS + BGM audio separately via FFmpeg.
func runHyperframesStage(ctx context.Context, props domain.RemotionProps, outputDir string, dryRun bool) (string, error) {
	homeDir, _ := os.UserHomeDir()
	shandHome := filepath.Join(homeDir, ".shand")

	hfProjectDir := filepath.Join(outputDir, "hyperframes-project")
	if err := os.MkdirAll(hfProjectDir, 0755); err != nil {
		return "", fmt.Errorf("create hyperframes project dir: %w", err)
	}

	hfCfg := hyperframes.Config{
		ShandHome: shandHome,
		DryRun:    dryRun,
	}

	if err := hyperframes.GenerateProject(props, hfProjectDir, hfCfg); err != nil {
		return "", fmt.Errorf("hyperframes generate project: %w", err)
	}

	silentVideoPath := filepath.Join(hfProjectDir, "silent.mp4")
	executor := hyperframes.NewCLIExecutor(dryRun)
	if err := executor.Render(ctx, hfProjectDir, silentVideoPath); err != nil {
		return "", fmt.Errorf("hyperframes render: %w", err)
	}

	audioMixPath, err := hyperframes.MixAudio(ctx, props, hfCfg, outputDir)
	if err != nil {
		return "", fmt.Errorf("hyperframes audio mix: %w", err)
	}

	finalPath := filepath.Join(outputDir, "output_hyperframes.mp4")
	if audioMixPath == "" {
		if err := os.Rename(silentVideoPath, finalPath); err != nil {
			return "", fmt.Errorf("rename silent video: %w", err)
		}
	} else {
		if err := hyperframes.MuxVideoAudio(ctx, silentVideoPath, audioMixPath, finalPath); err != nil {
			return "", fmt.Errorf("hyperframes mux: %w", err)
		}
	}

	return finalPath, nil
}
