import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from bridge.artifact_contract import ShandRequest
from bridge.shand_tool import ShandToolError, run_shand


class ShandToolTest(unittest.TestCase):
    def test_builds_command_and_reads_summary(self):
        calls = []

        def runner(cmd, **kwargs):
            calls.append((cmd, kwargs))
            return subprocess.CompletedProcess(
                cmd,
                0,
                stdout=json.dumps(
                    {
                        "project_id": "p1",
                        "output_dir": "/tmp/out",
                        "output_video": "/tmp/out/output_xai.mp4",
                        "xai_manifest": "/tmp/out/xai_manifest.json",
                    }
                ),
                stderr="",
            )

        with tempfile.TemporaryDirectory() as tmp:
            result = run_shand(
                ShandRequest(project_id="p1", story="hello", target_shots=2, dry_run=True),
                shand_bin="/bin/shand",
                production_root=tmp,
                runner=runner,
            )

        cmd, kwargs = calls[0]
        self.assertEqual(cmd[:3], ["/bin/shand", "pipeline", "--pipeline-def"])
        self.assertTrue(cmd[3].endswith("pipeline_defs/xai-short-drama.yaml"))
        self.assertIn("--panels", cmd)
        self.assertIn("--dry-run", cmd)
        self.assertEqual(kwargs["input"], "hello")
        self.assertEqual(result.project_id, "p1")
        self.assertEqual(result.output_video, "/tmp/out/output_xai.mp4")

    def test_errors_on_failed_shand(self):
        def runner(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="bad auth")

        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(ShandToolError, "bad auth"):
                run_shand({"project_id": "p1", "story": "hello"}, production_root=Path(tmp), runner=runner)


if __name__ == "__main__":
    unittest.main()
