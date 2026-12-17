# Amazon Nova Integration Guide

This document describes how StagentHand integrates with Amazon Nova models via AWS Bedrock.

## Configuration

To use Amazon Nova, update your `~/.shand/config.yaml`:

```yaml
llm:
  provider: "nova"
  model: "amazon.nova-pro-v1:0" # or amazon.nova-lite-v1:0
  base_url: "us-east-1"        # Overloaded for AWS Region
```

## Authentication

Authentication is handled via standard AWS environment variables:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_REGION` (optional, defaults to us-east-1)

## Implementation Details

- **SDK**: Uses AWS SDK for Go v2 (`github.com/aws/aws-sdk-go-v2`).
- **API**: Uses the Bedrock Runtime **Converse API**, which provides a consistent interface across different models.
- **Normalizer**: The `NovaClient` struct in `internal/llm/nova.go` implements the `llm.Client` interface, making it drop-in compatible with the existing transformation pipeline.

## Testing

Run unit tests for the Nova integration:

```bash
go test -v ./internal/llm/nova_test.go ./internal/llm/nova.go
```
