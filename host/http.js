import { ROUTE, HubError } from './constants.js';
import { delegatedOwnerContext } from './delegated-policy.js';
import * as store from './store.js';

function sendJson(res, status, value) {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

async function readBody(req, limit = 2 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HubError('请求体过大', 'http/too-large', 413);
    chunks.push(chunk);
  }
  if (chunks.length === 0) return '';
  return Buffer.concat(chunks).toString('utf8');
}

function parseJson(text) {
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value;
  } catch {
    throw new HubError('请求体不是有效的 JSON 对象', 'http/invalid-json', 400);
  }
}

function requireUiHeader(req) {
  const header = req.headers['x-workspace-hub'];
  if (header !== '1') throw new HubError('缺少 UI 请求标识（x-workspace-hub）', 'http/missing-client-header', 403);
}

function sendArtifact(res, file) {
  if (res.destroyed || res.writableEnded) return;
  const name = String(file.name || 'artifact').toWellFormed();
  const fallback = name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '') || 'artifact';
  const encoded = encodeURIComponent(name).replace(/['()*!]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  res.writeHead(200, {
    'content-type': 'application/octet-stream',
    'content-disposition': `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
    'content-length': file.bytes.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(file.bytes);
}

export function installHttpRoute(ctx, service) {
  return ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE,
    auth: 'required',
    handler: async (req, res, peer) => {
      let artifactRoute = false;
      try {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const sub = url.pathname.slice(ROUTE.length);
        const isOwner = peer?.principal?.kind === 'owner';
        if (sub === '/delegated-review') {
          const delegatedOwner = delegatedOwnerContext(peer);
          if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '不支持此委托规则操作。' });
          requireUiHeader(req);
          const body = parseJson(await readBody(req, 32 * 1024));
          const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim() : '';
          if (!workspaceId) throw new HubError('缺少 workspaceId', 'http/workspace-required', 400);
          if (body.action === 'policy') return sendJson(res, 200, { ok: true, ...await service.readDelegatedPolicy(workspaceId, delegatedOwner) });
          if (body.action === 'development_policy') return sendJson(res, 200, { ok: true, ...await service.readDelegatedPolicy(workspaceId, delegatedOwner, true) });
          if (body.action === 'workspace_development_policy') return sendJson(res, 200, { ok: true, ...await service.readWorkspaceDevelopmentPolicy(workspaceId, delegatedOwner) });
          if (body.action === 'development_receipt') return sendJson(res, 200, { ok: true, ...await service.readDevelopmentReceipt(workspaceId, delegatedOwner, body.payload) });
          const action = new Map([
            ['set_policy', 'delegatedReview.setPolicy'], ['force_manual', 'delegatedReview.forceManual'],
            ['set_development_policy', 'delegatedReview.setDevelopmentPolicy'],
            ['set_workspace_development_policy', 'delegatedReview.setWorkspaceDevelopmentPolicy'],
            ['decide_development_unit', 'delegatedReview.setDevelopmentDecision'],
          ]).get(body.action);
          if (!action) throw new HubError('不支持此委托规则操作。', 'delegated-review/unknown-operation', 400);
          const value = await service.handleAction(workspaceId, action, body.payload, { delegatedOwner, signal: peer.signal });
          return sendJson(res, 200, { ok: true, ...value });
        }
        if (sub === '/artifacts' || sub === '/artifacts/content') {
          artifactRoute = true;
          if (!isOwner) throw new HubError('需要工作区认证用户访问成果。', 'artifact/owner-required', 403);
          if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '不支持此成果操作。' });
          requireUiHeader(req);
          const body = parseJson(await readBody(req, 32 * 1024));
          const action = sub === '/artifacts/content' ? 'content' : body.action;
          if (sub === '/artifacts' && action === 'content') throw new HubError('请使用专用的文件读取入口。', 'artifact/invalid-request', 400);
          const value = await service.handleArtifactRequest(body.workspaceId, action, body.payload, {
            artifactOwner: true,
            // rc.2 provides an authenticated owner here, not a native-client binding.
            // A local listener or last socket hop also looks local behind a proxy.
            artifactLocalDesktop: false,
            signal: peer.signal,
          });
          return sub === '/artifacts/content' ? sendArtifact(res, value) : sendJson(res, 200, { ok: true, ...value });
        }
        if (req.method === 'GET' && sub === '/state') {
          const workspaceId = url.searchParams.get('workspaceId');
          if (!workspaceId) {
            return sendJson(res, 200, {
              ok: true,
              version: '0.8.3',
              workspaces: service.managedWorkspaces(),
              allWorkspaces: service.listWorkspaces(),
            });
          }
          const full = await service.getFullState(workspaceId, isOwner ? delegatedOwnerContext(peer) : undefined);
          return sendJson(res, 200, full);
        }
        if (req.method === 'POST' && sub === '/workspace-modes') {
          requireUiHeader(req);
          const body = parseJson(await readBody(req));
          const result = service.setWorkspaceModes(body.modes);
          return sendJson(res, 200, { ok: true, ...result });
        }
        if (req.method === 'POST' && sub === '/action') {
          requireUiHeader(req);
          const body = parseJson(await readBody(req));
          const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId : '';
          const action = typeof body.action === 'string' ? body.action : '';
          if (!workspaceId) throw new HubError('缺少 workspaceId', 'http/workspace-required', 400);
          if (!action) throw new HubError('缺少 action', 'http/action-required', 400);
          if (!isOwner && ['task.accept', 'task.toggle_acceptance_step'].includes(action)) {
            throw new HubError('验收只能由工作区认证用户执行。', 'task/accept-user-only', 403);
          }
          const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : {};
          const delegatedClaim = action === 'task.claim' && ['preserve', 'manual'].includes(payload.delegated_claim);
          const manualOnCreate = action === 'task.create' && payload.delegated_review === false;
          const delegatedOwner = isOwner && (manualOnCreate || delegatedClaim || ['requirement.complete', 'requirement.archive'].includes(action))
            ? delegatedOwnerContext(peer) : undefined;
          const result = await service.handleAction(
            workspaceId,
            action,
            payload,
            { actor: { kind: 'user', label: '你' }, artifactOwner: isOwner, delegatedOwner, signal: peer?.signal },
          );
          try {
            const full = await service.getFullState(workspaceId, isOwner ? delegatedOwnerContext(peer) : undefined);
            return sendJson(res, 200, { ...full, result });
          } catch (error) {
            if (action !== 'task.accept') throw error;
            // The action succeeded durably. A separate view refresh must not ask the user to accept twice.
            const warnings = [...(result.warnings || []), '验收已保存，但任务视图尚未刷新。请刷新页面核对。'];
            return sendJson(res, 200, { ok: true, result: { ...result, warnings } });
          }
        }
        if (req.method === 'POST' && sub === '/search') {
          requireUiHeader(req);
          const body = parseJson(await readBody(req));
          const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId : '';
          if (!workspaceId) throw new HubError('缺少 workspaceId', 'http/workspace-required', 400);
          const value = await service.searchHistory(workspaceId, body.query, {
            limit: body.limit,
            fields: body.fields,
            module_id: body.module_id,
            time_range: body.time_range,
            from: body.from,
            to: body.to,
            include_archived: body.include_archived,
          });
          return sendJson(res, 200, value);
        }
        if (req.method === 'POST' && sub === '/backup') {
          if (!isOwner) throw new HubError('只有工作区认证用户可以创建任务中心备份。', 'http/owner-required', 403);
          requireUiHeader(req);
          await readBody(req);
          const info = await store.backupDatabase();
          return sendJson(res, 200, { ok: true, backup: info });
        }
        if (req.method === 'POST' && sub === '/export') {
          requireUiHeader(req);
          const body = parseJson(await readBody(req));
          const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId : '';
          if (!workspaceId) throw new HubError('缺少 workspaceId', 'http/workspace-required', 400);
          if (!service.listWorkspaces().some((w) => w.id === workspaceId)) {
            throw new HubError('工作区不存在', 'http/workspace-not-found', 404);
          }
          const info = await store.exportWorkspaceJson(workspaceId);
          return sendJson(res, 200, { ok: true, export: info });
        }
        return sendJson(res, 404, { ok: false, error: '未找到接口' });
      } catch (error) {
        const status = error instanceof HubError ? error.status || 400 : 500;
        const message = error instanceof Error ? error.message : String(error);
        if (!(error instanceof HubError)) {
          ctx.logger?.warn?.(artifactRoute ? '[workspace-hub] 存取任务成果失败。' : `[workspace-hub] http ${req.method} ${req.url} failed: ${error?.stack || message}`);
        }
        return sendJson(res, status, { ok: false, error: artifactRoute && !(error instanceof HubError) ? '暂时无法访问成果。请刷新任务后重试。' : message });
      }
    },
  });
}
