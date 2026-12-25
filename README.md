# TOVU — AI-Powered Secure Bug Reproduction Agent

> **Reproduce the bug. Not the risk.**

TOVU is a security-first developer agent that investigates public GitHub bug reports inside an air-gapped, split-trust execution architecture, compares the **reported version** against the **latest release** across **3 isolated runs**, and produces deterministic, evidence-backed verdicts and polite maintainer replies.

Built for **GenHacks (AI, Agentic Systems, Cybersecurity, and Dev Tools)** and **Fly.io Hack-mas (Sprites + Connectors)**.

---

## Architecture (Split-Trust Two-Sprite Model)

```
GitHub Issue URL
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  COORDINATOR SPRITE (coordinator/server.ts · :4100)      │
│  • Reads public GitHub issues via GitHub Connector       │
│  • Scans for prompt injection & hostile payloads         │
│  • Human Approval Gate (NEEDS_REVIEW / QUARANTINE)       │
│  • Generates minimal JS test (AI Connector or Parser)    │
│  • Downloads real npm tarballs (reported + latest)       │
│  • Deterministic 3-Run Verdict Engine (pure code)        │
│  • SQLite persistence + Live SSE telemetry               │
│  • Box Evidence Vault + Pinecone Duplicate Memory        │
└──────────────────────────┬───────────────────────────────┘
                           │ Pre-downloaded tarballs + test
                           ▼
┌──────────────────────────────────────────────────────────┐
│  ISOLATED RUNNER SPRITE (runner/server.ts · :4200)       │
│  • ZERO third-party API keys (process.env stripped)      │
│  • Outbound network blocked (http/https/net/dns/fetch)   │
│  • Subprocess / shell execution blocked (child_process)  │
│  • Runs 3× Reported Version + 3× Latest Version          │
│  • Hard timeout + memory cap + plain-text output limit   │
│  • Ephemeral workspace wiped & checkpoint restored       │
└──────────────────────────────────────────────────────────┘
```

---

## Core Features

1. **Live GitHub Issue Ingestion** — Fetches real issue metadata, body, comments, and `package.json` via GitHub API / Fly.io GitHub Connector.
2. **Prompt-Injection & Hostile Payload Security Gate** — Automatically detects prompt-injection directives, credential probes (`process.env`, tokens), shell primitives, and webhook exfiltration URLs, halting execution in `NEEDS_REVIEW` until a human approves or quarantines.
3. **Air-Gapped Sandbox Runner (`runner/net-guard.cjs`)** — Preloads a strict runtime guard into every untrusted child process that blocks `http`, `https`, `net`, `tls`, `dns`, `dgram`, `child_process`, `worker_threads`, `fetch`, and `WebSocket`, strips all host environment variables, and wipes the workspace after every run.
4. **Deterministic 3-Run Verdict Engine** — Pure code (never an LLM) decides `REPRODUCED`, `NOT_REPRODUCED`, or `UNCLEAR` across 3 runs on the reported version vs. 3 runs on the latest version.
5. **Live SSE Telemetry & Indigo Command UI** — Real-time pipeline progress, side-by-side 3-run version matrix, plain-text evidence logs, 1-click polite maintainer reply, Pinecone semantic duplicate detection, and Box Evidence Vault export.

---

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Coordinator & Runner split-trust telemetry + connector modes |
| `POST` | `/api/investigations` | Create & start a new GitHub issue investigation |
| `GET` | `/api/investigations` | List investigation history from SQLite |
| `GET` | `/api/investigations/:id` | Retrieve full investigation details |
| `GET` | `/api/investigations/:id/events` | Stream live SSE telemetry (`log` & `state` events) |
| `GET` | `/api/investigations/:id/evidence` | Retrieve plain-text execution evidence & Markdown report |
| `POST` | `/api/investigations/:id/approve` | Approve or quarantine a `NEEDS_REVIEW` investigation |
| `POST` | `/api/investigations/:id/export` | Export report to Box Evidence Vault (`Tovu/Investigations` or `Tovu/Quarantine`) |

---

## Local Setup & Run

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template (optional keys; works out-of-the-box for public GitHub + npm!)
cp .env.example .env

# 3. Run Runner + Coordinator + Vite Indigo UI together
npm run dev
```

- **Frontend UI:** `http://localhost:5173`
- **Coordinator API:** `http://127.0.0.1:4100`
- **Isolated Runner:** `http://127.0.0.1:4200`

---

## Verification & Tests

```bash
# Run unit, security, deterministic verdict, and real air-gapped Runner tests
npm test

# Type-check and build production bundle
npm run build
```

---

## Fly.io Sprites Deployment

Deployment manifests live in `infra/`:
- `infra/fly.coordinator.toml` + `infra/Dockerfile.coordinator`
- `infra/fly.runner.toml` + `infra/Dockerfile.runner`
- `infra/sprites-setup.sh`
