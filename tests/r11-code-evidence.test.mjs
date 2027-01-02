import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import { captureCodeReviewSource, readCodeReviewSource } from '../host/artifact-source.js';
import { HubError } from '../host/constants.js';

const run = promisify(execFile);
const local = (rootDir) => ({ rootDir, host: { kind: 'local' } });
const entry = (name, oid, mode = '100644') => ({ name, oid, mode });
const rejectSource = (promise, code) => assert.rejects(promise, (error) => error instanceof HubError
  && error.code === `artifact/source-${code}` && !error.message.includes('isolated-code-evidence'));

const gitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/iu.test(name))),
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
};
async function hasGit(t) {
  try {
    await run('git', ['--version'], { env: gitEnv, maxBuffer: 4096 });
    return true;
  } catch (error) {
    if (error?.code !== 'ENOENT' && !(process.platform === 'win32' && error?.code === 'EPERM')) throw error;
    t.skip(`native Git subprocess unavailable (${error.code})`);
    return false;
  }
}

async function repository(root, algorithm = 'sha1') {
  const dot = path.join(root, '.git');
  const ref = path.join(dot, 'refs', 'heads', 'main');
  const config = path.join(dot, 'config');
  const objectDir = path.join(dot, 'objects');
  await fs.mkdir(objectDir, { recursive: true });
  await fs.mkdir(path.dirname(ref), { recursive: true });
  await fs.writeFile(path.join(dot, 'HEAD'), 'ref: refs/heads/main\n');
  await fs.writeFile(config, `[core]\nrepositoryformatversion = ${algorithm === 'sha1' ? 0 : 1}\nbare = false\n`
    + (algorithm === 'sha256' ? '[extensions]\nobjectFormat = sha256\n' : ''));
  const oidPath = (oid) => path.join(objectDir, oid.slice(0, 2), oid.slice(2));
  async function object(kind, input) {
    const bytes = Buffer.from(input);
    const raw = Buffer.concat([Buffer.from(`${kind} ${bytes.length}\0`), bytes]);
    const oid = createHash(algorithm).update(raw).digest('hex');
    await fs.mkdir(path.dirname(oidPath(oid)), { recursive: true });
    await fs.writeFile(oidPath(oid), deflateSync(raw));
    return oid;
  }
  return {
    root, dot, ref, config, objectDir, oidPath, object, blob: (bytes) => object('blob', bytes),
    tree: (entries) => object('tree', Buffer.concat(entries.map(({ name, oid, mode }) => ({
      order: Buffer.from(`${name}${mode === '40000' ? '/' : '\0'}`),
      bytes: Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(oid, 'hex')]),
    })).sort((a, b) => a.order.compare(b.order)).map(({ bytes }) => bytes))),
    commit: (tree, parents = [], message = 'fixture') => object('commit',
      `tree ${tree}\n${parents.map((oid) => `parent ${oid}\n`).join('')}`
      + 'author Fixture <fixture@example.invalid> 1700000000 +0000\n'
      + 'committer Fixture <fixture@example.invalid> 1700000000 +0000\n\n'
      + `${message}\n`),
    git: (...args) => run('git', args, { cwd: root, env: gitEnv, maxBuffer: 64 * 1024 }),
  };
}

async function fixture(t, algorithm) {
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'isolated-code-evidence-')));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'workspace');
  const outside = path.join(temp, 'outside');
  const repo = await repository(path.join(root, 'project'), algorithm);
  await fs.mkdir(path.join(repo.root, 'src'));
  await fs.mkdir(outside);
  const ws = { id: 'fixture-workspace', defaultEnvironmentId: 'fixture-environment' };
  const actor = { ws, agent: { id: 'executor' } };
  const reviewer = { ws, agent: { id: 'reviewer' } };
  const state = { roots: [local(root)], calls: [], onScope: null };
  const workspaceFiles = {
    async scopeOf(sessionId, signal) {
      assert.equal(signal.aborted, false);
      state.calls.push(sessionId);
      await state.onScope?.(sessionId);
      return { sessionId, roots: state.roots };
    },
    readBytes() { assert.fail('code evidence must not read mutable workspace files'); },
  };
  const service = {
    ctx: {
      get: (name) => name === 'workspaceFiles' ? workspaceFiles : undefined,
      workspaceRegistry: { environments: { get: (id) => id === ws.defaultEnvironmentId
        ? { id, resources: [{ kind: 'dir', path: root }] } : undefined } },
    },
    workspaceInfo: (workspace) => ({ id: workspace.id, path: root }),
  };
  return { temp, root, outside, repo, actor, reviewer, state, service,
    capture: (base, head, selected = 'project', c = actor) => captureCodeReviewSource(service, c, { repository: selected, base, head }),
    read: (stamp, c = actor) => readCodeReviewSource(service, c, stamp) };
}

async function simplePair(repo) {
  const empty = await repo.tree([]);
  const base = await repo.commit(empty);
  const blob = await repo.blob('fixed sample\n');
  const tree = await repo.tree([entry('fixed.txt', blob)]);
  return { base, head: await repo.commit(tree, [base]), blob, tree, empty };
}

test('captures sorted fixed text, executable mode and deletions without consulting active refs or live files', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t);
  const r = f.repo;
  const beforeText = '\ufeff原文\r\n';
  const afterText = '更新\n';
  const shared = await r.blob('mode only\n');
  const binary = await r.blob(Buffer.from([0, 255]));
  const oldChild = await r.tree([entry('report[1].txt', await r.blob(beforeText))]);
  const newChild = await r.tree([entry('report[1].txt', await r.blob(afterText)), entry('新.txt', await r.blob(''))]);
  const gone = await r.blob('deleted\n');
  const oldTree = await r.tree([entry('src', oldChild, '40000'), entry('mode.txt', shared), entry('gone.txt', gone), entry('asset', binary)]);
  const newTree = await r.tree([entry('src', newChild, '40000'), entry('mode.txt', shared, '100755'), entry('asset', binary)]);
  const base = await r.commit(oldTree);
  const head = await r.commit(newTree, [base]);
  await fs.writeFile(r.ref, `${head}\n`);
  await fs.appendFile(r.config, '[include]\npath = fixture-bad-config\n');
  await fs.writeFile(path.join(r.dot, 'fixture-bad-config'), '[\nthis must not load\n');

  const pinned = await f.capture(base.toUpperCase(), head);
  assert.equal(pinned.stamp.base, base);
  assert.equal(pinned.stamp.head, head);
  assert.match(pinned.stamp.fingerprint, /^[a-f0-9]{64}$/u);
  assert.deepEqual(pinned.files, [
    { path: 'gone.txt', change: 'deleted', before: 'deleted\n', after: null, beforeMode: '100644', afterMode: null },
    { path: 'mode.txt', change: 'modified', before: 'mode only\n', after: 'mode only\n', beforeMode: '100644', afterMode: '100755' },
    { path: 'src/report[1].txt', change: 'modified', before: beforeText, after: afterText, beforeMode: '100644', afterMode: '100644' },
    { path: 'src/新.txt', change: 'added', before: null, after: '', beforeMode: null, afterMode: '100644' },
  ]);

  await fs.writeFile(path.join(r.root, 'src', 'report[1].txt'), 'uncommitted checkout text');
  await fs.writeFile(path.join(r.root, 'gone.txt'), 'untracked replacement');
  const advanced = await r.commit(oldTree, [head]);
  await fs.writeFile(r.ref, `${advanced}\n`);
  await fs.writeFile(path.join(r.dot, 'HEAD'), `${advanced}\n`);
  f.state.roots = [local(r.root)]; // Independent reviewer can cover precisely this repository.
  const saved = JSON.parse(JSON.stringify(pinned.stamp));
  assert.deepEqual(await f.read(saved, f.reviewer), pinned);
  assert.deepEqual(f.state.calls, ['executor', 'executor', 'reviewer', 'reviewer']);
  assert.notEqual((await f.capture(base, advanced)).stamp.fingerprint, saved.fingerprint);
  await rejectSource(f.read({ ...saved, fingerprint: '0'.repeat(64) }), 'changed');
});

test('requires the actual local session and entire repository at capture and at re-read', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t);
  const { base, head } = await simplePair(f.repo);
  const pinned = await f.capture(base, head);
  await rejectSource(f.capture(base, head, 'project', { ws: f.actor.ws }), 'unverified');
  await rejectSource(f.read(pinned.stamp, { ws: f.actor.ws }), 'unverified');
  assert.deepEqual(f.state.calls, ['executor', 'executor']);

  const inWorkspaceCheckout = path.join(f.root, 'linked');
  await fs.mkdir(inWorkspaceCheckout);
  await fs.writeFile(path.join(inWorkspaceCheckout, '.git'), `gitdir: ${f.repo.dot}\n`);
  await rejectSource(f.capture(base, head, inWorkspaceCheckout), 'denied');
  const unrelated = await repository(f.outside);
  await simplePair(unrelated); // Even the same immutable IDs do not authorize the other repository.
  await rejectSource(f.capture(base, head, f.outside), 'denied');

  f.state.roots = [local(path.join(f.repo.root, 'src'))];
  await rejectSource(f.read(pinned.stamp, f.reviewer), 'denied');
  await rejectSource(f.capture(base, head), 'denied');
  f.state.roots = [local(f.root), local(f.repo.root)];
  await rejectSource(f.read(pinned.stamp), 'unverified');
  f.state.roots = [{ host: { kind: 'exec-host', id: 'remote' }, rootDir: f.root }];
  await rejectSource(f.read(pinned.stamp), 'host-unavailable');

  for (const action of [() => f.capture(base, head), () => f.read(pinned.stamp)]) {
    f.state.roots = [local(f.root)];
    let calls = 0;
    f.state.onScope = () => { if (++calls === 2) f.state.roots = []; };
    await rejectSource(action(), 'unverified');
    assert.equal(calls, 2);
  }
});

test('rejects repository substitution during evidence reading, even with identical objects', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t);
  const { base, head } = await simplePair(f.repo);
  const original = await f.capture(base, head);
  let calls = 0;
  f.state.onScope = async () => {
    if (++calls !== 2) return;
    const retired = path.join(f.root, 'retired');
    await fs.rename(f.repo.root, retired);
    await fs.cp(retired, f.repo.root, { recursive: true });
  };
  await rejectSource(f.read(original.stamp), 'denied');
  assert.equal(calls, 2);
  f.state.onScope = null;
  await rejectSource(f.read(original.stamp), 'denied');
  const replacement = await f.capture(base, head);
  assert.deepEqual(replacement.files, original.files);
  assert.notEqual(replacement.stamp.repositoryIdentity, original.stamp.repositoryIdentity);
  assert.notEqual(replacement.stamp.fingerprint, original.stamp.fingerprint);
});

test('requires full same-format commit IDs and a verified ancestor chain', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t);
  const { base, head, blob, tree, empty } = await simplePair(f.repo);
  for (const invalid of ['HEAD', 'refs/heads/main', head.slice(0, 12), `${head}^`, 'a'.repeat(64), blob, tree]) {
    await rejectSource(f.capture(base, invalid), 'invalid');
  }
  const tag = await f.repo.object('tag', `object ${head}\ntype commit\ntag example\n\nfixture\n`);
  await rejectSource(f.capture(base, tag), 'invalid');
  await rejectSource(f.capture(head, base), 'invalid');
  const missing = 'f'.repeat(40);
  await rejectSource(f.capture(base, missing), 'missing');
  const previousMissing = await f.repo.commit(tree, [missing]);
  await rejectSource(f.capture(base, previousMissing), 'missing');
  const unrelated = await f.repo.commit(empty, [], 'unrelated');
  await rejectSource(f.capture(unrelated, head), 'invalid');

  const intermediate = await f.repo.commit(empty, [base]);
  const merge = await f.repo.commit(tree, [unrelated, intermediate], 'ancestry through second parent');
  assert.equal((await f.capture(base, merge)).files[0]?.after, 'fixed sample\n');
  const alternateDir = path.join(f.repo.objectDir, 'info');
  await fs.mkdir(alternateDir);
  await fs.writeFile(path.join(alternateDir, 'alternates'), `${f.outside}\n`);
  await rejectSource(f.capture(base, head), 'denied');
});

test('verified SHA-256 packed objects include complete directory-to-file changes', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t, 'sha256');
  const r = f.repo;
  const old = await r.blob('child before');
  const blob = await r.blob('parent after');
  const child = await r.tree([entry('child.txt', old)]);
  const base = await r.commit(await r.tree([entry('node', child, '40000')]));
  const head = await r.commit(await r.tree([entry('node', blob)]), [base]);
  assert.equal(head.length, 64);
  const loose = await f.capture(base, head);
  await fs.writeFile(r.ref, `${head}\n`);
  await r.git('repack', '-a', '-d');
  await assert.rejects(fs.stat(r.oidPath(head)), { code: 'ENOENT' });
  assert.deepEqual(await f.read(loose.stamp), loose);
  assert.deepEqual(loose.files, [
    { path: 'node', change: 'added', before: null, after: 'parent after', beforeMode: null, afterMode: '100644' },
    { path: 'node/child.txt', change: 'deleted', before: 'child before', after: null, beforeMode: '100644', afterMode: null },
  ]);
});

test('fails closed on malformed text, binary files, symlinks, gitlinks and missing changed blobs', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t);
  const r = f.repo;
  const { base, head, blob, empty } = await simplePair(r);
  const invalidUtf8 = await r.blob(Buffer.from([0xc0, 0xaf]));
  const utf8WithNul = await r.blob(Buffer.from('prefix\0suffix'));
  for (const item of [entry('bad-encoding.txt', invalidUtf8), entry('binary.dat', utf8WithNul),
    entry('link', blob, '120000'), entry('submodule', base, '160000'), entry('empty-dir', empty, '40000')]) {
    const unsupported = await r.commit(await r.tree([item]), [base]);
    await rejectSource(f.capture(base, unsupported), 'denied');
  }
  const missingBlob = await r.commit(await r.tree([entry('missing.txt', 'e'.repeat(40))]), [base]);
  await rejectSource(f.capture(base, missingBlob), 'missing');
  const corruptBlob = await r.blob('different bytes at the expected object path');
  await fs.copyFile(r.oidPath(corruptBlob), r.oidPath(blob));
  await rejectSource(f.capture(base, head), 'changed');
  await fs.appendFile(r.config, '[core]\nworktree = elsewhere\n');
  await rejectSource(f.capture(base, base), 'denied');
});

test('refuses oversized blobs, repeated output, wide file changes and unbounded history without returning partial data', async (t) => {
  if (!await hasGit(t)) return;
  const f = await fixture(t);
  const r = f.repo;
  const { base, empty, blob } = await simplePair(r);
  const changed = async (entries) => f.capture(base, await r.commit(await r.tree(entries), [base]));
  const large = await r.blob('x'.repeat(256 * 1024 + 1));
  await rejectSource(changed([entry('large.txt', large)]), 'too-large');
  const repeated = await r.blob('x'.repeat(256 * 1024));
  await rejectSource(changed(Array.from({ length: 5 }, (_, i) => entry(`repeat-${i}.txt`, repeated))), 'too-large');
  await rejectSource(changed(Array.from({ length: 129 }, (_, i) => entry(`file-${i}.txt`, blob))), 'too-large');

  const parents = await Promise.all(Array.from({ length: 127 }, (_, i) => r.commit(empty, [base], `parent-${i}`)));
  const broad = await r.commit(empty, parents);
  await rejectSource(f.capture(base, broad), 'too-large');
});
