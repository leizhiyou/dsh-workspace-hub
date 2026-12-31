import * as store from './store.js';
import {
  TASK_STATUS_LABELS,
  PRIORITIES,
  MEMORY_KINDS,
  HubError,
  nowIso,
  isClosedStatus,
  splitPointLines,
} from './constants.js';

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function splitPaths(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function parseAcceptanceOrderInput(value) {
  let raw = value;
  if (typeof raw === 'string') {
    if (!raw.trim()) return [];
    try {
      raw = JSON.parse(raw);
    } catch {
      throw new HubError('验收顺序需要是任务编号数组（如 ["T-01","T-02"]）。', 'requirement/acceptance-order-invalid', 400);
    }
  }
  if (!Array.isArray(raw)) {
    throw new HubError('验收顺序需要是任务编号数组（如 ["T-01","T-02"]）。', 'requirement/acceptance-order-invalid', 400);
  }
  const out = [];
  for (const entry of raw) {
    const id = clean(typeof entry === 'string' ? entry : '').toUpperCase();
    if (!id) throw new HubError('验收顺序中包含空白或无效的任务编号。', 'requirement/acceptance-order-invalid', 400);
    if (out.includes(id)) throw new HubError(`验收顺序中任务 ${id} 重复。`, 'requirement/acceptance-order-invalid', 400);
    out.push(id);
  }
  return out;
}

const SUMMARY_MAX_LEFTOVERS = 6;
const SUMMARY_DESCRIPTION_HEADINGS = /^(背景描述|任务目标|完成后的样子|功能描述|功能要求|需求背景|目标与背景|本轮范围|不在本轮范围|本轮不包含|实现范围|范围|验收要点|完成后的体验)$/;
const DECISION_SECTION_LABELS = {
  decision: ['决定', '原因', '影响与边界'],
  convention: ['规则', '适用', '例外'],
  architecture: ['结构', '约束', '取舍'],
  pitfall: ['现象', '原因', '规避'],
};

function clipSummary(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return text.slice(0, Math.max(1, max - 1)).trimEnd() + '…';
}

/** First meaningful line of a memory/result, without markdown heading and list markers. */
function summaryGist(value, max) {
  const lines = String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const line = lines.find((entry) => !/^#{1,6}\s+/.test(entry)) || lines[0] || '';
  return clipSummary(
    line
      .replace(/^(?:[-*•·]|\d+(?:\.\d+)*[.)、]?)\s+/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1'),
    max,
  );
}

/** Put each requirement-description section on its own heading so the summary stays scannable. */
function normalizeRequirementDescription(description) {
  const lines = String(description || '').replace(/\r\n?/g, '\n').split('\n');
  return lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    if (/^#{1,4}\s+/.test(trimmed)) return trimmed;
    if (SUMMARY_DESCRIPTION_HEADINGS.test(trimmed)) return `### ${trimmed}`;
    return line.replace(/\s+$/, '');
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function memorySections(content) {
  const map = new Map();
  let current = null;
  for (const raw of String(content || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const heading = line.match(/^#{1,4}\s+(.+?)\s*#*$/);
    if (heading) {
      const key = heading[1].replace(/[：:]$/, '').trim();
      if (!map.has(key)) map.set(key, []);
      current = key;
      continue;
    }
    const plainHeading = line.match(/^(决定|原因|影响与边界|规则|适用|例外|结构|约束|取舍|现象|规避)[：:]?$/);
    if (plainHeading) {
      current = plainHeading[1];
      if (!map.has(current)) map.set(current, []);
      continue;
    }
    if (current) map.get(current).push(raw);
  }
  return map;
}

function firstPointUnderHeading(lines, label) {
  const index = lines.findIndex((line) => new RegExp(`^#{1,4}\\s*${label}\\s*$`).test(line) || line === label);
  if (index < 0) return '';
  for (let i = index + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^#{1,4}\s+/.test(line) || SUMMARY_DESCRIPTION_HEADINGS.test(line)) break;
    const point = line.replace(/^\s*(?:[-*•·]|\d+(?:\.\d+)*[.)、]?)\s+/, '').trim();
    if (point) return point;
  }
  return '';
}

/** A decision memory is rendered as one labelled block, never as its raw paragraph. */
function formatDecisionMemoryForSummary(memory, index) {
  const labels = DECISION_SECTION_LABELS[memory.kind] || DECISION_SECTION_LABELS.decision;
  const sections = memorySections(memory.content);
  const lines = [`### 决策 ${index}：${memory.title}`];
  let count = 0;
  for (const label of labels) {
    const points = [];
    for (const part of sections.get(label) || []) points.push(...splitPointLines(part));
    if (points.length === 0) continue;
    count += 1;
    if (points.length === 1) {
      lines.push(`${count}. ${label}：${points[0]}`);
    } else {
      lines.push(`${count}. ${label}：`);
      points.forEach((point, i) => lines.push(`   ${count}.${i + 1} ${point}`));
    }
  }
  if (count === 0) {
    const points = splitPointLines(memory.content);
    if (points.length === 0) lines.push('1. 未填写决策内容。');
    else if (points.length === 1) lines.push(`1. 结论：${points[0]}`);
    else {
      lines.push('1. 结论：');
      points.forEach((point, i) => lines.push(`   1.${i + 1} ${point}`));
    }
  }
  return lines.join('\n');
}

function memoryConclusion(memory) {
  const lines = String(memory.content || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const resultPoint = firstPointUnderHeading(lines, '结果');
  const goal = lines.find((line) => /^目标[：:]/.test(line));
  if (goal) {
    const raw = goal.replace(/^目标[：:]\s*/, '').trim();
    const parts = raw.split(/\s+[—–]\s+/).filter(Boolean);
    if (parts.length > 1) {
      const conclusion = parts[parts.length - 1];
      if (conclusion && !SUMMARY_DESCRIPTION_HEADINGS.test(conclusion)) return clipSummary(conclusion, 180);
    }
    if (resultPoint) return clipSummary(resultPoint, 180);
    return clipSummary(parts[0] || raw, 180);
  }
  if (resultPoint) return clipSummary(resultPoint, 180);
  return clipSummary(summaryGist(memory.content, 220) || memory.title, 180);
}

function formatSummaryTaskBlock(task) {
  const points = splitPointLines(task.result?.summary || '');
  const lines = [`### ${task.id}「${task.title}」`];
  if (points.length === 0) lines.push('1. 未填写结果摘要。');
  else lines.push(...points.map((point, index) => `${index + 1}. ${point}`));
  return lines.join('\n');
}

export function installRequirementActions(HubService) {
  Object.assign(HubService.prototype, {
    findModule(state, id) {
      const key = String(id ?? '').trim();
      if (!key) return undefined;
      return state.modules.find((m) => m.id === key.toUpperCase()) || state.modules.find((m) => m.name === key);
    },

    requireModule(state, id) {
      const module = this.findModule(state, id);
      if (!module) throw new HubError(`找不到模块：${id}`, 'module/not-found', 404);
      return module;
    },

    async createModule(c) {
      const state = c.state;
      const payload = c.payload;
      const name = clean(payload.name);
      if (!name) throw new HubError('模块名称不能为空', 'module/name-required', 400);
      if (state.modules.some((m) => !m.archivedAt && m.name.toLowerCase() === name.toLowerCase())) {
        throw new HubError(`模块已存在：${name}`, 'module/duplicate', 400);
      }
      const now = nowIso();
      const module = {
        id: store.nextId(state, 'M'),
        name,
        paths: splitPaths(payload.paths ?? payload.path ?? ''),
        description: clean(payload.description),
        order: state.modules.length,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.modules.push(module);
      this.log(state, c, {
        type: 'cleanup',
        action: 'module-created',
        level: 'detail',
        label: '模块 · 新建',
        title: `新建模块 ${module.id} ${name}`,
      });
      return { module };
    },

    async updateModule(c) {
      const state = c.state;
      const payload = c.payload;
      const module = this.requireModule(state, payload.id);
      if (has(payload, 'name')) {
        const name = clean(payload.name);
        if (!name) throw new HubError('模块名称不能为空', 'module/name-required', 400);
        if (state.modules.some((m) => m.id !== module.id && !m.archivedAt && m.name.toLowerCase() === name.toLowerCase())) {
          throw new HubError(`模块已存在：${name}`, 'module/duplicate', 400);
        }
        module.name = name;
      }
      if (has(payload, 'paths') || has(payload, 'path')) module.paths = splitPaths(payload.paths ?? payload.path ?? '');
      if (has(payload, 'description')) module.description = clean(payload.description);
      module.updatedAt = nowIso();
      this.log(state, c, {
        type: 'cleanup',
        action: 'module-updated',
        level: 'detail',
        label: '模块 · 更新',
        title: `更新模块 ${module.id} ${module.name}`,
      });
      return { module };
    },

    async archiveModule(c) {
      const module = this.requireModule(c.state, c.payload.id);
      if (module.archivedAt) return { module };
      module.archivedAt = nowIso();
      module.updatedAt = module.archivedAt;
      this.log(c.state, c, {
        type: 'cleanup',
        action: 'module-archived',
        level: 'detail',
        label: '模块 · 归档',
        title: `归档模块 ${module.id} ${module.name}`,
      });
      return { module };
    },

    async restoreModule(c) {
      const module = this.requireModule(c.state, c.payload.id);
      if (!module.archivedAt) return { module };
      module.archivedAt = null;
      module.updatedAt = nowIso();
      this.log(c.state, c, {
        type: 'cleanup',
        action: 'module-restored',
        level: 'detail',
        label: '模块 · 恢复',
        title: `恢复模块 ${module.id} ${module.name}`,
      });
      return { module };
    },

    // ---------------- requirements ----------------

    async createRequirement(c) {
      const state = c.state;
      const payload = c.payload;
      const title = clean(payload.title);
      if (!title) throw new HubError('需求标题不能为空', 'requirement/title-required', 400);
      const priority = has(payload, 'priority') ? clean(payload.priority).toUpperCase() || 'P2' : 'P2';
      if (!PRIORITIES.includes(priority)) throw new HubError(`优先级必须是 ${PRIORITIES.join(' / ')}`, 'requirement/invalid-priority', 400);
      let moduleId = null;
      if (has(payload, 'module_id') || has(payload, 'module')) {
        moduleId = this.resolveModuleId(state, has(payload, 'module_id') ? payload.module_id : payload.module);
      }
      const now = nowIso();
      const fromAgent = Boolean(c.agent?.id || c.sessionId);
      const sourceSessionId = fromAgent ? (c.agent?.id || c.sessionId) : (clean(payload.source_session_id) || null);
      const req = {
        id: store.nextId(state, 'R'),
        title,
        description: clean(payload.description),
        acceptance: clean(payload.acceptance),
        acceptanceGuide: clean(payload.acceptance_guide).slice(0, 20000),
        acceptanceOrder: [],
        status: 'draft',
        priority,
        moduleId,
        targetDate: clean(payload.target_date) || null,
        sourceSessionId,
        sourceLabel: fromAgent ? (c.actor?.label || null) : null,
        createdAt: now,
        updatedAt: now,
        confirmedAt: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
        heldAt: null,
        previousStatus: null,
        archivedAt: null,
      };
      state.requirements.push(req);
      this.log(state, c, {
        type: 'requirement',
        action: 'created',
        level: 'key',
        label: '需求 · 创建',
        title: `${req.id} 新建需求：${req.title}`,
        description: req.description || '',
        requirementId: req.id,
        moduleId: req.moduleId || undefined,
      });
      if (req.sourceSessionId && typeof this.recordRequirementLink === 'function') {
        this.recordRequirementLink(c, req, 'created', { sessionId: req.sourceSessionId, source: 'requirement' });
      }
      return { requirement: this.compactRequirement(state, req) };
    },

    async updateRequirement(c) {
      const state = c.state;
      const payload = c.payload;
      const req = this.requireRequirement(state, payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复再编辑', 'requirement/archived', 400);
      if (has(payload, 'title')) {
        const title = clean(payload.title);
        if (!title) throw new HubError('需求标题不能为空', 'requirement/title-required', 400);
        req.title = title;
      }
      if (has(payload, 'description')) req.description = clean(payload.description);
      if (has(payload, 'acceptance')) req.acceptance = clean(payload.acceptance);
      if (has(payload, 'acceptance_guide')) req.acceptanceGuide = clean(payload.acceptance_guide).slice(0, 20000);
      if (has(payload, 'acceptance_order')) {
        const order = parseAcceptanceOrderInput(payload.acceptance_order);
        const reqTaskIds = new Set(state.tasks.filter((t) => t.requirementId === req.id && !t.archivedAt).map((t) => t.id));
        for (const id of order) {
          if (!reqTaskIds.has(id)) {
            throw new HubError(`验收顺序中包含不属于需求 ${req.id} 的任务：${id}`, 'requirement/acceptance-order-invalid', 400);
          }
        }
        const remaining = this.requirementTaskOrder(state, req).map((t) => t.id).filter((id) => !order.includes(id));
        req.acceptanceOrder = [...order, ...remaining];
      }
      if (has(payload, 'priority')) {
        const priority = clean(payload.priority).toUpperCase();
        if (!PRIORITIES.includes(priority)) throw new HubError(`优先级必须是 ${PRIORITIES.join(' / ')}`, 'requirement/invalid-priority', 400);
        req.priority = priority;
      }
      if (has(payload, 'module_id') || has(payload, 'module')) {
        req.moduleId = this.resolveModuleId(state, has(payload, 'module_id') ? payload.module_id : payload.module);
      }
      if (has(payload, 'target_date')) req.targetDate = clean(payload.target_date) || null;
      req.updatedAt = nowIso();
      this.log(state, c, {
        type: 'requirement',
        action: 'updated',
        level: 'detail',
        label: '需求 · 更新',
        title: `更新需求 ${req.id}：${req.title}`,
        requirementId: req.id,
      });
      return { requirement: this.compactRequirement(state, req) };
    },

    async confirmRequirement(c) {
      const req = this.requireRequirement(c.state, c.payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复', 'requirement/archived', 400);
      if (req.status === 'confirmed') return { requirement: this.compactRequirement(c.state, req) };
      if (req.status !== 'draft') throw new HubError(`需求当前是「${this.reqStatus(req)}」，不能确认`, 'requirement/invalid-state', 400);
      req.status = 'confirmed';
      req.confirmedAt = nowIso();
      req.updatedAt = req.confirmedAt;
      this.log(c.state, c, {
        type: 'requirement',
        action: 'confirmed',
        level: 'key',
        label: '需求 · 确认',
        title: `${req.id} 已确认：${req.title}`,
        description: '可以开始拆任务、派发与排期',
        requirementId: req.id,
      });
      return { requirement: this.compactRequirement(c.state, req) };
    },

    reqStatus(req) {
      return req.status;
    },

    async startRequirement(c) {
      const req = this.requireRequirement(c.state, c.payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复', 'requirement/archived', 400);
      if (req.status === 'draft') throw new HubError('需求还是草案，请先「确认」再开始', 'requirement/draft', 400);
      if (req.status === 'active') return { requirement: this.compactRequirement(c.state, req) };
      if (req.status !== 'confirmed') throw new HubError(`需求当前是「${req.status}」，不能开始`, 'requirement/invalid-state', 400);
      const now = nowIso();
      req.status = 'active';
      req.startedAt = req.startedAt || now;
      req.updatedAt = now;
      this.log(c.state, c, {
        type: 'requirement',
        action: 'started',
        level: 'key',
        label: '需求 · 开始',
        title: `${req.id} 开始推进：${req.title}`,
        requirementId: req.id,
      });
      return { requirement: this.compactRequirement(c.state, req) };
    },

    async completeRequirement(c) {
      const state = c.state;
      const req = this.requireRequirement(state, c.payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复', 'requirement/archived', 400);
      if (req.status === 'draft') throw new HubError('草案需求不能直接完成，请先确认并开始', 'requirement/draft', 400);
      if (req.status === 'on_hold') throw new HubError('需求处于搁置，请先恢复再收口', 'requirement/on-hold', 400);
      if (req.status === 'done' || req.status === 'cancelled') throw new HubError(`需求已经是「${req.status}」`, 'requirement/invalid-state', 400);
      const tasks = state.tasks.filter((t) => t.requirementId === req.id);
      const open = tasks.filter((t) => !isClosedStatus(t.status));
      if (open.length > 0) {
        throw new HubError(
          `还有 ${open.length} 个任务未处理：${open.map((t) => `${t.id} ${TASK_STATUS_LABELS[t.status]}`).join('、')}；请先完成或取消。`,
          'requirement/open-tasks',
          400,
        );
      }
      const now = nowIso();
      const doneTasks = tasks.filter((t) => t.status === 'done');
      const cancelledTasks = tasks.filter((t) => t.status === 'cancelled');
      req.status = 'done';
      req.completedAt = now;
      req.updatedAt = now;
      this.log(state, c, {
        type: 'requirement',
        action: 'completed',
        level: 'key',
        label: '需求 · 收口',
        title: `${req.id} 完成需求：${req.title}`,
        description: `完成 ${doneTasks.length} 个任务，取消 ${cancelledTasks.length} 个`,
        requirementId: req.id,
      });
      let cleanup = { notes: [], warnings: [] };
      if (c.settings.autoCleanup) {
        cleanup = await this.cleanupTasksForRequirement(c, req, doneTasks, 'requirement.complete');
        for (const warning of cleanup.warnings) c.warnings.push(warning);
      }
      // 收口总结按用户确认的版式生成：每个决策/任务一个小节，每个信息点一行。
      // 旧的 W-04/W-05 等候选保持原文，不在这里批量改写。
      const decisionMap = new Map();
      for (const t of doneTasks) {
        for (const id of t.memoryRefs?.cited || []) {
          const m = state.memories.find((x) => x.id === id);
          if (!m) continue;
          if (!decisionMap.has(m.id)) decisionMap.set(m.id, { m, roles: new Set() });
          decisionMap.get(m.id).roles.add('引用');
        }
        for (const id of t.memoryRefs?.produced || []) {
          const m = state.memories.find((x) => x.id === id);
          if (!m) continue;
          if (!decisionMap.has(m.id)) decisionMap.set(m.id, { m, roles: new Set() });
          decisionMap.get(m.id).roles.add('产出');
        }
      }
      const pendingCandidates = state.memories.filter(
        (m) =>
          m.status === 'candidate' &&
          (m.sourceRequirementId === req.id || doneTasks.some((t) => t.id === m.sourceTaskId)) &&
          !(m.sourceRequirementId === req.id && m.kind === 'summary'),
      );

      const linkedMemories = [...decisionMap.values()].map(({ m }) => m);
      const decisionMemories = linkedMemories.filter((m) => ['decision', 'convention', 'architecture', 'pitfall'].includes(m.kind));
      const backgroundMemories = linkedMemories.filter((m) => m.kind === 'summary');
      const decisionBlocks = decisionMemories.map((m, i) => formatDecisionMemoryForSummary(m, i + 1));
      const backgroundLines = backgroundMemories.map((m) => `${m.id}「${m.title}」：${memoryConclusion(m)}`);
      const taskBlocks = doneTasks.map((task) => formatSummaryTaskBlock(task));

      const leftover = [];
      if (cancelledTasks.length > 0) {
        const shown = cancelledTasks.slice(0, 3).map((t) => `${t.id}「${t.title}」`).join('、');
        leftover.push(`已取消任务：${shown}${cancelledTasks.length > 3 ? ` 等 ${cancelledTasks.length} 个` : ''}。`);
      }
      for (const warning of cleanup.warnings.slice(0, 2)) leftover.push(`清理警告：${clipSummary(warning, 140)}`);
      const riskTasks = doneTasks.filter((t) => clean(t.result?.risks)).slice(0, 2);
      for (const t of riskTasks) leftover.push(`${t.id} 风险：${clipSummary(t.result.risks, 140)}`);
      const nextTasks = doneTasks.filter((t) => clean(t.result?.nextSteps)).slice(0, 2);
      for (const t of nextTasks) leftover.push(`${t.id} 下一步：${clipSummary(t.result.nextSteps, 140)}`);
      if (pendingCandidates.length > 0) {
        const ids = pendingCandidates.slice(0, 5).map((m) => m.id).join('、');
        leftover.push(`待确认候选记忆：${ids}${pendingCandidates.length > 5 ? ` 等 ${pendingCandidates.length} 条` : ''}。`);
      }
      const keptWorktrees = doneTasks.filter((t) => t.worktree && !t.worktree.cleanedAt).map((t) => t.id);
      if (keptWorktrees.length > 0) leftover.push(`保留的 worktree：${keptWorktrees.slice(0, 5).join('、')}${keptWorktrees.length > 5 ? ` 等 ${keptWorktrees.length} 个` : ''}。`);
      if (!c.settings.autoCleanup) leftover.push('自动清理已关闭：保留的 worktree / 任务会话请按需手动清理。');
      if (leftover.length === 0) leftover.push('无已知遗留项。');
      const truncatedLeftover = leftover.length > SUMMARY_MAX_LEFTOVERS;
      if (truncatedLeftover) leftover.length = SUMMARY_MAX_LEFTOVERS;

      const description = normalizeRequirementDescription(req.description);
      const sections = [
        `需求 ${req.id}「${req.title}」已收口。`,
        `## 目标达成情况\n目标：${req.title}${description ? `\n\n${description}` : ''}`,
        `## 关键决策\n${decisionBlocks.length > 0 ? decisionBlocks.join('\n\n') : '1. 本需求没有单独记录的关键决策。'}`,
        `## 任务\n${taskBlocks.length > 0 ? taskBlocks.join('\n\n') : '1. 没有已完成任务。'}`,
      ];
      if (backgroundLines.length > 0) {
        sections.push(`## 关联背景\n${backgroundLines.map((line, i) => `${i + 1}. ${line}`).join('\n')}`);
      }
      sections.push(`## 遗留\n${leftover.map((line, i) => `${i + 1}. ${line}`).join('\n')}${truncatedLeftover ? '\n（其余遗留项请在任务中心查看。）' : ''}`);
      const content = sections.join('\n\n');
      const summaryTitle = `需求 ${req.id} 总结：${req.title}`;
      let mem = state.memories.find(
        (m) =>
          m.sourceRequirementId === req.id &&
          m.title === summaryTitle &&
          m.content === content &&
          (m.status === 'candidate' || m.status === 'active'),
      );
      if (!mem) {
        mem = this.newProjectMemory(state, {
          kind: 'summary',
          title: summaryTitle,
          content,
          scope: 'workspace',
          moduleId: req.moduleId || null,
          status: 'candidate',
          sourceRequirementId: req.id,
          sourceSessionId: req.sourceSessionId || null,
          tags: ['需求总结'],
        });
      }
      this.log(state, c, {
        type: 'memory',
        action: 'candidate',
        level: 'key',
        label: '记忆 · 候选',
        title: `需求 ${req.id} 收口，生成候选总结 ${mem.id}`,
        description: mem.title,
        memoryId: mem.id,
        requirementId: req.id,
      });
      this.queueNotify(c, req.sourceSessionId, `[任务中心] 需求 ${req.id}「${req.title}」已收口，并生成候选总结 ${mem.id}（待你在记忆页确认）。`);
      return {
        requirement: this.compactRequirement(state, req),
        memory: this.compactProjectMemory(mem),
        cleanup,
      };
    },

    async holdRequirement(c) {
      const state = c.state;
      const req = this.requireRequirement(state, c.payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复', 'requirement/archived', 400);
      if (req.status !== 'confirmed' && req.status !== 'active') {
        throw new HubError(`需求当前是「${req.status}」，不能搁置`, 'requirement/invalid-state', 400);
      }
      const activeTasks = state.tasks.filter(
        (t) => t.requirementId === req.id && ['assigned', 'in_progress', 'blocked', 'review', 'failed'].includes(t.status),
      );
      if (activeTasks.length > 0) {
        throw new HubError(
          `还有进行中的任务：${activeTasks.map((t) => `${t.id} ${TASK_STATUS_LABELS[t.status]}`).join('、')}；请先处理或取消它们再搁置。`,
          'requirement/active-tasks',
          400,
        );
      }
      const now = nowIso();
      req.previousStatus = req.status;
      req.status = 'on_hold';
      req.heldAt = now;
      req.updatedAt = now;
      this.log(state, c, {
        type: 'requirement',
        action: 'held',
        level: 'key',
        label: '需求 · 搁置',
        title: `${req.id} 已搁置：${req.title}`,
        requirementId: req.id,
      });
      return { requirement: this.compactRequirement(state, req) };
    },

    async resumeRequirement(c) {
      const req = this.requireRequirement(c.state, c.payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复', 'requirement/archived', 400);
      if (req.status !== 'on_hold') throw new HubError('需求没有处于搁置状态', 'requirement/invalid-state', 400);
      const now = nowIso();
      req.status = req.previousStatus === 'active' ? 'active' : 'confirmed';
      req.previousStatus = null;
      req.heldAt = null;
      req.updatedAt = now;
      this.log(c.state, c, {
        type: 'requirement',
        action: 'resumed',
        level: 'key',
        label: '需求 · 恢复',
        title: `${req.id} 恢复推进：${req.title}`,
        requirementId: req.id,
      });
      return { requirement: this.compactRequirement(c.state, req) };
    },

    async cancelRequirement(c) {
      const state = c.state;
      const payload = c.payload;
      const req = this.requireRequirement(state, payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复', 'requirement/archived', 400);
      if (req.status === 'cancelled') throw new HubError('需求已经取消', 'requirement/already-cancelled', 400);
      if (req.status === 'done') throw new HubError('已完成的需求不能取消；如需调整请先重新打开', 'requirement/invalid-state', 400);
      const tasks = state.tasks.filter((t) => t.requirementId === req.id);
      const open = tasks.filter((t) => !isClosedStatus(t.status));
      if (open.length > 0) {
        throw new HubError(
          `还有 ${open.length} 个任务未处理：${open.map((t) => `${t.id} ${TASK_STATUS_LABELS[t.status]}`).join('、')}；请先完成或取消这些任务。`,
          'requirement/open-tasks',
          400,
        );
      }
      const now = nowIso();
      req.status = 'cancelled';
      req.cancelledAt = now;
      req.updatedAt = now;
      this.log(state, c, {
        type: 'requirement',
        action: 'cancelled',
        level: 'key',
        label: '需求 · 取消',
        title: `${req.id} 已取消：${req.title}`,
        description: clean(payload.reason),
        requirementId: req.id,
      });
      const taskIds = new Set(tasks.map((t) => t.id));
      this.markMemoriesForReview(state, (m) => m.sourceRequirementId === req.id || taskIds.has(m.sourceTaskId), '来源需求已取消');
      this.queueNotify(c, req.sourceSessionId, `[任务中心] 需求 ${req.id}「${req.title}」已取消。`);
      let cleanup = { notes: [], warnings: [] };
      if (c.settings.autoCleanup) {
        cleanup = await this.cleanupTasksForRequirement(c, req, tasks.filter((t) => t.status === 'done'), 'requirement.cancel');
      }
      return { requirement: this.compactRequirement(state, req), cleanup };
    },

    async reopenRequirement(c) {
      const req = this.requireRequirement(c.state, c.payload.id);
      if (req.archivedAt) throw new HubError('需求已归档，请先恢复再重新打开', 'requirement/archived', 400);
      if (req.status !== 'done' && req.status !== 'cancelled') throw new HubError(`需求当前是「${req.status}」，不需要重新打开`, 'requirement/invalid-state', 400);
      const now = nowIso();
      req.status = 'active';
      req.completedAt = null;
      req.cancelledAt = null;
      req.updatedAt = now;
      this.log(c.state, c, {
        type: 'requirement',
        action: 'reopened',
        level: 'key',
        label: '需求 · 重开',
        title: `${req.id} 重新打开：${req.title}`,
        description: clean(c.payload.reason),
        requirementId: req.id,
      });
      return { requirement: this.compactRequirement(c.state, req) };
    },

    async archiveRequirement(c) {
      const state = c.state;
      const req = this.requireRequirement(state, c.payload.id);
      if (req.archivedAt) {
        return { requirement: this.compactRequirement(state, req), archivedTaskIds: [] };
      }
      if (req.status !== 'done' && req.status !== 'cancelled') {
        throw new HubError('只有已完成或已取消的需求可以归档', 'requirement/invalid-state', 400);
      }
      const linked = state.tasks.filter((t) => t.requirementId === req.id);
      const pending = linked.filter((t) => !t.archivedAt);
      const blocking = pending.filter((t) => (
        req.status === 'done' ? t.status !== 'done' : !isClosedStatus(t.status)
      ));
      if (blocking.length > 0) {
        const detail = blocking.map((t) => `${t.id} ${TASK_STATUS_LABELS[t.status] || t.status}`).join('、');
        if (req.status === 'done') {
          throw new HubError(
            `归档已完成需求前，需求下的未归档任务必须全部验收通过；还有 ${blocking.length} 个未通过：${detail}。已取消或失败的任务可先单独归档；其余任务请完成验收后再归档。`,
            'requirement/unaccepted-tasks',
            400,
          );
        }
        throw new HubError(
          `归档已取消需求前，需求下的未归档任务必须全部处理完；还有 ${blocking.length} 个未处理：${detail}。`,
          'requirement/open-tasks',
          400,
        );
      }
      const now = nowIso();
      req.archivedAt = now;
      req.updatedAt = now;
      for (const task of pending) {
        task.archivedAt = now;
        task.archivedWithRequirementId = req.id;
        task.updatedAt = now;
      }
      this.log(c.state, c, {
        type: 'requirement',
        action: 'archived',
        level: 'key',
        label: '需求 · 归档',
        title: `${req.id} 已归档：${req.title}`,
        description: pending.length > 0
          ? `同时归档 ${pending.length} 个任务：${pending.map((t) => t.id).join('、')}`
          : '其下没有需要同时归档的任务',
        requirementId: req.id,
      });
      for (const task of pending) {
        this.log(state, c, {
          type: 'task',
          action: 'archived',
          level: 'detail',
          label: '任务 · 归档',
          title: `${task.id} 已归档：${task.title}`,
          description: `随需求 ${req.id} 一并归档`,
          taskId: task.id,
          requirementId: req.id,
        });
      }
      return { requirement: this.compactRequirement(state, req), archivedTaskIds: pending.map((t) => t.id) };
    },

    async restoreRequirement(c) {
      const state = c.state;
      const req = this.requireRequirement(state, c.payload.id);
      if (!req.archivedAt) {
        return { requirement: this.compactRequirement(state, req), restoredTaskIds: [] };
      }
      const now = nowIso();
      const autoArchived = state.tasks.filter(
        (t) => t.requirementId === req.id && t.archivedAt && t.archivedWithRequirementId === req.id,
      );
      req.archivedAt = null;
      req.updatedAt = now;
      for (const task of autoArchived) {
        task.archivedAt = null;
        task.archivedWithRequirementId = null;
        task.updatedAt = now;
      }
      this.log(state, c, {
        type: 'requirement',
        action: 'restored',
        level: 'detail',
        label: '需求 · 恢复',
        title: `${req.id} 已恢复：${req.title}`,
        description: autoArchived.length > 0
          ? `同时恢复 ${autoArchived.length} 个随需求归档的任务：${autoArchived.map((t) => t.id).join('、')}`
          : '没有随需求自动归档的任务需要恢复',
        requirementId: req.id,
      });
      for (const task of autoArchived) {
        this.log(state, c, {
          type: 'task',
          action: 'restored',
          level: 'detail',
          label: '任务 · 恢复',
          title: `${task.id} 已恢复：${task.title}`,
          description: `随需求 ${req.id} 一并恢复`,
          taskId: task.id,
          requirementId: req.id,
        });
      }
      return { requirement: this.compactRequirement(state, req), restoredTaskIds: autoArchived.map((t) => t.id) };
    },
  });
}

function has(obj, key) {
  return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key);
}
