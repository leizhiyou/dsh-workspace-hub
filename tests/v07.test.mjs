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
const description = [
  '背景描述',
  '1. 【背景1】多个信息点容易挤在同一条，用户看不出重点和后续动作。',
  '2. 【背景2】需要让收口总结、决策和任务都能一眼扫读。',
  '',
  '任务目标',
  '1. 【目标1】把收口总结改成按信息点分行的结构。',
  '2. 【目标2】每个决策、任务各占一个小节。',
  '',
  '本轮范围',
  '1. 【范围1】保留收口总结的完整分节并逐点排版。',
  '2. 【范围2】任务记忆按标签分行编号。',
  '',
  '完成后的样子',
  '1. 【样子1】打开总结能先看到目标和背景。',
  '2. 【样子2】每个决策和任务下面都有分行要点。',
].join('\n');
const created = await call('requirement.create', { title: '导出稳定性改进', description });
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
    content: `## 决定\n1. 【关键点${i}】` + `这是第 ${i} 条需要保留的决策要点，正文故意写得很长。`.repeat(5) + '\n## 原因\n1. 说明原因。\n## 影响与边界\n1. 旧记录不改写，新总结按新格式生成。',
  });
  memories.push(made.memory);
}
const background = await call('memory.remember', {
  kind: 'summary',
  title: '前期收口摘要',
  content: '需求 R-00「前期工作」已收口。\n\n## 目标达成情况\n目标：前期工作 — 已完成基础平台与数据迁移。\n\n## 任务\n### T-00「基础迁移」\n1. 完成基础迁移。',
});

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
const unapprovedProduced = await call('memory.propose', {
  kind: 'decision',
  title: 'V07 未获准产出候选',
  content: 'V07-UNCONFIRMED-PRODUCED-BODY 未获用户确认',
});

// Close five tasks, cancel one, attach references and bounded-field inputs.
let archivedConclusion = null;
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
      summary: `【结果${index + 1}】` + `任务 ${index + 1} 的提交结果说明，应独立成行。`.repeat(6),
      changes: '测试变更',
      tests: '测试通过',
      risks: `【风险${index + 1}】` + '遗留风险说明较长，应保留在遗留小节。'.repeat(8),
      nextSteps: `【下一步${index + 1}】` + '后续建议说明较长，应保留在遗留小节。'.repeat(8),
      submittedAt: iso(),
      submittedByLabel: 'test',
    };
    live.memoryRefs = { cited: [background.memory.id], produced: memories.map((m) => m.id) };
    if (index === 0) live.memoryRefs.produced.push(unapprovedProduced.memory.id);
    if (index === 0) live.worktree = { branch: 'feat/v07-summary', path: path.join(tempRoot, 'kept-worktree') };
  });
  const archivedSession = {
    id: 'session-v07-archived',
    title: '导出稳定性归档会话',
    archivedAt: iso(),
    createdAt: iso(),
    updatedAt: iso(),
    archiveSnapshot: {
      id: 'AS-07',
      sourceLabel: '归档生成',
      createdAt: iso(),
      taskIndex: [{ id: tasks[0].id, title: '导出稳定性任务 1', status: 'done', statusLabel: '已完成', summary: '' }],
      requirementIndex: [{ id: reqId, title: '导出稳定性改进', status: 'done', statusLabel: '已完成' }],
      pending: ['V07-未获准私有待办'],
      issues: ['V07-未获准私有待办'],
      memoryIndex: [],
      summaryCandidateId: null,
    },
  };
  state.sessionRecords = state.sessionRecords || [];
  state.sessionRecords.push(archivedSession);
  state.sessionLinks = state.sessionLinks || [];
  state.sessionLinks.push({
    id: 'SL-v07-archive-source', sessionId: archivedSession.id, targetType: 'requirement', targetId: reqId,
    relation: 'created', active: true, createdAt: iso(), updatedAt: iso(),
  });
  archivedConclusion = service.newProjectMemory(state, {
    kind: 'decision',
    title: '已获准归档结论',
    content: '## 决定\n1. 归档结论已获准并保留。',
    status: 'active',
    sourceSessionId: archivedSession.id,
  });
  await store.saveState(state);
}

// ---------------------------------------------------------------- complete + summary candidate
const completed = await call('requirement.complete', { id: reqId });
const content = completed.memory.content || '';
const sectionText = (heading) => {
  const marker = `\n## ${heading}\n`;
  const start = content.indexOf(marker);
  if (start < 0) return '';
  const rest = content.slice(start + marker.length);
  const next = rest.search(/\n## /);
  return next >= 0 ? rest.slice(0, next) : rest;
};
const numbered = (text) => text.split('\n').filter((line) => /^\d+\.\s/.test(line));
const decisions = sectionText('关键决策');
const taskSection = sectionText('任务');
const backgrounds = sectionText('关联背景');
const archiveSources = sectionText('归档来源索引');
const leftoverLines = numbered(sectionText('遗留'));

check('a completed requirement still creates a candidate summary memory', Boolean(completed.memory) && completed.memory.status === 'candidate' && completed.memory.kind === 'summary' && completed.memory.sourceRequirementId === reqId, completed.memory && { status: completed.memory.status, kind: completed.memory.kind });
check('the summary uses the confirmed section structure', content.startsWith(`需求 ${reqId}「导出稳定性改进」已收口。`) && content.includes('\n## 目标达成情况\n目标：导出稳定性改进') && content.includes('\n## 关键决策\n') && content.includes('\n## 任务\n') && content.includes('\n## 遗留\n'), content);
check('the target section keeps the requirement description and normalizes its optional scope subheading', content.includes('\n### 背景描述\n1. 【背景1】') && content.includes('\n### 任务目标\n1. 【目标1】') && content.includes('\n### 本轮范围\n1. 【范围1】') && content.includes('\n### 完成后的样子\n1. 【样子1】') && !content.includes('一、目标达成情况') && !content.includes('二、关键决策') && !content.includes('三、遗留项'), content.slice(0, 900));
check('the decisions section has one heading per decision and labelled points underneath', (decisions.match(/^### 决策 \d+：/gm) || []).length === 5 && decisions.includes('### 决策 1：导出约定 1') && decisions.includes('### 决策 5：导出约定 5') && decisions.includes('1. 决定：') && decisions.includes('2. 原因：') && decisions.includes('3. 影响与边界：') && decisions.includes('【关键点5】'), decisions);
check('the tasks section has one heading per completed task and one sentence per line', (taskSection.match(/^### T-\d+「/gm) || []).length === 5 && taskSection.includes('### T-01「导出稳定性任务 1」') && taskSection.includes('### T-05「导出稳定性任务 5」') && !taskSection.includes('T-06') && numbered(taskSection).some((line) => line.includes('【结果1】')) && (taskSection.match(/^2\. 任务 1 的提交结果说明，应独立成行。$/gm) || []).length >= 1, taskSection);
check('summary-type references are kept as one-line background conclusions', backgrounds.includes(`${background.memory.id}「前期收口摘要」：已完成基础平台与数据迁移。`) && !backgrounds.includes('## 目标达成情况'), backgrounds);
check('archived related sessions are cited as a permission-safe source index with approved conclusions only',
  content.includes('\n## 归档来源索引\n') && archiveSources.includes('AS-07')
  && archiveSources.includes('导出稳定性归档会话') && archiveSources.includes('已获准归档结论')
  && archiveSources.includes(archivedConclusion.id) && archiveSources.includes(tasks[0].id)
  && archiveSources.includes('归档结论已获准并保留。')
  && !archiveSources.includes('V07-未获准私有待办')
  && !archiveSources.includes('私有正文'), archiveSources);
check('leftovers are one point per line, capped at six, and state where the rest can be found', leftoverLines.length === 6 && content.includes('其余遗留项请在任务中心查看。') && content.includes('T-06'), leftoverLines);
check('the old goal/decision/leftover headings and the old raw decision blobs are not copied', !content.includes('W-03「需求 R-02 总结：') && !content.includes('W-02「v4 实现进度') && !content.includes('【完整需求描述不应被复制】'), content.slice(0, 1200));
check('unconfirmed task-produced candidates are not copied into requirement summary decisions or background',
  !content.includes('V07 未获准产出候选') && !content.includes('V07-UNCONFIRMED-PRODUCED-BODY'), content);

const plainReq = await call('requirement.create', { title: '没有范围清单的需求', description: '背景描述\n1. 这里只有背景，没有本轮范围。' });
await call('requirement.confirm', { id: plainReq.requirement.id });
await call('requirement.start', { id: plainReq.requirement.id });
const plainTask = await call('task.create', { title: '简单完成任务', description: '用于验证可选范围小节', requirement_id: plainReq.requirement.id });
{
  const state = await store.loadState(ws.id);
  const live = state.tasks.find((t) => t.id === plainTask.task.id);
  live.status = 'done';
  live.completedAt = iso();
  live.updatedAt = iso();
  live.result = { summary: '完成简单任务。', changes: '', tests: '', risks: '', nextSteps: '', submittedAt: iso(), submittedByLabel: 'test' };
  await store.saveState(state);
}
const plainCompleted = await call('requirement.complete', { id: plainReq.requirement.id });
check('a requirement without an explicit scope list omits the optional 本轮范围 section', !plainCompleted.memory.content.includes('### 本轮范围') && !plainCompleted.memory.content.includes('### 不在本轮范围'), plainCompleted.memory.content);

const lateReq = await call('requirement.create', { title: '晚归档不覆盖需求', description: '会话在需求收口后才归档。' });
await call('requirement.confirm', { id: lateReq.requirement.id });
await call('requirement.start', { id: lateReq.requirement.id });
const lateTask = await call('task.create', { title: '晚归档任务', description: '用于验证晚归档不覆盖已生效总结。', requirement_id: lateReq.requirement.id });
{
  const state = await store.loadState(ws.id);
  const live = state.tasks.find((task) => task.id === lateTask.task.id);
  live.status = 'done';
  live.completedAt = iso();
  live.updatedAt = iso();
  live.result = { summary: '完成晚归档任务。', changes: '', tests: '', risks: '', nextSteps: '', submittedAt: iso(), submittedByLabel: 'test' };
  await store.saveState(state);
}
const lateCompleted = await call('requirement.complete', { id: lateReq.requirement.id });
const lateSummaryId = lateCompleted.memory.id;
await call('memory.confirm', { id: lateSummaryId });
const lateBefore = (await store.loadState(ws.id)).memories.find((memory) => memory.id === lateSummaryId);
{
  const state = await store.loadState(ws.id);
  state.sessionRecords.push({
    id: 'session-v07-late', title: '晚归档会话', archivedAt: iso(), createdAt: iso(), updatedAt: iso(),
    archiveSnapshot: {
      id: 'AS-LATE', sourceLabel: '归档生成', createdAt: iso(),
      taskIndex: [{ id: lateTask.task.id, title: '晚归档任务', status: 'done', statusLabel: '已完成', summary: '' }],
      requirementIndex: [{ id: lateReq.requirement.id, title: '晚归档不覆盖需求', status: 'done', statusLabel: '已完成' }],
      pending: [], issues: [], memoryIndex: [], summaryCandidateId: null,
    },
  });
  state.sessionLinks.push({
    id: 'SL-v07-late', sessionId: 'session-v07-late', targetType: 'requirement', targetId: lateReq.requirement.id,
    relation: 'created', active: true, createdAt: iso(), updatedAt: iso(),
  });
  await store.saveState(state);
}
const lateAfter = (await store.loadState(ws.id)).memories.find((memory) => memory.id === lateSummaryId);
check('a session archived after the requirement closes does not rewrite the already effective summary',
  lateAfter.status === 'active' && lateAfter.content === lateBefore.content
  && !lateAfter.content.includes('晚归档会话') && !lateAfter.content.includes('AS-LATE'), lateAfter);

const afterState = await store.loadState(ws.id);
const oldPlainAfter = afterState.memories.find((m) => m.id === oldPlain.memory.id);
const oldSummaryAfter = afterState.memories.find((m) => m.id === oldSummary.memory.id);
const pendingAfter = afterState.memories.find((m) => m.id === pendingDecision.memory.id);
check('existing plain-text memories are not rewritten', Boolean(oldPlainAfter) && oldPlainAfter.content === oldPlainContent && oldPlainAfter.status === 'active', oldPlainAfter && { content: oldPlainAfter.content, status: oldPlainAfter.status });
check('old summary candidates are left untouched', Boolean(oldSummaryAfter) && oldSummaryAfter.content === oldSummaryContent && oldSummaryAfter.status === 'candidate', oldSummaryAfter && { content: oldSummaryAfter.content, status: oldSummaryAfter.status });
check('unrelated candidate memories remain candidates', Boolean(pendingAfter) && pendingAfter.status === 'candidate' && pendingAfter.kind === 'decision');

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
