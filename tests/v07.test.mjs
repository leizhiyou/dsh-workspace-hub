import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-v07-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installRequirementActions } = await import('../host/actions-requirements.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installMemoryActions } = await import('../host/actions-memory.js');

installSharedActions(HubService);
installRequirementActions(HubService);
installTaskActions(HubService);
installMemoryActions(HubService);

let passed = 0;
let failed = 0;
function check(name, condition, extra) {
  if (condition) {
    passed += 1;
    console.log('PASS', name);
  } else {
    failed += 1;
    console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra));
  }
}

const ws = {
  id: 'ws-v07-test',
  title: 'v0.7 test workspace',
  defaultEnvironmentId: 'env-v07',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const ctx = {
  logger: { warn: (...args) => console.warn('[plugin warning]', ...args) },
  workspaceRegistry: {
    get: (id) => (id === ws.id ? ws : undefined),
    list: () => [ws],
    environments: { mainDirectory: () => tempRoot },
    resolveBySession: () => null,
    archivedSessionIds: [],
    archiveSession: async () => {},
  },
  sessionController: {
    create: async () => ({ sessionId: 'session-v07-test' }),
    resolveAgent: async () => ({ error: { message: 'no agent in test' } }),
    rename: async () => {},
  },
  agents: { get: () => null },
  get: (name) => (name === 'worktrees' ? {} : null),
};
const service = new HubService(ctx);
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [ws.id]: 'manual' });
const call = (action, payload) => service.handleAction(ws.id, action, payload, {});
const iso = () => new Date().toISOString();

// ---------------------------------------------------------------- fixture
const longDescription = '【完整需求描述不应被复制】' + '这段背景说明只应留在需求本身。'.repeat(30);
const created = await call('requirement.create', { title: '导出稳定性改进', description: longDescription });
const reqId = created.requirement.id;
await call('requirement.confirm', { id: reqId });
await call('requirement.start', { id: reqId });

const tasks = [];
for (let i = 1; i <= 6; i += 1) {
  const made = await call('task.create', {
    title: `导出稳定性任务 ${i}`,
    description: `用于测试收口总结的任务 ${i}`,
    requirement_id: reqId,
    priority: 'P2',
  });
  tasks.push(made.task);
}

const memories = [];
for (let i = 1; i <= 5; i += 1) {
  const made = await call('memory.remember', {
    kind: 'decision',
    title: `导出约定 ${i}`,
    content: `## 决定\n1. 【关键点${i}】` + `这是第 ${i} 条需要保留的决策要点，正文故意写得很长。`.repeat(5) + '\n## 原因\n1. 说明原因。',
  });
  memories.push(made.memory);
}

const oldPlainContent = '## 决定\n1. 旧记录保持原样，不按新结构重写。\n\n这段纯文本记忆不应在收口时被修改。';
const oldPlain = await call('memory.remember', { kind: 'decision', title: '旧格式决策', content: oldPlainContent });
const oldSummaryContent = '一、目标达成情况\n- 旧收口总结格式，保持原文。\n\n二、关键决策\n- 不批量改写历史候选。\n\n三、遗留项\n- 无。';
const oldSummary = await call('memory.propose', {
  kind: 'summary',
  title: '旧收口总结',
  content: oldSummaryContent,
  source_requirement_id: reqId,
});
const pendingDecision = await call('memory.propose', {
  kind: 'decision',
  title: '待确认的收口补充约定',
  content: '## 规则\n1. 仍待用户确认。',
  source_requirement_id: reqId,
});

// Close five tasks, cancel one, attach references and bounded-field inputs.
{
  const state = await store.loadState(ws.id);
  const taskMap = new Map(state.tasks.filter((t) => t.requirementId === reqId).map((t) => [t.id, t]));
  tasks.forEach((task, index) => {
    const live = taskMap.get(task.id);
    if (!live) return;
    if (index === 5) {
      live.status = 'cancelled';
      live.cancelledAt = iso();
      live.updatedAt = iso();
      return;
    }
    live.status = 'done';
    live.completedAt = iso();
    live.updatedAt = iso();
    live.result = {
      summary: `【结果${index + 1}】` + `任务 ${index + 1} 的提交结果说明，内容很长，只应摘录开头。`.repeat(6),
      changes: '测试变更',
      tests: '测试通过',
      risks: `【风险${index + 1}】` + '遗留风险说明较长，应被压缩到一行。'.repeat(8),
      nextSteps: `【下一步${index + 1}】` + '后续建议说明较长，应被压缩到一行。'.repeat(8),
      submittedAt: iso(),
      submittedByLabel: 'test',
    };
    live.memoryRefs = { cited: [], produced: memories.map((m) => m.id) };
    if (index === 0) live.worktree = { branch: 'feat/v07-summary', path: path.join(tempRoot, 'kept-worktree') };
  });
  await store.saveState(state);
}

// ---------------------------------------------------------------- complete + summary candidate
const completed = await call('requirement.complete', { id: reqId });
const content = completed.memory.content || '';
const lines = content.split('\n');
const sectionLines = (heading) => {
  const marker = `\n## ${heading}\n`;
  const start = content.indexOf(marker);
  if (start < 0) return [];
  const rest = content.slice(start + marker.length);
  return rest
    .split('\n\n')[0]
    .split('\n')
    .filter((line) => /^\d+\.\s/.test(line));
};
const results = sectionLines('结果');
const keys = sectionLines('关键点');
const leftovers = sectionLines('遗留');

check('a completed requirement still creates a candidate summary memory', Boolean(completed.memory) && completed.memory.status === 'candidate' && completed.memory.kind === 'summary' && completed.memory.sourceRequirementId === reqId, completed.memory && { status: completed.memory.status, kind: completed.memory.kind });
check('new summary uses the compact three-section structure', content.startsWith(`需求 ${reqId}「导出稳定性改进」已收口。`) && content.includes('\n## 结果\n') && content.includes('\n## 关键点\n') && content.includes('\n## 遗留\n'), content);
check('old goal/decision/leftover headings and the full requirement description are not copied', !content.includes('一、目标达成情况') && !content.includes('二、关键决策') && !content.includes('三、遗留项') && !content.includes('【完整需求描述不应被复制】') && !content.includes('这段背景说明只应留在需求本身'), content);
check('results are an aggregate plus at most three bounded task results', results.length === 5 && results[0].includes('完成 5 个任务') && results[0].includes('取消 1 个') && results[0].includes('共 6 个') && results.some((line) => line.includes('【结果1】')) && results.some((line) => line.includes('【结果3】')) && !content.includes('【结果4】') && !content.includes('【结果5】') && content.includes('其余 2 个已完成任务'), results);
check('key points come from linked memories and are capped at four', keys.length === 4 && keys.some((line) => line.includes('【关键点1】')) && keys.some((line) => line.includes('【关键点4】')) && !content.includes('【关键点5】'), keys);
check('leftovers are capped at six and say where the rest can be found', leftovers.length === 6 && content.includes('其余遗留项请在任务中心查看。'), leftovers);
check('every summary line stays short enough to scan', lines.every((line) => line.length <= 180), lines.map((line) => line.length));
check('the new summary is materially shorter than the copied-detail template', content.length < 1900, { length: content.length });

const afterState = await store.loadState(ws.id);
const oldPlainAfter = afterState.memories.find((m) => m.id === oldPlain.memory.id);
const oldSummaryAfter = afterState.memories.find((m) => m.id === oldSummary.memory.id);
const pendingAfter = afterState.memories.find((m) => m.id === pendingDecision.memory.id);
check('existing plain-text memories are not rewritten', Boolean(oldPlainAfter) && oldPlainAfter.content === oldPlainContent && oldPlainAfter.status === 'active', oldPlainAfter && { content: oldPlainAfter.content, status: oldPlainAfter.status });
check('old summary candidates are left untouched', Boolean(oldSummaryAfter) && oldSummaryAfter.content === oldSummaryContent && oldSummaryAfter.status === 'candidate', oldSummaryAfter && { content: oldSummaryAfter.content, status: oldSummaryAfter.status });
check('unrelated candidate memories remain candidates', Boolean(pendingAfter) && pendingAfter.status === 'candidate' && pendingAfter.kind === 'decision');

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
