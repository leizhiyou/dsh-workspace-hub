import * as store from './store.js';
import {
  TASK_STATUS_LABELS,
  PRIORITIES,
  MEMORY_KINDS,
  HubError,
  nowIso,
  isClosedStatus,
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
      // v2 收口总结模板：目标达成情况 / 关键决策 / 遗留项
      const achieved = [];
      achieved.push(`目标：${req.title}${req.description ? ' — ' + req.description : ''}`);
      achieved.push(`任务：共 ${tasks.length} 个，完成 ${doneTasks.length} 个，取消 ${cancelledTasks.length} 个。`);
      for (const t of doneTasks) {
        achieved.push(`- ${t.id}「${t.title}」：${t.result?.summary || '（无结果摘要）'}`);
      }
      for (const t of cancelledTasks) {
        achieved.push(`- ${t.id}「${t.title}」：已取消${t.result?.summary ? '（' + t.result.summary + '）' : ''}`);
      }
      if (tasks.length === 0) achieved.push('- 没有关联任务。');
      if (req.acceptance) achieved.push(`验收标准：${req.acceptance}`);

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
      const decisions = [];
      for (const { m, roles } of decisionMap.values()) {
        decisions.push(`- ${m.id}「${m.title}」（${[...roles].join(' / ')}）：${String(m.content || '').replace(/\s+/g, ' ').slice(0, 360)}`);
      }
      if (decisions.length === 0) decisions.push('- （无记录的关键决策 / 引用记忆）');

      const leftover = [];
      if (cancelledTasks.length > 0) leftover.push(`- 已取消任务：${cancelledTasks.map((t) => `${t.id}「${t.title}」`).join('、')}`);
      for (const t of doneTasks) {
        if (t.result?.risks) leftover.push(`- ${t.id} 风险：${t.result.risks}`);
        if (t.result?.nextSteps) leftover.push(`- ${t.id} 下一步：${t.result.nextSteps}`);
      }
      for (const t of doneTasks) {
        if (t.worktree && !t.worktree.cleanedAt) {
          leftover.push(`- 保留的 worktree：${t.id} ${[t.worktree.branch, t.worktree.path].filter(Boolean).join(' ')}`);
        }
      }
      const pendingCandidates = state.memories.filter(
        (m) =>
          m.status === 'candidate' &&
          (m.sourceRequirementId === req.id || doneTasks.some((t) => t.id === m.sourceTaskId)) &&
          !(m.sourceRequirementId === req.id && m.kind === 'summary'),
      );
      if (pendingCandidates.length > 0) leftover.push(`- 待确认候选记忆：${pendingCandidates.map((m) => m.id).join('、')}`);
      if (!c.settings.autoCleanup) leftover.push('- 自动清理已关闭：保留的 worktree / 任务会话请按需手动清理。');
      for (const warning of cleanup.warnings) leftover.push(`- 清理警告：${warning}`);
      if (leftover.length === 0) leftover.push('- 无已知遗留项。');
      const content = [
        `需求 ${req.id}「${req.title}」已收口。`,
        '',
        '一、目标达成情况',
        ...achieved,
        '',
        '二、关键决策',
        ...decisions,
        '',
        '三、遗留项',
        ...leftover,
      ].join('\n');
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
