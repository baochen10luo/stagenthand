import { CalculateMetadataFunction, Composition } from "remotion";
import type { RemotionProps } from "./types";
import { ShortDrama } from "./components/ShortDrama";
import { DemoVideo } from "./components/DemoVideo";

const calculateMetadata: CalculateMetadataFunction<RemotionProps> = ({ props }) => {
  const fps = props.fps ?? 24;
  const totalDurationSec = props.panels.reduce(
    (sum, panel) => sum + (panel.duration_sec > 0 ? panel.duration_sec : 3.0),
    0
  );
  const durationInFrames = Math.max(1, Math.round(totalDurationSec * fps));
  return {
    durationInFrames,
    fps,
    width: props.width ?? 1024,
    height: props.height ?? 576,
  };
};

const defaultProps: RemotionProps = {
  project_id: "preview",
  title: "Preview Drama",
  fps: 24,
  width: 1024,
  height: 576,
  panels: [
    { scene_number: 1, panel_number: 1, description: "Opening scene", dialogue: "這是一個預覽場景", character_refs: [], image_url: "", duration_sec: 3.0 },
    { scene_number: 1, panel_number: 2, description: "Second panel", dialogue: "故事從這裡開始", character_refs: [], image_url: "", duration_sec: 3.0 },
  ],
};

// Total frames: 120+312+288+360+240+120+840+552+96 = 2928 frames = 122s @24fps
const DEMO_TOTAL_FRAMES = 2928;

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="ShortDrama"
        component={ShortDrama}
        durationInFrames={72}
        fps={24}
        width={1024}
        height={576}
        defaultProps={defaultProps}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="DemoVideo"
        component={DemoVideo}
        durationInFrames={DEMO_TOTAL_FRAMES}
        fps={24}
        width={1280}
        height={720}
      />
    </>
  );
};
