import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import {
  findActiveInvestigationByUrl,
  getEvents,
  getInvestigation,
  listInvestigations,
  saveInvestigation,
} from './db.js';
import {
  approveAndExecuteInvestigation,
  createAndStartInvestigation,
  sseBus,
} from './orchestrator.js';
import { getGitHubConnectorMode, parseGitHubIssueUrl } from '../connectors/github.js';
import { getAiConnectorMode } from './analyzer.js';
import {
  buildInvestigationMarkdownReport,
  exportInvestigationToBox,
  getBoxConnectorMode,
} from '../connectors/box.js';
import { getPineconeConnectorMode } from '../connectors/pinecone.js';
import type { Investigation, InvestigationEvent, SandboxTelemetry } from '../shared/types.js';

export function createCoordinatorApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  const RUNNER_URL = process.env.RUNNER_URL?.trim()?.replace(/\/$/, '') || (process.env.VERCEL ? '' : 'http://127.0.0.1:4200');

  const CreateInvestigationSchema = z.object({
    issueUrl: z.string().url(),
    packageName: z.string().max(214).optional(),
    reportedVersion: z.string().max(64).optional(),
    customTestCode: z.string().max(64000).optional(),
  });

  const ApproveSchema = z.object({
    action: z.enum(['approve', 'quarantine']).default('approve'),
  });

  app.get('/api/health', async (_req, res) => {
    type RunnerHealthPayload = {
      ok?: boolean;
      networkBlocked?: boolean;
      envKeysCount?: number;
      totalRunsCompleted?: number;
      lastCheckpointId?: string | null;
      lastCleanupAt?: string | null;
    };
    let runnerHealth: RunnerHealthPayload | null = null;

    if (RUNNER_URL) {
      try {
        const r = await fetch(`${RUNNER_URL}/health`, { signal: AbortSignal.timeout(2500) });
        if (r.ok) {
          runnerHealth = (await r.json()) as RunnerHealthPayload;
        }
      } catch {
        runnerHealth = null;
      }
    } else {
      // Embedded isolated child-process sandbox mode (Vercel Serverless)
      runnerHealth = {
        ok: true,
        networkBlocked: true,
        envKeysCount: 0,
        totalRunsCompleted: listInvestigations().filter((i) => i.status === 'COMPLETED').length,
        lastCheckpointId: listInvestigations().find((i) => i.cleanupCheckpointId)?.cleanupCheckpointId ?? null,
        lastCleanupAt: listInvestigations().find((i) => i.cleanupCheckpointId)?.updatedAt ?? null,
      };
    }

    const telemetry: SandboxTelemetry = {
      coordinatorOnline: true,
      runnerOnline: Boolean(runnerHealth?.ok),
      runnerNetworkBlocked: Boolean(runnerHealth?.networkBlocked ?? true),
      runnerEnvKeysCount: runnerHealth?.envKeysCount ?? 0,
      lastCheckpointId: runnerHealth?.lastCheckpointId ?? null,
      lastCleanupAt: runnerHealth?.lastCleanupAt ?? null,
      totalRunsCompleted: runnerHealth?.totalRunsCompleted ?? 0,
      connectors: {
        github: getGitHubConnectorMode(),
        ai: getAiConnectorMode(),
        box: getBoxConnectorMode(),
        pinecone: getPineconeConnectorMode(),
      },
    };

    res.json(telemetry);
  });

  // 1. POST /api/investigations
  app.post('/api/investigations', async (req, res) => {
    const parsed = CreateInvestigationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const canonical = parseGitHubIssueUrl(parsed.data.issueUrl);
      const existingActive = findActiveInvestigationByUrl(canonical.canonicalUrl);
      if (existingActive) {
        res.status(200).json(existingActive);
        return;
      }

      const inv = await createAndStartInvestigation(parsed.data);
      res.status(201).json(inv);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to create investigation',
      });
    }
  });

  // 2. GET /api/investigations
  app.get('/api/investigations', (_req, res) => {
    res.json({ investigations: listInvestigations() });
  });

  // 3. GET /api/investigations/:id
  app.get('/api/investigations/:id', (req, res) => {
    const inv = getInvestigation(req.params.id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${req.params.id} not found` });
      return;
    }
    res.json(inv);
  });

  // 4. GET /api/investigations/:id/events (SSE live stream)
  app.get('/api/investigations/:id/events', (req, res) => {
    const id = req.params.id;
    const inv = getInvestigation(id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${id} not found` });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Replay existing persisted events so reconnecting clients catch up seamlessly
    const history = getEvents(id);
    for (const evt of history) {
      res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
    }
    res.write(`event: state\ndata: ${JSON.stringify(inv)}\n\n`);

    const onEvent = (evt: InvestigationEvent) => {
      res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
    };
    const onState = (updated: Investigation) => {
      res.write(`event: state\ndata: ${JSON.stringify(updated)}\n\n`);
    };

    sseBus.on(`event:${id}`, onEvent);
    sseBus.on(`state:${id}`, onState);

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseBus.off(`event:${id}`, onEvent);
      sseBus.off(`state:${id}`, onState);
    });
  });

  // 5. GET /api/investigations/:id/evidence
  app.get('/api/investigations/:id/evidence', (req, res) => {
    const inv = getInvestigation(req.params.id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${req.params.id} not found` });
      return;
    }

    res.json({
      id: inv.id,
      verdict: inv.verdict,
      verdictReason: inv.verdictReason,
      securityStatus: inv.securityStatus,
      securityFlags: inv.securityFlags,
      generatedTest: inv.generatedTest,
      reportedRuns: inv.reportedRuns,
      latestRuns: inv.latestRuns,
      cleanupStatus: inv.cleanupStatus,
      cleanupCheckpointId: inv.cleanupCheckpointId,
      suggestedReply: inv.suggestedReply,
      markdownReport: buildInvestigationMarkdownReport(inv),
    });
  });

  // 6. POST /api/investigations/:id/approve
  app.post('/api/investigations/:id/approve', async (req, res) => {
    const parsed = ApproveSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval action' });
      return;
    }

    try {
      const inv = await approveAndExecuteInvestigation(req.params.id, parsed.data.action);
      res.json(inv);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Approval failed' });
    }
  });

  // 7. POST /api/investigations/:id/export (Box Evidence Vault)
  app.post('/api/investigations/:id/export', async (req, res) => {
    const inv = getInvestigation(req.params.id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${req.params.id} not found` });
      return;
    }

    try {
      const record = await exportInvestigationToBox(inv);
      inv.boxExport = record;
      inv.updatedAt = new Date().toISOString();
      saveInvestigation(inv);
      res.json({ export: record, investigation: inv });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  // Serve built frontend in production (Express 5 compatible SPA fallback)
  const distWebDir = path.resolve(process.cwd(), 'dist', 'web');
  if (fs.existsSync(distWebDir)) {
    app.use(express.static(distWebDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distWebDir, 'index.html'));
    });
  }

  return app;
}

// Only start listening if invoked directly (not imported by Vitest)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join('coordinator', 'server.ts'));

if (isDirectRun) {
  const PORT = Number(process.env.PORT || 4100);
  const app = createCoordinatorApp();
  app.listen(PORT, () => {
    console.log(`[TOVU Coordinator] API listening on http://127.0.0.1:${PORT}`);
  });
}
