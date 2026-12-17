# StagentHand Pipeline Flow

This document describes the end-to-end data flow in the `shand` pipeline.

## 1. Story to Outline (`story-to-outline`)
- **Input**: Human story prompt (string).
- **Process**: LLM expands prompt into a high-level plot with defined episodes.
- **Output**: `Outline` JSON.

## 2. Outline to Storyboard (`outline-to-storyboard`)
- **Input**: `Outline` JSON.
- **Process**: LLM breaks down each episode into specific scenes.
- **Output**: `Storyboard` JSON.

## 3. Storyboard to Panels (`storyboard-to-panels`)
- **Input**: `Storyboard` JSON.
- **Process**: LLM generates detailed image generation prompts for each scene panel, including character descriptions and camera angles.
- **Output**: `Panels` JSON (Array of `Panel`).

## 4. Panels to Images (`panels-to-images`)
- **Input**: `Panels` JSON.
- **Process**: Image Generator (nano-banana-2) generates actual images based on the panel prompts. Supports character consistency via reference images.
- **Output**: Success status + local image paths.

## 5. (Future) Remotion Render
- **Input**: `Panels` + Image Paths.
- **Process**: Remotion composes images, subtitles, and transitions into an MP4 video.
- **Output**: `final_drama.mp4`.
