# StagentHand Quickstart

## 1. Setup
- Ensure Go 1.25+ is installed.
- Configure `~/.shand/config.yaml`.
- Set environment variables if using real APIs:
  - `SHAND_LLM_API_KEY`: For OpenAI/Gemini providers.
  - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`: For Amazon Nova (Bedrock).

## 2. Running the Demo
A dry-run demo script is provided to test the pipeline without incurring costs:
```bash
./demo.sh
```

To run with real API calls:
```bash
./demo.sh --real
```

## 3. Subcommands
StagentHand is CLI-first. You can pipe outputs between stages:
```bash
echo '{"prompt": "A story about..."}' | ./shand story-to-outline
```

## 4. Troubleshooting
Errors are output as structured JSON to `stderr`. Check the logs or run with `--verbose`.
