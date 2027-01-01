import { createHash, randomUUID } from 'node:crypto';
import { realpath } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { HubError, nowIso } from './constants.js';
import * as store from './store.js';
import { assertArtifactAuthority, MAX_ARTIFACT_FILE_BYTES, readArtifactSource, registerArtifactSource } from './artifact-source.js';

const LIMITS = Object.freeze({
  maxFileBytes: MAX_ARTIFACT_FILE_BYTES,
  maxSubmissionBytes: 24 * 1024 * 1024,
  maxWorkspaceBytes: 256 * 1024 * 1024,
  maxItems: 10,
});
const ACTIONS = new Set(['list', 'register', 'refresh', 'remove', 'revoke', 'locate', 'location', 'content']);
const AGENT_ACTIONS = new Set(['list', 'register', 'refresh', 'remove']);
const DRAFT_EDITS = new Set(['register', 'refresh', 'remove']);
const DECLARATIONS = new Set(['not_deployed', 'deployed', 'not_applicable']);
const ARTIFACT_ID = /^AF-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const canonicalPath = promisify(realpath.native);

const positive = (n) => Number.isSafeInteger(n) && n > 0;
const record = (v) => v && typeof v === 'object' && !Array.isArray(v);
const denied = () => new HubError('此成果不可访问或记录已失效。请刷新任务后核对访问权限。', 'artifact/unavailable', 404);
const invalid = (text) => new HubError(text, 'artifact/invalid-request', 400);
const stale = () => new HubError('所选草稿或来源已变化。请刷新该成果并重新选择；本次未保存。', 'artifact/draft-stale', 409);
const fileShape = (source) => Buffer.isBuffer(source?.bytes) && source.bytes.length === source.size && source.size <= LIMITS.maxFileBytes;

function text(value, limit, label) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit) throw invalid(`${label}须为不超过 ${limit} 个字符的文本。`);
  return value.trim();
}

export function normalizeDeliveryDisclosure(value) {
  if (value === undefined || value === null) return undefined;
  if (!record(value)) throw invalid('交付说明必须是对象。');
  if (Object.keys(value).some((key) => !['notDelivered', 'unverified', 'releaseDeclaration'].includes(key))) {
    throw invalid('交付说明包含未知字段。');
  }
  const notDelivered = text(value.notDelivered, 4000, '未交范围');
  const unverified = text(value.unverified, 4000, '未覆盖验证');
  const releaseDeclaration = value.releaseDeclaration ?? '';
  if (releaseDeclaration !== '' && !DECLARATIONS.has(releaseDeclaration)) throw invalid('请选择有效的发布说明。');
  if (!notDelivered && !unverified && !releaseDeclaration) return undefined;
  return {
    ...(notDelivered ? { notDelivered } : {}),
    ...(unverified ? { unverified } : {}),
    ...(releaseDeclaration ? { releaseDeclaration } : {}),
  };
}

function nameOf(source, custom) {
  const basename = String(source.path || '').split(/[\\/]/).pop() || '交付成果';
  return (custom || basename).replace(/[\\/\u0000-\u001f\u007f]/g, '_').slice(0, 180).toWellFormed();
}

// This is a preview hint, never an authority or the HTTP response's Content-Type.
function mediaTypeOf(origin, bytes) {
  const start = bytes.subarray(0, 16);
  if (start.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (start.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(start.toString('ascii', 0, 6))) return 'image/gif';
  if (start.toString('ascii', 0, 4) === 'RIFF' && start.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (/\.(txt|md|csv|tsv|json|ya?ml|log|js|mjs|ts|tsx|py|css|sh|ps1|toml)$/i.test(origin.path || '')) return 'text/plain';
  return 'application/octet-stream';
}

function owner(c) {
  return !c.agent && c.artifactOwner === true && c.actor?.kind === 'user';
}

function assertDraftRole(service, c, task) {
  if (!owner(c) && service.sessionRoleInTask(task, c.agent?.id) !== 'executor') throw denied();
}

function assertEditing(task) {
  if (task.archivedAt || task.status !== 'in_progress') {
    throw new HubError('只有未归档且正在执行的任务可以修改成果草稿。', 'artifact/draft-locked', 409);
  }
}

async function assertPrivateStorage(service, ws, task) {
  const unavailable = () => new HubError('成果副本必须留在工作区和任务工作树之外的私有数据目录。当前未启用文件访问。', 'artifact/storage-not-private', 409);
  try {
    const data = await canonicalPath(store.dataRoot());
    const currentRoot = service.workspaceInfo(ws).path;
    if (typeof currentRoot !== 'string' || !path.isAbsolute(currentRoot)) throw unavailable();
    const paths = new Set([currentRoot, task.worktree?.path, ...service.managedWorkspaces().map((item) => item.path)]);
    for (const root of paths) {
      if (typeof root !== 'string' || !path.isAbsolute(root)) continue;
      const actual = await canonicalPath(root).catch((error) => {
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return path.normalize(root);
        throw error;
      });
      const relative = path.relative(actual, data);
      if (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) throw unavailable();
    }
  } catch (error) {
    if (error instanceof HubError) throw error;
    throw unavailable();
  }
}

function draftMatches(draft, version) {
  return draft && !draft.revokedAt && !draft.removedAt && positive(version) && draft.draftVersion === version;
}

function hasSubmission(task, version) {
  return positive(version) && (task.result?.submissionVersion === version
    || (Array.isArray(task.submissions) && task.submissions.some((item) => item?.submissionVersion === version)));
}

function artifactEntry(workspaceId, task, payload, { bytes = false } = {}) {
  if (typeof payload.artifactId !== 'string' || !ARTIFACT_ID.test(payload.artifactId)) throw denied();
  if (payload.view === 'submission') {
    if (!hasSubmission(task, payload.submissionVersion)) throw denied();
    const item = bytes
      ? store.getArtifactSnapshot(workspaceId, task.id, payload.submissionVersion, payload.artifactId)
      : store.listArtifactSnapshots(workspaceId, task.id, payload.submissionVersion).find((row) => row.id === payload.artifactId);
    if (!item) throw denied();
    return item;
  }
  if (payload.view !== 'draft') throw denied();
  const draft = store.getArtifactDraft(workspaceId, task.id, payload.artifactId);
  if (!draftMatches(draft, payload.draftVersion)) throw denied();
  return draft;
}

async function checkCurrentAuthority(service, c, task, origin) {
  try {
    await assertArtifactAuthority(service, c, task, origin);
  } catch {
    // Do not leak filenames, storage paths, host identities or existence on rejected lookups.
    throw denied();
  }
}

function desktop(service, c) {
  if (!owner(c) || !c.artifactLocalDesktop) return null;
  try {
    const desktopFiles = service.ctx.get?.('desktopFiles');
    return desktopFiles?.canOpen?.() && desktopFiles.hostDesktop?.().available && typeof desktopFiles.open === 'function' ? desktopFiles : null;
  } catch { return null; }
}

async function matchingSource(service, c, task, entry) {
  const current = await readArtifactSource(service, c, task, entry.origin);
  if (!fileShape(current) || current.size !== entry.size || current.fingerprint !== entry.fingerprint) throw stale();
  return current;
}

async function projectEntry(service, c, task, entry, view) {
  await checkCurrentAuthority(service, c, task, entry.origin);
  let locate = false;
  if (desktop(service, c)) {
    try { locate = Boolean((await matchingSource(service, c, task, entry)).absolutePath); }
    catch { /* The original need not exist to use a saved snapshot. */ }
  }
  const canRead = owner(c);
  return {
    id: entry.id,
    name: entry.name,
    purpose: entry.purpose,
    kind: entry.origin.kind,
    ...(view === 'draft' ? { draftVersion: entry.draftVersion } : {}),
    size: entry.size,
    mediaType: entry.mediaType,
    capabilities: {
      preview: canRead && (entry.mediaType.startsWith('image/') || entry.mediaType === 'text/plain'),
      download: canRead,
      location: canRead,
      locate,
      revoke: canRead,
    },
  };
}

export async function prepareArtifactFreeze(service, c, task, selection, submissionVersion) {
  if (selection !== undefined && (!Array.isArray(selection) || selection.length > LIMITS.maxItems)) {
    throw invalid(`单次提交最多选择 ${LIMITS.maxItems} 项已登记成果。`);
  }
  const entries = [];
  if (selection?.length) {
    assertDraftRole(service, c, task);
    assertEditing(task);
    await assertPrivateStorage(service, c.ws, task);
    const selected = new Set();
    let totalBytes = 0;
    for (const item of selection) {
      if (!record(item) || typeof item.id !== 'string' || !ARTIFACT_ID.test(item.id) || !positive(item.draft_version) || selected.has(item.id)) {
        throw invalid('请提供各不相同的成果登记标识与有效草稿版本。');
      }
      selected.add(item.id);
      const draft = store.getArtifactDraft(c.ws.id, task.id, item.id);
      if (!draftMatches(draft, item.draft_version)) throw stale();
      await checkCurrentAuthority(service, c, task, draft.origin);
      let current;
      try { current = await matchingSource(service, c, task, draft); }
      catch (error) {
        const code = error instanceof HubError ? error.code : 'artifact/source-unavailable';
        throw new HubError(`第 ${selected.size} 项成果无法固定。请核对来源并刷新草稿；本次未提交。`, code || 'artifact/source-unavailable', 409);
      }
      totalBytes += current.size;
      if (totalBytes > LIMITS.maxSubmissionBytes) throw new HubError('超过单次提交的成果总量上限，本次未提交。', 'artifact/submission-limit', 413);
      const { removedAt, revokedAt, ...entry } = draft;
      entries.push({ ...entry, bytes: current.bytes });
    }
  }
  // No file metadata or selected IDs go into the generic task, result, memory, export or event model.
  const retainedVersions = [submissionVersion, ...(task.submissions || []).map((item) => item.submissionVersion)].filter(positive);
  return { kind: 'freeze', taskId: task.id, entries, submissionVersion, retainedVersions, maxWorkspaceBytes: LIMITS.maxWorkspaceBytes };
}

export async function handleArtifactRequest(service, workspaceId, action, payload, context = {}) {
  if (!ACTIONS.has(action) || !record(payload)) throw invalid('成果操作不受支持。');
  if (context.agent ? !AGENT_ACTIONS.has(action) : context.artifactOwner !== true) throw denied();
  const ws = context.agent ? await service.resolveWorkspaceForAgent(context.agent) : service.findWorkspace(workspaceId);
  return service.withLock(ws.id, async () => {
    service.requireManagedWorkspace(ws.id);
    const state = await store.loadState(ws.id);
    const c = {
      ws,
      state,
      agent: context.agent || null,
      actor: context.agent ? null : { kind: 'user', label: '你' },
      artifactOwner: context.artifactOwner === true,
      artifactLocalDesktop: context.artifactLocalDesktop === true,
      signal: context.signal,
    };
    const task = state.tasks.find((item) => item.id === payload.taskId);
    if (!task) throw denied();
    if (c.agent) assertDraftRole(service, c, task);
    if (DRAFT_EDITS.has(action)) {
      assertDraftRole(service, c, task);
      assertEditing(task);
    }
    await assertPrivateStorage(service, ws, task);

    if (action === 'list') {
      const view = payload.view ?? 'draft';
      if (view !== 'draft' && view !== 'submission') throw invalid('请选择草稿或提交版本。');
      if (view === 'submission' && !owner(c)) throw denied();
      const submissionVersion = view === 'submission' ? payload.submissionVersion ?? null : null;
      if (submissionVersion !== null && !hasSubmission(task, submissionVersion)) throw denied();
      const rows = view === 'draft'
        ? store.listArtifactDrafts(ws.id, task.id).filter((item) => !item.removedAt && !item.revokedAt)
        : submissionVersion === null ? [] : store.listArtifactSnapshots(ws.id, task.id, submissionVersion);
      const items = [];
      for (const row of rows) {
        try { items.push(await projectEntry(service, c, task, row, view)); }
        catch (error) { if (error?.code !== 'artifact/unavailable') throw error; }
      }
      service.requireManagedWorkspace(ws.id);
      return { view, submissionVersion, items, limits: LIMITS };
    }

    if (action === 'register') {
      if (!record(payload.source)) throw invalid('请提供工作区内的文件或固定 Git 引用。');
      const active = store.listArtifactDrafts(ws.id, task.id);
      if (active.filter((item) => !item.removedAt && !item.revokedAt).length >= LIMITS.maxItems) {
        throw new HubError(`任务最多保留 ${LIMITS.maxItems} 项成果草稿。`, 'artifact/draft-limit', 413);
      }
      const customName = text(payload.name, 180, '成果名称');
      const purpose = text(payload.purpose, 1000, '成果用途');
      const source = await registerArtifactSource(service, c, task, payload.source);
      if (!fileShape(source)) throw invalid('文件超出成果大小限制或无法完整读取。');
      if (active.some((item) => item.revokedAt && JSON.stringify(item.origin) === JSON.stringify(source.origin))) throw denied();
      const entry = {
        id: `AF-${randomUUID()}`,
        draftVersion: 1,
        name: nameOf(source.origin, customName),
        purpose,
        origin: source.origin,
        size: source.size,
        fingerprint: source.fingerprint,
        mediaType: mediaTypeOf(source.origin, source.bytes),
        registeredAt: nowIso(),
        registeredBy: c.agent?.id || 'user',
      };
      const item = await projectEntry(service, c, task, entry, 'draft');
      await store.saveState(state, { kind: 'register', taskId: task.id, entry });
      return { item, limits: LIMITS };
    }

    if (action === 'refresh' || action === 'remove') {
      const draft = artifactEntry(ws.id, task, { ...payload, view: 'draft' });
      await checkCurrentAuthority(service, c, task, draft.origin);
      if (action === 'remove') {
        await store.saveState(state, { kind: 'remove', taskId: task.id, id: draft.id, expectedVersion: draft.draftVersion, at: nowIso() });
        return { removed: true };
      }
      const source = await readArtifactSource(service, c, task, draft.origin);
      if (!fileShape(source)) throw invalid('文件超出成果大小限制或无法完整读取。');
      const { removedAt, revokedAt, ...oldFields } = draft;
      const updated = {
        ...oldFields,
        draftVersion: draft.draftVersion + 1,
        size: source.size,
        fingerprint: source.fingerprint,
        mediaType: mediaTypeOf(draft.origin, source.bytes),
        refreshedAt: nowIso(),
      };
      const item = await projectEntry(service, c, task, updated, 'draft');
      await store.saveState(state, { kind: 'refresh', taskId: task.id, entry: updated, expectedVersion: draft.draftVersion });
      return { item, limits: LIMITS };
    }

    if (!owner(c)) throw denied();
    const item = artifactEntry(ws.id, task, payload, { bytes: action === 'content' });
    await checkCurrentAuthority(service, c, task, item.origin);
    service.requireManagedWorkspace(ws.id);
    if (action === 'revoke') {
      // Owner-only audit is recorded in the private ledger, without leaking the item into task history.
      await store.saveState(state, { kind: 'revoke', taskId: task.id, id: item.id, at: nowIso() });
      return { revoked: true };
    }
    if (action === 'location') {
      const location = item.origin.kind === 'git'
        ? `Git ${item.origin.commit} · ${item.origin.path}` : `任务文件 · ${item.origin.path}`;
      return { location };
    }
    if (action === 'locate') {
      const native = desktop(service, c);
      if (!native) throw new HubError('当前连接不能打开本机文件夹。请改用下载。', 'artifact/desktop-unavailable', 409);
      const current = await matchingSource(service, c, task, item);
      if (!current.absolutePath) throw new HubError('无法定位同版源文件。请改用下载。', 'artifact/desktop-unavailable', 409);
      service.requireManagedWorkspace(ws.id);
      const result = await native.open({ path: current.absolutePath, action: 'reveal' }, c.signal ?? new AbortController().signal);
      if (!result?.opened) throw new HubError('系统没有确认打开文件夹。', 'artifact/desktop-unavailable', 409);
      return { located: true };
    }
    if (action === 'content') {
      const bytes = payload.view === 'submission' ? item.bytes : (await matchingSource(service, c, task, item)).bytes;
      if (!Buffer.isBuffer(bytes) || bytes.length !== item.size || createHash('sha256').update(bytes).digest('hex') !== item.fingerprint) {
        throw new HubError('固定成果已不可用；未提供替代文件。', 'artifact/snapshot-invalid', 409);
      }
      service.requireManagedWorkspace(ws.id);
      return { name: item.name, bytes };
    }
    throw invalid('成果操作不受支持。');
  });
}
