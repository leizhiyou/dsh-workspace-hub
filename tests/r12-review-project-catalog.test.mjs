import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { HubError } from '../host/constants.js';
import { delegatedOwnerContext } from '../host/delegated-policy.js';
import { discoverDevelopmentCatalog } from '../host/review-project-catalog.js';

const PREFIX = 'dsh-r12-catalog-';
const DECLARATION = '.dsh-review-scope.json';
const GIT_CONFIG = '[core]\n\trepositoryformatversion = 0\n\tbare = false\n';
const BINDINGS = ['DSH_HOME', 'DSH_PROFILE_DIR', 'DSH_DATA_DIR', 'DSH_SESSIONS_DIR', 'DSH_AGENTS_HOME'];

const chain = (id, title, paths) => ({ id, title, paths, operations: ['修改模板内容'], taskTypes: ['feature', 'bug'] });
const template = () => chain('template', '展示模板', ['src/templates']);
const manifest = (project = '合成图书目录') => ({ version: 1, project, chains: [template()],
  manualPaths: ['src/templates/access'], manualExceptions: ['变更权限'] });
const put = (directory, value) => fs.writeFile(path.join(directory, DECLARATION), JSON.stringify(value));

async function ordinaryRepo(directory, config = GIT_CONFIG) {
  const git = path.join(directory, '.git');
  await fs.mkdir(path.join(git, 'objects'), { recursive: true });
  await fs.mkdir(path.join(git, 'refs'));
  await fs.writeFile(path.join(git, 'HEAD'), 'ref: refs/heads/fixture\n');
  await fs.writeFile(path.join(git, 'config'), config);
  return git;
}

async function fixture(t) {
  const parent = await fs.realpath(tmpdir());
  const scratch = await fs.realpath(await fs.mkdtemp(path.join(parent, PREFIX)));
  const root = path.join(scratch, 'workspace');
  const outside = path.join(scratch, 'outside');
  const protectedRoot = path.join(root, 'local-private');
  const previous = new Map(BINDINGS.map((name) => [name, process.env[name]]));
  t.after(async () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    const checked = await fs.realpath(scratch);
    assert.equal(checked, scratch);
    assert.equal(path.dirname(checked), parent);
    assert.ok(path.basename(checked).startsWith(PREFIX));
    await fs.rm(checked, { recursive: true, force: true });
  });
  for (const name of BINDINGS) delete process.env[name];
  process.env.DSH_HOME = protectedRoot;
  await fs.mkdir(protectedRoot, { recursive: true });
  await fs.mkdir(outside);

  const ws = { id: 'ws-catalog', defaultEnvironmentId: 'env-catalog' };
  const c = { ws, delegatedOwner: delegatedOwnerContext({ principal: { kind: 'owner' } }) };
  const state = { managed: true, workspace: ws, registeredRoot: root, resource: { kind: 'dir', path: root },
    reads: 0, onRead: () => {} };
  const service = {
    requireManagedWorkspace(id) {
      if (id !== ws.id || !state.managed) throw new HubError('Not managed', 'workspace/not-managed', 403);
    },
    workspaceInfo: (workspace) => ({ id: workspace.id, path: state.registeredRoot }),
    ctx: { workspaceRegistry: {
      get(id) {
        if (id !== ws.id) return undefined;
        state.onRead(++state.reads);
        return state.workspace;
      },
      environments: { get: (id) => id === ws.defaultEnvironmentId ? { id, resources: [state.resource] } : undefined },
    } },
  };
  return { root, outside, protectedRoot, c, state, discover: (context = c) => discoverDevelopmentCatalog(service, context) };
}

test('Owner sees one candidate per declared chain in the root and immediate ordinary Git projects', async (t) => {
  const { root, c, discover } = await fixture(t);
  const child = path.join(root, 'catalog');
  const nested = path.join(root, 'group', 'nested');
  await ordinaryRepo(root);
  await ordinaryRepo(child);
  await ordinaryRepo(nested);
  await ordinaryRepo(path.join(root, 'no-declaration'));
  await put(root, { ...manifest('根项目'), chains: [template(), chain('search', '目录检索', ['src/search'])] });
  await put(child, manifest('子项目'));
  await put(nested, manifest('不得发现的孙目录'));

  const options = await discover();
  assert.deepEqual(options.map(({ repository, project, business }) => [repository, project, business]), [
    ['.', '根项目', '目录检索'], ['.', '根项目', '展示模板'], ['catalog', '子项目', '展示模板'],
  ]);
  assert.equal(new Set(options.map(({ id }) => id)).size, 3);
  const { id, confirmationToken, anchor, ...candidate } = options[2];
  assert.match(id, /^[a-f0-9]{64}$/u);
  assert.match(confirmationToken, /^[a-f0-9]{64}$/u);
  assert.deepEqual(candidate, { repository: 'catalog', project: '子项目', business: '展示模板',
    operations: ['修改模板内容'], taskTypes: ['feature', 'bug'], manualExceptions: ['变更权限'],
    chain: { id: 'template', title: '展示模板', paths: ['src/templates'] }, manualPaths: ['src/templates/access'] });
  assert.deepEqual(anchor, { workspaceId: c.ws.id, environmentId: c.ws.defaultEnvironmentId, workspaceRoot: root,
    workspaceIdentity: anchor.workspaceIdentity, repositoryRoot: child, repositoryIdentity: anchor.repositoryIdentity,
    gitIdentity: anchor.gitIdentity });
  for (const identity of [anchor.workspaceIdentity, anchor.repositoryIdentity, anchor.gitIdentity]) assert.match(identity, /^-?\d+:-?\d+:-?\d+$/u);
  assert.equal(JSON.stringify(candidate).includes(root), false);
  assert.deepEqual(await discover(), options);
});

test('fresh reads bind confirmation to exact bytes and the live repository identity, not just the candidate id', async (t) => {
  const { root, outside, discover } = await fixture(t);
  const repo = path.join(root, 'catalog');
  const git = await ordinaryRepo(repo);
  await put(repo, manifest());
  const [before] = await discover();
  await fs.writeFile(path.join(repo, DECLARATION), JSON.stringify(manifest(), null, 2));
  const [reformatted] = await discover();
  assert.equal(reformatted.id, before.id);
  assert.notEqual(reformatted.confirmationToken, before.confirmationToken);
  assert.deepEqual(reformatted.anchor, before.anchor);

  await put(repo, manifest('内容已修改'));
  const [edited] = await discover();
  assert.equal(edited.id, before.id);
  assert.notEqual(edited.confirmationToken, reformatted.confirmationToken);
  assert.equal(edited.project, '内容已修改');

  await fs.rename(git, path.join(outside, 'previous-git'));
  await ordinaryRepo(repo);
  const [replaced] = await discover();
  assert.equal(replaced.id, edited.id);
  assert.notEqual(replaced.confirmationToken, edited.confirmationToken);
  assert.equal(replaced.anchor.repositoryIdentity, edited.anchor.repositoryIdentity);
  assert.notEqual(replaced.anchor.gitIdentity, edited.anchor.gitIdentity);
});

test('a change between the catalog read and authenticity reread withholds the racing option', async (t) => {
  const { root, state, discover } = await fixture(t);
  await ordinaryRepo(root);
  await put(root, manifest());
  state.onRead = (read) => {
    if (read === 2) writeFileSync(path.join(root, DECLARATION), JSON.stringify(manifest('稍后出现')));
  };
  assert.deepEqual(await discover(), []);
  const [next] = await discover();
  assert.equal(next.project, '稍后出现');
});

test('malformed, oversized, unsafe and overlapping declarations fail for the entire project', async (t) => {
  const { root, discover } = await fixture(t);
  const safe = path.join(root, 'safe');
  await ordinaryRepo(safe);
  await put(safe, manifest('邻近有效声明'));
  const broken = [
    { ...manifest(), version: '1' },
    { ...manifest(), operations: ['未声明字段'] },
    { ...manifest(), manualPaths: null },
    { ...manifest(), project: '不完整 UTF-16\ud800' },
    { ...manifest(), project: '不可见\u202E顺序' },
    { ...manifest(), project: '字'.repeat(101) },
    { ...manifest(), chains: [template(), chain('escape', '错误', ['../outside'])] },
    { ...manifest(), chains: [template(), chain('absolute', '错误', ['/outside'])] },
    { ...manifest(), chains: [template(), chain('metadata', '错误', ['src/.git/refs'])] },
    { ...manifest(), chains: [template(), chain('overlap', '重叠路径', ['SRC/TEMPLATES/sub'])] },
    { ...manifest(), chains: [template(), chain('template', '重复链号', ['src/other'])] },
    { ...manifest(), chains: [{ ...template(), operations: ['修改', '修改'] }] },
    { ...manifest(), chains: [{ ...template(), taskTypes: ['docs'] }] },
    { ...manifest(), chains: [{ ...template(), paths: Array.from({ length: 41 }, (_, i) => `src/${i}`) }] },
    { ...manifest(), chains: [template(), chain('manual', '坏路径', ['this\\path'])] },
  ];
  for (const [index, declaration] of broken.entries()) {
    const repo = path.join(root, `invalid-${index}`);
    await ordinaryRepo(repo);
    await put(repo, declaration);
  }
  const oversized = path.join(root, 'oversized');
  const malformedUtf8 = path.join(root, 'bad-utf8');
  const duplicateKey = path.join(root, 'duplicate-key');
  await ordinaryRepo(oversized);
  await ordinaryRepo(malformedUtf8);
  await ordinaryRepo(duplicateKey);
  await fs.writeFile(path.join(oversized, DECLARATION), JSON.stringify(manifest()) + ' '.repeat(64 * 1024));
  await fs.writeFile(path.join(malformedUtf8, DECLARATION), Buffer.from([0x7b, 0xc3, 0x28, 0x7d]));
  await fs.writeFile(path.join(duplicateKey, DECLARATION), '{"chains":[],' + JSON.stringify(manifest()).slice(1));
  assert.deepEqual((await discover()).map(({ repository }) => repository), ['safe']);
});

test('never takes authority from paths, links, private directories, or nonordinary Git markers', async (t) => {
  const { root, outside, protectedRoot, c, state, discover } = await fixture(t);
  const linkKind = process.platform === 'win32' ? 'junction' : 'dir';
  await ordinaryRepo(outside);
  await ordinaryRepo(protectedRoot);
  await put(outside, manifest('外部项目'));
  await put(protectedRoot, manifest('受保护项目'));
  await fs.symlink(outside, path.join(root, 'junction-to-outside'), linkKind);
  await fs.symlink(protectedRoot, path.join(root, 'junction-to-private'), linkKind);

  const hardlinked = path.join(root, 'linked-declaration');
  await ordinaryRepo(hardlinked);
  await fs.link(path.join(outside, DECLARATION), path.join(hardlinked, DECLARATION));
  const fileIsDirectory = path.join(root, 'manifest-directory');
  await ordinaryRepo(fileIsDirectory);
  await fs.mkdir(path.join(fileIsDirectory, DECLARATION));
  const linkedGit = path.join(root, 'linked-git');
  const pointer = path.join(root, 'git-pointer');
  const nonGit = path.join(root, 'non-git');
  const incomplete = path.join(root, 'incomplete-git');
  for (const directory of [linkedGit, pointer, nonGit, incomplete]) {
    await fs.mkdir(directory);
    await put(directory, manifest());
  }
  await fs.symlink(path.join(outside, '.git'), path.join(linkedGit, '.git'), linkKind);
  await fs.writeFile(path.join(pointer, '.git'), `gitdir: ${path.join(outside, '.git')}\n`);
  await fs.mkdir(path.join(incomplete, '.git'));
  await fs.writeFile(path.join(incomplete, '.git', 'HEAD'), 'ref: refs/heads/fixture\n');
  for (const [name, config] of [
    ['nested-bare', '[core]\n\tbare = true\n'],
    ['redirected-worktree', `${GIT_CONFIG}\tworktree = ${outside}\n`],
    ['config-includes', `${GIT_CONFIG}[include]\n\tpath = ${path.join(outside, '.git', 'config')}\n`],
  ]) {
    const repo = path.join(root, name);
    await ordinaryRepo(repo, config);
    await put(repo, manifest());
  }

  const scope = { ...c, payload: { root: outside, repository: outside, path: path.join(outside, DECLARATION) } };
  assert.deepEqual(await discover(scope), []);
  state.resource = { kind: 'dir', path: outside };
  assert.deepEqual(await discover(scope), []);
  state.resource = { kind: 'dir', path: root, hostId: 'foreign' };
  assert.deepEqual(await discover(), []);
});

test('catalog refuses forged owners, agent contexts and lost workspace management before lookup', async (t) => {
  const { c, state, discover } = await fixture(t);
  await assert.rejects(discover({ ...c, delegatedOwner: { principal: { kind: 'owner' } } }),
    { code: 'delegated-review/owner-required', status: 403 });
  await assert.rejects(discover({ ...c, agent: { id: 'synthetic-agent' } }),
    { code: 'delegated-review/owner-required', status: 403 });
  state.managed = false;
  await assert.rejects(discover(), { code: 'workspace/not-managed', status: 403 });
  assert.equal(state.reads, 0);
});

test('bounded discovery does not return a truncated catalog when the root listing exceeds its cap', async (t) => {
  const { root, discover } = await fixture(t);
  await ordinaryRepo(root);
  await put(root, manifest());
  for (let batch = 0; batch < 16; batch++) {
    await Promise.all(Array.from({ length: 64 }, (_, i) => fs.writeFile(path.join(root, `noise-${batch}-${i}`), '')));
  }
  assert.deepEqual(await discover(), []);
});
