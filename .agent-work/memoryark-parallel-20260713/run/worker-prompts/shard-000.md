# Worker Task: shard-000

You are processing one shard from a larger parent/worker task. Read the shard input JSON below, process only its `items[]`, and write one JSON artifact per item.

- Run id: `sharded-run-20260713T035952Z`
- Shard: `shard-000` (1 / 4)
- Shard input: `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-parallel-20260713/run/shards/shard-000-input.json`
- Artifact directory: `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-parallel-20260713/run/artifacts/shard-000`
- Worker prompt: `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-parallel-20260713/run/worker-prompts/shard-000.md`

## Task

Execute only the assigned MemoryArk story task. Read the applicable project skills before work. Preserve existing artifacts, do not revert other changes, write production outputs only inside the assigned story directory (or the explicitly named existing Gu Shimu run), and write one completion artifact to the shard artifact directory.

## Boundaries

- Only process items in this shard input.
- Write artifacts only under `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-parallel-20260713/run/artifacts/shard-000`.
- Write one artifact per item immediately after finishing that item.
- Do not edit root inputs, other shard artifacts, merged outputs, logs, or production systems.
- Do not use previous merged results unless the parent explicitly says this is a repair pass.

## Artifact Format

Write `/Users/baochen10luo/PaultoDo/agents/stagenthand/.agent-work/memoryark-parallel-20260713/run/artifacts/shard-000/<item_id>.json`:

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
