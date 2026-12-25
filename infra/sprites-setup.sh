#!/usr/bin/env bash
set -euo pipefail

# TOVU Two-Sprite Split-Trust Setup for Fly.io Hack-mas
# 1. Persistent Coordinator Sprite (holds Connectors: GitHub, AI, Box, Pinecone)
# 2. Isolated Runner Sprite (0 API keys, outbound network blocked, restored to clean checkpoint)

echo "Creating Coordinator and Runner Sprites..."
sprite create tovu-coordinator
sprite create tovu-runner

echo "Creating clean base checkpoint on tovu-runner..."
sprite checkpoint create tovu-runner --name clean-base

echo "Done! Configure Fly.io Sprites Connectors on tovu-coordinator ONLY:"
echo "  GITHUB_CONNECTOR_URL, AI_CONNECTOR_URL, BOX_CONNECTOR_URL, PINECONE_CONNECTOR_URL"
