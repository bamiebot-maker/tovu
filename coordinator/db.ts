import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import type { Investigation, InvestigationEvent } from '../shared/types.js';

const DEFAULT_DB_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tovu.sqlite')
  : path.resolve(process.cwd(), './data/tovu.sqlite');
const DB_PATH = process.env.TOVU_DB_PATH
  ? path.resolve(process.cwd(), process.env.TOVU_DB_PATH)
  : DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS investigations (
    id TEXT PRIMARY KEY,
    issue_url TEXT NOT NULL,
    repository TEXT NOT NULL,
    issue_number INTEGER NOT NULL,
    status TEXT NOT NULL,
    verdict TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS investigation_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    phase TEXT NOT NULL,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    FOREIGN KEY (investigation_id) REFERENCES investigations(id)
  );

  CREATE INDEX IF NOT EXISTS idx_events_inv ON investigation_events(investigation_id, id);
`);

export function nextInvestigationId(): string {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM investigations').get() as { cnt: number };
  const num = (row?.cnt ?? 0) + 1;
  return `TOVU-${String(num).padStart(3, '0')}`;
}

export function saveInvestigation(inv: Investigation): void {
  const stmt = db.prepare(`
    INSERT INTO investigations (id, issue_url, repository, issue_number, status, verdict, data_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      verdict = excluded.verdict,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `);
  stmt.run(
    inv.id,
    inv.issueUrl,
    inv.repository,
    inv.issueNumber,
    inv.status,
    inv.verdict,
    JSON.stringify(inv),
    inv.createdAt,
    inv.updatedAt
  );
}

export function getInvestigation(id: string): Investigation | null {
  const row = db
    .prepare('SELECT data_json FROM investigations WHERE id = ?')
    .get(id) as { data_json: string } | undefined;
  if (!row) return null;
  return JSON.parse(row.data_json) as Investigation;
}

export function listInvestigations(): Investigation[] {
  const rows = db
    .prepare('SELECT data_json FROM investigations ORDER BY created_at DESC LIMIT 100')
    .all() as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as Investigation);
}

export function findActiveInvestigationByUrl(issueUrl: string): Investigation | null {
  const row = db
    .prepare(
      `SELECT data_json FROM investigations
       WHERE issue_url = ? AND status IN ('QUEUED','ANALYSING','INSPECTING','PREPARING','EXECUTING','EVALUATING')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(issueUrl) as { data_json: string } | undefined;
  return row ? (JSON.parse(row.data_json) as Investigation) : null;
}

export function appendEvent(
  investigationId: string,
  phase: InvestigationEvent['phase'],
  level: InvestigationEvent['level'],
  message: string
): InvestigationEvent {
  const timestamp = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO investigation_events (investigation_id, timestamp, phase, level, message)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(investigationId, timestamp, phase, level, message);

  return {
    id: Number(info.lastInsertRowid),
    investigationId,
    timestamp,
    phase,
    level,
    message,
  };
}

export function getEvents(investigationId: string): InvestigationEvent[] {
  const rows = db
    .prepare(
      `SELECT id, investigation_id, timestamp, phase, level, message
       FROM investigation_events WHERE investigation_id = ? ORDER BY id ASC`
    )
    .all(investigationId) as Array<{
    id: number;
    investigation_id: string;
    timestamp: string;
    phase: InvestigationEvent['phase'];
    level: InvestigationEvent['level'];
    message: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    investigationId: r.investigation_id,
    timestamp: r.timestamp,
    phase: r.phase,
    level: r.level,
    message: r.message,
  }));
}
