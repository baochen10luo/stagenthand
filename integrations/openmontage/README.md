# OpenMontage Integration

This directory is the boundary between OpenMontage and shand.

OpenMontage owns producer work: proposal, script, scene planning, review, and
publishing. shand owns xAI-native production:

```text
xAI plan -> xAI video shots -> HyperFrames -> FFmpeg/ffprobe
```

The bridge calls the installed `shand` CLI. It must not import Go internals or
copy shand pipeline logic.

## Local Layout

```text
/Users/baochen10luo/PaultoDo/agents/stagenthand/
  integrations/openmontage/

/Users/baochen10luo/PaultoDo/video-productions/
  projects/<project-id>/
    openmontage/
    shand/
```

## Usage

```bash
cd integrations/openmontage
python -m bridge.shand_tool examples/simple_story.json
```

Environment:

```bash
export SHAND_BIN=/Users/baochen10luo/PaultoDo/agents/stagenthand/shand
export SHAND_PRODUCTION_ROOT=/Users/baochen10luo/PaultoDo/video-productions
```

Skipped for now: an OpenMontage `BaseTool` subclass. Add it when the upstream
OpenMontage checkout is part of the runtime.
