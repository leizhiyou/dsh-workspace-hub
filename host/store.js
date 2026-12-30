import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { STORE_VERSION, DEFAULT_SETTINGS, nowIso } from './constants.js';

export function dataRoot() {
  return path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'workspace-hub');
}

function workspaceFile(workspaceId) {
  const key = crypto.createHash('sha1').update(String(workspaceId)).digest('hex').slice(0, 24);
  return path.join(dataRoot(), 'workspaces', `${key}.json`);
}

async function readJson(file) {
  try {
    const text = await fs.readFile(file, 'utf8');
    return JSON.parse(text);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

export function emptyState(workspaceId) {
  const at = nowIso();
  return {
    version: STORE_VERSION,
    workspaceId,
    createdAt: at,
    updatedAt: at,
    revision: 0,
    counters: { R: 0, T: 0, W: 0, TM: 0, M: 0, E: 0 },
    modules: [],
    requirements: [],
    tasks: [],
    memories: [],
    taskMemories: [],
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
    memories: Array.isArray(state.memories) ? state.memories : [],
    taskMemories: Array.isArray(state.taskMemories) ? state.taskMemories : [],
    events: Array.isArray(state.events) ? state.events : [],
  };
}

export async function loadState(workspaceId) {
  const raw = await readJson(workspaceFile(workspaceId));
  return normalizeState(raw, workspaceId);
}

export async function saveState(state) {
  state.updatedAt = nowIso();
  state.revision = (Number(state.revision) || 0) + 1;
  if (state.events.length > 3000) state.events = state.events.slice(-3000);
  await writeJsonAtomic(workspaceFile(state.workspaceId), state);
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
  if (state.events.length > 3000) state.events.splice(0, state.events.length - 3000);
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
