from __future__ import annotations

import os
from pathlib import Path


def production_root() -> Path:
    configured = os.environ.get("SHAND_PRODUCTION_ROOT", "").strip()
    if configured:
        return Path(configured).expanduser()
    return Path.home() / "PaultoDo" / "video-productions"


def project_root(project_id: str, root: str | Path | None = None) -> Path:
    base = Path(root).expanduser() if root else production_root()
    return base / "projects" / project_id


def shand_output_dir(project_id: str, root: str | Path | None = None) -> Path:
    return project_root(project_id, root) / "shand"


def shand_repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def shand_pipeline_def(name_or_path: str) -> Path:
    path = Path(name_or_path).expanduser()
    if path.suffix in {".yaml", ".yml"} or path.is_absolute() or len(path.parts) > 1:
        return path
    return shand_repo_root() / "pipeline_defs" / f"{name_or_path}.yaml"
