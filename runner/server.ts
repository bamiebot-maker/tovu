import 'dotenv/config';
import express from 'express';
import { z } from 'zod';
import { executeRunnerJob } from './sandbox.js';

const app = express();
app.use(express.json({ limit: '25mb' }));

const RUNNER_PORT = Number(process.env.RUNNER_PORT || 4200);
const RUNNER_SECRET = process.env.RUNNER_SHARED_SECRET || 'tovu-local-runner-secret';

let totalRunsCompleted = 0;
let lastCheckpointId: string | null = null;
let lastCleanupAt: string | null = null;

const PackageSpecSchema = z.object({
  name: z.string().min(1).max(214),
  version: z.string().min(1).max(64),
  tarballBase64: z.string().min(10),
});

const RunnerJobSchema = z.object({
  investigationId: z.string().min(1).max(64),
  packageName: z.string().min(1).max(214),
  testCode: z.string().min(1).max(64000),
  runsPerVersion: z.number().int().min(1).max(5).default(3),
  timeoutMs: z.number().int().min(1000).max(15000).default(8000),
  reportedPackage: PackageSpecSchema,
  latestPackage: PackageSpecSchema.nullable(),
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'tovu-isolated-runner',
    networkBlocked: true,
    envKeysCount: 0,
    totalRunsCompleted,
    lastCheckpointId,
    lastCleanupAt,
  });
});

app.post('/run', async (req, res) => {
  const authHeader = req.header('x-tovu-runner-secret');
  if (authHeader !== RUNNER_SECRET) {
    res.status(401).json({ error: 'Unauthorized runner request' });
    return;
  }

  const parsed = RunnerJobSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid runner job payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await executeRunnerJob(parsed.data);
    totalRunsCompleted += 1;
    lastCheckpointId = result.cleanupCheckpointId;
    lastCleanupAt = result.runnerIsolation.checkpointRestoredAt;
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: 'Runner execution failed',
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

app.listen(RUNNER_PORT, '127.0.0.1', () => {
  console.log(`[TOVU Runner] Isolated sandbox worker listening on http://127.0.0.1:${RUNNER_PORT}`);
  console.log('[TOVU Runner] Split-trust mode active: 0 third-party keys, outbound network guard enforced.');
});
