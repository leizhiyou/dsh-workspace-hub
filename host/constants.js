export const ROUTE = '/workspace-hub-6b1e';
export const STORE_VERSION = 1;

export const TASK_TYPES = {
  feature: {
    label: '功能',
    nodes: [
      ['claim', '认领'],
      ['implement', '实现'],
      ['check', '自检'],
      ['submit', '提交'],
      ['accept', '验收'],
    ],
  },
  bug: {
    label: '缺陷',
    nodes: [
      ['claim', '认领'],
      ['reproduce', '复现'],
      ['fix', '修复'],
      ['regress', '回归'],
      ['accept', '验收'],
    ],
  },
  research: {
    label: '调研',
    nodes: [
      ['claim', '认领'],
      ['research', '调研'],
      ['conclude', '结论'],
      ['accept', '验收'],
    ],
  },
  refactor: {
    label: '重构',
    nodes: [
      ['claim', '认领'],
      ['refactor', '改造'],
      ['regress', '回归'],
      ['submit', '提交'],
      ['accept', '验收'],
    ],
  },
  docs: {
    label: '文档',
    nodes: [
      ['claim', '认领'],
      ['process', '处理'],
      ['submit', '提交'],
      ['accept', '验收'],
    ],
  },
  chore: {
    label: '杂务',
    nodes: [
      ['claim', '认领'],
      ['process', '处理'],
      ['submit', '提交'],
      ['accept', '验收'],
    ],
  },
};

export const TASK_TYPE_KEYS = Object.keys(TASK_TYPES);
export const PRIORITIES = ['P0', 'P1', 'P2', 'P3'];
export const SIZES = ['S', 'M', 'L'];

export const TASK_STATUS_LABELS = {
  unclaimed: '待认领',
  assigned: '已分派·待接取',
  in_progress: '进行中',
  blocked: '阻塞',
  review: '待验收',
  done: '已完成',
  failed: '失败',
  cancelled: '已取消',
};
export const TASK_STATUSES = Object.keys(TASK_STATUS_LABELS);
/** In-progress tasks with no recorded next step, wait or collaborator are flagged as possibly stalled;
 * even with a next step, four hours without progression triggers the same non-blocking hint. */
export const TASK_STALL_AFTER_MS = 4 * 60 * 60 * 1000;
export const TASK_NEXT_WAITING_FOR = ['collaborator', 'user', 'external'];
export const TASK_NEXT_WAITING_FOR_LABELS = {
  collaborator: '协作者',
  user: '用户',
  external: '外部',
};
/** Active work that has not reached a closed state (done / cancelled). Failed is not closed. */
export const TASK_ACTIVE_STATUSES = ['unclaimed', 'assigned', 'in_progress', 'blocked', 'review'];
export const TASK_CLOSED_STATUSES = ['done', 'cancelled'];
export const TASK_OPEN_FOR_SESSION = ['unclaimed', 'assigned', 'in_progress', 'blocked', 'review', 'failed'];

export const REQUIREMENT_STATUS_LABELS = {
  draft: '草案',
  confirmed: '已确认',
  active: '进行中',
  done: '已完成',
  on_hold: '搁置',
  cancelled: '已取消',
};
export const REQUIREMENT_STATUSES = Object.keys(REQUIREMENT_STATUS_LABELS);

export const MEMORY_KINDS = {
  convention: '约定',
  decision: '决策',
  architecture: '架构',
  pitfall: '踩坑',
  summary: '总结',
};
export const PROJECT_MEMORY_KINDS = Object.keys(MEMORY_KINDS);
export const MEMORY_STATUS_LABELS = {
  candidate: '待确认',
  active: '生效中',
  superseded: '已替代',
  archived: '已归档',
};

export const DEFAULT_SETTINGS = { autoCleanup: true, dispatchModes: {} };

export const DISPATCH_MODES = ['suggest', 'queue', 'auto'];
export const DISPATCH_MODE_LABELS = {
  suggest: '仅建议',
  queue: '自动入队',
  auto: '自动派发',
};

export const WORKSPACE_MODES = {
  manual: '手动',
  auto: '自动记录',
};

export const SESSION_MEMORY_KINDS = {
  finding: '发现',
  decision: '决策',
  todo: '待办',
  question: '存疑',
  note: '笔记',
  summary: '摘要',
};

export const SESSION_LINK_RELATIONS = ['reference', 'created', 'executing', 'collaborator', 'inherited'];

export const TASK_NOTE_VISIBILITIES = {
  visible: '可见',
  pending: '待确认',
  confirmed: '已确认',
  hidden: '不共享',
};

export const TASK_NOTE_SOURCES = {
  ai: 'AI 主动',
  collaborator: '协作者补充',
  'shared-memory': '共享私有记忆',
  'submit-fallback': '提交兜底',
  user: '用户补充',
  'collaborator-report': '协作者回传',
  'manual-transcription': '人工转录',
};

export const TASK_DELIVERY_MODES = {
  read_only: '只读（在会话回复）',
  task_delivery: '任务内交付',
};
export const TASK_DELIVERY_ACTIONS = {
  post_report: '向本任务贴报告',
  mark_progress: '标记指定进度点',
};
export const CONSENSUS_DECISIONS = {
  agree: '同意',
  changes_requested: '要求修改',
};

export function taskNoteVisibility(note) {
  const value = note && note.visibility;
  return Object.prototype.hasOwnProperty.call(TASK_NOTE_VISIBILITIES, value) ? value : 'visible';
}

export function taskNoteSource(note) {
  if (note && Object.prototype.hasOwnProperty.call(TASK_NOTE_SOURCES, note.source)) return note.source;
  if (note && note.fromSessionMemoryId) return 'shared-memory';
  if (note && note.authorRole === 'collaborator') return 'collaborator';
  if (note && note.authorRole === 'user') return 'user';
  return 'ai';
}

/** Session views follow role + review state; user views (UI) can always see every note. */
export function taskNoteVisibleToSession(note, role, sessionId) {
  const visibility = taskNoteVisibility(note);
  const author = Boolean(note && note.authorSessionId && note.authorSessionId === sessionId);
  if (visibility === 'visible' || visibility === 'confirmed') return true;
  if (visibility === 'pending') return author || role === 'executor';
  return author;
}

/** Split a field into one-point-per-line text. Newlines, list markers and sentence endings are respected. */
export function splitPointLines(value) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  const out = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const stripped = line.replace(/^\s*(?:[-*•·]|\d+(?:\.\d+)*[.)、]?)\s+/, '');
    if (!stripped) continue;
    for (const part of stripped.split(/(?<=[。！？；;])\s*/)) {
      const point = part.trim().replace(/[；;]$/, '');
      if (point) out.push(point);
    }
  }
  return out;
}

/**
 * Split result/handoff prose into readable list items without breaking clauses
 * inside parentheses, brackets or inline code. One point per line/sentence/semicolon.
 */
export function splitReadableItems(value) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  const out = [];
  const push = (raw) => {
    const cleaned = String(raw || '')
      .replace(/^[ \t]*(?:[-*•·]|\d+(?:\.\d+)*[.、)]?)[ \t]+/, '')
      .replace(/[；;]+$/, '')
      .trim();
    if (cleaned) out.push(cleaned);
  };
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const body = line.replace(/^[ \t]*(?:[-*•·]|\d+(?:\.\d+)*[.、)]?)[ \t]+/, '').trim();
    if (!body) continue;
    let buffer = '';
    let depth = 0;
    let inCode = false;
    for (let i = 0; i < body.length; i += 1) {
      const ch = body[i];
      if (ch === '`') inCode = !inCode;
      if (!inCode) {
        if ('（(【[]'.includes(ch)) depth += 1;
        else if ('）)】]'.includes(ch)) depth = Math.max(0, depth - 1);
      }
      buffer += ch;
      const boundary = !inCode && depth === 0 && '。！？!?；;'.includes(ch);
      if (boundary) {
        while (i + 1 < body.length && '”’」』'.includes(body[i + 1])) {
          i += 1;
          buffer += body[i];
        }
        push(buffer);
        buffer = '';
      }
    }
    push(buffer);
  }
  return out;
}

export class HubError extends Error {
  constructor(message, code = 'HUB_ERROR', status = 400) {
    super(message);
    this.name = 'HubError';
    this.code = code;
    this.status = status;
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function isClosedStatus(status) {
  return status === 'done' || status === 'cancelled';
}
