import {
  AbsoluteFill,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  staticFile,
  OffthreadVideo,
  Audio,
} from "remotion";
import React from "react";

const FPS = 30;

// ── Helpers ──────────────────────────────────────────────────────────────────
const fade = (frame: number, start: number, dur: number) =>
  interpolate(frame, [start, start + dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

const fadeOut = (frame: number, end: number, dur: number) =>
  interpolate(frame, [end - dur, end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

// ── Shared styles ─────────────────────────────────────────────────────────────
const BASE: React.CSSProperties = {
  fontFamily: "'SF Mono', 'Fira Code', 'Consolas', monospace",
  background: "#0d0d0d",
  color: "#e8e8e8",
  width: "100%",
  height: "100%",
  padding: "48px 60px",
  boxSizing: "border-box",
};

const CYAN = "#4ec9e0";
const GREEN = "#4ade80";
const YELLOW = "#facc15";
const RED = "#f87171";
const DIM = "#666";
const BOLD_WHITE = "#ffffff";

// ── Scene 1: CLI Input (0-5s = 0-149f) ───────────────────────────────────────
const SceneCLI: React.FC = () => {
  const frame = useCurrentFrame();
  const cmd = 'echo "奶奶教我煮湯的那個下午" | shand pipeline --video-backend nova_reel';
  const charsToShow = Math.floor(interpolate(frame, [10, 100], [0, cmd.length], { extrapolateRight: "clamp" }));
  const cursorVisible = Math.floor(frame / 15) % 2 === 0;
  const infoOpacity = fade(frame, 110, 20);

  return (
    <AbsoluteFill style={BASE}>
      <div style={{ marginTop: 120 }}>
        <div style={{ color: DIM, fontSize: 18, marginBottom: 24 }}>
          ~/stagenthand
        </div>
        <div style={{ fontSize: 22, lineHeight: 1.8 }}>
          <span style={{ color: GREEN }}>$ </span>
          <span style={{ color: BOLD_WHITE }}>{cmd.slice(0, charsToShow)}</span>
          {cursorVisible && charsToShow < cmd.length && (
            <span style={{ color: GREEN }}>▋</span>
          )}
        </div>
        <div style={{ opacity: infoOpacity, marginTop: 32, fontSize: 18, lineHeight: 2.2 }}>
          <div><span style={{ color: CYAN }}>[shand]</span> LLM   → Amazon Nova Pro</div>
          <div><span style={{ color: CYAN }}>[shand]</span> Image → Amazon Nova Canvas</div>
          <div><span style={{ color: CYAN }}>[shand]</span> Video → Amazon Nova Reel (I2V)</div>
          <div><span style={{ color: CYAN }}>[shand]</span> Audio → Amazon Polly (zh-TW)</div>
        </div>
      </div>
      <div style={{ position: "absolute", bottom: 40, right: 60, color: DIM, fontSize: 14 }}>
        StagentHand × Amazon Nova AI Hackathon
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 2: Nova Pro JSON (5-18s = 150-539f) ─────────────────────────────────
const scenes = [
  { scene: 1, desc: "廚房餐桌，老照片與湯碗" },
  { scene: 2, desc: "童年回憶，奶奶微笑指向爐上的鍋" },
  { scene: 3, desc: "奶奶逐一加入食材，解說每種材料" },
  { scene: 4, desc: "特寫奶奶的手攪拌湯，孩子模仿" },
  { scene: 5, desc: "回到現在，喝下一口，眼眶泛淚" },
  { scene: 6, desc: "發現抽屜裡泛黃的食譜本" },
  { scene: 7, desc: "決心解開食譜裡未說出的秘密" },
];

const SceneNovaPro: React.FC = () => {
  const frame = useCurrentFrame();
  const linesTotal = 4 + scenes.length + 3;
  const linesVisible = Math.floor(interpolate(frame, [0, 350], [0, linesTotal], { extrapolateRight: "clamp" }));

  const lines: { text: string; color?: string; indent?: number }[] = [
    { text: "▶ Stage 1/4  Nova Pro — Story → Scenes", color: BOLD_WHITE },
    { text: "  Analyzing narrative structure...", color: DIM },
    { text: "{", color: "#e8e8e8" },
    { text: '  "project_id": "grandma_soup_20260317",', color: "#9cdcfe" },
    { text: '  "title":      "奶奶的食譜",', color: "#9cdcfe" },
    { text: '  "panels": [', color: "#9cdcfe" },
    ...scenes.map((s) => ({
      text: `    { "scene": ${s.scene}, "description": "${s.desc}" },`,
      color: "#ce9178",
    })),
    { text: "  ]", color: "#e8e8e8" },
    { text: "}", color: "#e8e8e8" },
    { text: "✓ 7 scenes generated", color: GREEN },
  ];

  return (
    <AbsoluteFill style={BASE}>
      <div style={{ marginTop: 40, fontSize: 19, lineHeight: 2.0 }}>
        {lines.slice(0, linesVisible).map((l, i) => (
          <div key={i} style={{ color: l.color ?? "#e8e8e8" }}>
            {l.text}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 3: Nova Canvas (18-30s = 540-899f) ──────────────────────────────────
const SceneCanvas: React.FC = () => {
  const frame = useCurrentFrame();
  const headerOp = fade(frame, 0, 15);
  const images = [1, 2, 3, 4, 5, 6, 7];

  return (
    <AbsoluteFill style={BASE}>
      <div style={{ opacity: headerOp, fontSize: 22, fontWeight: "bold", marginBottom: 32, color: BOLD_WHITE }}>
        ▶ Stage 2/4  Nova Canvas — Scenes → Images
      </div>
      {/* 7 thumbnails grid */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        {images.map((i) => {
          const startFrame = i * 40;
          const op = fade(frame, startFrame, 20);
          const scale = interpolate(frame, [startFrame, startFrame + 25], [0.85, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return (
            <div key={i} style={{ opacity: op, transform: `scale(${scale})`, width: 200, height: 113, borderRadius: 8, overflow: "hidden", border: "2px solid #333", position: "relative" }}>
              <img
                src={staticFile(`shand/GrandmaTeachesSoup/images/scene_${i}_panel_${i}.png`)}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
              <div style={{ position: "absolute", bottom: 4, left: 6, color: GREEN, fontSize: 13, fontFamily: "monospace" }}>
                ✓ scene {i}/7
              </div>
            </div>
          );
        })}
      </div>
      {frame > 290 && (
        <div style={{ marginTop: 24, color: GREEN, fontSize: 20, opacity: fade(frame, 300, 20) }}>
          ✓ 7 images ready
        </div>
      )}
    </AbsoluteFill>
  );
};

// ── Scene 4: Nova Reel (30-45s = 900-1349f) ───────────────────────────────────
const ARNs = ["9bgjh0ou", "rbna9w1l", "7zviw4gy", "yptiqcpg", "e2egljmy", "zvbfy8od", "qpn7mg5p"];

const SceneReel: React.FC = () => {
  const frame = useCurrentFrame();
  const headerOp = fade(frame, 0, 15);
  const jobsVisible = Math.floor(interpolate(frame, [20, 200], [0, 7], { extrapolateRight: "clamp" }));
  const pollOp = fade(frame, 210, 15);
  const completedVisible = Math.floor(interpolate(frame, [240, 400], [0, 7], { extrapolateRight: "clamp" }));
  const doneOp = fade(frame, 420, 15);

  return (
    <AbsoluteFill style={BASE}>
      <div style={{ opacity: headerOp, fontSize: 22, fontWeight: "bold", color: BOLD_WHITE, marginBottom: 8 }}>
        ▶ Stage 3/4  Nova Reel — Images → Video (I2V)
      </div>
      <div style={{ color: DIM, fontSize: 16, marginBottom: 24 }}>※ 非同步處理，此為加速回放</div>

      {/* Submit */}
      <div style={{ fontSize: 17, lineHeight: 2.0 }}>
        {ARNs.slice(0, jobsVisible).map((arn, i) => (
          <div key={i}>
            <span style={{ color: CYAN }}>[Reel]</span>
            {" "}job {i + 1}/7 → submitting...{" "}
            <span style={{ color: DIM, fontSize: 14 }}>arn:aws:bedrock:us-east-1:694840781119:async-invoke/{arn}</span>
          </div>
        ))}
      </div>

      {/* Poll */}
      {frame > 210 && (
        <div style={{ opacity: pollOp, color: DIM, fontSize: 16, marginTop: 8 }}>  polling...</div>
      )}

      {/* Complete */}
      <div style={{ fontSize: 17, lineHeight: 2.0, marginTop: 4 }}>
        {ARNs.slice(0, completedVisible).map((_, i) => (
          <div key={i}>
            <span style={{ color: CYAN }}>[Reel]</span>
            {" "}job {i + 1}/7 → <span style={{ color: GREEN }}>Completed</span> → downloading shot_0{i + 1}.mp4
          </div>
        ))}
      </div>

      {frame > 420 && (
        <div style={{ opacity: doneOp, color: GREEN, fontSize: 20, marginTop: 12 }}>
          ✓ 7 shots (6s × 7 = 42s footage)
        </div>
      )}
    </AbsoluteFill>
  );
};

// ── Scene 5: Cost (45-55s = 1350-1649f) ──────────────────────────────────────
const costs = [
  ["Nova Pro   (LLM × 1)  ", "$0.12"],
  ["Nova Canvas(image × 7)", "$0.21"],
  ["Nova Reel  (video × 7)", "$0.35"],
  ["Polly TTS  (audio × 7)", "$0.04"],
  ["Remotion   (render)   ", "$0.08"],
];

const SceneCost: React.FC = () => {
  const frame = useCurrentFrame();
  const renderLineOp = fade(frame, 0, 20);
  const costOp = fade(frame, 40, 20);
  const rowVisible = Math.floor(interpolate(frame, [60, 200], [0, 5], { extrapolateRight: "clamp" }));
  const totalOp = fade(frame, 220, 20);
  const tradOp = fade(frame, 260, 20);

  return (
    <AbsoluteFill style={BASE}>
      <div style={{ marginTop: 40 }}>
        <div style={{ opacity: renderLineOp, fontSize: 20, fontWeight: "bold", color: BOLD_WHITE, marginBottom: 16 }}>
          ▶ Stage 4/4  Polly + Remotion — Audio &amp; Render
        </div>
        <div style={{ opacity: renderLineOp, fontSize: 18, lineHeight: 2.2 }}>
          <div><span style={{ color: CYAN }}>[Polly]</span>    Generating zh-TW voiceover... <span style={{ color: GREEN }}>✓</span></div>
          <div><span style={{ color: CYAN }}>[Remotion]</span> Compositing 1029 frames... <span style={{ color: GREEN }}>✓</span></div>
          <div style={{ color: GREEN }}>+ output.mp4  12.4 MB</div>
        </div>

        <div style={{ opacity: costOp, marginTop: 32, fontSize: 22, fontWeight: "bold", color: BOLD_WHITE }}>
          💰 Cost breakdown
        </div>
        <div style={{ marginTop: 12, fontSize: 20, lineHeight: 2.4, fontFamily: "monospace" }}>
          {costs.slice(0, rowVisible).map(([label, amt], i) => (
            <div key={i} style={{ display: "flex", gap: 24 }}>
              <span style={{ color: DIM }}>{label}</span>
              <span style={{ color: "#e8e8e8" }}>{amt}</span>
            </div>
          ))}
        </div>
        {rowVisible >= 5 && (
          <>
            <div style={{ opacity: totalOp, borderTop: "1px solid #333", marginTop: 8, paddingTop: 8, fontSize: 24, fontWeight: "bold", color: BOLD_WHITE }}>
              Total   ~$0.80  <span style={{ color: DIM, fontWeight: "normal", fontSize: 16 }}>(API cost only)</span>
            </div>
            <div style={{ opacity: tradOp, marginTop: 24, fontSize: 22, color: RED, fontWeight: "bold" }}>
              傳統製作費：$500 – $5,000 / 分鐘
            </div>
          </>
        )}
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 6: Black card (55-60s = 1650-1799f) ────────────────────────────────
const SceneBlackCard: React.FC = () => {
  const frame = useCurrentFrame();
  const op = fade(frame, 15, 20);
  return (
    <AbsoluteFill style={{ background: "#000", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
      <div style={{ opacity: op, fontSize: 28, fontFamily: "monospace", color: BOLD_WHITE, textAlign: "center", letterSpacing: 2 }}>
        Nova Pro + Nova Canvas + Nova Reel
      </div>
      <div style={{ opacity: op, fontSize: 18, color: DIM, letterSpacing: 1 }}>
        三個 Amazon Nova 模型，一條完整 pipeline
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 7: Product video (60-90s = 1800-2699f) ─────────────────────────────
const SceneProduct: React.FC = () => {
  const frame = useCurrentFrame();
  const op = fade(frame, 0, 15);
  return (
    <AbsoluteFill style={{ background: "#000", opacity: op }}>
      <OffthreadVideo
        src={staticFile("shand/GrandmaTeachesSoup/output_v2.mp4")}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
        startFrom={0}
        endAt={900}
      />
    </AbsoluteFill>
  );
};

// ── Scene 8: AI Critic (90-115s = 2700-3449f) ────────────────────────────────
const SceneCritic: React.FC = () => {
  const frame = useCurrentFrame();

  const cmdOp = fade(frame, 0, 15);
  const v1Op = fade(frame, 30, 15);
  const jsonOp = fade(frame, 60, 20);
  const regenOp = fade(frame, 200, 15);
  const v2Op = fade(frame, 280, 15);
  const json2Op = fade(frame, 310, 20);
  const approveOp = fade(frame, 450, 20);

  const barV1 = [
    { label: "visual_score    ", v: 6, color: YELLOW },
    { label: "audio_sync_score", v: 8, color: GREEN },
    { label: "adherence_score ", v: 8, color: GREEN },
    { label: "tone_score      ", v: 7, color: YELLOW },
  ];
  const barV2 = [
    { label: "visual_score    ", v: 8, color: GREEN },
    { label: "audio_sync_score", v: 8, color: GREEN },
    { label: "adherence_score ", v: 8, color: GREEN },
    { label: "tone_score      ", v: 8, color: GREEN },
  ];

  const ScoreBar: React.FC<{ label: string; v: number; color: string; opacity: number }> = ({ label, v, color, opacity }) => (
    <div style={{ opacity, display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
      <span style={{ color: DIM, fontSize: 15, width: 180 }}>{label}</span>
      <div style={{ height: 14, width: v * 22, background: color, borderRadius: 3 }} />
      <span style={{ color, fontSize: 15, fontWeight: "bold" }}>{v}/10</span>
    </div>
  );

  return (
    <AbsoluteFill style={BASE}>
      <div style={{ opacity: cmdOp, fontSize: 20, marginBottom: 20 }}>
        <span style={{ color: GREEN }}>$ </span>
        <span style={{ color: BOLD_WHITE }}>shand postprod loop --video output.mp4</span>
      </div>

      <div style={{ opacity: v1Op, color: CYAN, fontSize: 17, marginBottom: 8 }}>[Critic v1] Evaluating output.mp4...</div>
      <div style={{ opacity: jsonOp }}>
        {barV1.map((b) => <ScoreBar key={b.label} {...b} opacity={jsonOp} />)}
        <div style={{ color: YELLOW, fontSize: 16, marginTop: 4, opacity: jsonOp }}>
          action: REGENERATE — Scene 1 visual consistency below threshold
        </div>
      </div>

      <div style={{ opacity: regenOp, marginTop: 16, fontSize: 17, lineHeight: 2.0 }}>
        <div><span style={{ color: YELLOW }}>[Critic]</span> Scene 1 flagged → triggering Nova Canvas regen...</div>
        <div><span style={{ color: CYAN }}>[Canvas]</span> Regenerating scene 1/7... <span style={{ color: GREEN }}>✓</span></div>
        <div><span style={{ color: CYAN }}>[Remotion]</span> Re-rendering... <span style={{ color: GREEN }}>✓</span></div>
      </div>

      <div style={{ opacity: v2Op, color: CYAN, fontSize: 17, marginTop: 16 }}>[Critic v2] Re-evaluating...</div>
      <div style={{ opacity: json2Op, marginTop: 8 }}>
        {barV2.map((b) => <ScoreBar key={b.label} {...b} opacity={json2Op} />)}
      </div>
      <div style={{ opacity: approveOp, marginTop: 16, fontSize: 22, color: GREEN, fontWeight: "bold" }}>
        ✓ Critic APPROVED — output_v2.mp4 ready
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 9: End card (115-120s = 3450-3599f) ────────────────────────────────
const SceneEnd: React.FC = () => {
  const frame = useCurrentFrame();
  const op = fade(frame, 10, 25);
  return (
    <AbsoluteFill style={{ background: "#000", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 20 }}>
      <div style={{ opacity: op, fontSize: 36, color: BOLD_WHITE, fontWeight: "bold", letterSpacing: 3 }}>
        StagentHand
      </div>
      <div style={{ opacity: op, fontSize: 20, color: DIM }}>
        你的故事，一行指令
      </div>
      <div style={{ opacity: op, fontSize: 18, color: CYAN, marginTop: 12 }}>
        #AmazonNova &nbsp; #StagentHand
      </div>
      <div style={{ opacity: op, fontSize: 14, color: DIM, marginTop: 20 }}>
        Castle Studio © 2026
      </div>
    </AbsoluteFill>
  );
};

// ── Main DemoVideo composition ────────────────────────────────────────────────
export const DemoVideo: React.FC = () => {
  return (
    <AbsoluteFill>
      <Sequence from={0}   durationInFrames={150}><SceneCLI /></Sequence>
      <Sequence from={150} durationInFrames={390}><SceneNovaPro /></Sequence>
      <Sequence from={540} durationInFrames={360}><SceneCanvas /></Sequence>
      <Sequence from={900} durationInFrames={450}><SceneReel /></Sequence>
      <Sequence from={1350} durationInFrames={300}><SceneCost /></Sequence>
      <Sequence from={1650} durationInFrames={150}><SceneBlackCard /></Sequence>
      <Sequence from={1800} durationInFrames={900}><SceneProduct /></Sequence>
      <Sequence from={2700} durationInFrames={750}><SceneCritic /></Sequence>
      <Sequence from={3450} durationInFrames={150}><SceneEnd /></Sequence>
    </AbsoluteFill>
  );
};
