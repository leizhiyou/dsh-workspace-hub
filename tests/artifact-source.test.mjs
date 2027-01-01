import assert from 'node:assert/strict';
import childProcess, { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { HubError } from '../host/constants.js';
import {
  MAX_ARTIFACT_FILE_BYTES, assertArtifactAuthority, readArtifactSource, registerArtifactSource,
} from '../host/artifact-source.js';

const run = promisify(execFile);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const local = (rootDir) => ({ host: { kind: 'local' }, rootDir });
const file = (p) => ({ kind: 'file', path: p });
const git = (commit, p, repository) => ({ kind: 'git', commit, path: p, repository });
const expectError = (promise, code) => assert.rejects(promise, (error) => error instanceof HubError
  && error.code === `artifact/source-${code}` && !error.message.includes('isolated-hub-artifact'));

async function fixture(t) {
  const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'isolated-hub-artifact-')));
  const root = path.join(directory, 'workspace');
  const privateDirectory = path.join(root, 'hub-private');
  const other = path.join(directory, 'workspace-other');
  const checkout = path.join(directory, 'worktree');
  for (const dir of [root, other, privateDirectory]) await fs.mkdir(dir);
  const keys = ['DSH_HOME', 'DSH_PROFILE_DIR', 'DSH_DATA_DIR', 'DSH_SESSIONS_DIR', 'DSH_AGENTS_HOME'];
  const previous = keys.map((key) => process.env[key]);
  for (const key of keys) delete process.env[key];
  process.env.DSH_HOME = privateDirectory;
  t.after(async () => {
    keys.forEach((key, i) => {
      if (previous[i] === undefined) delete process.env[key];
      else process.env[key] = previous[i];
    });
    await fs.rm(directory, { recursive: true, force: true });
  });
  const ws = { id: 'isolated-workspace', defaultEnvironmentId: 'isolated-environment' };
  const owner = { ws };
  const agent = { ws, agent: { id: 'actual-executor-session' } };
  const task = { id: 'T-fixture' };
  const calls = [];
  const state = { registeredRoot: root, roots: [local(root)], scopeSession: agent.agent.id, environmentResource: null };
  const workspaceFiles = {
    async scopeOf(sessionId, signal) {
      calls.push(sessionId);
      assert.equal(signal.aborted, false);
      return { sessionId: state.scopeSession, roots: state.roots };
    },
    readBytes() { assert.fail('path-based workspaceFiles read must not substitute for a checked descriptor'); },
  };
  const service = { ctx: { get: (name) => name === 'workspaceFiles' ? workspaceFiles : undefined,
    workspaceRegistry: { environments: { get: (id) => id === ws.defaultEnvironmentId ? ({
      id, resources: [state.environmentResource ?? { kind: 'dir', path: state.registeredRoot }],
    }) : undefined } } },
    workspaceInfo: (workspace) => ({ id: workspace.id, path: state.registeredRoot }) };
  return { root, other, checkout, privateDirectory, service, state, task, owner, agent, calls,
    register: (input, actor = owner) => registerArtifactSource(service, actor, task, input),
    latest: (origin, actor = owner) => readArtifactSource(service, actor, task, origin),
    authority: (origin, actor = owner) => assertArtifactAuthority(service, actor, task, origin) };
}

async function minimalRepository(root) {
  const dotGit = path.join(root, '.git');
  await fs.mkdir(path.join(dotGit, 'objects'), { recursive: true });
  await fs.writeFile(path.join(dotGit, 'HEAD'), 'ref: refs/heads/main\n');
  return dotGit;
}

test('fixed local locator retains original bytes and re-reads changed bytes without borrowing scope', async (t) => {
  const f = await fixture(t);
  const initial = Buffer.from([0x89, 0, 0xff, 13, 10, 32]);
  await fs.mkdir(path.join(f.root, 'nested'));
  const absolutePath = path.join(f.root, 'nested', '样本.bin');
  await fs.writeFile(absolutePath, initial);
  const registered = await f.register(file(`.${path.sep}nested${path.sep}样本.bin`));
  assert.deepEqual(registered.bytes, initial);
  assert.equal(registered.size, initial.length);
  assert.equal(registered.fingerprint, digest(initial));
  assert.equal(registered.absolutePath, absolutePath);
  assert.equal(registered.origin.path, 'nested/样本.bin');
  assert.equal(registered.origin.kind, 'file');
  assert.equal(registered.origin.workspaceId, f.owner.ws.id);
  assert.deepEqual(f.calls, []);

  const serialized = JSON.parse(JSON.stringify(registered.origin));
  const next = Buffer.from('edited\n');
  await fs.writeFile(absolutePath, next);
  const read = await f.latest(serialized);
  assert.deepEqual(read.origin, serialized);
  assert.deepEqual(read.bytes, next);
  assert.equal(read.fingerprint, digest(next));
  await fs.unlink(absolutePath);
  await f.authority(serialized);
  await expectError(f.latest(serialized), 'missing');

  f.state.environmentResource = { kind: 'dir', hostId: 'not-local', path: f.root };
  await expectError(f.authority(serialized), 'denied');
  f.state.environmentResource = null;
  f.state.registeredRoot = f.other;
  await expectError(f.authority(serialized), 'denied');
});

test('executor authorization only uses its live local scope and rejects revoked or ambiguous bindings', async (t) => {
  const f = await fixture(t);
  const subtree = path.join(f.root, 'subtree');
  await fs.mkdir(subtree);
  await fs.writeFile(path.join(subtree, 'sample.txt'), 'scoped');
  await fs.writeFile(path.join(f.root, 'sibling.txt'), 'not in scope');
  f.state.roots = [local(subtree)];
  const written = await f.register({ ...file('sample.txt'), sessionId: 'provided-id', hostId: 'provided-host' }, f.agent);
  assert.equal(written.origin.path, 'subtree/sample.txt');
  assert.deepEqual(written.bytes, Buffer.from('scoped'));
  assert.ok(f.calls.length && f.calls.every((id) => id === f.agent.agent.id));
  await expectError(f.register(file(path.join(f.root, 'sibling.txt')), f.agent), 'denied');
  await fs.unlink(path.join(subtree, 'sample.txt'));
  await f.authority(written.origin, f.agent);
  const sibling = path.join(f.root, 'other-subtree');
  await fs.mkdir(sibling);
  f.state.roots = [local(sibling)];
  await expectError(f.authority(written.origin, f.agent), 'denied');
  await fs.rm(subtree, { recursive: true });
  f.state.roots = [local(subtree)];
  await f.authority(written.origin, f.agent); // Source parent deleted but current binding still points within the project.
  f.state.roots = [local(f.other)];
  await expectError(f.authority(written.origin, f.agent), 'denied');
  f.state.roots = [local(f.root), local(subtree)];
  await expectError(f.authority(written.origin, f.agent), 'unverified');
  f.state.roots = [local(f.root), { host: { kind: 'exec-host', id: 'remote' }, rootDir: f.root }];
  await expectError(f.authority(written.origin, f.agent), 'host-unavailable');
  f.state.roots = [{ host: { kind: 'exec-host', id: 'remote' }, rootDir: f.root }];
  await expectError(f.register(file('sibling.txt'), f.agent), 'host-unavailable');
  f.state.roots = [local(f.root)];
  f.state.scopeSession = 'another-session';
  await expectError(f.authority(written.origin, f.agent), 'unverified');
  f.service.ctx.get = () => undefined;
  await expectError(f.authority(written.origin, f.agent), 'unverified');
  await f.authority(written.origin); // The authenticated owner's authority isn't borrowed from this executor.
});

test('rejects out-of-root, fabricated host syntax, DSH private data and nonregular or linked files', async (t) => {
  const f = await fixture(t);
  const outsider = path.join(f.other, 'outsider.txt');
  await fs.writeFile(outsider, 'isolated outside sentinel');
  await fs.writeFile(path.join(f.privateDirectory, 'profile.db'), 'isolated private sentinel');
  await fs.link(outsider, path.join(f.root, 'hardlink.txt'));
  const linked = path.join(f.root, 'out-link');
  await fs.symlink(f.other, linked, process.platform === 'win32' ? 'junction' : 'dir');
  await minimalRepository(f.root);

  for (const candidate of [outsider, f.root, path.join(linked, 'outsider.txt'), path.join(f.root, 'hardlink.txt'),
    path.join(f.privateDirectory, 'profile.db'), path.join(f.root, '.git', 'HEAD')]) {
    await expectError(f.register(file(candidate)), 'denied');
  }
  for (const candidate of ['../workspace-other/outsider.txt', 'file:///host/file', '\\\\host\\file',
    'A:file.txt', 'a\0b', 'a/../sample.txt', '\\\\?\\C:\\file']) {
    await expectError(f.register(file(candidate)), 'invalid');
  }
  if (process.platform === 'win32') {
    for (const candidate of ['NUL', 'COM1.txt', 'data:alternate', 'file.txt.']) await expectError(f.register(file(candidate)), 'invalid');
  }
  await expectError(f.register(file('absent.bin')), 'missing');
});

test('replacing the registered directory with a link does not grant its new target', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.root, 'same-name.txt'), 'registered bytes');
  await fs.writeFile(path.join(f.other, 'same-name.txt'), 'unregistered bytes');
  const original = await f.register(file('same-name.txt'));
  await fs.rename(f.root, `${f.root}-relocated`);
  await fs.symlink(f.other, f.root, process.platform === 'win32' ? 'junction' : 'dir');
  await expectError(f.authority(original.origin), 'denied');
  await expectError(f.register(file('same-name.txt')), 'denied');
});

test('applies an inclusive byte cap and handles a zero-length file', async (t) => {
  const f = await fixture(t);
  const absolutePath = path.join(f.root, 'sample.bin');
  await fs.writeFile(absolutePath, Buffer.alloc(0));
  const empty = await f.register(file('sample.bin'));
  assert.equal(empty.size, 0);
  assert.equal(empty.fingerprint, digest(Buffer.alloc(0)));
  await fs.truncate(absolutePath, MAX_ARTIFACT_FILE_BYTES);
  assert.equal((await f.latest(empty.origin)).size, 8_388_608);
  await fs.truncate(absolutePath, MAX_ARTIFACT_FILE_BYTES + 1);
  await expectError(f.latest(empty.origin), 'too-large');
});

test('validated task worktree is a local source; saved authority survives checkout cleanup', async (t) => {
  const f = await fixture(t);
  const dotGit = await minimalRepository(f.root);
  const slot = path.join(dotGit, 'worktrees', 'logical-task');
  await fs.mkdir(slot, { recursive: true });
  await fs.mkdir(f.checkout);
  const checkoutMarker = path.join(f.checkout, '.git');
  await fs.writeFile(checkoutMarker, `gitdir: ${slot}\n`);
  await fs.writeFile(path.join(slot, 'gitdir'), `${checkoutMarker}\n`);
  await fs.writeFile(path.join(slot, 'commondir'), '../..\n');
  const sample = path.join(f.checkout, 'worktree-output.txt');
  await fs.writeFile(sample, 'original checkout bytes');
  f.task.worktree = { path: f.checkout, repositoryRoot: f.root, createdAt: 'fixture-created-at' };

  f.state.roots = [local(f.checkout)];
  const written = await f.register(file('worktree-output.txt'), f.agent);
  assert.equal(written.origin.path, 'worktree-output.txt');
  assert.deepEqual(written.bytes, Buffer.from('original checkout bytes'));
  await f.authority(written.origin);
  await expectError(f.register(file(path.join(f.other, 'unrelated.txt')), f.agent), 'denied');

  await fs.rm(f.checkout, { recursive: true });
  await fs.rm(slot, { recursive: true });
  f.task.worktree.cleanedAt = 'fixture-cleaned-at';
  await f.authority(written.origin, f.agent); // A cold scope may still name the removed checkout.
  f.state.roots = [local(f.root)];
  await f.authority(written.origin, f.agent);
  await f.authority(written.origin);
  await expectError(f.latest(written.origin), 'missing');
  f.task.worktree = { ...f.task.worktree, path: f.other };
  await f.authority(written.origin); // Stored bytes belong to the stable registry root, not the lifecycle of a checkout.
  await expectError(f.latest(written.origin), 'denied');
  await expectError(f.authority(written.origin, f.agent), 'denied');
});

test('fails before Git for an unrelated repository, unverified checkout, alternate object store or revision syntax', async (t) => {
  const f = await fixture(t);
  const oid = 'a'.repeat(40);
  const otherGit = await minimalRepository(f.other);
  for (const ref of ['HEAD', 'a'.repeat(12), `${oid}^`, '-n', `refs/heads/${oid}`]) {
    await expectError(f.register(git(ref, 'sample.txt')), 'invalid');
  }
  for (const p of ['../sample', '/sample', '.git/HEAD', 'abc\\xyz', 'dir//sample']) {
    await expectError(f.register(git(oid, p)), 'invalid');
  }
  await expectError(f.register(git(oid, 'sample.txt', f.other)), 'denied');

  const localGit = await minimalRepository(f.root);
  await fs.mkdir(f.checkout);
  await fs.writeFile(path.join(f.checkout, '.git'), `gitdir: ${otherGit}\n`);
  await fs.writeFile(path.join(f.checkout, 'sample.txt'), 'misdirected checkout');
  f.task.worktree = { path: f.checkout, repositoryRoot: f.root };
  f.state.roots = [local(f.checkout)];
  await expectError(f.register(file('sample.txt'), f.agent), 'denied');

  await fs.mkdir(path.join(localGit, 'objects', 'info'));
  await fs.writeFile(path.join(localGit, 'objects', 'info', 'alternates'), `${path.join(otherGit, 'objects')}\n`);
  await expectError(f.register(git(oid, 'sample.txt')), 'denied');
});

test('bounded Git plumbing pins the commit and tree path without loading original Git configuration', async (t) => {
  const f = await fixture(t);
  const dotGit = await minimalRepository(f.root);
  const gitConfig = Buffer.from('[core]\nrepositoryformatversion = 0\n[include]\npath = outside-config\n');
  await fs.writeFile(path.join(dotGit, 'config'), gitConfig);
  const commandDirectory = path.join(f.other, 'toolchain');
  await fs.mkdir(commandDirectory);
  const executable = path.join(commandDirectory, process.platform === 'win32' ? 'git.exe' : 'git');
  await fs.writeFile(executable, 'fixture marker; never executed', { mode: 0o700 });
  const envPath = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  const originalEnv = process.env[envPath];
  process.env[envPath] = commandDirectory;
  t.after(() => { if (originalEnv === undefined) delete process.env[envPath]; else process.env[envPath] = originalEnv; });

  const objects = new Map();
  function object(type, bytes) {
    const oid = createHash('sha1').update(`${type} ${bytes.length}\0`).update(bytes).digest('hex');
    objects.set(oid, { type, bytes });
    return oid;
  }
  const binary = Buffer.from([0, 0xff, 13, 10]);
  const oid = object('blob', binary);
  const symlink = object('blob', Buffer.from('outside'));
  const entry = (mode, name, id) => Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(id, 'hex')]);
  const child = object('tree', entry('100755', 'report[1].bin', oid));
  const tree = object('tree', Buffer.concat([entry('120000', 'link', symlink), entry('40000', 'nested', child)]));
  const commit = object('commit', Buffer.from(`tree ${tree}\n\nisolated Git object\n`));
  const native = path.join(f.root, 'nested', 'report[1].bin');
  await fs.mkdir(path.dirname(native));
  await fs.writeFile(native, binary);

  let corruptTree = false;
  let overLimit = false;
  const stub = () => assert.fail('fixture requires the promisified execFile contract');
  stub[promisify.custom] = (bin, args, options) => {
    let input;
    const { cwd, env, maxBuffer, timeout, encoding } = options;
    assert.equal(path.relative(executable, bin), '');
    assert.equal(path.relative(cwd, args[1]), '');
    assert.notEqual(cwd, f.root);
    assert.equal(env.GIT_OBJECT_DIRECTORY, path.join(dotGit, 'objects'));
    assert.equal(env.GIT_NO_REPLACE_OBJECTS, '1');
    assert.equal(env.GIT_ALLOW_PROTOCOL, '');
    assert.equal(env.GIT_ALTERNATE_OBJECT_DIRECTORIES, undefined);
    assert.equal(encoding, 'buffer');
    assert.ok(timeout > 0 && maxBuffer <= MAX_ARTIFACT_FILE_BYTES);
    const [command, option, objectId] = args.slice(6);
    const call = Promise.resolve().then(() => {
      if (command === 'config') {
        assert.deepEqual(args.slice(6), ['config', '--no-includes', '--null', '--file', '-', '--list']);
        assert.deepEqual(input, gitConfig);
        return { stdout: Buffer.from('core.repositoryformatversion\n0\0include.path\noutside-config\0') };
      }
      assert.equal(command, 'cat-file');
      assert.equal(args.length, 9);
      assert.match(objectId, /^[a-f0-9]{40}$/u);
      const object = objects.get(objectId);
      if (!object) throw Object.assign(new Error('no fixture object'), { code: 128 });
      if (option === '-t') return { stdout: Buffer.from(`${object.type}\n`) };
      if (option === '-s') return { stdout: Buffer.from(`${overLimit ? MAX_ARTIFACT_FILE_BYTES + 1 : object.bytes.length}\n`) };
      assert.equal(option, object.type);
      return { stdout: corruptTree && option === 'tree' ? Buffer.from('changed fixture tree') : object.bytes };
    });
    call.child = { stdin: { on() {}, end(data) { input = data; } } };
    return call;
  };
  const originalExecFile = childProcess.execFile;
  let reader;
  try {
    childProcess.execFile = stub;
    syncBuiltinESMExports();
    reader = await import('../host/artifact-source.js?isolated-git-command-fixture');
  } finally {
    childProcess.execFile = originalExecFile;
    syncBuiltinESMExports();
  }
  const register = (source) => reader.registerArtifactSource(f.service, f.owner, f.task, source);
  const result = await register(git(commit, 'nested/report[1].bin'));
  assert.deepEqual(result.bytes, binary);
  assert.equal(result.origin.blob, oid);
  assert.equal(result.absolutePath, native);
  await fs.writeFile(native, 'different current file');
  assert.equal((await register(git(commit, 'nested/report[1].bin'))).absolutePath, null);
  await expectError(register(git(commit, 'link')), 'denied');
  await expectError(register(git(commit, 'nested')), 'denied');
  await expectError(register(git(oid, 'nested/report[1].bin')), 'invalid');
  await expectError(register(git('f'.repeat(40), 'nested/report[1].bin')), 'missing');
  overLimit = true;
  await expectError(register(git(commit, 'nested/report[1].bin')), 'too-large');
  corruptTree = true;
  await expectError(register(git(commit, 'nested/report[1].bin')), 'changed');
});

test('native Git reads the exact regular blob, refuses oversized/nonregular objects, and only returns a matching live path', async (t) => {
  try {
    await run('git', ['--version'], { maxBuffer: 4096 });
  } catch (error) {
    if (error?.code === 'ENOENT' || (process.platform === 'win32' && error?.code === 'EPERM')) {
      t.skip(`native Git subprocess unavailable (${error.code})`);
      return;
    }
    throw error;
  }
  const f = await fixture(t);
  const gitCommand = (...args) => run('git', args, { cwd: f.root, maxBuffer: 64 * 1024,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/iu.test(key))),
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null' } });
  const binary = Buffer.from([0, 42, 255, 13, 10]);
  const live = path.join(f.root, 'report[1].bin');
  await gitCommand('init', '--template=', '--object-format=sha1');
  await fs.mkdir(path.join(f.root, 'nested'));
  await fs.writeFile(path.join(f.root, 'nested', 'match'), binary);
  await fs.writeFile(live, binary);
  const large = path.join(f.root, 'large.bin');
  await fs.writeFile(large, 'x');
  await fs.truncate(large, MAX_ARTIFACT_FILE_BYTES + 1);
  await gitCommand('add', '--', 'report[1].bin', 'large.bin', 'nested/match');
  await gitCommand('update-index', '--chmod=+x', 'report[1].bin');
  await gitCommand('-c', 'user.name=Artifact Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'core.autocrlf=false', 'commit', '-m', 'fixture');
  const commit = (await gitCommand('rev-parse', 'HEAD')).stdout.trim();
  const tree = (await gitCommand('rev-parse', 'HEAD^{tree}')).stdout.trim();
  const gitBlob = (await gitCommand('rev-parse', 'HEAD:report[1].bin')).stdout.trim();

  const first = await f.register(git(commit.toUpperCase(), 'report[1].bin'), f.agent);
  assert.deepEqual(first.bytes, binary);
  assert.equal(first.origin.path, 'report[1].bin');
  assert.equal(first.origin.commit, commit);
  assert.equal(first.origin.blob, gitBlob);
  assert.equal(first.absolutePath, live);
  assert.equal((await f.register(git(commit, 'nested/match'))).absolutePath, path.join(f.root, 'nested', 'match'));
  await fs.writeFile(live, 'edited checkout');
  const second = await f.latest(JSON.parse(JSON.stringify(first.origin)));
  assert.deepEqual(second.bytes, binary);
  assert.equal(second.fingerprint, first.fingerprint);
  assert.equal(second.absolutePath, null);
  await expectError(f.register(git(commit, 'nested')), 'denied');
  await expectError(f.register(git(commit, 'large.bin')), 'too-large');
  for (const object of [tree, gitBlob]) await expectError(f.register(git(object, 'report[1].bin')), 'invalid');
  await expectError(f.register(git('0'.repeat(40), 'report[1].bin')), 'missing');
});
