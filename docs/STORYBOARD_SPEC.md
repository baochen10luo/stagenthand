# StagentHand Storyboard Specification

## Overview
The storyboard stage is the bridge between the high-level outline and the specific visual panels. It breaks down each episode into discrete scenes with technical visual instructions.

## Schema

```json
{
  "project_id": "uuid",
  "episode": 1,
  "scenes": [
    {
      "scene_number": 1,
      "location": "Detective's Office",
      "time": "Night",
      "visual_style": "High contrast, neon lighting",
      "panels": [
        {
          "panel_number": 1,
          "description": "Close up of the detective's eye reflecting a glowing screen.",
          "dialogue": "Sometimes the past is better left deleted.",
          "camera_angle": "Extreme Close Up",
          "character_refs": ["detective_base.png"]
        }
      ]
    }
  ]
}
```

## Key Fields
- **visual_style**: Shared style across all panels in the scene.
- **character_refs**: List of image filenames used for consistency (Stage 3 image generation).
- **camera_angle**: Technical instruction for the Image Provider.
