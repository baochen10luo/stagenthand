package pipelinedef_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/baochen10luo/stagenthand/internal/pipelinedef"
)

func TestLoad(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "custom.yaml")
	if err := os.WriteFile(path, []byte(`
name: custom
version: "1.0"
defaults:
  video_backend: remotion
  format: landscape
  panels: 3
`), 0644); err != nil {
		t.Fatal(err)
	}

	manifest, err := pipelinedef.Load(path)
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if manifest.Name != "custom" || manifest.Defaults.VideoBackend != "remotion" || manifest.Defaults.Panels != 3 {
		t.Fatalf("manifest = %#v", manifest)
	}
}

func TestLoadRejectsUnknownField(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "custom.yaml")
	if err := os.WriteFile(path, []byte(`
name: custom
defaults:
  batch_concurency: 3
`), 0644); err != nil {
		t.Fatal(err)
	}

	if _, err := pipelinedef.Load(path); err == nil {
		t.Fatal("Load() error = nil, want unknown field error")
	}
}

func TestLoadRejectsMissingName(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "custom.yaml")
	if err := os.WriteFile(path, []byte(`
defaults:
  video_backend: remotion
`), 0644); err != nil {
		t.Fatal(err)
	}

	if _, err := pipelinedef.Load(path); err == nil {
		t.Fatal("Load() error = nil, want missing name error")
	}
}

func TestResolveName(t *testing.T) {
	got, err := pipelinedef.Resolve("xai-short-drama")
	if err != nil {
		t.Fatalf("Resolve() error = %v", err)
	}
	if got != filepath.Join("pipeline_defs", "xai-short-drama.yaml") {
		t.Fatalf("Resolve() = %q", got)
	}
}

func TestResolvePath(t *testing.T) {
	got, err := pipelinedef.Resolve("./custom.yaml")
	if err != nil {
		t.Fatalf("Resolve() error = %v", err)
	}
	if got != "./custom.yaml" {
		t.Fatalf("Resolve() = %q", got)
	}
}
