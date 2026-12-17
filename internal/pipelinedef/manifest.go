package pipelinedef

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"
)

type Manifest struct {
	Name        string   `yaml:"name" json:"name"`
	Version     string   `yaml:"version" json:"version"`
	Description string   `yaml:"description" json:"description"`
	Category    string   `yaml:"category" json:"category"`
	Defaults    Defaults `yaml:"defaults" json:"defaults"`
}

type Defaults struct {
	VideoBackend     string `yaml:"video_backend" json:"video_backend"`
	Format           string `yaml:"format" json:"format"`
	Language         string `yaml:"language" json:"language"`
	Panels           int    `yaml:"panels" json:"panels"`
	Episodes         int    `yaml:"episodes" json:"episodes"`
	BatchConcurrency int    `yaml:"batch_concurrency" json:"batch_concurrency"`
}

func Load(path string) (*Manifest, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var manifest Manifest
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	decoder.KnownFields(true)
	if err := decoder.Decode(&manifest); err != nil {
		return nil, err
	}
	if strings.TrimSpace(manifest.Name) == "" {
		return nil, fmt.Errorf("pipeline manifest %s missing name", path)
	}
	return &manifest, nil
}

func Resolve(nameOrPath string) (string, error) {
	nameOrPath = strings.TrimSpace(nameOrPath)
	if nameOrPath == "" {
		return "", fmt.Errorf("pipeline definition is empty")
	}
	if strings.ContainsAny(nameOrPath, `/\`) || strings.HasSuffix(nameOrPath, ".yaml") || strings.HasSuffix(nameOrPath, ".yml") {
		return nameOrPath, nil
	}
	return filepath.Join("pipeline_defs", nameOrPath+".yaml"), nil
}
