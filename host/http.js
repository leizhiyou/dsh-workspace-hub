import { ROUTE, HubError } from './constants.js';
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

export function installHttpRoute(ctx, service) {
  return ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE,
    handler: async (req, res) => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const sub = url.pathname.slice(ROUTE.length);
        if (req.method === 'GET' && sub === '/state') {
          const workspaceId = url.searchParams.get('workspaceId');
          if (!workspaceId) {
            return sendJson(res, 200, {
              ok: true,
              version: '0.7.2',
              workspaces: service.managedWorkspaces(),
              allWorkspaces: service.listWorkspaces(),
            });
          }
          const full = await service.getFullState(workspaceId);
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
          const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : {};
          const result = await service.handleAction(
            workspaceId,
            action,
            payload,
            { actor: { kind: 'user', label: '你' } },
          );
          const full = await service.getFullState(workspaceId);
          return sendJson(res, 200, { ...full, result });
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
          ctx.logger?.warn?.(`[workspace-hub] http ${req.method} ${req.url} failed: ${error?.stack || message}`);
        }
        return sendJson(res, status, { ok: false, error: message });
      }
    },
  });
}
