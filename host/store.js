import { promises as fsp } from 'node:fs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { DatabaseSync, backup as sqliteBackup } from 'node:sqlite';
import { STORE_VERSION, DEFAULT_SETTINGS, HubError, nowIso } from './constants.js';
import { delegatedAdmissionView, DEVELOPMENT_POLICY_ID, publicAcceptanceReceipt, publicDelegatedResult } from './delegated-policy.js';

export function dataRoot() {
  return path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'workspace-hub');
}

const DB_FILE = 'hub.sqlite';
const SCHEMA_VERSION = '3';
const EVENT_LIMIT = 3000;

function stampForFile(date = new Date()) {
  const base = date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

function sha1Hex(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex');
}

function workspaceFile(workspaceId) {
  return path.join(dataRoot(), 'workspaces', `${sha1Hex(workspaceId).slice(0, 24)}.json`);
}

async function readJson(file) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function writeJsonAtomic(file, value) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fsp.rename(tmp, file);
}

export function emptyState(workspaceId) {
  const at = nowIso();
  return {
    version: STORE_VERSION,
    workspaceId,
    createdAt: at,
    updatedAt: at,
    revision: 0,
    counters: { R: 0, T: 0, W: 0, TM: 0, M: 0, E: 0, SM: 0, TN: 0, IM: 0 },
    modules: [],
    requirements: [],
    tasks: [],
    delegatedReviewPolicies: [],
    memories: [],
    taskMemories: [],
    sessionRecords: [],
    sessionLinks: [],
    sessionMemories: [],
    taskNotes: [],
    inboxMessages: [],
    events: [],
  };
}

function normalizeState(state, workspaceId) {
  const base = emptyState(workspaceId);
  if (!state || typeof state !== 'object') return base;
  return {
    ...base,
    ...state,
    workspaceId,
    counters: { ...base.counters, ...(state.counters || {}) },
    modules: Array.isArray(state.modules) ? state.modules : [],
    requirements: Array.isArray(state.requirements) ? state.requirements : [],
    tasks: Array.isArray(state.tasks) ? state.tasks : [],
    // Legacy JSON never carries this authority; only the authenticated action does.
    delegatedReviewPolicies: [],
    memories: Array.isArray(state.memories) ? state.memories : [],
    taskMemories: Array.isArray(state.taskMemories) ? state.taskMemories : [],
    sessionRecords: Array.isArray(state.sessionRecords) ? state.sessionRecords : [],
    sessionLinks: Array.isArray(state.sessionLinks) ? state.sessionLinks : [],
    sessionMemories: Array.isArray(state.sessionMemories) ? state.sessionMemories : [],
    taskNotes: Array.isArray(state.taskNotes) ? state.taskNotes : [],
    inboxMessages: Array.isArray(state.inboxMessages) ? state.inboxMessages : [],
    events: Array.isArray(state.events) ? state.events : [],
  };
}

function nullable(value) {
  return value === undefined || value === null || value === '' ? null : value;
}

/**
 * Each collection is a table keyed by (workspace_id, id). The full entity is
 * stored in data_json; a handful of scalar columns are duplicated for
 * filtering, indexing and future SQL queries.
 */
const COLLECTIONS = {
  modules: {
    table: 'modules',
    cols: ['archived_at', 'updated_at'],
    values: (x) => [nullable(x.archivedAt), nullable(x.updatedAt)],
  },
  requirements: {
    table: 'requirements',
    cols: ['status', 'priority', 'module_id', 'source_session_id', 'updated_at', 'archived_at'],
    values: (x) => [
      nullable(x.status),
      nullable(x.priority),
      nullable(x.moduleId),
      nullable(x.sourceSessionId),
      nullable(x.updatedAt),
      nullable(x.archivedAt),
    ],
  },
  tasks: {
    table: 'tasks',
    cols: ['status', 'type', 'priority', 'size', 'module_id', 'requirement_id', 'source_session_id', 'executor_session_id', 'related_to', 'updated_at', 'archived_at'],
    values: (x) => [
      nullable(x.status),
      nullable(x.type),
      nullable(x.priority),
      nullable(x.size),
      nullable(x.moduleId),
      nullable(x.requirementId),
      nullable(x.sourceSessionId),
      nullable(x.executor && x.executor.sessionId),
      nullable(x.relatedTo),
      nullable(x.updatedAt),
      nullable(x.archivedAt),
    ],
  },
  delegatedReviewPolicies: { table: 'delegated_review_policies', cols: [], values: () => [] },
  memories: {
    table: 'memories',
    cols: ['status', 'kind', 'scope', 'module_id', 'source_task_id', 'source_requirement_id', 'source_session_id', 'updated_at', 'archived_at'],
    values: (x) => [
      nullable(x.status),
      nullable(x.kind),
      nullable(x.scope),
      nullable(x.moduleId),
      nullable(x.sourceTaskId),
      nullable(x.sourceRequirementId),
      nullable(x.sourceSessionId),
      nullable(x.updatedAt),
      nullable(x.archivedAt),
    ],
  },
  taskMemories: {
    table: 'task_memories',
    cols: ['task_id', 'updated_at'],
    values: (x) => [nullable(x.taskId), nullable(x.updatedAt)],
  },
  sessionRecords: {
    table: 'session_records',
    cols: ['updated_at', 'archived_at', 'ignored'],
    values: (x) => [nullable(x.updatedAt), nullable(x.archivedAt), x.ignored ? 1 : 0],
  },
  sessionLinks: {
    table: 'session_links',
    cols: ['session_id', 'target_type', 'target_id', 'relation', 'updated_at'],
    values: (x) => [nullable(x.sessionId), nullable(x.targetType), nullable(x.targetId), nullable(x.relation), nullable(x.updatedAt)],
  },
  sessionMemories: {
    table: 'session_memories',
    cols: ['session_id', 'task_id', 'candidate_id', 'updated_at', 'archived_at'],
    values: (x) => [nullable(x.sessionId), nullable(x.targetTaskId), nullable(x.candidateMemoryId), nullable(x.updatedAt), nullable(x.archivedAt)],
  },
  taskNotes: {
    table: 'task_notes',
    cols: ['task_id', 'author_session_id', 'updated_at'],
    values: (x) => [nullable(x.taskId), nullable(x.authorSessionId), nullable(x.updatedAt)],
  },
  inboxMessages: {
    table: 'inbox_messages',
    cols: ['category', 'kind', 'requirement_id', 'task_id', 'read_at', 'dismissed_at', 'updated_at'],
    values: (x) => [
      nullable(x.category),
      nullable(x.kind),
      nullable(x.requirementId),
      nullable(x.taskId),
      nullable(x.readAt),
      nullable(x.dismissedAt),
      nullable(x.updatedAt),
    ],
  },
  events: {
    table: 'events',
    cols: ['type', 'action', 'level', 'at', 'task_id', 'requirement_id', 'memory_id', 'module_id', 'session_id'],
    values: (x) => [
      nullable(x.type),
      nullable(x.action),
      nullable(x.level),
      nullable(x.at),
      nullable(x.taskId),
      nullable(x.requirementId),
      nullable(x.memoryId),
      nullable(x.moduleId),
      nullable(x.sessionId),
    ],
  },
};

const INSERT_SQL = {};
for (const [key, def] of Object.entries(COLLECTIONS)) {
  const all = ['workspace_id', 'id', 'data_json', ...def.cols];
  const placeholders = all.map(() => '?').join(', ');
  const updates = ['data_json', ...def.cols].map((c) => `${c} = excluded.${c}`).join(', ');
  INSERT_SQL[key] = `INSERT INTO ${def.table} (${all.join(', ')}) VALUES (${placeholders}) ON CONFLICT(workspace_id, id) DO UPDATE SET ${updates}`;
}

function schemaSql() {
  return `
    CREATE TABLE IF NOT EXISTS hub_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspace_modes (
      workspace_id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspaces (
      workspace_id TEXT PRIMARY KEY,
      revision INTEGER NOT NULL DEFAULT 0,
      counters_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS modules (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      archived_at TEXT,
      updated_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS requirements (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      status TEXT,
      priority TEXT,
      module_id TEXT,
      source_session_id TEXT,
      updated_at TEXT,
      archived_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS tasks (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      status TEXT,
      type TEXT,
      priority TEXT,
      size TEXT,
      module_id TEXT,
      requirement_id TEXT,
      source_session_id TEXT,
      executor_session_id TEXT,
      related_to TEXT,
      updated_at TEXT,
      archived_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS delegated_review_policies (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS memories (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      status TEXT,
      kind TEXT,
      scope TEXT,
      module_id TEXT,
      source_task_id TEXT,
      source_requirement_id TEXT,
      source_session_id TEXT,
      updated_at TEXT,
      archived_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS task_memories (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      task_id TEXT,
      updated_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS session_records (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at TEXT,
      archived_at TEXT,
      ignored INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS session_links (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      session_id TEXT,
      target_type TEXT,
      target_id TEXT,
      relation TEXT,
      updated_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS session_memories (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      session_id TEXT,
      task_id TEXT,
      candidate_id TEXT,
      updated_at TEXT,
      archived_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS task_notes (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      task_id TEXT,
      author_session_id TEXT,
      updated_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS inbox_messages (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      category TEXT,
      kind TEXT,
      requirement_id TEXT,
      task_id TEXT,
      read_at TEXT,
      dismissed_at TEXT,
      updated_at TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE TABLE IF NOT EXISTS events (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      type TEXT,
      action TEXT,
      level TEXT,
      at TEXT,
      task_id TEXT,
      requirement_id TEXT,
      memory_id TEXT,
      module_id TEXT,
      session_id TEXT,
      PRIMARY KEY (workspace_id, id)
    );
    -- This private ledger is deliberately not in COLLECTIONS, loadState, or JSON export.
    -- Additive tables can be opened alongside existing v3 data without rewriting it.
    CREATE TABLE IF NOT EXISTS artifact_drafts (
      workspace_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      id TEXT NOT NULL,
      draft_version INTEGER NOT NULL CHECK (draft_version > 0),
      data_json TEXT NOT NULL,
      removed_at TEXT,
      revoked_at TEXT,
      PRIMARY KEY (workspace_id, task_id, id)
    );
    CREATE TABLE IF NOT EXISTS artifact_snapshots (
      workspace_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      submission_version INTEGER NOT NULL CHECK (submission_version > 0),
      artifact_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      data_json TEXT NOT NULL,
      bytes BLOB NOT NULL,
      PRIMARY KEY (workspace_id, task_id, submission_version, artifact_id),
      FOREIGN KEY (workspace_id, task_id, artifact_id) REFERENCES artifact_drafts(workspace_id, task_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_requirements_ws_status ON requirements(workspace_id, status);
    CREATE INDEX IF NOT EXISTS idx_requirements_ws_module ON requirements(workspace_id, module_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_status ON tasks(workspace_id, status);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_requirement ON tasks(workspace_id, requirement_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_module ON tasks(workspace_id, module_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_related ON tasks(workspace_id, related_to);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_executor ON tasks(workspace_id, executor_session_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_source ON tasks(workspace_id, source_session_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_updated ON tasks(workspace_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_memories_ws_status ON memories(workspace_id, status);
    CREATE INDEX IF NOT EXISTS idx_memories_ws_kind ON memories(workspace_id, kind);
    CREATE INDEX IF NOT EXISTS idx_memories_ws_source_task ON memories(workspace_id, source_task_id);
    CREATE INDEX IF NOT EXISTS idx_memories_ws_source_req ON memories(workspace_id, source_requirement_id);
    CREATE INDEX IF NOT EXISTS idx_task_memories_task ON task_memories(workspace_id, task_id);
    CREATE INDEX IF NOT EXISTS idx_session_records_ws_updated ON session_records(workspace_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_session_links_ws_session ON session_links(workspace_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_session_links_ws_target ON session_links(workspace_id, target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_session_memories_ws_session ON session_memories(workspace_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_session_memories_ws_task ON session_memories(workspace_id, task_id);
    CREATE INDEX IF NOT EXISTS idx_task_notes_ws_task ON task_notes(workspace_id, task_id);
    CREATE INDEX IF NOT EXISTS idx_inbox_messages_ws_updated ON inbox_messages(workspace_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_inbox_messages_ws_requirement ON inbox_messages(workspace_id, requirement_id);
    CREATE INDEX IF NOT EXISTS idx_events_ws_at ON events(workspace_id, at);
    CREATE INDEX IF NOT EXISTS idx_events_ws_type ON events(workspace_id, type);
    CREATE INDEX IF NOT EXISTS idx_events_ws_task ON events(workspace_id, task_id);
    CREATE INDEX IF NOT EXISTS idx_events_ws_requirement ON events(workspace_id, requirement_id);
    CREATE INDEX IF NOT EXISTS idx_events_ws_memory ON events(workspace_id, memory_id);
  `;
}

function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM hub_meta WHERE key = ?').get(key);
  return row ? row.value : undefined;
}

function setMeta(db, key, value) {
  db.prepare('INSERT INTO hub_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}

function readSnapshot(db, workspaceId) {
  const snap = {};
  for (const [key, def] of Object.entries(COLLECTIONS)) {
    const rows = db.prepare(`SELECT id, data_json FROM ${def.table} WHERE workspace_id = ? ORDER BY rowid`).all(workspaceId);
    snap[key] = new Map(rows.map((r) => [r.id, r.data_json]));
  }
  return snap;
}

function readState(db, workspaceId) {
  const wsRow = db.prepare('SELECT workspace_id, revision, counters_json, created_at, updated_at FROM workspaces WHERE workspace_id = ?').get(workspaceId);
  const base = emptyState(workspaceId);
  let state;
  if (!wsRow) {
    state = base;
  } else {
    let counters = {};
    try { counters = JSON.parse(wsRow.counters_json || '{}'); } catch { counters = {}; }
    state = normalizeState({
      version: STORE_VERSION,
      workspaceId,
      createdAt: wsRow.created_at || base.createdAt,
      updatedAt: wsRow.updated_at || base.updatedAt,
      revision: Number(wsRow.revision) || 0,
      counters,
    }, workspaceId);
  }
  const snap = {};
  for (const [key, def] of Object.entries(COLLECTIONS)) {
    const rows = db.prepare(`SELECT id, data_json FROM ${def.table} WHERE workspace_id = ? ORDER BY rowid`).all(workspaceId);
    const arr = [];
    const map = new Map();
    for (const r of rows) {
      try {
        arr.push(JSON.parse(r.data_json));
      } catch {
        /* skip malformed row; integrity check surfaces it separately */
      }
      map.set(r.id, r.data_json);
    }
    state[key] = arr;
    snap[key] = map;
  }
  return { state, snap };
}

let dbHandle = null;
let dbRoot = '';
const snapshots = new Map();
const delegatedBaselines = new WeakMap();
const delegateRowId = 'delegated-review';

function delegatedRuleRecord(db, workspaceId, rowId) {
  return db.prepare('SELECT data_json FROM delegated_review_policies WHERE workspace_id = ? AND id = ?')
    .get(workspaceId, rowId)?.data_json ?? null;
}

function delegatedRecordsSignature(entries) {
  return JSON.stringify([...entries].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

function storedDelegatedRecordsSignature(db, workspaceId) {
  return delegatedRecordsSignature(db.prepare('SELECT id, data_json FROM delegated_review_policies WHERE workspace_id = ?')
    .all(workspaceId).map((row) => [row.id, row.data_json]));
}

/** Locate only pending reservation metadata for session identities from a terminal Host event. */
export function reviewSeatsForDeletedSessions(sessionIds) {
  return getDb().prepare(`SELECT workspace_id AS workspaceId, id FROM delegated_review_policies
    WHERE id GLOB 'development-review-reservation:*' AND CASE WHEN json_valid(data_json) THEN
      json_extract(data_json, '$.kind') = 'development-review-reservation'
      AND json_extract(data_json, '$.status') NOT IN ('done', 'closed')
      AND json_extract(data_json, '$.sessionId') IN (SELECT value FROM json_each(?))
      ELSE 0 END
    ORDER BY workspace_id, id`).all(JSON.stringify(sessionIds));
}

function rmQuiet(file) {
  try { fs.rmSync(file, { force: true }); } catch { /* ignore */ }
}

function copyLegacyBackup(root, files) {
  const backupDir = path.join(root, 'backups', `legacy-json-${stampForFile()}`);
  fs.mkdirSync(path.join(backupDir, 'workspaces'), { recursive: true });
  for (const file of files) {
    fs.copyFileSync(path.join(root, 'workspaces', file), path.join(backupDir, 'workspaces', file));
  }
  const settingsFile = path.join(root, 'settings.json');
  if (fs.existsSync(settingsFile)) fs.copyFileSync(settingsFile, path.join(backupDir, 'settings.json'));
  return backupDir;
}

function insertAllRows(db, state) {
  db.prepare('INSERT INTO workspaces (workspace_id, revision, counters_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(workspace_id) DO UPDATE SET revision = excluded.revision, counters_json = excluded.counters_json, created_at = excluded.created_at, updated_at = excluded.updated_at').run(
    state.workspaceId,
    Number(state.revision) || 0,
    JSON.stringify(state.counters || {}),
    state.createdAt || nowIso(),
    state.updatedAt || nowIso(),
  );
  for (const [key, def] of Object.entries(COLLECTIONS)) {
    const stmt = db.prepare(INSERT_SQL[key]);
    for (const item of state[key]) {
      stmt.run(state.workspaceId, item.id, JSON.stringify(item), ...def.values(item));
    }
  }
}

function ensureLegacyMigrated(db, root) {
  if (getMeta(db, 'legacy_migrated_at')) return;
  const wsDir = path.join(root, 'workspaces');
  const files = fs.existsSync(wsDir)
    ? fs.readdirSync(wsDir).filter((f) => f.endsWith('.json')).sort()
    : [];
  if (files.length === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      setMeta(db, 'schema_version', SCHEMA_VERSION);
      setMeta(db, 'legacy_migrated_at', nowIso());
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw error;
    }
    return;
  }
  const existing = Number(db.prepare('SELECT count(*) AS n FROM workspaces').get().n) || 0;
  if (existing > 0) {
    throw new Error('workspace-hub: hub.sqlite already has workspace data while legacy JSON files are still present; refusing to guess. Move legacy files to backups manually.');
  }
  const loaded = [];
  for (const file of files) {
    const full = path.join(wsDir, file);
    const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (!raw || typeof raw !== 'object' || typeof raw.workspaceId !== 'string' || !raw.workspaceId) {
      throw new Error(`workspace-hub: legacy file ${file} has no workspaceId; migration aborted, original files kept.`);
    }
    const state = normalizeState(raw, raw.workspaceId);
    if (state.events.length > EVENT_LIMIT) state.events = state.events.slice(-EVENT_LIMIT);
    loaded.push({ file, state });
  }
  const backupDir = copyLegacyBackup(root, files);
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { state } of loaded) insertAllRows(db, state);
    for (const { file, state } of loaded) {
      const { state: actual } = readState(db, state.workspaceId);
      const sameShape = ['modules', 'requirements', 'tasks', 'memories', 'taskMemories', 'sessionRecords', 'sessionLinks', 'sessionMemories', 'taskNotes', 'inboxMessages', 'events'].every((key) => JSON.stringify(actual[key]) === JSON.stringify(state[key]));
      const counterKeys = new Set([...Object.keys(actual.counters || {}), ...Object.keys(state.counters || {})]);
      const sameCounters = [...counterKeys].every((k) => Number(actual.counters[k] || 0) === Number(state.counters[k] || 0));
      const sameMeta = actual.revision === (Number(state.revision) || 0) && sameCounters;
      if (!sameShape || !sameMeta) throw new Error(`workspace-hub: migration verification failed for ${file}; no data was switched, original JSON files kept.`);
    }
    setMeta(db, 'schema_version', SCHEMA_VERSION);
    setMeta(db, 'legacy_migrated_at', nowIso());
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw new Error(`${error?.message || error} (backup kept at ${backupDir})`);
  }
  for (const file of files) rmQuiet(path.join(wsDir, file));
}

function migrateV2ToV3(db) {
  // schemaSql() has already created the v3 tables/indexes. v2 data is carried
  // through untouched; only the schema marker and workspace defaults change.
  db.exec('BEGIN IMMEDIATE');
  try {
    setMeta(db, 'schema_version', SCHEMA_VERSION);
    setMeta(db, 'schema_migrated_at', nowIso());
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}

function ensureWorkspaceModesInitialized(db) {
  if (getMeta(db, 'workspace_modes_initialized')) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT OR IGNORE INTO workspace_modes (workspace_id, mode, updated_at) SELECT workspace_id, ?, ? FROM workspaces').run('manual', nowIso());
    setMeta(db, 'workspace_modes_initialized', nowIso());
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}

function getDb() {
  const root = dataRoot();
  if (dbHandle && dbRoot === root) return dbHandle;
  if (dbHandle) {
    try { dbHandle.close(); } catch { /* ignore */ }
    dbHandle = null;
    dbRoot = '';
    snapshots.clear();
  }
  fs.mkdirSync(path.join(root, 'workspaces'), { recursive: true });
  const file = path.join(root, DB_FILE);
  const existed = fs.existsSync(file);
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = FULL');
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec(schemaSql());
    const version = getMeta(db, 'schema_version');
    if (version !== undefined && version !== SCHEMA_VERSION) {
      if (version === '2') {
        migrateV2ToV3(db);
      } else {
        throw new Error(`workspace-hub: hub.sqlite schema version ${version} is not supported by this plugin build (expects ${SCHEMA_VERSION}). Backup and migrate explicitly.`);
      }
    }
    dbRoot = root;
    dbHandle = db;
    ensureLegacyMigrated(db, root);
    ensureWorkspaceModesInitialized(db);
    return db;
  } catch (error) {
    try { db.close(); } catch { /* ignore */ }
    if (dbHandle === db) { dbHandle = null; dbRoot = ''; }
    throw new Error(`${error?.message || error}${existed ? '' : ''}`);
  }
}

export function closeDatabase() {
  if (dbHandle) dbHandle.close();
  dbHandle = null;
  dbRoot = '';
  snapshots.clear();
}

export async function loadState(workspaceId) {
  const db = getDb();
  const { state, snap } = readState(db, workspaceId);
  snapshots.set(workspaceId, snap);
  delegatedBaselines.set(state, { signature: delegatedRecordsSignature(snap.delegatedReviewPolicies), revision: state.revision });
  return state;
}

function artifactDraftFromRow(row) {
  return row ? { ...JSON.parse(row.data_json), id: row.id, draftVersion: row.draft_version, removedAt: row.removed_at, revokedAt: row.revoked_at } : null;
}

export function listArtifactDrafts(workspaceId, taskId) {
  return getDb().prepare('SELECT id, draft_version, data_json, removed_at, revoked_at FROM artifact_drafts WHERE workspace_id = ? AND task_id = ? ORDER BY rowid')
    .all(workspaceId, taskId).map(artifactDraftFromRow);
}

export function getArtifactDraft(workspaceId, taskId, id) {
  return artifactDraftFromRow(getDb().prepare('SELECT id, draft_version, data_json, removed_at, revoked_at FROM artifact_drafts WHERE workspace_id = ? AND task_id = ? AND id = ?')
    .get(workspaceId, taskId, id));
}

function artifactSnapshotFromRow(row) {
  return row ? { ...JSON.parse(row.data_json), id: row.artifact_id, ...(row.bytes === undefined ? {} : { bytes: Buffer.from(row.bytes) }) } : null;
}

const readableArtifactSnapshots = `FROM artifact_snapshots s JOIN artifact_drafts d
  ON d.workspace_id = s.workspace_id AND d.task_id = s.task_id AND d.id = s.artifact_id
  WHERE s.workspace_id = ? AND s.task_id = ? AND s.submission_version = ? AND d.revoked_at IS NULL`;

export function listArtifactSnapshots(workspaceId, taskId, submissionVersion) {
  return getDb().prepare(`SELECT s.artifact_id, s.data_json ${readableArtifactSnapshots} ORDER BY s.position`)
    .all(workspaceId, taskId, submissionVersion).map(artifactSnapshotFromRow);
}

export function getArtifactSnapshot(workspaceId, taskId, submissionVersion, id) {
  return artifactSnapshotFromRow(getDb().prepare(`SELECT s.artifact_id, s.data_json, s.bytes ${readableArtifactSnapshots} AND s.artifact_id = ?`)
    .get(workspaceId, taskId, submissionVersion, id));
}

function applyArtifactWrite(db, workspaceId, write) {
  if (!write) return;
  if (!db.prepare('SELECT mode FROM workspace_modes WHERE workspace_id = ?').get(workspaceId)) {
    throw new HubError('该工作区不再由任务中心管理。本次未保存成果。', 'workspace/not-managed', 403);
  }
  const { taskId, entry, at } = write;
  const stale = () => new HubError('成果登记已变化。请重新查看草稿和权限。', 'artifact/draft-stale', 409);
  switch (write.kind) {
    case 'register':
      db.prepare(`INSERT INTO artifact_drafts (workspace_id, task_id, id, draft_version, data_json)
        VALUES (?, ?, ?, ?, ?)`).run(workspaceId, taskId, entry.id, entry.draftVersion, JSON.stringify(entry));
      return;
    case 'refresh': {
      const res = db.prepare(`UPDATE artifact_drafts SET draft_version = ?, data_json = ?
        WHERE workspace_id = ? AND task_id = ? AND id = ? AND draft_version = ? AND revoked_at IS NULL AND removed_at IS NULL`)
        .run(entry.draftVersion, JSON.stringify(entry), workspaceId, taskId, entry.id, write.expectedVersion);
      if (!res.changes) throw stale();
      return;
    }
    case 'remove': {
      const res = db.prepare(`UPDATE artifact_drafts SET removed_at = ?
        WHERE workspace_id = ? AND task_id = ? AND id = ? AND draft_version = ? AND revoked_at IS NULL AND removed_at IS NULL`)
        .run(at, workspaceId, taskId, write.id, write.expectedVersion);
      if (!res.changes) throw stale();
      return;
    }
    case 'revoke': {
      const res = db.prepare(`UPDATE artifact_drafts SET revoked_at = ?
        WHERE workspace_id = ? AND task_id = ? AND id = ? AND revoked_at IS NULL`)
        .run(at, workspaceId, taskId, write.id);
      if (!res.changes) throw stale();
      return;
    }
    case 'freeze': {
      const { submissionVersion, retainedVersions, entries, maxWorkspaceBytes } = write;
      // Apply the same history window as task.submissions, and never delete a different task's files.
      const prune = db.prepare('DELETE FROM artifact_snapshots WHERE workspace_id = ? AND task_id = ? AND submission_version = ?');
      const versionRows = db.prepare('SELECT DISTINCT submission_version AS version FROM artifact_snapshots WHERE workspace_id = ? AND task_id = ?')
        .all(workspaceId, taskId);
      const retained = new Set(retainedVersions);
      for (const { version } of versionRows) if (!retained.has(version)) prune.run(workspaceId, taskId, version);
      if (!entries.length) return;
      const used = db.prepare('SELECT coalesce(sum(length(bytes)), 0) AS count FROM artifact_snapshots WHERE workspace_id = ?').get(workspaceId).count;
      if (used + entries.reduce((sum, item) => sum + item.bytes.length, 0) > maxWorkspaceBytes) {
        throw new HubError('固定成果超过工作区存储上限。本次未提交任何选中成果。', 'artifact/workspace-limit', 413);
      }
      const current = db.prepare(`SELECT draft_version FROM artifact_drafts WHERE workspace_id = ? AND task_id = ? AND id = ?
        AND revoked_at IS NULL AND removed_at IS NULL`);
      const insert = db.prepare(`INSERT INTO artifact_snapshots (workspace_id, task_id, submission_version, artifact_id, position, data_json, bytes)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
      for (const [index, item] of entries.entries()) {
        const { bytes, ...snapshot } = item;
        const row = current.get(workspaceId, taskId, snapshot.id);
        if (!row || row.draft_version !== snapshot.draftVersion) throw stale();
        insert.run(workspaceId, taskId, submissionVersion, snapshot.id, index, JSON.stringify(snapshot), bytes);
      }
      return;
    }
    default:
      throw new Error('Unknown private artifact write');
  }
}

export async function saveState(state, artifactWrite, requireManaged = false) {
  if (!state || typeof state !== 'object' || !state.workspaceId) throw new Error('workspace-hub: saveState requires a state with workspaceId');
  state.updatedAt = nowIso();
  state.revision = (Number(state.revision) || 0) + 1;
  if (!Array.isArray(state.events)) state.events = [];
  if (state.events.length > EVENT_LIMIT) state.events = state.events.slice(-EVENT_LIMIT);
  state.modules = Array.isArray(state.modules) ? state.modules : [];
  state.requirements = Array.isArray(state.requirements) ? state.requirements : [];
  state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
  state.delegatedReviewPolicies = Array.isArray(state.delegatedReviewPolicies) ? state.delegatedReviewPolicies : [];
  state.memories = Array.isArray(state.memories) ? state.memories : [];
  state.taskMemories = Array.isArray(state.taskMemories) ? state.taskMemories : [];
  state.sessionRecords = Array.isArray(state.sessionRecords) ? state.sessionRecords : [];
  state.sessionLinks = Array.isArray(state.sessionLinks) ? state.sessionLinks : [];
  state.sessionMemories = Array.isArray(state.sessionMemories) ? state.sessionMemories : [];
  state.taskNotes = Array.isArray(state.taskNotes) ? state.taskNotes : [];
  state.inboxMessages = Array.isArray(state.inboxMessages) ? state.inboxMessages : [];
  const db = getDb();
  let snap = snapshots.get(state.workspaceId);
  if (!snap) {
    snap = readSnapshot(db, state.workspaceId);
    snapshots.set(state.workspaceId, snap);
  }
  const nextMaps = {};
  for (const [key, def] of Object.entries(COLLECTIONS)) {
    const map = new Map();
    for (const item of state[key]) {
      if (!item || typeof item.id !== 'string' || !item.id) {
        throw new Error(`workspace-hub: ${key} entry is missing an id`);
      }
      map.set(item.id, JSON.stringify(item));
    }
    nextMaps[key] = map;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    if (requireManaged && !db.prepare('SELECT 1 FROM workspace_modes WHERE workspace_id = ?').get(state.workspaceId)) {
      throw new HubError('该工作区不再由任务中心管理，本次未保存委托操作。', 'workspace/not-managed', 403);
    }
    const baseline = delegatedBaselines.get(state);
    if (baseline && storedDelegatedRecordsSignature(db, state.workspaceId) !== baseline.signature) {
      throw new HubError('工作区委托规则或功能验收范围已变化，请重新查看后重试。', 'delegated-review/stale-policy', 409);
    }
    if (baseline && requireManaged
      && (db.prepare('SELECT revision FROM workspaces WHERE workspace_id = ?').get(state.workspaceId)?.revision ?? 0) !== baseline.revision) {
      throw new HubError('工作区任务或提交已变化，本次委托操作未保存。', 'delegated-review/stale-workspace', 409);
    }
    const wsStmt = db.prepare(`INSERT INTO workspaces (workspace_id, revision, counters_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(workspace_id) DO UPDATE SET revision = excluded.revision, counters_json = excluded.counters_json, updated_at = excluded.updated_at`);
    wsStmt.run(
      state.workspaceId,
      state.revision,
      JSON.stringify(state.counters || {}),
      state.createdAt || nowIso(),
      state.updatedAt,
    );
    for (const [key, def] of Object.entries(COLLECTIONS)) {
      const insertStmt = db.prepare(INSERT_SQL[key]);
      const deleteStmt = db.prepare(`DELETE FROM ${def.table} WHERE workspace_id = ? AND id = ?`);
      const arr = state[key];
      for (const item of arr) {
        const json = nextMaps[key].get(item.id);
        if (snap[key] && snap[key].get(item.id) === json) continue;
        insertStmt.run(state.workspaceId, item.id, json, ...def.values(item));
      }
      for (const oldId of snap[key].keys()) {
        if (!nextMaps[key].has(oldId)) deleteStmt.run(state.workspaceId, oldId);
      }
    }
    applyArtifactWrite(db, state.workspaceId, artifactWrite);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
  snapshots.set(state.workspaceId, nextMaps);
  delegatedBaselines.set(state, { signature: delegatedRecordsSignature(nextMaps.delegatedReviewPolicies), revision: state.revision });
  return state;
}

export function nextId(state, area) {
  const counters = state.counters || (state.counters = {});
  const next = (Number(counters[area]) || 0) + 1;
  counters[area] = next;
  if (area === 'E') return `E-${String(next).padStart(4, '0')}`;
  return `${area}-${String(next).padStart(2, '0')}`;
}

export function addEvent(state, event) {
  const item = {
    id: nextId(state, 'E'),
    at: nowIso(),
    level: 'key',
    ...event,
  };
  state.events.push(item);
  if (state.events.length > EVENT_LIMIT) state.events.splice(0, state.events.length - EVENT_LIMIT);
  return item;
}

function settingsFile() {
  return path.join(dataRoot(), 'settings.json');
}

export async function loadSettings() {
  const raw = await readJson(settingsFile());
  return { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
}

export async function saveSettings(settings) {
  const clean = { ...DEFAULT_SETTINGS, ...settings, updatedAt: nowIso() };
  await writeJsonAtomic(settingsFile(), clean);
  return clean;
}

export function verKey(workspaceId) {
  return crypto.createHash('sha1').update(`ver:${String(workspaceId)}`).digest('hex');
}

export function listWorkspaceModes() {
  const db = getDb();
  const rows = db.prepare('SELECT workspace_id, mode, updated_at FROM workspace_modes ORDER BY workspace_id').all();
  const out = {};
  for (const row of rows) out[row.workspace_id] = { mode: row.mode, updatedAt: row.updated_at };
  return out;
}

export function getWorkspaceMode(workspaceId) {
  const db = getDb();
  const row = db.prepare('SELECT mode FROM workspace_modes WHERE workspace_id = ?').get(String(workspaceId || ''));
  return row ? row.mode : null;
}

export function setWorkspaceModes(changes) {
  const db = getDb();
  const now = nowIso();
  db.exec('BEGIN IMMEDIATE');
  try {
    const upsert = db.prepare(`INSERT INTO workspace_modes (workspace_id, mode, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(workspace_id) DO UPDATE SET mode = excluded.mode, updated_at = excluded.updated_at`);
    const remove = db.prepare('DELETE FROM workspace_modes WHERE workspace_id = ?');
    for (const [workspaceId, mode] of Object.entries(changes || {})) {
      if (mode === null || mode === undefined || mode === 'off' || mode === '') {
        const id = String(workspaceId);
        remove.run(id);
        for (const rowId of [delegateRowId, DEVELOPMENT_POLICY_ID]) {
          const raw = delegatedRuleRecord(db, id, rowId);
          if (raw === null) continue;
          // Leaving the managed workspace ends this grant. Adding it again is
          // not an authorization to revive it, even when the tasks are intact.
          let version = 0;
          try { version = JSON.parse(raw)?.version; } catch { /* refuse to preserve authority */ }
          const retired = { id: rowId, enabled: false, generation: crypto.randomUUID(),
            version: Number.isSafeInteger(version) && version > 0 && version < Number.MAX_SAFE_INTEGER ? version + 1 : 1,
            scopes: [], types: [], reviewerSessionIds: [], hardRules: [], updatedAt: now,
            ...(rowId === DEVELOPMENT_POLICY_ID ? { developmentScopes: [] } : {}) };
          db.prepare('UPDATE delegated_review_policies SET data_json = ? WHERE workspace_id = ? AND id = ?')
            .run(JSON.stringify(retired), id, rowId);
        }
      } else upsert.run(String(workspaceId), String(mode), now);
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
  return listWorkspaceModes();
}

export async function backupDatabase() {
  const db = getDb();
  const dir = path.join(dataRoot(), 'backups');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `hub-${stampForFile()}.sqlite`);
  await sqliteBackup(db, file);
  let size = 0;
  try { size = (await fsp.stat(file)).size; } catch { /* ignore */ }
  return { file, at: nowIso(), size };
}

export async function exportWorkspaceJson(workspaceId) {
  const state = await loadState(workspaceId);
  const { delegatedReviewPolicies: _rules, ...publicState } = state;
  const tasks = state.tasks.map((task) => {
    const { delegatedReview: _admission, ...publicTask } = task;
    const delegatedReview = delegatedAdmissionView(state, task);
    return { ...publicTask, ...(task.result ? { result: publicDelegatedResult(task.result) } : {}),
      ...(task.acceptanceReceipt ? { acceptanceReceipt: publicAcceptanceReceipt(task.acceptanceReceipt) } : {}),
      ...(Array.isArray(task.acceptanceReceiptHistory) ? { acceptanceReceiptHistory: task.acceptanceReceiptHistory.map(publicAcceptanceReceipt) } : {}),
      ...(Array.isArray(task.submissions) ? { submissions: task.submissions.map(publicDelegatedResult) } : {}),
      ...(delegatedReview ? { delegatedReview } : {}) };
  });
  const dir = path.join(dataRoot(), 'exports');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `workspace-${sha1Hex(workspaceId).slice(0, 12)}-${stampForFile()}.json`);
  await fsp.writeFile(file, JSON.stringify({ ...publicState, tasks }, null, 2), 'utf8');
  const size = (await fsp.stat(file)).size;
  return { file, at: nowIso(), size, workspaceId };
}

export function storageInfo() {
  const root = dataRoot();
  const db = getDb();
  return {
    backend: 'sqlite',
    file: path.join(root, DB_FILE),
    schemaVersion: getMeta(db, 'schema_version') || null,
    legacyMigratedAt: getMeta(db, 'legacy_migrated_at') || null,
  };
}
