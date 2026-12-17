package cmd

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/spf13/cobra"
)

func TestApplyPipelineDefLetsFlagsWin(t *testing.T) {
	oldDef := pipelineDef
	oldBackend := pipelineVideoBackend
	oldFormat := pipelineFormat
	oldPanels := pipelineTargetPanels
	t.Cleanup(func() {
		pipelineDef = oldDef
		pipelineVideoBackend = oldBackend
		pipelineFormat = oldFormat
		pipelineTargetPanels = oldPanels
	})

	dir := t.TempDir()
	path := filepath.Join(dir, "preset.yaml")
	if err := os.WriteFile(path, []byte(`
name: preset
defaults:
  video_backend: remotion
  format: landscape
  panels: 4
`), 0644); err != nil {
		t.Fatal(err)
	}

	cmd := &cobra.Command{}
	cmd.Flags().String("video-backend", "", "")
	cmd.Flags().String("format", "", "")
	cmd.Flags().String("language", "", "")
	cmd.Flags().Int("panels", 0, "")
	cmd.Flags().Int("episodes", 0, "")
	cmd.Flags().Int("batch-concurrency", 0, "")
	for _, name := range []string{"video-backend", "format", "language", "panels", "episodes", "batch-concurrency"} {
		if pipelineCmd.Flags().Lookup(name) == nil {
			t.Fatalf("pipelineCmd missing flag %q", name)
		}
	}
	if err := cmd.Flags().Set("format", "portrait"); err != nil {
		t.Fatal(err)
	}

	pipelineDef = path
	pipelineVideoBackend = ""
	pipelineFormat = "portrait"
	pipelineTargetPanels = 0

	if err := applyPipelineDef(cmd); err != nil {
		t.Fatalf("applyPipelineDef() error = %v", err)
	}
	if pipelineVideoBackend != "remotion" {
		t.Fatalf("pipelineVideoBackend = %q", pipelineVideoBackend)
	}
	if pipelineFormat != "portrait" {
		t.Fatalf("pipelineFormat = %q", pipelineFormat)
	}
	if pipelineTargetPanels != 4 {
		t.Fatalf("pipelineTargetPanels = %d", pipelineTargetPanels)
	}
}
