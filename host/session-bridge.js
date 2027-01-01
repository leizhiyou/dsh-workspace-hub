import * as store from './store.js';

const WRITE_TOOLS = new Set(['write', 'edit', 'apply_patch', 'str_replace_editor']);

function headerOf(agent) {
  return agent?.session?.header || {};
}

/** True for user-owned top-level sessions; subagents, side and rewind branches are not recorded. */
export function isTrackableSessionAgent(agent) {
  if (!agent) return false;
  const origin = headerOf(agent).origin;
  if (origin === 'subagent' || origin === 'side' || origin === 'rewind') return false;
  return true;
}

export function isWriteToolExecution(exec) {
  if (!exec || typeof exec.name !== 'string' || !WRITE_TOOLS.has(exec.name)) return false;
  if (exec.name === 'str_replace_editor') {
    const command = String(exec.arguments?.command || exec.arguments?.cmd || '').toLowerCase();
    if (['view', 'list', 'read', 'undo_edit'].includes(command)) return false;
  }
  return true;
}

function messageText(message) {
  const content = Array.isArray(message?.content) ? message.content : [];
  return content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim();
}

/**
 * Keep only messages a human user authored. Hub handoff notices, goal rounds,
 * system context, and subagent traffic are not session-ledger turns.
 */
export function userMessagesForLedger(messages) {
  const out = [];
  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || message.role !== 'user' || !message.id) continue;
    if (message.source?.kind !== 'user') continue;
    const text = messageText(message);
    if (text) out.push({ id: String(message.id), text });
  }
  return out;
}

function basenameOf(value) {
  const s = String(value || '');
  return s.split(/[\\/]/).filter(Boolean).pop() || '';
}

function toolDescription(exec) {
  const args = exec?.arguments && typeof exec.arguments === 'object' ? exec.arguments : {};
  const target = args.path || args.file_path || args.filePath || args.target || args.filename || '';
  const base = basenameOf(target);
  return base ? `会话桥在首次实际修改文件时自动登记（${exec.name} · ${base}）` : `会话桥在首次实际修改时自动登记（${exec.name}）`;
}

/**
 * Installs Host listeners for the session bridge. Registration is deterministic:
 * agent/created registers a per-agent prompt section; agent/pre-step records
 * ledger turns and refreshes the shared-memory brief; tools/result supplies the
 * narrow B fallback for the first real write in an otherwise unassociated session.
 */
export function installSessionBridge(ctx, service) {
  const boxes = new Map();
  const disposers = [];
  const on = (name, handler) => {
    if (typeof ctx.on !== 'function') return;
    const dispose = ctx.on(name, handler);
    if (typeof dispose === 'function') disposers.push(dispose);
  };

  on('agent/created', async ({ agent } = {}) => {
    if (!agent || !isTrackableSessionAgent(agent)) return;
    try {
      const ws = await service.resolveWorkspaceForAgent(agent);
      if (!ws) return;
      const mode = store.getWorkspaceMode(ws.id);
      if (!mode) return;
      const state = await store.loadState(ws.id);
      const box = { text: service.sessionMemoryBrief(state, agent.id) };
      try {
        agent.ctx.systemPrompt.section({
          name: 'workspace-hub:memory-brief',
          order: 241,
          text: () => box.text,
          interpolate: false,
          replacement: '[任务中心] 共享记忆或关联任务有更新。',
          retirement: '[任务中心] 不再注入共享记忆简报。',
        });
      } catch (error) {
        service.warn(`register memory brief failed: ${String(error?.message || error)}`);
        return;
      }
      boxes.set(agent.id, { agent, box, wsId: ws.id });
    } catch (error) {
      service.warn(`agent/created bridge setup failed: ${String(error?.message || error)}`);
    }
  });

  on('agent/disposed', ({ agent } = {}) => {
    if (agent?.id) boxes.delete(agent.id);
  });

  const syncArchived = async (sessionId, archived) => {
    if (!sessionId) return;
    try {
      for (const ws of service.managedWorkspaces()) {
        const state = await store.loadState(ws.id);
        const rec = service.sessionRecord(state, sessionId);
        if (!rec) continue;
        if (Boolean(rec.archivedAt) === Boolean(archived)) return;
        await service.handleAction(ws.id, 'session.set_archived', { session_id: sessionId, archived, host_synced: true }, {});
        return;
      }
    } catch (error) {
      service.warn(`session archive sync failed: ${String(error?.message || error)}`);
    }
  };

  on('workspace/session-archived', (request = {}) => {
    void syncArchived(request.sessionId, true);
  });

  // `workspace/session-unarchiving` fires before the registry removes the id
  // from archivedSessionIds. Do not clear the Hub ledger here: wait for the
  // durable host result, then reconcile against archivedSessionIds. If the
  // host restore fails or stays pending, the ledger remains archived.
  const reconcileUnarchived = (sessionId, attempt = 0) => {
    if (!sessionId) return;
    const stillArchived = (ctx.workspaceRegistry.archivedSessionIds || []).includes(sessionId);
    if (!stillArchived) {
      void syncArchived(sessionId, false);
      return;
    }
    // Host persistence can complete later than the first few hundred ms.
    // Keep a bounded reconciliation window here; normal state refreshes and
    // board reads also reconcile against archivedSessionIds, so a slow host is
    // picked up even after these timers have stopped.
    const delays = [60, 150, 400, 900, 800, 1000, 1500, 2000, 5000, 10000, 15000];
    if (attempt < delays.length) {
      setTimeout(() => reconcileUnarchived(sessionId, attempt + 1), delays[attempt]);
    }
  };
  on('workspace/session-unarchiving', (request = {}) => {
    reconcileUnarchived(request.sessionId, 0);
  });

  on('agent/pre-step', async (payload, next) => {
    const agent = payload?.agent;
    const info = agent ? boxes.get(agent.id) : null;
    if (info) {
      try {
        const ws = service.findWorkspace(info.wsId);
        if (ws && store.getWorkspaceMode(ws.id)) {
          const messages = userMessagesForLedger(payload.messages);
          const context = { agent, sessionId: agent.id, actor: await service.actorForAgent(agent) };
          const result = await service.handleAction(
            ws.id,
            'session.turn',
            { session_id: agent.id, turn: payload.turn, step: payload.step, messages },
            context,
          );
          if (result && typeof result.brief === 'string') info.box.text = result.brief;
          if (result && result.isFork && !result.forkOf && (result.forkResolveAttempts || 0) < 3) {
            const fork = await service.handleAction(ws.id, 'session.resolve_fork', { session_id: agent.id }, context);
            if (fork && fork.linked && typeof fork.brief === 'string') info.box.text = fork.brief;
          }
        }
      } catch (error) {
        service.warn(`pre-step session bridge failed: ${String(error?.message || error)}`);
      }
    }
    return next();
  });

  on('tools/result', (exec, result) => {
    try {
      if (!exec || !result || result.isError || exec.parent) return;
      if (!isWriteToolExecution(exec)) return;
      const agent = exec.agent;
      if (!agent || !isTrackableSessionAgent(agent)) return;
      if (headerOf(agent).isSeeded) return; // Fork children never auto-acquire execution rights via B.
      void (async () => {
        try {
          const ws = await service.resolveWorkspaceForAgent(agent);
          if (!ws || store.getWorkspaceMode(ws.id) !== 'auto') return;
          const state = await store.loadState(ws.id);
          const rec = service.sessionRecord(state, agent.id);
          if (!rec || rec.ignored || rec.archivedAt || rec.isFork) return;
          if (service.isHubDispatchedSession(state, agent.id)) return;
          if (service.hasWorkTaskLink(state, agent.id)) return;
          await service.handleAction(
            ws.id,
            'session.auto_task',
            {
              session_id: agent.id,
              description: toolDescription(exec),
              source: 'narrow-b',
              tool: exec.name,
            },
            { agent, sessionId: agent.id, actor: await service.actorForAgent(agent) },
          );
        } catch (error) {
          service.warn(`narrow-B session registration failed: ${String(error?.message || error)}`);
        }
      })();
    } catch (error) {
      service.warn(`tools/result bridge failed: ${String(error?.message || error)}`);
    }
  });

  return () => {
    boxes.clear();
    for (const dispose of disposers.splice(0)) {
      try { dispose(); } catch { /* ignore */ }
    }
  };
}
