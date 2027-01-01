import * as store from './store.js';
import {
  PROJECT_MEMORY_KINDS,
  MEMORY_KINDS,
  DISPATCH_MODES,
  DISPATCH_MODE_LABELS,
  HubError,
  nowIso,
} from './constants.js';

function has(obj, key) {
  return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key);
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function asBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase())) return true;
    if (['false', '0', 'no', 'off'].includes(value.trim().toLowerCase())) return false;
  }
  return fallback;
}

function tagsOf(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/[\n,，、;；]+/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

export function installMemoryActions(HubService) {
  Object.assign(HubService.prototype, {
    assertMemoryActionAccess(c, memory) {
      if (!c.agent) return;
      if (!this.canViewProjectMemory(memory, c.agent.id)) {
        throw new HubError('尚未生效的候选记忆仅来源会话与用户可见，当前会话不能操作它', 'memory/candidate-forbidden', 403);
      }
    },

    requireProjectMemory(state, id) {
      const key = String(id ?? '').trim().toUpperCase();
      const memory = state.memories.find((m) => m.id === key);
      if (!memory) {
        const isTaskMemory = state.taskMemories.some((m) => m.id === key);
        if (isTaskMemory) throw new HubError('任务记忆不支持这个操作；它由任务结果自动维护。', 'memory/task-memory-readonly', 400);
        throw new HubError(`找不到记忆：${id}`, 'memory/not-found', 404);
      }
      return memory;
    },

    memoryInput(c) {
      const state = c.state;
      const p = c.payload;
      const kind = clean(p.kind).toLowerCase() || 'decision';
      if (!PROJECT_MEMORY_KINDS.includes(kind)) {
        throw new HubError(`记忆类型必须是 ${PROJECT_MEMORY_KINDS.join(' / ')}`, 'memory/invalid-kind', 400);
      }
      const title = clean(p.title);
      const content = clean(p.content);
      if (!title) throw new HubError('记忆标题不能为空', 'memory/title-required', 400);
      if (!content) throw new HubError('记忆内容不能为空', 'memory/content-required', 400);
      const scope = clean(p.scope) === 'module' || (has(p, 'module_id') && clean(p.module_id)) ? 'module' : 'workspace';
      let moduleId = null;
      if (scope === 'module') {
        moduleId = this.resolveModuleId(state, has(p, 'module_id') ? p.module_id : p.module);
        if (!moduleId) throw new HubError('模块范围的记忆需要指定模块（module_id）', 'memory/module-required', 400);
      }
      return {
        kind,
        title,
        content: content,
        scope,
        moduleId,
        tags: has(p, 'tags') ? tagsOf(p.tags) : [],
        sourceSessionId: c.agent?.id || c.sessionId || null,
      };
    },

    async rememberMemory(c) {
      const state = c.state;
      const input = this.memoryInput(c);
      const memory = this.newProjectMemory(state, { ...input, status: 'active' });
      this.log(state, c, {
        type: 'memory',
        action: 'active',
        level: 'key',
        label: '记忆 · 记住',
        title: `记住 ${memory.id}：${memory.title}`,
        description: memory.content.slice(0, 500),
        memoryId: memory.id,
        moduleId: memory.moduleId || undefined,
      });
      return { memory: this.compactProjectMemory(memory) };
    },

    async proposeMemory(c) {
      const state = c.state;
      const input = this.memoryInput(c);
      const extra = {};
      if (has(c.payload, 'source_session_id') && clean(c.payload.source_session_id)) extra.sourceSessionId = clean(c.payload.source_session_id);
      if (has(c.payload, 'source_turn') && Number.isFinite(Number(c.payload.source_turn))) extra.sourceTurn = Number(c.payload.source_turn);
      if (has(c.payload, 'source_session_memory_id') && clean(c.payload.source_session_memory_id)) extra.sourceSessionMemoryId = clean(c.payload.source_session_memory_id).toUpperCase();
      if (has(c.payload, 'source_task_id') && clean(c.payload.source_task_id)) {
        const task = this.requireTask(state, c.payload.source_task_id);
        extra.sourceTaskId = task.id;
        extra.sourceRequirementId = task.requirementId || null;
      } else if (has(c.payload, 'source_requirement_id') && clean(c.payload.source_requirement_id)) {
        const req = this.requireRequirement(state, c.payload.source_requirement_id);
        extra.sourceRequirementId = req.id;
        extra.sourceSessionId = req.sourceSessionId || input.sourceSessionId;
      }
      const memory = this.newProjectMemory(state, { ...input, ...extra, status: 'candidate' });
      this.log(state, c, {
        type: 'memory',
        action: 'candidate',
        level: 'key',
        label: '记忆 · 候选',
        title: `生成候选记忆 ${memory.id}：${memory.title}`,
        description: memory.content.slice(0, 500),
        memoryId: memory.id,
        moduleId: memory.moduleId || undefined,
        taskId: memory.sourceTaskId || undefined,
        requirementId: memory.sourceRequirementId || undefined,
      });
      return { memory: this.compactProjectMemory(memory) };
    },

    async confirmMemory(c) {
      if (c.agent) throw new HubError('项目记忆候选的确认生效只能由用户操作', 'memory/user-only', 403);
      const state = c.state;
      const memory = this.requireProjectMemory(state, c.payload.id);
      if (memory.status === 'active') return { memory: this.compactProjectMemory(memory), already: true };
      if (memory.status !== 'candidate') {
        throw new HubError(`只有待确认的候选记忆可以确认生效；当前是「${memory.status}」。`, 'memory/invalid-state', 400);
      }
      const now = nowIso();
      memory.status = 'active';
      memory.confirmedAt = now;
      memory.needsReview = false;
      memory.reviewReason = null;
      memory.updatedAt = now;
      this.log(state, c, {
        type: 'memory',
        action: 'confirmed',
        level: 'key',
        label: '记忆 · 生效',
        title: `${memory.id} 确认生效：${memory.title}`,
        description: memory.content.slice(0, 500),
        memoryId: memory.id,
        moduleId: memory.moduleId || undefined,
        taskId: memory.sourceTaskId || undefined,
        requirementId: memory.sourceRequirementId || undefined,
      });
      return { memory: this.compactProjectMemory(memory) };
    },

    async editMemory(c) {
      const state = c.state;
      const p = c.payload;
      const memory = this.requireProjectMemory(state, p.id);
      this.assertMemoryActionAccess(c, memory);
      if (memory.archivedAt) throw new HubError('记忆已归档，请先恢复再编辑', 'memory/archived', 400);
      if (has(p, 'kind')) {
        const kind = clean(p.kind).toLowerCase();
        if (!PROJECT_MEMORY_KINDS.includes(kind)) throw new HubError(`记忆类型必须是 ${PROJECT_MEMORY_KINDS.join(' / ')}`, 'memory/invalid-kind', 400);
        memory.kind = kind;
      }
      if (has(p, 'title')) {
        const title = clean(p.title);
        if (!title) throw new HubError('记忆标题不能为空', 'memory/title-required', 400);
        memory.title = title;
      }
      if (has(p, 'content')) {
        const content = clean(p.content);
        if (!content) throw new HubError('记忆内容不能为空', 'memory/content-required', 400);
        memory.content = content;
      }
      if (has(p, 'tags')) memory.tags = tagsOf(p.tags);
      if (has(p, 'scope') || has(p, 'module_id') || has(p, 'module')) {
        const scopeRaw = has(p, 'scope') ? clean(p.scope) : memory.scope;
        if (scopeRaw === 'module') {
          const moduleId = has(p, 'module_id') || has(p, 'module')
            ? this.resolveModuleId(state, has(p, 'module_id') ? p.module_id : p.module)
            : memory.moduleId;
          if (!moduleId) throw new HubError('模块范围的记忆需要指定模块', 'memory/module-required', 400);
          memory.scope = 'module';
          memory.moduleId = moduleId;
        } else {
          memory.scope = 'workspace';
          memory.moduleId = null;
        }
      }
      memory.updatedAt = nowIso();
      this.log(state, c, {
        type: 'memory',
        action: 'edited',
        level: 'detail',
        label: '记忆 · 编辑',
        title: `编辑记忆 ${memory.id}：${memory.title}`,
        memoryId: memory.id,
      });
      return { memory: this.compactProjectMemory(memory) };
    },

    async supersedeMemory(c) {
      if (c.agent) throw new HubError('项目记忆的标记替代（直接生效）只能由用户操作', 'memory/user-only', 403);
      const state = c.state;
      const p = c.payload;
      const old = this.requireProjectMemory(state, p.id);
      if (old.archivedAt) throw new HubError('旧记忆已归档，请先恢复或用新记忆直接替代', 'memory/archived', 400);
      if (old.status === 'superseded') throw new HubError('这条记忆已经被替代过了', 'memory/already-superseded', 400);
      const kind = has(p, 'kind') && clean(p.kind) ? clean(p.kind).toLowerCase() : old.kind;
      if (!PROJECT_MEMORY_KINDS.includes(kind)) throw new HubError(`记忆类型必须是 ${PROJECT_MEMORY_KINDS.join(' / ')}`, 'memory/invalid-kind', 400);
      const title = clean(p.title) || old.title;
      const content = clean(p.content);
      if (!content) throw new HubError('替代记忆需要填写新的内容（content）', 'memory/content-required', 400);
      const scopeRaw = has(p, 'scope') ? clean(p.scope) : old.scope;
      let moduleId = null;
      if (scopeRaw === 'module') {
        moduleId = has(p, 'module_id') || has(p, 'module')
          ? this.resolveModuleId(state, has(p, 'module_id') ? p.module_id : p.module)
          : old.moduleId;
        if (!moduleId) throw new HubError('模块范围的记忆需要指定模块', 'memory/module-required', 400);
      }
      const now = nowIso();
      const memory = this.newProjectMemory(state, {
        kind,
        title,
        content,
        scope: scopeRaw === 'module' ? 'module' : 'workspace',
        moduleId,
        status: 'active',
        sourceTaskId: clean(p.source_task_id) || null,
        sourceRequirementId: clean(p.source_requirement_id) || null,
        sourceSessionId: c.agent?.id || c.sessionId || null,
        tags: has(p, 'tags') ? tagsOf(p.tags) : old.tags || [],
        supersedes: old.id,
      });
      old.status = 'superseded';
      old.supersededBy = memory.id;
      old.updatedAt = now;
      old.needsReview = false;
      old.reviewReason = null;
      this.log(state, c, {
        type: 'memory',
        action: 'superseded',
        level: 'key',
        label: '记忆 · 替代',
        title: `${memory.id} 替代 ${old.id}：${memory.title}`,
        description: memory.content.slice(0, 500),
        memoryId: memory.id,
        moduleId: memory.moduleId || undefined,
      });
      return { memory: this.compactProjectMemory(memory), superseded: this.compactProjectMemory(old) };
    },

    async archiveMemory(c) {
      const state = c.state;
      const memory = this.requireProjectMemory(state, c.payload.id);
      this.assertMemoryActionAccess(c, memory);
      if (memory.archivedAt) return { memory: this.compactProjectMemory(memory), already: true };
      memory.statusBeforeArchive = memory.status;
      memory.status = 'archived';
      memory.archivedAt = nowIso();
      memory.updatedAt = memory.archivedAt;
      this.log(state, c, {
        type: 'memory',
        action: 'archived',
        level: 'key',
        label: '记忆 · 归档',
        title: `${memory.id} 已归档：${memory.title}`,
        memoryId: memory.id,
      });
      return { memory: this.compactProjectMemory(memory) };
    },

    async restoreMemory(c) {
      const state = c.state;
      const memory = this.requireProjectMemory(state, c.payload.id);
      this.assertMemoryActionAccess(c, memory);
      if (!memory.archivedAt) return { memory: this.compactProjectMemory(memory), already: true };
      const before = memory.statusBeforeArchive;
      memory.status = before === 'candidate' || before === 'superseded' ? before : 'active';
      memory.archivedAt = null;
      memory.statusBeforeArchive = null;
      memory.updatedAt = nowIso();
      if (memory.status === 'active' && !memory.confirmedAt) memory.confirmedAt = memory.updatedAt;
      this.log(state, c, {
        type: 'memory',
        action: 'restored',
        level: 'detail',
        label: '记忆 · 恢复',
        title: `${memory.id} 已恢复：${memory.title}`,
        memoryId: memory.id,
      });
      return { memory: this.compactProjectMemory(memory) };
    },

    async updateSettings(c) {
      const p = c.payload;
      const current = { ...c.settings };
      if (has(p, 'auto_cleanup')) current.autoCleanup = asBool(p.auto_cleanup, current.autoCleanup);
      let modeChanged = null;
      if (has(p, 'dispatch_mode')) {
        const mode = clean(p.dispatch_mode).toLowerCase();
        if (!DISPATCH_MODES.includes(mode)) {
          throw new HubError(`派发模式必须是 ${DISPATCH_MODES.join(' / ')}`, 'settings/invalid-dispatch-mode', 400);
        }
        const wsId = clean(p.workspace_id) || c.ws.id;
        if (wsId !== c.ws.id) throw new HubError('只能在当前工作区中调整派发模式', 'settings/dispatch-workspace', 400);
        current.dispatchModes = { ...(current.dispatchModes || {}), [c.ws.id]: mode };
        modeChanged = mode;
      }
      const saved = await store.saveSettings(current);
      c.settings = saved;
      this.log(c.state, c, {
        type: 'cleanup',
        action: 'settings',
        level: 'detail',
        label: '设置',
        title: `自动清理安全项：${saved.autoCleanup ? '开启' : '关闭'}`,
      });
      if (modeChanged) {
        this.log(c.state, c, {
          type: 'routing',
          action: 'dispatch-mode',
          level: 'key',
          label: '设置 · 派发模式',
          title: `工作区派发模式改为「${DISPATCH_MODE_LABELS[modeChanged]}」`,
          description: '新任务和重试任务按该模式路由；不自动拆分需求，不追溯批量改派已有任务。',
          moduleId: undefined,
        });
      }
      return { settings: saved };
    },
  });
}
