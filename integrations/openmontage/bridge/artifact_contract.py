from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ShandRequest:
    project_id: str
    story: str
    title: str = ""
    style_prompt: str = ""
    target_shots: int = 0
    format: str = "portrait"
    episodes: int = 1
    batch_concurrency: int = 2
    pipeline_def: str = "xai-short-drama"
    output_dir: str = ""
    dry_run: bool = False

    @classmethod
    def from_mapping(cls, data: dict[str, Any]) -> "ShandRequest":
        request = cls(
            project_id=str(data.get("project_id", "")).strip(),
            story=str(data.get("story", "")).strip(),
            title=str(data.get("title", "")).strip(),
            style_prompt=str(data.get("style_prompt", "")).strip(),
            target_shots=int(data.get("target_shots") or data.get("panels") or 0),
            format=str(data.get("format", "portrait")).strip() or "portrait",
            episodes=int(data.get("episodes") or 1),
            batch_concurrency=int(data.get("batch_concurrency") or 2),
            pipeline_def=str(data.get("pipeline_def", "xai-short-drama")).strip() or "xai-short-drama",
            output_dir=str(data.get("output_dir", "")).strip(),
            dry_run=bool(data.get("dry_run", False)),
        )
        request.validate()
        return request

    def validate(self) -> None:
        if not self.project_id:
            raise ValueError("project_id is required")
        if not self.story:
            raise ValueError("story is required")
        if self.target_shots < 0:
            raise ValueError("target_shots must be zero or greater")
        if self.episodes <= 0:
            raise ValueError("episodes must be greater than zero")
        if self.batch_concurrency <= 0:
            raise ValueError("batch_concurrency must be greater than zero")

    def prompt(self) -> str:
        parts = []
        if self.title:
            parts.append(f"Title: {self.title}")
        if self.style_prompt:
            parts.append(f"Style: {self.style_prompt}")
        parts.append(self.story)
        return "\n\n".join(parts)


@dataclass(frozen=True)
class ShandResult:
    project_id: str
    output_dir: str
    output_video: str = ""
    xai_manifest: str = ""
    render_metadata: str = ""
    preview_frame: str = ""
    raw_summary: dict[str, Any] | None = None

    @classmethod
    def from_summary(cls, summary: dict[str, Any], output_dir: str, project_id: str = "") -> "ShandResult":
        return cls(
            project_id=project_id or str(summary.get("project_id", "")),
            output_dir=str(summary.get("output_dir") or output_dir),
            output_video=str(summary.get("output_video", "")),
            xai_manifest=str(summary.get("xai_manifest", "")),
            render_metadata=str(summary.get("render_metadata", "")),
            preview_frame=str(summary.get("preview_frame", "")),
            raw_summary=summary,
        )
