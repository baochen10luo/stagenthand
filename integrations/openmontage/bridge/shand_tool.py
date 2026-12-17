from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

from .artifact_contract import ShandRequest, ShandResult
from .paths import shand_output_dir, shand_pipeline_def


class ShandToolError(RuntimeError):
    pass


Runner = Callable[..., subprocess.CompletedProcess[str]]


def run_shand(
    request: ShandRequest | dict[str, Any],
    *,
    shand_bin: str | None = None,
    production_root: str | Path | None = None,
    timeout: int | None = 1800,
    runner: Runner = subprocess.run,
) -> ShandResult:
    if isinstance(request, dict):
        request = ShandRequest.from_mapping(request)
    else:
        request.validate()

    output_dir = Path(request.output_dir).expanduser() if request.output_dir else shand_output_dir(request.project_id, production_root)
    output_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        shand_bin or os.environ.get("SHAND_BIN", "shand"),
        "pipeline",
        "--pipeline-def",
        str(shand_pipeline_def(request.pipeline_def)),
        "--output-dir",
        str(output_dir),
        "--format",
        request.format,
        "--episodes",
        str(request.episodes),
        "--batch-concurrency",
        str(request.batch_concurrency),
        "--skip-hitl",
    ]
    if request.target_shots > 0:
        cmd += ["--panels", str(request.target_shots)]
    if request.dry_run:
        cmd.append("--dry-run")

    completed = runner(
        cmd,
        input=request.prompt(),
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if completed.returncode != 0:
        raise ShandToolError((completed.stderr or completed.stdout or "shand failed").strip())

    try:
        summary = json.loads(completed.stdout)
    except json.JSONDecodeError as exc:
        raise ShandToolError(f"shand returned non-JSON stdout: {completed.stdout!r}") from exc

    return ShandResult.from_summary(summary, str(output_dir), request.project_id)


def main(argv: list[str] | None = None) -> int:
    argv = argv or sys.argv[1:]
    if len(argv) != 1:
        print("usage: python -m bridge.shand_tool request.json", file=sys.stderr)
        return 2
    with open(argv[0], "r", encoding="utf-8") as f:
        request = ShandRequest.from_mapping(json.load(f))
    result = run_shand(request)
    print(json.dumps(result.__dict__, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
