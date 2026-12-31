import * as store from './store.js';
import { HubError } from './constants.js';

function prop(type, description) {
  return { type, description };
}

function makeTool(def) {
  const properties = def.properties || {};
  const required = def.required || [];
  const parameters = { type: 'object', properties, additionalProperties: false };
  if (required.length > 0) parameters.required = required;
  return {
    name: def.name,
    description: def.description,
    parameters,
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const value = await def.execute(args && typeof args === 'object' ? args : {}, exec);
      return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    },
  };
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function compactPayload(args, keys) {
  const payload = {};
  for (const key of keys) {
    if (args[key] !== undefined && args[key] !== null) payload[key] = args[key];
  }
  return payload;
}

const READABLE_GUIDE = 'Write titles, descriptions and acceptance for a person who has not seen the prior context: say why it matters, what outcome is wanted and what done looks like. For a description with several points, use short section headings (for example 任务目标, 背景描述, 功能描述) and put each point on its own numbered line (1., 2., 3.). Do not use bare ids (such as R-01 or T-07), version labels or internal nicknames instead of an explanation; when citing an id, include the object title or a short plain-language note.';
const SESSION_MEMORY_GUIDE = 'Private-note format: give every note a short readable title and structure the content instead of one long paragraph. Use short section headings and numbered lines. Patterns: finding = conclusion / evidence / impact; decision = decision / reason / impact; todo = action / condition / next step; question = question / known facts / what needs confirming; note = 2-3 key points; summary = 本轮概要 / 关键点 / 下一步. Focus on the current work; a task-submit summary covers the submitted task and its relevant notes/results, and a manual summarize covers current or recent tasks and recent notes, never a dump of all old tasks. A proposed project memory is only a candidate until the user confirms it.';

export function registerTools(ctx, service) {
  const tools = [];
  const add = (definition) => {
    tools.push(ctx.tools.register(definition));
  };
  const run = async (agent, action, payload) => {
    const result = await service.handleAction(null, action, payload || {}, { agent });
    return result;
  };
  const agentOf = (exec) => exec?.agent ?? null;

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_board',
      description:
        'Read the workspace task center. Views: summary (default), tasks, requirements, memories, modules, events, task (with id), requirement (with id), memory (with id). Use summary before splitting requirements, claiming or dispatching work; use task/requirement/memory for full detail. Task ids look like T-15, requirements R-12, memories W-03 or TM-15, modules M-01.',
      properties: {
        view: prop('string', 'summary | tasks | requirements | memories | modules | events | task | requirement | memory'),
        id: prop('string', 'Object id for task/requirement/memory views (e.g. T-15, R-12, W-03).'),
        status: prop('string', 'Optional task status filter for tasks/summary: unclaimed, assigned, in_progress, blocked, review, done, failed, cancelled.'),
        type: prop('string', 'Optional task type filter: feature, bug, research, refactor, docs, chore.'),
        module_id: prop('string', 'Optional module id filter (M-01) or "all".'),
        requirement_id: prop('string', 'Optional requirement id filter.'),
        limit: prop('integer', 'Optional max rows for events (default 100).'),
        level: prop('string', 'For events: key (default in timeline) or all.'),
      },
      async execute(args, exec) {
        const agent = agentOf(exec);
        const out = await service.board(agent, args);
        return JSON.stringify(out, null, 2);
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_requirement',
      description:
        'Create or change a requirement. Actions: create (title required; optional description, acceptance, acceptance_guide, priority P0-P3, module_id, target_date), update (id + fields, including acceptance_order), confirm (draft -> confirmed), start (confirmed -> active), complete (manual close; all tasks must be done/cancelled), hold, resume, cancel (id; confirm required for UI, agents only when user explicitly asks), reopen (id, reason), archive (requires the requirement to be done or cancelled; for a done requirement every unarchived task must be done/accepted, while a cancelled requirement requires its unarchived tasks to be done or cancelled; archives those unarchived tasks together and returns archivedTaskIds), restore (restores the requirement and only the tasks auto-archived with it; returns restoredTaskIds; tasks archived individually stay archived). Requirements can exist before tasks; draft requirements cannot take tasks. acceptance_guide is the requirement-level acceptance manual (overall order, prerequisites, cleanup); acceptance_order lists task ids in review order (all ids must belong to this requirement; missing tasks are appended). ' + READABLE_GUIDE,
      properties: {
        action: prop('string', 'create | update | confirm | start | complete | hold | resume | cancel | reopen | archive | restore'),
        id: prop('string', 'Requirement id (R-01 …).'),
        title: prop('string', 'Requirement title.'),
        description: prop('string', 'Goal / background. ' + READABLE_GUIDE),
        acceptance: prop('string', 'Acceptance criteria.'),
        acceptance_guide: prop('string', 'Requirement-level acceptance guide: overall order, prerequisites and cross-task notes. Empty string clears it.'),
        acceptance_order: { type: 'array', items: { type: 'string' }, description: 'Ordered task ids for the acceptance manual (for example ["T-01","T-02"]). All ids must belong to this requirement and be unarchived; missing tasks are appended.' },
        priority: prop('string', 'P0 | P1 | P2 | P3.'),
        module_id: prop('string', 'Default module id (M-01) or empty to clear.'),
        target_date: prop('string', 'Optional target date (YYYY-MM-DD or free text); empty to clear.'),
        reason: prop('string', 'Reason for cancel/reopen.'),
        confirm: prop('boolean', 'Must be true to cancel.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        const payload = compactPayload(args, ['id', 'title', 'description', 'acceptance', 'acceptance_guide', 'acceptance_order', 'priority', 'module_id', 'target_date', 'reason']);
        if (action === 'cancel') payload.confirm = true;
        const result = await run(agent, `requirement.${action}`, payload);
        return result;
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_task',
      description:
        'Create, dispatch and advance tasks in the workspace task center. Workflow: create task(s) (optionally under a confirmed requirement) -> assign to a session, dispatch_session (new independent session, optional worktree), dispatch_subagent (needs parent_session or current session as parent), attach to an active task, or leave in the claim pool -> executor claims (action=claim) -> update_node -> submit -> accept (user/main session) or return. In an auto-record workspace, when the user asks for actual work and no task exists yet, create the task for the current work segment and then claim it as the current session; pure questions/confirmation and references to T-/R- ids are read-only and must not create or claim tasks. A session may own multiple tasks and tasks may be linked to several sessions. Actions: create, update, claim, assign, dispatch_session, dispatch_subagent, attach, release, block, unblock, update_node, submit, accept, return, reopen, cancel, fail, retry, archive, restore, archive_many, restore_many, cleanup, checklist_add, checklist_toggle, checklist_remove, report_regression, set_acceptance, toggle_acceptance_step, add_note, add_collaborator, remove_collaborator. archive_many and restore_many take ids (an array of task ids) and act on several terminal tasks in one call; other archive/restore calls use task_id. add_note appends a shared task note (executor/collaborator or user); add_collaborator/remove_collaborator use session_id. Acceptance steps live on the task (acceptance_steps: [{action, expect, note?}] plus acceptance_note); they are editable before submission (not in review/done), locked after submit, and a reviewer ticks them during review with toggle_acceptance_step (step_id). report_regression is for a done task: use task_id of the original task and optional title, description, priority, size, tags, module_id to create a linked bug whose relatedTo points at the original task (the original task history is preserved). Cancel requires confirm=true. Agents should only accept, close, archive or report a regression when the user explicitly asks. ' + READABLE_GUIDE,
      properties: {
        action: prop('string', 'One of the actions listed in the description.'),
        task_id: prop('string', 'Task id (T-01 …) for update/claim/assign/… operations.'),
        ids: { type: 'array', items: { type: 'string' }, description: 'For archive_many/restore_many: task ids to archive or restore together.' },
        title: prop('string', 'Title (create/update). Write the outcome in plain language.'),
        description: prop('string', 'Description / background. ' + READABLE_GUIDE),
        acceptance: prop('string', 'Acceptance criteria. ' + READABLE_GUIDE),
        acceptance_steps: { type: 'array', items: { type: 'object', properties: { action: { type: 'string' }, expect: { type: 'string' }, note: { type: 'string' } }, required: ['action', 'expect'] }, description: 'For create/update/set_acceptance: ordered task acceptance steps. Each step needs action (what the reviewer does) and expect (what they should see); note is optional. Sending it replaces the full list. Locked in review/done.' },
        acceptance_note: prop('string', 'For create/update/set_acceptance: optional task-level acceptance note (cleanup, known limits). Empty string clears it.'),
        step_id: prop('string', 'For toggle_acceptance_step: acceptance step id (s1 …) to tick or untick during review.'),
        type: prop('string', 'feature | bug | research | refactor | docs | chore (create; changing type only while unclaimed).'),
        priority: prop('string', 'P0 | P1 | P2 | P3.'),
        size: prop('string', 'S | M | L (routing hint).'),
        tags: prop('string', 'Comma-separated tags.'),
        module_id: prop('string', 'Module id (M-01) or empty to clear.'),
        requirement_id: prop('string', 'Requirement id to link (or empty to unlink).'),
        session_id: prop('string', 'Target session id for assign (or session to claim for).'),
        session_label: prop('string', 'Display label for the target session (optional).'),
        worktree: prop('boolean', 'For dispatch_session: create a git worktree/branch for the new session.'),
        parent_session: prop('string', 'For dispatch_subagent: parent session id (defaults to the calling session).'),
        name: prop('string', 'For dispatch_subagent: optional subagent name (lowercase letters, digits, hyphens).'),
        host_task_id: prop('string', 'For attach: the active host task whose session/worktree will take this task.'),
        reason: prop('string', 'Reason for block / return / reopen / cancel / fail.'),
        node: prop('string', 'For update_node: node key or name (e.g. implement, 实现, regress, 回归).'),
        note: prop('string', 'Optional node note.'),
        result_summary: prop('string', 'For submit: required result summary.'),
        result_changes: prop('string', 'For submit: changed files / commits.'),
        result_tests: prop('string', 'For submit: test results.'),
        result_risks: prop('string', 'For submit: risks / open questions.'),
        result_next: prop('string', 'For submit: suggested next steps.'),
        memory_candidates: prop('string', 'For submit: optional JSON array of {kind,title,content,scope} project-memory candidates produced by this task.'),
        confirm: prop('boolean', 'Must be true for cancel.'),
        stop_session: prop('boolean', 'For cancel: also stop the executor session current turn (default false).'),
        text: prop('string', 'For checklist_add: checklist item text.'),
        item_id: prop('string', 'For checklist_toggle / checklist_remove: checklist item id (c1 …).'),
        content: prop('string', 'For add_note: shared task note content.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        const payload = compactPayload(args, [
          'task_id', 'ids', 'title', 'description', 'acceptance', 'acceptance_steps', 'acceptance_note', 'step_id', 'type', 'priority', 'size', 'tags', 'module_id',
          'requirement_id', 'session_id', 'session_label', 'worktree', 'parent_session', 'name', 'host_task_id',
          'reason', 'node', 'note', 'result_summary', 'result_changes', 'result_tests', 'result_risks',
          'result_next', 'memory_candidates', 'confirm', 'stop_session', 'text', 'item_id', 'content',
        ]);
        if (payload.task_id) payload.id = payload.task_id;
        if (action === 'create') {
          // create does not need id
          delete payload.id;
        } else if (payload.id && !clean(payload.id)) {
          delete payload.id;
        }
        if (action === 'cancel' && args.confirm === undefined) payload.confirm = false;
        const result = await run(agent, `task.${action}`, payload);
        return result;
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_memory',
      description:
        'Work with workspace memory. Actions: remember (create active project memory directly; kind, title, content, optional scope/module_id/tags), propose (candidate memory awaiting user confirmation), confirm (candidate -> active), edit, supersede (id + new content; creates a new active memory and marks old as superseded), archive, restore, search (query). Kinds: convention, decision, architecture, pitfall, summary. Task memories are created automatically by task submission; do not create them here. Memory is never auto-deleted; never archive or supersede without need.',
      properties: {
        action: prop('string', 'remember | propose | confirm | edit | supersede | archive | restore | search'),
        id: prop('string', 'Project memory id (W-01 …) for confirm/edit/supersede/archive/restore.'),
        kind: prop('string', 'convention | decision | architecture | pitfall | summary'),
        title: prop('string', 'Memory title.'),
        content: prop('string', 'Memory content.'),
        scope: prop('string', 'workspace (default) or module.'),
        module_id: prop('string', 'Module id when scope=module.'),
        tags: prop('string', 'Comma-separated tags.'),
        source_task_id: prop('string', 'Optional source task for propose/supersede.'),
        source_requirement_id: prop('string', 'Optional source requirement.'),
        query: prop('string', 'Search text for action=search.'),
        limit: prop('integer', 'Max results for search (default 20).'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        if (action === 'search') {
          const ws = await service.resolveWorkspaceForAgent(agent);
          const state = await store.loadState(ws.id);
          const q = clean(args.query).toLowerCase();
          const limit = Math.min(Math.max(Number.parseInt(String(args.limit ?? '20'), 10) || 20, 1), 50);
          const matches = (text) => !q || String(text || '').toLowerCase().includes(q);
          const project = state.memories
            .filter((m) => matches(m.title) || matches(m.content) || matches((m.tags || []).join(' ')) || matches(m.id))
            .slice(0, limit)
            .map((m) => ({ id: m.id, kind: m.kind, title: m.title, content: m.content.slice(0, 600), status: m.status, scope: m.scope, moduleId: m.moduleId, sourceTaskId: m.sourceTaskId, needsReview: m.needsReview }));
          const taskMems = state.taskMemories
            .filter((m) => matches(m.title) || matches(m.content) || matches(m.taskId))
            .slice(0, limit)
            .map((m) => ({ id: m.id, taskId: m.taskId, title: m.title, content: m.content.slice(0, 600), finalizedAt: m.finalizedAt }));
          return { workspace: service.workspaceInfo(ws), project, taskMemories: taskMems };
        }
        const payload = compactPayload(args, ['id', 'kind', 'title', 'content', 'scope', 'module_id', 'tags', 'source_task_id', 'source_requirement_id']);
        return run(agent, `memory.${action}`, payload);
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_session',
      description:
        'Work with the current session\'s private memory and task collaboration. Actions: note (save a private session memory; content required, optional title, kind finding|decision|todo|question|note|summary, and task_id), share (share private memory id to a task; only an executor or collaborator can share; task_id defaults to the note target), propose (turn private memory id into a project-memory candidate; kind/title/content/scope/module_id optional; edits to title/content are allowed; candidate needs user confirmation), summarize (create a session-private summary candidate; a submission-time summary focuses on that task, while a manual summarize focuses on current or recent tasks and recent notes; it is not shared or proposed automatically and reuses an existing identical candidate), task_note (append a shared task note; task_id and content required; executor/collaborator only), add_collaborator / remove_collaborator (task_id and session_id; user or current executor only). A collaborator can add shared notes but cannot change task status or submit results. Fork children inherit private memory as a writable copy and task relations read-only; they must not be treated as executor. ' + SESSION_MEMORY_GUIDE,
      properties: {
        action: prop('string', 'note | share | propose | summarize | task_note | add_collaborator | remove_collaborator'),
        id: prop('string', 'Session memory id (SM-01 …) for share/propose.'),
        task_id: prop('string', 'Task id (T-01 …) for share/propose/task_note/collaborator actions.'),
        session_id: prop('string', 'Target session for add_collaborator/remove_collaborator.'),
        content: prop('string', 'Memory or shared note content. For a private note, use short section headings and numbered points instead of one long paragraph.'),
        kind: prop('string', 'Session memory kind for note (finding|decision|todo|question|note|summary) or project memory kind for propose (convention|decision|architecture|pitfall|summary).'),
        title: prop('string', 'Short readable title for a private note (recommended; defaults from the content) or the project-memory candidate title for propose.'),
        scope: prop('string', 'For propose: workspace (default) or module.'),
        module_id: prop('string', 'Module id when propose scope=module.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        const payload = compactPayload(args, ['id', 'task_id', 'session_id', 'content', 'kind', 'title', 'scope', 'module_id']);
        if (action === 'summarize') return run(agent, 'session.summarize', payload);
        if (action === 'note' || action === 'share' || action === 'propose') return run(agent, `session.${action === 'note' ? 'add_memory' : `${action}_memory`}`, payload);
        if (action === 'task_note') return run(agent, 'task.add_note', payload);
        if (action === 'add_collaborator') return run(agent, 'task.add_collaborator', payload);
        if (action === 'remove_collaborator') return run(agent, 'task.remove_collaborator', payload);
        throw new HubError(`未知 hub_session 操作：${action}`, 'session/unknown-action', 400);
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_module',
      description:
        'Manage optional workspace modules (submodules / subprojects used for filtering and scoping). Actions: list, create (name required; optional paths and description), update, archive, restore. Prefer one workspace per independent project; use modules for several submodules inside one repository. Creating modules is optional and normally done by the user in the task center.',
      properties: {
        action: prop('string', 'list | create | update | archive | restore'),
        id: prop('string', 'Module id (M-01 …) for update/archive/restore.'),
        name: prop('string', 'Module name.'),
        paths: prop('string', 'Optional directories, one per line or comma-separated.'),
        description: prop('string', 'Optional description.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        if (action === 'list') {
          const ws = await service.resolveWorkspaceForAgent(agent);
          const state = await store.loadState(ws.id);
          return { workspace: service.workspaceInfo(ws), modules: state.modules };
        }
        const payload = compactPayload(args, ['id', 'name', 'paths', 'description']);
        if (typeof payload.paths === 'string') payload.paths = payload.paths.split(/\r?\n|[,，]/).map((v) => v.trim()).filter(Boolean);
        return run(agent, `module.${action}`, payload);
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_timeline',
      description:
        'Read the workspace event timeline (requirements, tasks, memory, cleanup). Defaults to key events only, newest first. Use this for "what happened recently" / "today\'s progress"; use hub_history to search session contents.',
      properties: {
        limit: prop('integer', 'Max events (default 50).'),
        level: prop('string', 'key | all | detail (default key).'),
        type: prop('string', 'requirement | task | memory | cleanup.'),
        module_id: prop('string', 'Optional module id filter.'),
        task_id: prop('string', 'Optional task id filter.'),
        requirement_id: prop('string', 'Optional requirement id filter.'),
        memory_id: prop('string', 'Optional memory id filter.'),
      },
      async execute(args, exec) {
        const agent = agentOf(exec);
        const ws = await service.resolveWorkspaceForAgent(agent);
        const state = await store.loadState(ws.id);
        const events = service.filterEvents(state, {
          level: clean(args.level) || 'key',
          type: clean(args.type) || undefined,
          module_id: clean(args.module_id) || undefined,
          task_id: clean(args.task_id) || undefined,
          requirement_id: clean(args.requirement_id) || undefined,
          memory_id: clean(args.memory_id) || undefined,
          limit: args.limit,
        });
        return { workspace: service.workspaceInfo(ws), events };
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_history',
      description:
        'Search earlier sessions in this workspace by content (title, prompts, responses, thinking, tool calls). Use for "have we discussed/decided X before?". Returns session hits with title, matched snippet and time; open the session in the GUI for full context.',
      properties: {
        query: prop('string', 'Search text (every term must match).'),
        limit: prop('integer', 'Max hits (default 20, max 50).'),
        module_id: prop('string', 'Optional module id filter (M-01); only sessions related to that module are searched.'),
        time_range: prop('string', 'Optional matched-event time filter: all | 24h | 7d | 30d.'),
        include_archived: prop('boolean', 'Include archived sessions (default true; set false to exclude them).'),
        fields: prop('string', 'Optional comma-separated fields: title, prompt, response, thinking, tool-call, tool-result.'),
      },
      required: ['query'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const ws = await service.resolveWorkspaceForAgent(agent);
        const options = { limit: args.limit };
        if (clean(args.module_id)) options.module_id = clean(args.module_id);
        if (clean(args.time_range)) options.time_range = clean(args.time_range);
        if (args.include_archived !== undefined) options.include_archived = args.include_archived === true;
        if (clean(args.fields)) options.fields = clean(args.fields).split(/[,\s]+/).map((v) => v.trim()).filter(Boolean);
        return service.searchHistory(ws.id, args.query, options);
      },
    }),
  );

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_route',
      description:
        'Read-only routing advice for a task (existing task_id, or a draft described by title/type/priority/size/module_id/requirement_id/tags). Returns ranked suggestions for independent session (+ worktree), subagent, attaching to an existing active task session (with hostTaskId), or the claim pool, with reasons. Advice only: it never dispatches or assigns anything; the user decides.',
      properties: {
        task_id: prop('string', 'Existing task id (T-01 …). Omit to evaluate a hypothetical draft using the other fields.'),
        title: prop('string', 'Draft title (for planning before creation).'),
        description: prop('string', 'Draft description (optional).'),
        type: prop('string', 'Draft type: feature | bug | research | refactor | docs | chore.'),
        priority: prop('string', 'Draft priority: P0 | P1 | P2 | P3.'),
        size: prop('string', 'Draft size: S | M | L.'),
        module_id: prop('string', 'Draft module id.'),
        requirement_id: prop('string', 'Draft requirement id.'),
        tags: prop('string', 'Draft comma-separated tags.'),
      },
      async execute(args, exec) {
        const agent = agentOf(exec);
        const ws = await service.resolveWorkspaceForAgent(agent);
        const state = await store.loadState(ws.id);
        const id = clean(args.task_id ?? args.id);
        let target;
        if (id) {
          target = state.tasks.find((t) => t.id === id.toUpperCase());
          if (!target) throw new HubError(`找不到任务：${id}`, 'task/not-found', 404);
        } else {
          target = {
            id: '(draft)',
            title: clean(args.title) || '（未命名任务）',
            description: clean(args.description),
            type: clean(args.type).toLowerCase() || 'feature',
            priority: clean(args.priority).toUpperCase() || 'P2',
            size: clean(args.size).toUpperCase() || '',
            moduleId: clean(args.module_id) || null,
            requirementId: clean(args.requirement_id) || null,
            tags: clean(args.tags).split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean),
          };
        }
        return {
          workspace: service.workspaceInfo(ws),
          target: {
            id: target.id,
            title: target.title,
            type: target.type,
            priority: target.priority,
            size: target.size || null,
            moduleId: target.moduleId || null,
            requirementId: target.requirementId || null,
            tags: target.tags || [],
            status: target.status || null,
          },
          suggestions: service.routingSuggestions(state, target),
        };
      },
    }),
  );

  return () => {
    for (const dispose of tools.reverse()) {
      try {
        dispose?.();
      } catch {
        /* ignore */
      }
    }
  };
}
