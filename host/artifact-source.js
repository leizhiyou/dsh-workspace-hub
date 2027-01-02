import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants as fsConstants, realpath as fsRealpath } from 'node:fs';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify, TextDecoder } from 'node:util';
import { HubError } from './constants.js';

export const MAX_ARTIFACT_FILE_BYTES = 8 * 1024 * 1024;
const MAX_METADATA_BYTES = 64 * 1024;
const MAX_TREE_BYTES = 2 * 1024 * 1024;
const MAX_OBJECT_ENTRIES = 100_000;
// Independently bound the proof, raw object work and returned text. Large or
// incomplete ranges must use a different review flow, not a partial diff.
const CODE_REVIEW_LIMITS = Object.freeze({
  commits: 128, objects: 1024, treeEntries: 20_000, depth: 64, files: 128,
  blobBytes: 256 * 1024, textBytes: 1024 * 1024, metadataBytes: 8 * 1024 * 1024,
});
const CODE_REVIEW_REGULAR_MODES = new Set(['100644', '100755']);
const PROJECT_DECLARATION = '.dsh-review-scope.json';
const PROJECT_CATALOG_LIMITS = Object.freeze({ entries: 1024, declarations: 32, bytes: 64 * 1024 });
const REALPATH = promisify(fsRealpath.native);
const EXEC_FILE = promisify(execFile);
const IS_WIN = process.platform === 'win32';
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const FULL_OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(?:[. ]|$)/iu;
const SHORT_WIN_NAME = /^[^ .~]{1,6}~[0-9]{1,6}(?:\.[^. ]{1,3})?$/iu;

const invalid = () => new HubError('交付物来源格式无效。', 'artifact/source-invalid', 400);
const denied = () => new HubError('交付物来源不在当前授权的工作区或任务 worktree 中。', 'artifact/source-denied', 403);
const unverified = () => new HubError('无法确认当前会话的本地文件授权。', 'artifact/source-unverified', 403);
const unsupportedHost = () => new HubError('无法验证执行主机的文件实际路径；交付物目前只支持本地来源。', 'artifact/source-host-unavailable', 403);
const missing = () => new HubError('交付物的原始文件或 Git 对象已不存在。', 'artifact/source-missing', 404);
const changed = () => new HubError('交付物来源在读取期间发生变化，请重试。', 'artifact/source-changed', 409);
const tooLarge = () => new HubError('交付物超过 8 MiB 上限。', 'artifact/source-too-large', 413);
const unavailable = () => new HubError('无法读取交付物的原始来源。', 'artifact/source-unavailable', 409);
const codeReviewTooLarge = () => new HubError('代码评审证据超出读取上限。', 'artifact/source-too-large', 413);

function absent(error) {
  return error?.code === 'ENOENT' || error?.code === 'ENOTDIR';
}

async function sanitizeErrors(run) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HubError) throw error;
    if (absent(error)) throw missing();
    if (error?.code === 'ELOOP') throw denied();
    // Native errors (including Git stderr/command lines) can include private paths.
    throw unavailable();
  }
}

function checkText(value) {
  if (typeof value !== 'string' || !value.trim() || !value.isWellFormed()
      || Buffer.byteLength(value) > 4096 || /[\x00-\x1f\x7f]/u.test(value)) throw invalid();
}

function nativePath(value, requireAbsolute = true) {
  checkText(value);
  // Reject UNC, Win32 device/namespace paths, drive-relative paths, and other host syntaxes.
  const absolute = IS_WIN ? /^[a-z]:[/\\]/iu.test(value) : value.startsWith('/') && !value.startsWith('//');
  if (requireAbsolute && !absolute) throw invalid();
  if (!absolute && /^[\\/]/u.test(value)) throw invalid();
  if (!IS_WIN && value.includes('\\')) throw invalid();
  const body = IS_WIN && absolute ? value.slice(3) : value;
  if (body.includes(':')) throw invalid();
  const parts = body.split(IS_WIN ? /[\\/]/u : '/');
  for (const part of parts) {
    if (part === '..' || (IS_WIN && part && part !== '.'
        && (/[. ]$/u.test(part) || /[<>"|?*]/u.test(part) || WINDOWS_DEVICE.test(part)))) throw invalid();
  }
  let normalized = path.normalize(value);
  const root = path.parse(normalized).root;
  if (normalized.length > root.length && normalized.endsWith(path.sep)) normalized = normalized.slice(0, -1);
  return normalized;
}

function resolveLocal(value, base) {
  const normalized = nativePath(value, false);
  return path.isAbsolute(normalized) ? normalized : path.join(base, normalized);
}

function relativeBelow(parent, child) {
  const relative = path.relative(parent, child);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return null;
  return relative;
}

// Windows path.relative folds case even for case-sensitive directories. For paths after
// native realpath, compare their actual component spellings (except the drive letter).
function canonicalKey(p) {
  return IS_WIN ? p[0].toUpperCase() + p.slice(1) : p;
}

function withinCanonical(parent, child) {
  const key = canonicalKey(parent);
  const target = canonicalKey(child);
  return target === key || target.startsWith(key.endsWith(path.sep) ? key : `${key}${path.sep}`);
}

function rebase(target, spelling, real) {
  const relative = relativeBelow(spelling, target);
  return relative === null ? target : path.join(real, relative);
}

function gitPath(value) {
  checkText(value);
  if (/[\\:]/u.test(value) || value.split('/').some((part) => !part || part === '.' || part === '..'
    || part.toLowerCase() === '.git')) throw invalid();
  return value;
}

function isGitMetadata(relative) {
  return relative.split(path.sep).some((part) => part.toLowerCase() === '.git');
}

function configuredDirectory(value) {
  if (!value?.trim()) return null;
  if (value === '~' || value.startsWith('~/') || (IS_WIN && value.startsWith('~\\'))) {
    return nativePath(path.resolve(os.homedir(), value === '~' ? '' : value.slice(2)));
  }
  return nativePath(path.resolve(value));
}

async function protectedDirectories() {
  const defaultHome = path.join(os.homedir(), '.dsh');
  const selected = [configuredDirectory(process.env.DSH_HOME) ?? defaultHome,
    ...['DSH_PROFILE_DIR', 'DSH_DATA_DIR', 'DSH_SESSIONS_DIR', 'DSH_AGENTS_HOME']
      .map((key) => configuredDirectory(process.env[key])).filter(Boolean)];
  const directories = new Set([defaultHome, ...selected]);
  if (!IS_WIN) for (const special of ['/dev', '/proc', '/sys']) directories.add(special);
  for (const dir of new Set(selected)) {
    try {
      directories.add(nativePath(await REALPATH(dir)));
    } catch (error) {
      if (!absent(error)) throw unverified();
    }
  }
  return [...directories];
}

function notProtected(directories, candidate) {
  if (directories.some((dir) => relativeBelow(dir, candidate) !== null)) throw denied();
}

function identity(stat) {
  if (stat.ino === 0n) throw unverified();
  return `${stat.dev}:${stat.ino}:${stat.birthtimeNs}`;
}

async function verifyDirectorySpelling(lexical, real) {
  if (lexical === real) return;
  if (!IS_WIN) throw denied();
  if (lexical.toLowerCase() === real.toLowerCase()) return;
  const requestedDrive = path.parse(lexical).root;
  let canonicalParent = path.parse(real).root;
  const requested = lexical.slice(requestedDrive.length).split(path.sep);
  const canonical = real.slice(canonicalParent.length).split(path.sep);
  if (requestedDrive.toLowerCase() !== canonicalParent.toLowerCase() || requested.length !== canonical.length) throw denied();
  for (const [index, component] of requested.entries()) {
    const long = canonical[index];
    if (component.toLowerCase() !== long.toLowerCase()) {
      if (!SHORT_WIN_NAME.test(component)) throw denied();
      // A genuine 8.3 alias is not enumerated as its own directory entry.
      // A junction given a short-looking name is. Some Windows backends
      // report a junction as a directory even to lstat/readlink.
      let count = 0;
      let found = false;
      for await (const entry of await fs.opendir(canonicalParent)) {
        if (++count > 4096) throw unverified();
        if (entry.name.toLowerCase() === component.toLowerCase()) throw denied();
        if (entry.name === long) found = true;
      }
      if (!found || canonicalKey(nativePath(await REALPATH(path.join(canonicalParent, component))))
        !== canonicalKey(path.join(canonicalParent, long))) throw denied();
    }
    canonicalParent = path.join(canonicalParent, long);
  }
}

async function directoryAnchor(spelling, protectedRoots) {
  const lexical = nativePath(spelling);
  notProtected(protectedRoots, lexical);
  const drive = path.parse(lexical).root;
  const parts = lexical.slice(drive.length).split(path.sep).filter(Boolean);
  if (parts.length > 128) throw unverified();
  let cursor = drive;
  let checked = await fs.lstat(cursor, { bigint: true });
  if (!checked.isDirectory()) throw denied();
  for (const part of parts) {
    cursor = path.join(cursor, part);
    checked = await fs.lstat(cursor, { bigint: true });
    // A Windows short path names a directory directly, unlike a junction.
    // Do not allow a newly linked ancestor to redefine a registry anchor.
    if (!checked.isDirectory()) throw denied();
  }
  const real = nativePath(await REALPATH(lexical));
  notProtected(protectedRoots, real);
  await verifyDirectorySpelling(lexical, real);
  const stat = await fs.lstat(real, { bigint: true });
  if (!stat.isDirectory() || identity(checked) !== identity(stat)) throw changed();
  return { path: real, stat, identity: identity(stat) };
}

// A trusted scope/checkout spelling may use an 8.3 Windows ancestor. Resolve
// that ancestor physically even when the last components disappeared. Never
// use the resulting synthetic path for a content read.
async function canonicalMissing(spelling, protectedRoots) {
  let current = spelling;
  const suffix = [];
  while (suffix.length < 128) {
    notProtected(protectedRoots, current);
    try {
      const ancestor = await directoryAnchor(current, protectedRoots);
      const result = path.join(ancestor.path, ...suffix);
      notProtected(protectedRoots, result);
      return result;
    } catch (error) {
      if (!absent(error) || path.dirname(current) === current) throw error;
      // Do not treat a dangling symlink or a non-directory as mere absence.
      const known = await fs.lstat(current).then(() => true, (failure) => absent(failure) ? false : Promise.reject(failure));
      if (known) throw denied();
      suffix.unshift(path.basename(current));
      current = path.dirname(current);
    }
  }
  throw unverified();
}

async function inspectMember(root, target, protectedRoots, { directory = false, metadata = false } = {}) {
  const lexical = nativePath(target);
  const relative = relativeBelow(root.path, lexical);
  if (relative === null || (!relative && !directory) || (!metadata && isGitMetadata(relative))) throw denied();
  notProtected(protectedRoots, lexical);
  const rootStat = await fs.lstat(root.path, { bigint: true });
  if (!rootStat.isDirectory() || identity(rootStat) !== root.identity) throw changed();
  let cursor = root.path;
  let stat = rootStat;
  const parts = relative ? relative.split(path.sep) : [];
  for (const [index, part] of parts.entries()) {
    cursor = path.join(cursor, part);
    stat = await fs.lstat(cursor, { bigint: true });
    if (stat.dev !== rootStat.dev || (index === parts.length - 1 && !directory
      ? !stat.isFile() || stat.nlink !== 1n
      : !stat.isDirectory())) throw denied();
  }
  const real = nativePath(await REALPATH(cursor));
  if (!withinCanonical(root.path, real) || (!metadata && isGitMetadata(path.relative(root.path, real)))) throw denied();
  notProtected(protectedRoots, real);
  if (identity(await fs.lstat(real, { bigint: true })) !== identity(stat)) throw changed();
  return { path: real, stat, identity: identity(stat) };
}

function sameFileVersion(a, b) {
  return a.isFile() && a.nlink === 1n && identity(a) === identity(b)
    && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

async function readMember(root, target, protectedRoots, { cap = MAX_ARTIFACT_FILE_BYTES, metadata = false } = {}) {
  const before = await inspectMember(root, target, protectedRoots, { metadata });
  if (before.stat.size > BigInt(cap)) throw cap === MAX_ARTIFACT_FILE_BYTES ? tooLarge() : denied();
  // workspaceFiles.readBytes reopens by pathname. For the established local host,
  // bind the independently checked identity to the actual descriptor before I/O.
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0);
  const handle = await fs.open(before.path, flags);
  try {
    const opened = await handle.stat({ bigint: true });
    if (!sameFileVersion(opened, before.stat)) throw changed();
    const afterOpen = await inspectMember(root, target, protectedRoots, { metadata });
    if (!sameFileVersion(opened, afterOpen.stat)) throw changed();
    // Read at most the originally verified size and one EOF probe, even if the file grows.
    const data = Buffer.allocUnsafe(Number(opened.size));
    for (let offset = 0; offset < data.length;) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset, offset);
      if (!bytesRead) throw changed();
      offset += bytesRead;
    }
    const extra = await handle.read(Buffer.alloc(1), 0, 1, data.length);
    const final = await inspectMember(root, target, protectedRoots, { metadata });
    if (extra.bytesRead || !sameFileVersion(await handle.stat({ bigint: true }), opened)
      || !sameFileVersion(final.stat, opened) || canonicalKey(final.path) !== canonicalKey(before.path)) throw changed();
    return { bytes: data, absolutePath: before.path };
  } finally {
    await handle.close();
  }
}

async function localScope(service, c) {
  // No session ID in a request payload may supply authority. The other call path
  // is an already authenticated owner route, which uses the registry root below.
  if (c.agent == null) return null;
  if (typeof c.agent.id !== 'string' || !c.agent.id) throw unverified();
  let scope;
  try {
    const files = service.ctx.get ? service.ctx.get('workspaceFiles') : service.ctx.workspaceFiles;
    scope = await files?.scopeOf(c.agent.id, AbortSignal.timeout(5_000));
  } catch {
    throw unverified();
  }
  if (scope?.sessionId !== c.agent.id || !Array.isArray(scope.roots) || !scope.roots.length) throw unverified();
  if (scope.roots.some((binding) => binding?.host?.kind === 'exec-host')) throw unsupportedHost();
  if (scope.roots.length !== 1 || scope.roots[0]?.host?.kind !== 'local'
      || scope.roots[0].host.id !== undefined) throw unverified();
  try {
    return nativePath(scope.roots[0].rootDir);
  } catch {
    throw unverified();
  }
}

async function workspaceAuthority(service, c) {
  const scopePath = await localScope(service, c);
  const info = service.workspaceInfo(c.ws);
  if (!c.ws?.id || info?.id !== c.ws.id || !info.path) throw denied();
  // In rc.2 WorkspaceRegistry environments are local directory resources;
  // their main path is not a remote WorkspaceLocation. Check the actual
  // default environment rather than applying an owner session's cwd/host.
  const environmentId = c.ws.defaultEnvironmentId;
  const environment = service.ctx.workspaceRegistry?.environments?.get?.(environmentId);
  const main = environment?.resources?.[0];
  if (!environmentId || environment?.id !== environmentId || !main || main.kind !== 'dir'
    || Object.keys(main).some((key) => key !== 'kind' && key !== 'path') || typeof main.path !== 'string') throw denied();
  const protectedRoots = await protectedDirectories();
  const stablePath = nativePath(info.path);
  let root;
  try {
    root = await directoryAnchor(stablePath, protectedRoots);
    const environmentRoot = await directoryAnchor(main.path, protectedRoots);
    if (canonicalKey(environmentRoot.path) !== canonicalKey(root.path) || environmentRoot.identity !== root.identity) throw denied();
  } catch (error) {
    if (absent(error)) throw denied();
    throw error;
  }
  return { root, stablePath, workspaceId: c.ws.id, environmentId, scopePath, protectedRoots };
}

function taskCheckout(task, authority) {
  const record = task?.worktree;
  if (!record?.path || !record?.repositoryRoot) return null;
  let checkoutPath;
  let repositoryRoot;
  try {
    checkoutPath = nativePath(record.path);
    repositoryRoot = rebase(nativePath(record.repositoryRoot), authority.stablePath, authority.root.path);
  } catch {
    return null;
  }
  // Only Hub's task record can designate a second root, and its repository
  // must be under the stable workspace, not an unrelated repository.
  if (relativeBelow(authority.root.path, repositoryRoot) === null
      || relativeBelow(checkoutPath, authority.root.path) !== null
      || relativeBelow(checkoutPath, repositoryRoot) !== null) return null;
  return { path: checkoutPath, repositoryRoot, createdAt: record.createdAt ?? null, cleaned: Boolean(record.cleanedAt) };
}

function checkedOutAs(record, saved) {
  return record && saved && path.relative(record.path, saved.path) === ''
    && path.relative(record.repositoryRoot, saved.repositoryRoot) === '' && record.createdAt === saved.createdAt;
}

function asMetadata(bytes) {
  try {
    return UTF8.decode(bytes);
  } catch {
    throw denied();
  }
}

function ordinaryCatalogConfig(text) {
  let section = '';
  let bareSeen = false;
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line || /^[#;]/u.test(line)) continue;
    // The catalog does not run Git or apply its configuration. If a checkout
    // cannot be classified from simple local metadata, leave it out.
    if (line.endsWith('\\')) throw denied();
    if (line.startsWith('[')) {
      const header = /^\[([a-z][a-z0-9-]*)(?:[ \t]+"(?:[^"\\]|\\["\\])*")?\][ \t]*(?:[#;].*)?$/iu.exec(line);
      if (!header) throw denied();
      section = header[1].toLowerCase();
      if (section === 'include' || section === 'includeif') throw denied();
      continue;
    }
    const setting = /^([a-z][a-z0-9-]*)[ \t]*(?:(?:=[ \t]*(.*))|(?:[#;].*))?$/iu.exec(line);
    if (!section || !setting) throw denied();
    const key = `${section}.${setting[1].toLowerCase()}`;
    if (key === 'core.worktree' || key === 'extensions.worktreeconfig') throw denied();
    if (key === 'core.bare') {
      if (bareSeen || !/^(?:(?:false|no|off|0)|"(?:false|no|off|0)")[ \t]*(?:[#;].*)?$/iu.test(setting[2] ?? '')) throw denied();
      bareSeen = true;
    }
  }
}

async function repositoryAt(authority, location, { fixedOnly = false } = {}) {
  const { root, protectedRoots } = authority;
  const repo = await inspectMember(root, location, protectedRoots, { directory: true });
  const gitDir = await inspectMember(repo, path.join(repo.path, '.git'), protectedRoots, { metadata: true, directory: true });
  // A main checkout must own its .git directory. A user path, .git pointer,
  // separate common directory, or bare ancestor repository cannot grant access.
  if (await fs.lstat(path.join(gitDir.path, 'commondir')).then(() => true, (error) => absent(error) ? false : Promise.reject(error))) {
    throw denied();
  }
  const headPath = path.join(gitDir.path, 'HEAD');
  if (fixedOnly) {
    if (gitDir.path !== path.join(repo.path, '.git')) throw denied();
    // Check for a normal checkout marker without reading its current ref.
    await inspectMember(gitDir, headPath, protectedRoots, { metadata: true });
  } else {
    const head = asMetadata((await readMember(gitDir, headPath, protectedRoots,
      { metadata: true, cap: MAX_METADATA_BYTES })).bytes).trim();
    if (!/^ref: refs\/[^\x00-\x20]+$/u.test(head) && !FULL_OID.test(head)) throw denied();
  }
  return { root: repo, gitDir };
}

function workspaceAnchor(authority) {
  return { workspaceId: authority.workspaceId, environmentId: authority.environmentId,
    workspaceRoot: authority.root.path, workspaceIdentity: authority.root.identity };
}

function repositoryAnchor(authority, repo) {
  return { ...workspaceAnchor(authority), repositoryRoot: repo.root.path,
    repositoryIdentity: repo.root.identity, gitIdentity: repo.gitDir.identity };
}

async function projectCatalogAuthority(service, c) {
  // The caller has authenticated an Owner. Re-resolve that same registry
  // workspace, not a caller-supplied path, task checkout or session scope.
  if (c?.agent != null || !c?.ws?.id) throw unverified();
  const ws = service.ctx.workspaceRegistry?.get?.(c.ws.id);
  if (ws?.id !== c.ws.id || ws.defaultEnvironmentId !== c.ws.defaultEnvironmentId) throw denied();
  return workspaceAuthority(service, { ws });
}

async function catalogLocations(authority) {
  const { root, protectedRoots } = authority;
  const before = await inspectMember(root, root.path, protectedRoots, { directory: true });
  if (before.path !== root.path) throw changed();
  const children = [];
  let count = 0;
  for await (const entry of await fs.opendir(root.path)) {
    if (++count > PROJECT_CATALOG_LIMITS.entries) throw unavailable();
    if (!entry.isDirectory() || entry.isSymbolicLink() || isGitMetadata(entry.name)) continue;
    try {
      const candidate = nativePath(path.join(root.path, entry.name));
      if (relativeBelow(root.path, candidate) !== entry.name) continue;
      notProtected(protectedRoots, candidate);
      children.push(candidate);
    } catch (error) {
      if (!(error instanceof HubError)) throw error;
    }
  }
  const after = await inspectMember(root, root.path, protectedRoots, { directory: true });
  if (after.path !== root.path || before.stat.mtimeNs !== after.stat.mtimeNs || before.stat.ctimeNs !== after.stat.ctimeNs) throw changed();
  return [root.path, ...children.sort()];
}

async function readCatalogDeclaration(authority, location) {
  const { root, protectedRoots } = authority;
  const selected = await inspectMember(root, location, protectedRoots, { directory: true });
  // These names came from the checked listing, so unlike a registry path they
  // cannot be 8.3 aliases. Reject ambiguous spellings, including junctions.
  if (selected.path !== location) throw denied();
  const declaration = path.join(selected.path, PROJECT_DECLARATION);
  // Check presence first without reading content. Do not probe Git metadata in
  // undeclared directories or read the declaration until the checkout qualifies.
  const marker = await inspectMember(selected, declaration, protectedRoots);
  if (marker.path !== declaration || marker.stat.size > BigInt(PROJECT_CATALOG_LIMITS.bytes)) throw denied();
  const repo = await repositoryAt(authority, selected.path, { fixedOnly: true });
  if (repo.root.path !== selected.path || repo.root.identity !== selected.identity) throw changed();
  const metadata = async (name) => {
    const target = path.join(repo.gitDir.path, name);
    const file = await readMember(repo.gitDir, target, protectedRoots, { metadata: true, cap: MAX_METADATA_BYTES });
    if (file.absolutePath !== target) throw denied();
    return asMetadata(file.bytes);
  };
  const head = (await metadata('HEAD')).trim();
  if (!/^ref: refs\/[^\x00-\x20]+$/u.test(head) && !FULL_OID.test(head)) throw denied();
  ordinaryCatalogConfig(await metadata('config'));
  for (const name of ['objects', 'refs']) {
    const target = path.join(repo.gitDir.path, name);
    const member = await inspectMember(repo.gitDir, target, protectedRoots, { directory: true, metadata: true });
    if (member.path !== target) throw denied();
  }
  const { absolutePath, bytes } = await readMember(selected, declaration, protectedRoots, { cap: PROJECT_CATALOG_LIMITS.bytes });
  if (absolutePath !== declaration) throw denied();
  return { repository: relativeBelow(root.path, selected.path) || '.', text: asMetadata(bytes),
    fingerprint: createHash('sha256').update(bytes).digest('hex'), anchor: repositoryAnchor(authority, repo) };
}

/** Host-internal input to the authenticated project catalog; not an artifact locator or a grant. */
export async function readReviewProjectDeclarations(service, c) {
  return sanitizeErrors(async () => {
    const authority = await projectCatalogAuthority(service, c);
    const catalog = [];
    const readAvailable = (anchor, location) => sanitizeErrors(() => readCatalogDeclaration(anchor, location))
      .catch((error) => {
        if (error instanceof HubError && error.code.startsWith('artifact/source-')) return null;
        throw error;
      });
    for (const location of await catalogLocations(authority)) {
      const entry = await readAvailable(authority, location);
      if (!entry) continue;
      if (catalog.length >= PROJECT_CATALOG_LIMITS.declarations) throw unavailable();
      catalog.push(entry);
    }
    const latest = await projectCatalogAuthority(service, c);
    assertCodeReviewAnchor(workspaceAnchor(latest), workspaceAnchor(authority));
    const verified = [];
    for (const entry of catalog) {
      const observed = await readAvailable(latest, entry.anchor.repositoryRoot);
      if (observed && entry.fingerprint === observed.fingerprint
          && Object.entries(entry.anchor).every(([key, value]) => observed.anchor[key] === value)) verified.push(observed);
    }
    const final = await projectCatalogAuthority(service, c);
    assertCodeReviewAnchor(workspaceAnchor(final), workspaceAnchor(latest));
    return verified;
  });
}

async function verifyCheckout(authority, record) {
  if (!record) throw denied();
  if (record.cleaned) throw missing();
  const { protectedRoots } = authority;
  const repo = await repositoryAt(authority, record.repositoryRoot);
  const checkout = await directoryAnchor(record.path, protectedRoots);
  if (withinCanonical(checkout.path, authority.root.path) || withinCanonical(checkout.path, repo.root.path)) throw denied();
  const pointer = asMetadata((await readMember(checkout, path.join(checkout.path, '.git'), protectedRoots,
    { metadata: true, cap: MAX_METADATA_BYTES })).bytes).replace(/\r?\n$/u, '');
  if (!pointer.startsWith('gitdir: ')) throw denied();
  const registration = rebase(nativePath(pointer.slice(8)), authority.stablePath, authority.root.path);
  const suffix = relativeBelow(path.join(repo.gitDir.path, 'worktrees'), registration);
  if (!suffix || suffix.includes(path.sep)) throw denied();
  const slot = await inspectMember(repo.gitDir, registration, protectedRoots, { directory: true, metadata: true });
  const commonDir = asMetadata((await readMember(slot, path.join(slot.path, 'commondir'), protectedRoots,
    { metadata: true, cap: MAX_METADATA_BYTES })).bytes).replace(/\r?\n$/u, '');
  const backPointer = asMetadata((await readMember(slot, path.join(slot.path, 'gitdir'), protectedRoots,
    { metadata: true, cap: MAX_METADATA_BYTES })).bytes).replace(/\r?\n$/u, '');
  const linkedCheckout = rebase(nativePath(backPointer), record.path, checkout.path);
  if (commonDir.replaceAll('\\', '/') !== '../..' || path.relative(linkedCheckout, path.join(checkout.path, '.git')) !== '') {
    throw denied();
  }
  return { ...record, root: checkout, repo };
}

function sourceOrigin(authority, kind, logicalPath, checkout) {
  return {
    version: 1, kind, path: logicalPath, host: 'local',
    workspaceId: authority.workspaceId, environmentId: authority.environmentId,
    workspaceRoot: authority.root.path, workspaceIdentity: authority.root.identity,
    checkout: checkout ? { path: checkout.path, realPath: checkout.root.path, identity: checkout.root.identity,
      repositoryRoot: checkout.repositoryRoot, repositoryIdentity: checkout.repo.root.identity,
      gitIdentity: checkout.repo.gitDir.identity, createdAt: checkout.createdAt } : null,
  };
}

function sameCheckout(checkout, saved) {
  return canonicalKey(checkout.root.path) === canonicalKey(saved.realPath) && checkout.root.identity === saved.identity
    && checkout.repo.root.identity === saved.repositoryIdentity && checkout.repo.gitDir.identity === saved.gitIdentity;
}

function assertSavedAnchor(authority, origin) {
  if (origin?.version !== 1 || origin.host !== 'local' || !['file', 'git'].includes(origin.kind)
    || origin.workspaceId !== authority.workspaceId || origin.environmentId !== authority.environmentId
    || origin.workspaceIdentity !== authority.root.identity || origin.workspaceRoot !== authority.root.path) throw denied();
}

async function verifyScope(authority, record, { saved = null, forBytes = false } = {}) {
  const { scopePath, root, protectedRoots } = authority;
  if (scopePath === null) return { root: null, checkout: null };
  let current;
  let exists = true;
  try {
    current = (await directoryAnchor(scopePath, protectedRoots)).path;
  } catch (error) {
    if (!absent(error)) throw error;
    exists = false;
    current = await canonicalMissing(scopePath, protectedRoots);
  }
  let recorded = null;
  if (record && (relativeBelow(record.path, scopePath) !== null || relativeBelow(record.path, current) !== null
    || !withinCanonical(root.path, current) || saved?.checkout)) {
    recorded = await canonicalMissing(record.path, protectedRoots);
  }
  if (recorded && withinCanonical(recorded, current)) {
    const original = checkedOutAs(record, saved?.checkout) && canonicalKey(recorded) === canonicalKey(saved.checkout.realPath);
    // A cold session may still name a cleaned checkout or its subdirectory.
    // Keep only the verified saved checkout binding and expose no live bytes.
    if (!forBytes && original && (record.cleaned || !exists)) return { root: { path: current }, checkout: null, inCheckout: true };
    if (!exists || record.cleaned) throw missing();
    const checkout = await verifyCheckout(authority, record);
    const scopedRoot = await inspectMember(checkout.root, current, protectedRoots, { directory: true });
    return { root: scopedRoot, checkout, inCheckout: true };
  }
  if (!withinCanonical(root.path, current)) throw denied();
  if (!exists && forBytes) throw missing();
  const scopedRoot = exists ? await inspectMember(root, current, protectedRoots, { directory: true }) : { path: current };
  return { root: scopedRoot, checkout: null };
}

function assertSnapshotScope(authority, scope, record, origin) {
  const parts = gitPath(origin.path).split('/');
  const stableBase = origin.kind === 'git' ? nativePath(origin.repositoryRoot) : authority.root.path;
  if (!withinCanonical(authority.root.path, stableBase)) throw denied();
  let base = origin.checkout ? nativePath(origin.checkout.realPath) : stableBase;
  if (scope.root && origin.checkout) {
    if (!checkedOutAs(record, origin.checkout)) throw denied();
    if (scope.checkout && !sameCheckout(scope.checkout, origin.checkout)) throw denied();
    if (!scope.inCheckout && record.cleaned) base = nativePath(origin.checkout.repositoryRoot);
  }
  const target = path.join(base, ...parts);
  notProtected(authority.protectedRoots, target);
  if (scope.root && !withinCanonical(scope.root.path, target)) throw denied();
}

function result(origin, bytes, absolutePath) {
  return { origin, bytes, fingerprint: createHash('sha256').update(bytes).digest('hex'), size: bytes.length, absolutePath };
}

async function localFile(authority, scope, area, target) {
  if (scope.root && relativeBelow(scope.root.path, target) === null) throw denied();
  // Using the scope anchor when present checks physical containment within it,
  // not just within the broader registry/worktree root.
  return readMember(scope.root ?? area, target, authority.protectedRoots);
}

async function selectCheckout(authority, scope, record, target) {
  if (!record) return null;
  if (relativeBelow(record.path, target) === null) {
    if (relativeBelow(authority.root.path, target) !== null) return null;
    const canonical = await canonicalMissing(record.path, authority.protectedRoots);
    if (!withinCanonical(canonical, target)) return null;
  }
  if (scope.root && !scope.checkout) throw denied();
  return scope.checkout ?? verifyCheckout(authority, record);
}

function targetInAuthority(authority, scope, value, base) {
  let target = resolveLocal(value, base);
  if (scope.root) target = rebase(target, authority.scopePath, scope.root.path);
  return rebase(target, authority.stablePath, authority.root.path);
}

function withoutTrailingSeparator(value) {
  if (typeof value !== 'string' || /[\\/]$/u.test(value)) throw invalid();
  return value;
}

async function registerFile(authority, scope, record, input) {
  let target = targetInAuthority(authority, scope, withoutTrailingSeparator(input.path), scope.root?.path ?? authority.root.path);
  const checkout = scope.checkout && withinCanonical(scope.checkout.root.path, target) ? scope.checkout
    : await selectCheckout(authority, scope, record, target);
  if (checkout) target = rebase(target, checkout.path, checkout.root.path);
  const area = checkout?.root ?? authority.root;
  if (relativeBelow(area.path, target) === null) throw denied();
  const { bytes, absolutePath } = await localFile(authority, scope, area, target);
  return result(sourceOrigin(authority, 'file', path.relative(area.path, absolutePath).split(path.sep).join('/'), checkout),
    bytes, absolutePath);
}

async function readFileOrigin(authority, scope, record, origin) {
  const checkout = origin.checkout ? (scope.checkout ?? await verifyCheckout(authority, record)) : null;
  if (checkout && !sameCheckout(checkout, origin.checkout)) throw denied();
  const area = checkout?.root ?? authority.root;
  const target = resolveLocal(withoutTrailingSeparator(origin.path), area.path);
  if (!relativeBelow(area.path, target) || path.isAbsolute(origin.path)) throw denied();
  const { bytes, absolutePath } = await localFile(authority, scope, area, target);
  return result(origin, bytes, absolutePath);
}

function verifiedCommit(value) {
  if (typeof value !== 'string' || value.length > 64 || !FULL_OID.test(value.toLowerCase())) throw invalid();
  return value.toLowerCase();
}

async function gitExecutable(authority, checkout) {
  const envPath = Object.entries(process.env).find(([key]) => key.toUpperCase() === 'PATH')?.[1] ?? '';
  for (const folder of envPath.split(path.delimiter).slice(0, 256)) {
    let bin;
    try {
      bin = nativePath(path.join(nativePath(folder), IS_WIN ? 'git.exe' : 'git'));
      if ([authority.root.path, checkout?.root.path].some((root) => root && relativeBelow(root, bin) !== null)) continue;
      bin = nativePath(await REALPATH(bin));
      if ([authority.root.path, checkout?.root.path].some((root) => root && relativeBelow(root, bin) !== null)) continue;
      if (!(await fs.stat(bin)).isFile()) continue;
      await fs.access(bin, fsConstants.X_OK);
    } catch {
      continue;
    }
    return bin;
  }
  throw unavailable();
}

async function inspectObjectStore(repo, authority, signal) {
  const { protectedRoots } = authority;
  const objects = await inspectMember(repo.gitDir, path.join(repo.gitDir.path, 'objects'), protectedRoots,
    { directory: true, metadata: true });
  let count = 0;
  const directories = [];
  // The commands below use only this object directory, not the repository's
  // config or worktree. Reject alternate object DB pointers and link/special
  // entries before Git opens any of them. Do not recursively scan arbitrary paths.
  async function checkDirectory(dir, category) {
    const before = await fs.lstat(dir, { bigint: true });
    if (!before.isDirectory()) throw denied();
    directories.push([dir, before]);
    for await (const entry of await fs.opendir(dir)) {
      signal.throwIfAborted();
      if (++count > MAX_OBJECT_ENTRIES) throw unavailable();
      if (category === 'info' && ['alternates', 'http-alternates'].includes(entry.name.toLowerCase())) throw denied();
      if (entry.isFile()) continue;
      if (category !== 'root' || !entry.isDirectory() || !/^(?:[0-9a-f]{2}|info|pack)$/u.test(entry.name)) throw denied();
      const child = await inspectMember(objects, path.join(objects.path, entry.name), protectedRoots, { directory: true, metadata: true });
      await checkDirectory(child.path, entry.name);
    }
  }
  await checkDirectory(objects.path, 'root');
  const assertUnchanged = async () => {
    for (const [dir, before] of directories) {
      signal.throwIfAborted();
      const after = await fs.lstat(dir, { bigint: true });
      if (!after.isDirectory() || identity(after) !== identity(before)
        || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs) throw changed();
    }
  };
  await assertUnchanged();
  return { path: objects.path, assertUnchanged };
}

function objectHash(algorithm, kind, bytes) {
  return createHash(algorithm).update(`${kind} ${bytes.length}\0`).update(bytes).digest('hex');
}

function lookupInTree(tree, name, hashBytes) {
  const wanted = Buffer.from(name, 'utf8');
  let found;
  for (let offset = 0; offset < tree.length;) {
    const space = tree.indexOf(32, offset);
    if (space <= offset || space - offset > 6) throw unavailable();
    const end = tree.indexOf(0, space + 1);
    if (end <= space + 1 || end + 1 + hashBytes > tree.length) throw unavailable();
    const oid = tree.subarray(end + 1, end + 1 + hashBytes);
    if (tree.subarray(space + 1, end).equals(wanted)) {
      if (found) throw denied();
      found = { mode: tree.subarray(offset, space).toString('latin1'), oid: oid.toString('hex') };
    }
    offset = end + 1 + hashBytes;
  }
  if (!found) throw missing();
  return found;
}

async function withGitObjects(authority, repo, checkout, oidLength, read, { mainCheckout = false } = {}) {
  const signal = AbortSignal.timeout(20_000);
  const objects = await inspectObjectStore(repo, authority, signal);
  const repoConfig = (await readMember(repo.gitDir, path.join(repo.gitDir.path, 'config'), authority.protectedRoots,
    { metadata: true, cap: MAX_METADATA_BYTES })).bytes;
  const executable = await gitExecutable(authority, checkout);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/iu.test(name)));
  const algorithm = oidLength === 40 ? 'sha1' : 'sha256';
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-artifact-git-'));
  try {
    // A minimal, private Git directory has no original repo config, refs,
    // hooks, filters, attributes, remotes or config includes. Only the verified
    // object's byte store is shared. Fixed plumbing commands never check out.
    await fs.mkdir(path.join(scratch, 'refs'));
    await fs.mkdir(path.join(scratch, 'objects'));
    await fs.writeFile(path.join(scratch, 'HEAD'), 'ref: refs/heads/artifact-reader\n', { flag: 'wx' });
    await fs.writeFile(path.join(scratch, 'config'), algorithm === 'sha1' ? '[core]\nrepositoryformatversion = 0\nbare = true\n'
      : '[core]\nrepositoryformatversion = 1\nbare = true\n[extensions]\nobjectFormat = sha256\n', { flag: 'wx' });
    Object.assign(env, {
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: IS_WIN ? 'NUL' : '/dev/null',
      GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0',
      GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '', GIT_OBJECT_DIRECTORY: objects.path,
    });
    const command = async (args, maxBuffer = MAX_METADATA_BYTES, stdin,
      overflow = maxBuffer === MAX_ARTIFACT_FILE_BYTES ? tooLarge : unavailable) => {
      try {
        const childResult = EXEC_FILE(executable,
          ['--git-dir', scratch, '-c', 'core.multiPackIndex=false', '-c', 'core.commitGraph=false', ...args],
          { cwd: scratch, env, signal, timeout: 5_000, windowsHide: true, encoding: 'buffer', maxBuffer });
        const inputStream = childResult.child?.stdin;
        if (stdin !== undefined && inputStream) {
          inputStream.on('error', () => {});
          inputStream.end(stdin);
        }
        const { stdout } = await childResult;
        return stdout;
      } catch (error) {
        if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw overflow();
        if (typeof error?.code === 'number' && !error.killed) throw missing();
        throw unavailable();
      }
    };
    // Inspect bounded declarations as input, not as runtime Git configuration.
    // The private reader never uses repository config or its includes.
    const config = (await command(['config', '--no-includes', '--null', '--file', '-', '--list'], MAX_METADATA_BYTES, repoConfig))
      .toString('utf8').split('\0');
    const objectFormats = config.filter((item) => item.startsWith('extensions.objectformat\n'));
    if (objectFormats.length > 1 || (objectFormats[0]?.slice('extensions.objectformat\n'.length) ?? 'sha1') !== algorithm) throw invalid();
    if (mainCheckout) {
      const entries = (key) => config.filter((item) => item === key || item.startsWith(`${key}\n`));
      const bare = entries('core.bare');
      if (bare.length > 1 || (bare.length && !/^core\.bare\n(?:false|no|off|0)$/iu.test(bare[0]))
        || entries('core.worktree').length || entries('extensions.objectformat').length !== objectFormats.length) throw denied();
    }
    const value = await read({ command, algorithm, signal });
    await objects.assertUnchanged();
    return value;
  } finally {
    // scratch is this call's verified mkdtemp result, never a caller path.
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

async function readGitBlob(authority, repo, checkout, commit, logicalPath) {
  return withGitObjects(authority, repo, checkout, commit.length, async ({ command, algorithm }) => {
    if ((await command(['cat-file', '-t', commit])).toString('ascii').trim() !== 'commit') throw invalid();
    const commitBytes = await command(['cat-file', 'commit', commit]);
    const firstLine = commitBytes.subarray(0, commitBytes.indexOf(10)).toString('latin1');
    let objectId = firstLine.startsWith('tree ') ? firstLine.slice(5) : '';
    if (objectHash(algorithm, 'commit', commitBytes) !== commit || !FULL_OID.test(objectId)
      || objectId.length !== commit.length) throw changed();
    // Follow verified raw tree entries, not argv pathspecs or worktree bytes.
    const parts = logicalPath.split('/');
    for (const [index, part] of parts.entries()) {
      const tree = await command(['cat-file', 'tree', objectId], MAX_TREE_BYTES);
      if (objectHash(algorithm, 'tree', tree) !== objectId) throw changed();
      const entry = lookupInTree(tree, part, commit.length / 2);
      if (index === parts.length - 1 ? !['100644', '100755'].includes(entry.mode) : entry.mode !== '40000') throw denied();
      objectId = entry.oid;
    }
    const rawSize = (await command(['cat-file', '-s', objectId])).toString('ascii').trim();
    if (!/^\d{1,20}$/u.test(rawSize)) throw unavailable();
    if (BigInt(rawSize) > BigInt(MAX_ARTIFACT_FILE_BYTES)) throw tooLarge();
    const bytes = await command(['cat-file', 'blob', objectId], MAX_ARTIFACT_FILE_BYTES);
    if (bytes.length !== Number(rawSize) || objectHash(algorithm, 'blob', bytes) !== objectId) {
      throw changed();
    }
    return { bytes, blob: objectId };
  });
}

function codeReviewObjectReader({ command, algorithm, signal }, oidLength) {
  const cache = new Map();
  let metadataBytes = 0;
  let blobBytes = 0;
  return async (kind, ids) => {
    signal.throwIfAborted();
    const unique = [...new Set(ids)];
    for (const oid of unique) {
      if (oid.length !== oidLength || !FULL_OID.test(oid)) throw invalid();
      if (cache.has(oid) && cache.get(oid).kind !== kind) throw invalid();
    }
    const unread = unique.filter((id) => !cache.has(id));
    if (cache.size + unread.length > CODE_REVIEW_LIMITS.objects) throw codeReviewTooLarge();
    const blob = kind === 'blob';
    const individualLimit = blob ? CODE_REVIEW_LIMITS.blobBytes : kind === 'tree' ? MAX_TREE_BYTES : MAX_METADATA_BYTES;
    const headerLimit = oidLength + 40;
    // Read only batches of validated IDs. No revisions, path expressions or
    // filters are accepted. Bound framed stdout even before parsing each size.
    for (let index = 0; index < unread.length; index += 64) {
      const batch = unread.slice(index, index + 64);
      const remaining = blob ? CODE_REVIEW_LIMITS.textBytes - blobBytes : CODE_REVIEW_LIMITS.metadataBytes - metadataBytes;
      const raw = await command(['cat-file', '--batch'],
        Math.min(remaining, individualLimit * batch.length) + headerLimit * batch.length,
        `${batch.join('\n')}\n`, codeReviewTooLarge);
      let offset = 0;
      for (const oid of batch) {
        const end = raw.indexOf(10, offset);
        if (end < 0 || end - offset >= headerLimit) throw unavailable();
        const line = raw.subarray(offset, end).toString('latin1');
        if (line === `${oid} missing`) throw missing();
        const [actualOid, type, length, extra] = line.split(' ');
        if (actualOid !== oid || extra !== undefined || !/^(?:0|[1-9][0-9]{0,19})$/u.test(length ?? '')) throw unavailable();
        if (type !== kind) throw invalid();
        const size = Number(length);
        if (size > individualLimit || (blob ? blobBytes + size > CODE_REVIEW_LIMITS.textBytes
          : metadataBytes + size > CODE_REVIEW_LIMITS.metadataBytes)) throw codeReviewTooLarge();
        const last = end + 1 + size;
        if (raw[last] !== 10) throw changed();
        const bytes = raw.subarray(end + 1, last);
        if (objectHash(algorithm, kind, bytes) !== oid) throw changed();
        if (blob) blobBytes += size;
        else metadataBytes += size;
        cache.set(oid, { kind, bytes });
        offset = last + 1;
      }
      if (offset !== raw.length) throw unavailable();
    }
    return new Map(unique.map((oid) => [oid, cache.get(oid).bytes]));
  };
}

function codeReviewCommit(bytes, oidLength) {
  const headerEnd = bytes.indexOf('\n\n');
  if (headerEnd < 0) throw invalid();
  const [treeLine, ...headers] = bytes.subarray(0, headerEnd).toString('latin1').split('\n');
  const tree = treeLine.startsWith('tree ') ? treeLine.slice(5) : '';
  if (tree.length !== oidLength || !FULL_OID.test(tree)) throw invalid();
  const parents = [];
  for (const line of headers) {
    if (!line.startsWith('parent ')) break;
    const oid = line.slice(7);
    if (oid.length !== oidLength || !FULL_OID.test(oid)) throw invalid();
    if (parents.length >= CODE_REVIEW_LIMITS.commits) throw codeReviewTooLarge();
    parents.push(oid);
  }
  if (!headers[parents.length]?.startsWith('author ') || !headers[parents.length + 1]?.startsWith('committer ')
    || headers.some((line, index) => line.includes('\0') || (index >= parents.length && /^(?:tree|parent)(?:\s|$)/u.test(line)))
    || new Set(parents).size !== parents.length) throw invalid();
  return { tree, parents };
}

async function codeReviewTrees(load, base, head) {
  const endpoints = await load('commit', [base, head]);
  const initial = codeReviewCommit(endpoints.get(base), base.length);
  const final = codeReviewCommit(endpoints.get(head), head.length);
  const trees = [initial.tree, final.tree];
  if (base === head) return trees;
  const seen = new Set([base, head]);
  let frontier = [final];
  while (frontier.length) {
    if (frontier.some(({ parents }) => parents.includes(base))) return trees;
    const next = [];
    for (const { parents } of frontier) {
      for (const oid of parents) {
        if (seen.has(oid)) continue;
        if (seen.size >= CODE_REVIEW_LIMITS.commits) throw codeReviewTooLarge();
        seen.add(oid);
        next.push(oid);
      }
    }
    frontier = [...(await load('commit', next)).values()].map((bytes) => codeReviewCommit(bytes, head.length));
  }
  throw invalid();
}

function codeReviewTree(bytes, hashBytes, entryLimit) {
  const entries = new Map();
  let previous;
  for (let offset = 0; offset < bytes.length;) {
    if (entries.size >= entryLimit) throw codeReviewTooLarge();
    const space = bytes.indexOf(32, offset);
    if (space <= offset || space - offset > 6) throw denied();
    const end = bytes.indexOf(0, space + 1);
    if (end <= space + 1 || end + 1 + hashBytes > bytes.length) throw denied();
    const mode = bytes.subarray(offset, space).toString('latin1');
    if (!CODE_REVIEW_REGULAR_MODES.has(mode) && !['40000', '120000', '160000'].includes(mode)) throw denied();
    const rawName = bytes.subarray(space + 1, end);
    const name = gitPath(asMetadata(rawName));
    const order = Buffer.concat([rawName, Buffer.from([mode === '40000' ? 47 : 0])]);
    if (name.includes('/') || entries.has(name) || (previous && previous.compare(order) >= 0)) throw denied();
    previous = order;
    const oid = bytes.subarray(end + 1, end + 1 + hashBytes).toString('hex');
    entries.set(name, { mode, oid });
    offset = end + 1 + hashBytes;
  }
  return entries;
}

async function codeReviewChanges(load, authority, repo, base, head) {
  const [beforeRoot, afterRoot] = await codeReviewTrees(load, base, head);
  const trees = new Map();
  const empty = new Map();
  const changes = [];
  let parsed = 0;
  let walked = 0;
  let directories = 1;
  let frontier = [{ prefix: '', beforeTree: beforeRoot, afterTree: afterRoot }];
  for (let depth = 0; frontier.length; depth++) {
    if (depth >= CODE_REVIEW_LIMITS.depth) throw codeReviewTooLarge();
    const next = [];
    const ids = frontier.flatMap(({ beforeTree, afterTree }) => [beforeTree, afterTree]).filter(Boolean);
    for (const [oid, bytes] of await load('tree', ids)) {
      if (trees.has(oid)) continue;
      const tree = codeReviewTree(bytes, head.length / 2, CODE_REVIEW_LIMITS.treeEntries - parsed);
      parsed += tree.size;
      trees.set(oid, tree);
    }
    for (const { prefix, beforeTree, afterTree } of frontier) {
      if (beforeTree === afterTree) continue;
      const beforeEntries = trees.get(beforeTree) ?? empty;
      const afterEntries = trees.get(afterTree) ?? empty;
      // A changed empty nested tree is not a materializable file or deletion.
      if (prefix && ((beforeTree && !beforeEntries.size) || (afterTree && !afterEntries.size))) throw denied();
      walked += beforeEntries.size + afterEntries.size;
      if (walked > CODE_REVIEW_LIMITS.treeEntries) throw codeReviewTooLarge();
      for (const name of new Set([...beforeEntries.keys(), ...afterEntries.keys()])) {
        const left = beforeEntries.get(name);
        const right = afterEntries.get(name);
        if (left?.oid === right?.oid && left?.mode === right?.mode) continue;
        const logicalPath = gitPath(`${prefix}${name}`);
        notProtected(authority.protectedRoots, nativePath(path.join(repo.root.path, ...logicalPath.split('/'))));
        const leftDirectory = left?.mode === '40000';
        const rightDirectory = right?.mode === '40000';
        if (leftDirectory || rightDirectory) {
          if (++directories > CODE_REVIEW_LIMITS.objects) throw codeReviewTooLarge();
          next.push({ prefix: `${logicalPath}/`, beforeTree: leftDirectory ? left.oid : null,
            afterTree: rightDirectory ? right.oid : null });
        }
        const before = leftDirectory ? null : left ?? null;
        const after = rightDirectory ? null : right ?? null;
        if (!before && !after) continue;
        if ([before, after].some((entry) => entry && !CODE_REVIEW_REGULAR_MODES.has(entry.mode))) throw denied();
        if (changes.length >= CODE_REVIEW_LIMITS.files) throw codeReviewTooLarge();
        changes.push({ path: logicalPath, before, after });
      }
    }
    frontier = next;
  }
  changes.sort((a, b) => a.path < b.path ? -1 : a.path === b.path ? 0 : 1);
  const blobs = await load('blob', changes.flatMap(({ before, after }) => [before?.oid, after?.oid]).filter(Boolean));
  let textBytes = 0;
  const text = (entry) => {
    if (!entry) return null;
    const bytes = blobs.get(entry.oid);
    textBytes += bytes.length; // Charge each use, including repeated blobs and mode-only changes.
    if (textBytes > CODE_REVIEW_LIMITS.textBytes) throw codeReviewTooLarge();
    const value = asMetadata(bytes);
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(value)) throw denied();
    return value;
  };
  return changes.map(({ path: logicalPath, before, after }) => ({
    path: logicalPath, change: !before ? 'added' : !after ? 'deleted' : 'modified',
    before: text(before), after: text(after), beforeMode: before?.mode ?? null, afterMode: after?.mode ?? null,
  }));
}

async function codeReviewAccess(service, c, repository) {
  if (!c?.agent) throw unverified();
  const authority = await workspaceAuthority(service, c);
  if (authority.scopePath === null) throw unverified();
  // No alternate checkout record or owner path is available to this reader.
  const scope = await verifyScope(authority, null, { forBytes: true });
  const requested = repository === undefined ? authority.root.path : targetInAuthority(authority, scope, repository, authority.root.path);
  const selected = await inspectMember(scope.root, requested, authority.protectedRoots, { directory: true });
  await verifyDirectorySpelling(requested, selected.path);
  const repo = await repositoryAt(authority, selected.path, { fixedOnly: true });
  if (repo.root.identity !== selected.identity || repo.root.path !== selected.path) throw changed();
  const anchor = { version: 1, ...repositoryAnchor(authority, repo) };
  return { authority, scope, repo, anchor };
}

function assertCodeReviewAnchor(anchor, expected) {
  if (Object.entries(anchor).some(([key, value]) => expected[key] !== value)) throw denied();
}

async function codeReviewSource(service, c, input, saved = null) {
  if (!input) throw invalid();
  const base = verifiedCommit(input.base);
  const head = verifiedCommit(input.head);
  if (base.length !== head.length) throw invalid();
  const agent = c?.agent;
  const sessionId = agent?.id;
  const { authority, scope, repo, anchor } = await codeReviewAccess(service, c, input.repository);
  if (c.agent !== agent || c.agent.id !== sessionId) throw changed();
  if (saved) assertCodeReviewAnchor(anchor, saved);
  const files = await withGitObjects(authority, repo, null, head.length, (reader) =>
    codeReviewChanges(codeReviewObjectReader(reader, head.length), authority, repo, base, head), { mainCheckout: true });
  const stamp = { ...anchor, base, head };
  const digest = createHash('sha256').update('dsh-code-review-source-v1\0').update(JSON.stringify(stamp));
  for (const file of files) digest.update('\0').update(JSON.stringify(file));
  stamp.fingerprint = digest.digest('hex');
  if (saved && saved.fingerprint !== stamp.fingerprint) throw changed();
  const latest = await codeReviewAccess(service, c, anchor.repositoryRoot);
  assertCodeReviewAnchor(latest.anchor, anchor);
  if (latest.authority.scopePath !== authority.scopePath || latest.scope.root.identity !== scope.root.identity
    || latest.scope.root.path !== scope.root.path || c.agent !== agent || c.agent.id !== sessionId) throw changed();
  return { stamp, files };
}

/** Capture only fixed text changes in the current session's authorized main repository. */
export async function captureCodeReviewSource(service, c, input) {
  return sanitizeErrors(() => codeReviewSource(service, c, input));
}

/** Recompute a stored internal stamp; never expose stamp anchors as review evidence. */
export async function readCodeReviewSource(service, c, stamp) {
  return sanitizeErrors(() => {
    if (stamp?.version !== 1 || typeof stamp.repositoryRoot !== 'string' || typeof stamp.fingerprint !== 'string'
      || !/^[a-f0-9]{64}$/u.test(stamp.fingerprint)) throw invalid();
    return codeReviewSource(service, c, { repository: stamp.repositoryRoot, base: stamp.base, head: stamp.head }, stamp);
  });
}

function gitWorkingPath(logicalPath, checkout, repo) {
  try {
    return resolveLocal(logicalPath, (checkout?.root ?? repo.root).path);
  } catch (error) {
    // Git may store names the live host cannot represent. Such a blob can be
    // snapshotted, but must never produce an ambiguous native-open location.
    if (error instanceof HubError && error.code === 'artifact/source-invalid') return null;
    throw error;
  }
}

async function gitAbsoluteMatch(authority, scope, checkout, repo, logicalPath, bytes) {
  const target = gitWorkingPath(logicalPath, checkout, repo);
  if (!target) return null;
  try {
    const live = await localFile(authority, scope, checkout?.root ?? repo.root, target);
    return live.bytes.equals(bytes) ? live.absolutePath : null;
  } catch {
    return null;
  }
}

async function gitSource(authority, scope, checkout, repo, commit, logicalPath, saved = null) {
  // Git does not require the working file to exist, but does not give a session
  // a grant to siblings when its current scope is a repository subdirectory.
  const area = checkout?.root ?? repo.root;
  const expected = path.join(area.path, ...logicalPath.split('/'));
  notProtected(authority.protectedRoots, expected);
  if (scope.root && (relativeBelow(scope.root.path, expected) === null || !relativeBelow(area.path, expected))) throw denied();
  const { bytes, blob } = await readGitBlob(authority, repo, checkout, commit, logicalPath);
  if (saved && saved.blob !== blob) throw changed();
  const absolutePath = saved?.checkout && !checkout ? null
    : await gitAbsoluteMatch(authority, scope, checkout, repo, logicalPath, bytes);
  return result(saved ?? { ...sourceOrigin(authority, 'git', logicalPath, checkout), commit, blob,
    repositoryRoot: repo.root.path, repositoryIdentity: repo.root.identity, gitIdentity: repo.gitDir.identity }, bytes, absolutePath);
}

async function registerGit(authority, scope, record, input) {
  const commit = verifiedCommit(input.commit);
  const logicalPath = gitPath(input.path);
  const requested = input.repository === undefined ? (scope.checkout?.root.path ?? authority.root.path)
    : targetInAuthority(authority, scope, input.repository, authority.root.path);
  const checkout = scope.checkout && withinCanonical(scope.checkout.root.path, requested) ? scope.checkout
    : await selectCheckout(authority, scope, record, requested);
  if (checkout && path.relative(checkout.root.path, rebase(requested, checkout.path, checkout.root.path)) !== '') throw denied();
  if (scope.checkout && !checkout) throw denied();
  const repo = checkout?.repo ?? await repositoryAt(authority, requested);
  return gitSource(authority, scope, checkout, repo, commit, logicalPath);
}

async function readGitOrigin(authority, scope, record, origin) {
  const checkout = origin.checkout && !record.cleaned ? (scope.checkout ?? await verifyCheckout(authority, record)) : null;
  if (checkout && !sameCheckout(checkout, origin.checkout)) throw denied();
  if (scope.checkout && !checkout) throw denied();
  const repo = checkout?.repo ?? await repositoryAt(authority, origin.repositoryRoot);
  if (repo.root.identity !== origin.repositoryIdentity || repo.gitDir.identity !== origin.gitIdentity
    || repo.root.path !== origin.repositoryRoot) throw denied();
  return gitSource(authority, scope, checkout, repo, verifiedCommit(origin.commit), gitPath(origin.path), origin);
}

/** Resolve and read a new source using the pre-authenticated action context. */
export async function registerArtifactSource(service, c, task, input) {
  return sanitizeErrors(async () => {
    if (!input || !['file', 'git'].includes(input.kind)) throw invalid();
    const authority = await workspaceAuthority(service, c);
    const record = taskCheckout(task, authority);
    const scope = await verifyScope(authority, record, { forBytes: true });
    const value = input.kind === 'file' ? await registerFile(authority, scope, record, input)
      : await registerGit(authority, scope, record, input);
    const latest = await workspaceAuthority(service, c);
    assertSavedAnchor(latest, value.origin);
    if (latest.scopePath !== authority.scopePath) throw changed();
    assertSnapshotScope(latest, await verifyScope(latest, record, { saved: value.origin }), record, value.origin);
    return value;
  });
}

/** Current authority for stored bytes, independent of the live file/checkout. */
export async function assertArtifactAuthority(service, c, task, origin) {
  return sanitizeErrors(async () => {
    const authority = await workspaceAuthority(service, c);
    const record = taskCheckout(task, authority);
    assertSavedAnchor(authority, origin);
    assertSnapshotScope(authority, await verifyScope(authority, record, { saved: origin }), record, origin);
  });
}

/** Re-read the saved locator; do not replace it with a new caller path or ref. */
export async function readArtifactSource(service, c, task, origin) {
  return sanitizeErrors(async () => {
    const authority = await workspaceAuthority(service, c);
    const record = taskCheckout(task, authority);
    assertSavedAnchor(authority, origin);
    if (origin.checkout && !checkedOutAs(record, origin.checkout)) throw denied();
    const scope = await verifyScope(authority, record, { forBytes: true });
    const value = origin.kind === 'file' ? await readFileOrigin(authority, scope, record, origin)
      : await readGitOrigin(authority, scope, record, origin);
    const latest = await workspaceAuthority(service, c);
    assertSavedAnchor(latest, origin);
    if (latest.scopePath !== authority.scopePath) throw changed();
    assertSnapshotScope(latest, await verifyScope(latest, record, { saved: origin }), record, origin);
    return value;
  });
}
