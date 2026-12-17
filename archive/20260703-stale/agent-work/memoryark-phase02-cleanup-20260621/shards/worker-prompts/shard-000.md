# Worker Task: shard-000

You are processing one shard from a larger parent/worker task. Read the shard input JSON below, process only its `items[]`, and write one JSON artifact per item.

- Run id: `sharded-run-20260621T122809Z`
- Shard: `shard-000` (1 / 2)
- Shard input: `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-phase02-cleanup-20260621/shards/shards/shard-000-input.json`
- Artifact directory: `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-phase02-cleanup-20260621/shards/artifacts/shard-000`
- Worker prompt: `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-phase02-cleanup-20260621/shards/worker-prompts/shard-000.md`

## Task

Audit MemoryArk cleanup candidates for a future deletion pass. Do not delete, move, chmod, or modify any production file. For each item, inspect only enough local metadata to decide whether the candidate is likely safe to remove after upload confirmation. Any path containing i2v, I2V, image-to-video, or any path under protected_paths must be marked keep/protected. Write one JSON artifact per item with fields: recommendation keep|delete_after_confirmation|needs_human_review, evidence, risk_level, dry_run_commands, and notes. The worker may use find/ls/du/rg/stat but must not run rm or destructive commands.

## Boundaries

- Only process items in this shard input.
- Write artifacts only under `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-phase02-cleanup-20260621/shards/artifacts/shard-000`.
- Write one artifact per item immediately after finishing that item.
- Do not edit root inputs, other shard artifacts, merged outputs, logs, or production systems.
- Do not use previous merged results unless the parent explicitly says this is a repair pass.

## Artifact Format

Write `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-phase02-cleanup-20260621/shards/artifacts/shard-000/<item_id>.json`:

```json
{
  "artifact_version": 1,
  "item_id": "...",
  "worker": {
    "shard_id": "shard-000",
    "agent_name": "",
    "model_name": ""
  },
  "evidence": {},
  "result": {},
  "notes": []
}
```

Use `evidence` for concrete observations that support `result`. If an item cannot be processed, still write an artifact with `result.status = "blocked"` and explain why in `notes`.
