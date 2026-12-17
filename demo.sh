#!/bin/bash
# StagentHand Demo Script
# Usage: ./demo.sh [--real]  # --real to use actual API calls

set -e

DRY_RUN="--dry-run"
if [ "$1" == "--real" ]; then
    DRY_RUN=""
    echo "🚀 Running with REAL API calls (make sure config has valid API keys)"
else
    echo "🎭 Running in DRY-RUN mode (Mocking LLM and Image Generation)"
fi

echo ""
echo "===================================================="
echo "🎬  StagentHand: AI Short Drama Pipeline Demo"
echo "===================================================="
echo ""

# Step 1: Story to Outline
echo "1️⃣  [STORY → OUTLINE]"
echo "Generating structured episodes from story prompt..."
echo '{"prompt": "一個關於 AI 助手幫助人類日常生活的科幻短劇，共 3 集"}' | \
    ./shand story-to-outline $DRY_RUN | tee /tmp/shand_outline.json
echo "✨ Outline saved to /tmp/shand_outline.json"
echo ""

# Step 2: Outline to Storyboard
echo "2️⃣  [OUTLINE → STORYBOARD]"
echo "Expanding outline into detailed scenes and visual descriptions..."
cat /tmp/shand_outline.json | \
    ./shand outline-to-storyboard $DRY_RUN | tee /tmp/shand_storyboard.json
echo "✨ Storyboard saved to /tmp/shand_storyboard.json"
echo ""

# Step 3: Storyboard to Panels
echo "3️⃣  [STORYBOARD → PANELS]"
echo "Breaking down scenes into individual visual panels for generation..."
cat /tmp/shand_storyboard.json | \
    ./shand storyboard-to-panels $DRY_RUN | tee /tmp/shand_panels.json
echo "✨ Panels saved to /tmp/shand_panels.json"
echo ""

# Step 4: Panels to Images (Dry-Run only)
echo "4️⃣  [PANELS → IMAGES]"
if [ "$DRY_RUN" == "--dry-run" ]; then
    echo "Simulating image generation for visual panels..."
    cat /tmp/shand_panels.json | \
        ./shand panels-to-images $DRY_RUN | tee /tmp/shand_images.json
    echo "✨ Image metadata saved to /tmp/shand_images.json"
else
    echo "⚠️ Skipping image generation in --real mode to conserve API budget."
    echo "Use 'shand panel-to-image' manually for specific panels."
fi

echo ""
echo "===================================================="
echo "✅  Pipeline Demo Complete!"
echo "===================================================="
echo ""
echo "To run with real API calls: ./demo.sh --real"
