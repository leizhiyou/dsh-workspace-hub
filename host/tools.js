import * as store from './store.js';
import { CONSENSUS_DECISIONS, HubError, TASK_DELIVERY_ACTIONS, TASK_DELIVERY_MODES } from './constants.js';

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
const PROJECT_MEMORY_GUIDE = 'Project-memory format: use short section headings and numbered points on separate lines, with one information point per line; nest related points as 1.1 and 1.1.1 instead of writing one long paragraph. Use one block per decision or per task, never squeeze several points into one line. Templates by kind: convention = 规则 / 适用 / 例外; decision = 决定 / 原因 / 影响与边界; architecture = 结构 / 约束 / 取舍; pitfall = 现象 / 原因 / 规避. Requirement close summaries use: 目标达成情况 (目标 plus the requirement background / task goals / expected outcome, and optionally 本轮范围 when the iteration has an explicit scope list — describe only capabilities or changes actually included and delivered, optionally 不在本轮范围; this is not a task log, test steps or a long-term roadmap, and omit it when absent or redundant) → 关键决策 (one decision block per decision with 决定 / 原因 / 影响与边界) → 任务 (one block per completed task, result points one per line) → 关联背景 (referenced summaries as one-line conclusions, never whole copied text) → 遗留 (one point per line). Short ad-hoc summaries may use 结果 / 关键点 / 遗留. Existing plain-text memories are left unchanged.';
const COLLABORATION_GUIDE = 'AI collaboration: collaboration_candidates lists relevant workspace sessions (same requirement, explicit task/requirement links, creator) with reasons and invitation state. invite_collaborator sends a pending invitation when the task has an executor, or registers a watch (collaboration-watch) when it does not; claim / assign / dispatch / attach automatically turns watches into pending invitations. The invitee sees only the task summary and reason before accepting, not shared notes or task memory. When an invited session receives a task-center invitation notification, it should analyze the task title, goal summary, invitation reason, and its own role/responsibility, then decide autonomously whether to accept or decline—without waiting for the user to click Accept or confirm again. To accept, call hub_task action=accept_invite with task_id/invite_id (accept is only a task-scoped read-only collaboration grant: no code changes, submission, task-state change, or user acceptance), then read shared notes/task memory and continue the requested collaboration. To decline, call decline_invite with a reason. Carry out the chosen action directly instead of replying only to ask the user whether to accept. The invitee can also become a collaborator by direct add; add_collaborator is the direct-join fast path, not a grant of delivery permissions. withdraw_invite withdraws a pending invitation or cancels a watch; leave_collaboration lets a collaborator exit. Every invite/accept/decline/withdraw/watch/leave/remove is logged.';
const TASK_NOTE_GUIDE = 'Shared task notes: the executor or user should write concise structured notes at key nodes (progress / finding / decision / todo), not only at submission. Use hub_task action=add_note or hub_session action=task_note; manual notes must follow the reference T-47/T-49/T-50 style: one or more `## 短分组标题` (for example 结果 / 交付要点 / 验证 / 遗留), each section containing either flat numbered points (1., 2.) or numbered topics (1. 主题) with indented subpoints (1.1, 1.2). Do not use `###` headings, do not put a document-title `##` followed by another `##`/numbered-topic outline, and do not paste long paragraphs or sentence-per-line walls. Each numbered item (1. or 1.1) must be one short statement; do not pile multiple sentences or semicolon-separated facts into one item—split them into their own numbered subpoints. The same safe formatting applies to six current sources and historical collaborator notes; text is kept verbatim when its structure cannot be safely formatted. Normal shared notes become visible immediately. Set needs_confirmation=true for sensitive or unverified content: it is shown only to its author, the executor and the user, and is not visible to other collaborators or included in task memory until the executor/user confirms it with hub_task action=confirm_note (or rejects it with reject_note, which marks it 不共享). At submission, if no visible/confirmed shared note exists, the Hub automatically creates a 结果与交接 fallback note. Visible and confirmed notes are merged into the task memory under 协作笔记; pending/hidden notes are not. Project-memory candidates still require explicit user confirmation. A private session note remains private until explicitly shared; sharing does not rewrite or delete the original private note. The executor or user may run reformat_notes (optional note_id) to re-layout existing shared notes into the canonical format and refresh task memory; only formatting changes, meaning is preserved, and the change is audited.';
const COORDINATION_GUIDE = 'Coordination progress points and waking: the executor or user may define_progress and assign it to the session responsible for reaching it. A collaborator needs the user\'s mark_progress permission and can mark only an existing point assigned to their own session. wait_for registers the CURRENT session\'s non-blocking wait (executor or accepted collaborator); after registering, end your turn and stay idle instead of polling. When deliver_report or signal_progress reaches waiting conditions, Hub commits progress, any report and pending deliveries before requesting a wake. Hub coalesces qualifying waits by recipient session with one queue request ID for that delivery. The wake contains reached notes and the resume_hint; do not redo finished work. A confirmed receipt means queue acceptance, not that the session ran. Read the receipt to distinguish not needed, pending, accepted, failed and unconfirmed. Duplicate signals do not re-wake. Only the still-qualified waiter, executor or user can retry_wake for a satisfied wait that is not confirmed or cancel_wait for a waiting or satisfied wait. An unconfirmed prompt may recover only using the original request ID; an unconfirmed compatibility attempt is not sent again. Cancelled waits and sessions that lost task access are not woken. There is NO automatic timeout or deadlock detection. Progress points do not change task status or replace task nodes, submit, or acceptance.';
const COLLAB_FLOW_GUIDE = 'Collaborative delivery (A1–A2): read-only collaborators reply in session. User-granted post_report permits only deliver_report; add_note and private-note sharing are not delivery permissions. A report with progress_key also needs permission to mark that point, just like signal_progress. Both permissions are checked before writing. A successful report is saved as a visible task note before any wake is requested. Without a valid wait it only returns a receipt and does not auto-start a session. An executor or user may explicitly transcribe a report with deliver_report and reported_session_id (provenance and transcriber are recorded). '
  + 'Consensus and withdrawal (A3–A4): set_consensus (executor/user) configures bilateral confirmation and publishes drafts. Accepted collaborators, including read-only collaborators, use review_consensus with the draft_id and draft_version they actually reviewed. A stale review is not applied to the new draft. Changes requested only remind the executor. A consensus submission needs a current agreement and no outstanding request for changes. While pending user acceptance, the submitted consensus binding is frozen; do not change the requirement, publish a draft, or record a review. The executor or user can withdraw_submission; returning or withdrawing opens a new consensus draft without inheriting agreement. If an old submission lacks a verifiable binding, withdraw or return, review the new draft, and submit again. Prior results and audit remain available, and acceptance ticks are cleared. Ordinary tasks do not require consensus. Acceptance is user-only; concurrent acceptance and withdrawal cannot both win.';
const NEXT_STEP_GUIDE = 'Next step and progress hints: for an in-progress task that you finish a turn on without submitting, blocking or registering a wait, record where it stands with set_next_step (next_step = the concrete next action in plain words, next_owner = who does it, waiting_for = none | collaborator | user | external). This is a non-blocking display hint for the task list/detail; it never changes task status, assigns anyone, wakes anyone or proves progress. Keep it current after each meaningful action. wait_for/block/submit automatically supply their own visible next step; a stored next_step is cleared on submit and on reassignment. A task with no next step, wait or collaborator (or four hours without progression) is shown as 可能停滞 so the user can ask the right owner to act; nothing happens automatically.';
const DISPATCH_GUIDE = 'Queue and dispatch: workspace dispatch modes are suggest (default; advice only), queue (auto-enqueue into an existing related session queue; never creates a session), auto (auto-enqueue and wake an idle session, or create a new independent session when no related session is available). Automatic routing excludes the requirement coordinator/source and the task creator unless the user manually assigns; requirement tasks default auto-eligible, while standalone tasks created by an agent default not eligible unless auto_dispatch=true. Hub task actions: enqueue (task_id, session_id, optional reason) adds/moves a task into a session queue; queue_pause / queue_resume / queue_clear (session_id) control a session queue; queue_clear releases queued assigned tasks to the claim pool. A session processes one active task; queued tasks are ordered and the next one is delivered by one notification after the current task is submitted. A paused session, an active task, a blocked task or a session waiting for collaboration progress pauses queue delivery. Manual assign/dispatch locks the executor; auto_dispatch=false opts a task out, allow_subagent=true explicitly permits automatic delegation to a subagent with one active child per parent. Hub never automatically splits requirements.';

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
        'Create or change a requirement. Actions: create (title required; optional description, acceptance, acceptance_guide, priority P0-P3, module_id, target_date, coordinator_session_id), update (id + fields, including acceptance_order), confirm (draft -> confirmed), start (confirmed -> active), complete (manual close; all tasks must be done/cancelled), hold, resume, cancel (id; confirm required for UI, agents only when user explicitly asks), reopen (id, reason), archive (requires the requirement to be done or cancelled; for a done requirement every unarchived task must be done/accepted, while a cancelled requirement requires its unarchived tasks to be done or cancelled; archives those unarchived tasks together and returns archivedTaskIds), restore (restores the requirement and only the tasks auto-archived with it; returns restoredTaskIds; tasks archived individually stay archived), set_coordinator (current coordinator or user reassigns the responsible coordinating session), report (the coordinator posts a concise progress or final report into the Inbox; report_content required). The session that creates the requirement becomes its coordinator by default; being the coordinator is separate from being a task executor, and the coordinator may execute part of the work while reporting on the whole. Requirement milestone reports are messages, not project-memory candidates. Requirements can exist before tasks; draft requirements cannot take tasks. acceptance_guide is the requirement-level acceptance manual (overall order, prerequisites, cleanup); acceptance_order lists task ids in review order (all ids must belong to this requirement; missing tasks are appended). Reports must state facts from task results, statuses and events, never claim acceptance that did not happen. ' + READABLE_GUIDE,
      properties: {
        action: prop('string', 'create | update | confirm | start | complete | hold | resume | cancel | reopen | archive | restore | set_coordinator | report'),
        id: prop('string', 'Requirement id (R-01 …).'),
        title: prop('string', 'Requirement title.'),
        description: prop('string', 'Goal / background. ' + READABLE_GUIDE),
        acceptance: prop('string', 'Acceptance criteria.'),
        acceptance_guide: prop('string', 'Requirement-level acceptance guide: overall order, prerequisites and cross-task notes. Empty string clears it.'),
        acceptance_order: { type: 'array', items: { type: 'string' }, description: 'Ordered task ids for the acceptance manual (for example ["T-01","T-02"]). All ids must belong to this requirement and be unarchived; missing tasks are appended.' },
        priority: prop('string', 'P0 | P1 | P2 | P3.'),
        module_id: prop('string', 'Default module id (M-01) or empty to clear.'),
        target_date: prop('string', 'Optional target date (YYYY-MM-DD or free text); empty to clear.'),
        coordinator_session_id: prop('string', 'For create/set_coordinator: session responsible for coordinating the requirement and reporting. New requirements default to the creating session.'),
        report_title: prop('string', 'For report: short readable title of the progress or final report.'),
        report_content: prop('string', 'For report: required concise report content grounded in task results, task status and events. This becomes an Inbox report message, not a project memory.'),
        reason: prop('string', 'Reason for cancel/reopen.'),
        confirm: prop('boolean', 'Must be true to cancel.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        const payload = compactPayload(args, ['id', 'title', 'description', 'acceptance', 'acceptance_guide', 'acceptance_order', 'priority', 'module_id', 'target_date', 'coordinator_session_id', 'report_title', 'report_content', 'reason']);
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
        'Create, dispatch and advance tasks in the workspace task center. Workflow: create task(s) (optionally under a confirmed requirement) -> assign to a session, dispatch_session (new independent session, optional worktree), dispatch_subagent (needs parent_session or current session as parent), attach to an active task, or leave in the claim pool -> executor claims (action=claim) -> update_node -> submit -> accept (user/main session) or return. In an auto-record workspace, when the user asks for actual work and no task exists yet, create the task for the current work segment and then claim it as the current session; pure questions/confirmation and references to T-/R- ids are read-only and must not create or claim tasks. A session may own multiple tasks and tasks may be linked to several sessions. Actions: create, update, claim, assign, enqueue, queue_pause, queue_resume, queue_clear, dispatch_session, dispatch_subagent, attach, release, block, unblock, update_node, set_next_step, reformat_notes, set_delivery, deliver_report, set_consensus, review_consensus, withdraw_submission, submit, add_evidence, accept, return, reopen, cancel, fail, retry, archive, restore, archive_many, restore_many, cleanup, checklist_add, checklist_toggle, checklist_remove, report_regression, set_acceptance, toggle_acceptance_step, add_note, confirm_note, reject_note, add_collaborator, remove_collaborator, collaboration_candidates, invite_collaborator, watch_collaborator, withdraw_invite, accept_invite, decline_invite, leave_collaboration, define_progress, signal_progress, wait_for, cancel_wait, retry_wake. archive_many and restore_many take ids (an array of task ids) and act on several terminal tasks in one call; other archive/restore calls use task_id. add_note appends a shared task note (executor or user); add_collaborator/remove_collaborator use session_id. Acceptance steps live on the task (acceptance_steps: [{action, expect, note?}] plus acceptance_note); they are editable before submission (not in review/done), locked after submit, and a reviewer ticks them during review with toggle_acceptance_step (step_id). Acceptance steps are manual functional observations; automated evidence is separate and never enters the acceptance step count. For submit, result_tests is bound to the submission that carries it and result_key_points optionally records key result points. add_evidence (task_id, content) appends a post-submission evidence record for the executor or user; it stays separate from submission-bound tests, does not change the original submission time, and is listed with previous submission evidence history. report_regression is for a done task: use task_id of the original task and optional title, description, priority, size, tags, module_id to create a linked bug whose relatedTo points at the original task (the original task history is preserved). Cancel requires confirm=true. Agents should only accept, close, archive or report a regression when the user explicitly asks. ' + COLLAB_FLOW_GUIDE + ' ' + NEXT_STEP_GUIDE + ' ' + COLLABORATION_GUIDE + ' ' + TASK_NOTE_GUIDE + ' ' + COORDINATION_GUIDE + ' ' + DISPATCH_GUIDE + ' ' + READABLE_GUIDE,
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
        session_id: prop('string', 'Target session id for assign, invite/watch/direct-add, or session to claim for.'),
        session_label: prop('string', 'Display label for the target session (optional).'),
        worktree: prop('boolean', 'For dispatch_session: create a git worktree/branch for the new session.'),
        parent_session: prop('string', 'For dispatch_subagent: parent session id (defaults to the calling session).'),
        name: prop('string', 'For dispatch_subagent: optional subagent name (lowercase letters, digits, hyphens).'),
        host_task_id: prop('string', 'For attach: the active host task whose session/worktree will take this task.'),
        reason: prop('string', 'Reason for block / return / reopen / cancel / fail / reject_note / decline_invite / leave_collaboration.'),
        invite_id: prop('string', 'Invitation id (INV-xx) for withdraw_invite / accept_invite / decline_invite.'),
        watch_id: prop('string', 'Watch id (CW-xx) for canceling a pending collaboration watch via withdraw_invite.'),
        note_id: prop('string', 'Shared task note id (TN-xx) for confirm_note / reject_note.'),
        progress_key: prop('string', 'For define_progress / signal_progress / deliver_report: stable key of a task-scoped progress point (for example api-contract-ready). Keys are trimmed and matched case-insensitively.'),
        progress_title: prop('string', 'For define_progress / signal_progress: human-readable title of the progress point.'),
        progress_description: prop('string', 'For define_progress: what this progress point means and when it can be considered reached.'),
        progress_note: prop('string', 'For signal_progress: what is now ready or any caveat; included in the wake-up message to waiting sessions.'),
        owner_session_id: prop('string', 'For define_progress: session responsible for reaching this progress point (optional; executor or user may assign another session).'),
        signals: { type: 'array', items: { type: 'string' }, description: 'For wait_for: at least one progress key. Collaborators can wait only on existing points; the executor may create pending points by waiting on new keys.' },
        wait_mode: prop('string', 'For wait_for: all (all signals must be reached; default) or any (any one reached).'),
        resume_hint: prop('string', 'For wait_for: where to continue after wake-up; saved with the wait and included in the wake message so the session resumes instead of redoing finished work.'),
        wait_id: prop('string', 'Wait id (WT-xx) for retry_wake / cancel_wait.'),
        auto_dispatch: prop('boolean', 'For create/update: allow automatic routing/queueing. Requirement tasks default true; standalone tasks created by an agent default false.'),
        allow_subagent: prop('boolean', 'For create/update: explicitly allow auto-dispatch to delegate to a subagent (one active child per parent); default false.'),
        delegated_claim: { type: 'string', enum: ['ordinary', 'preserve'], description: 'For claim: ordinary is the normal path; preserve is for the first claim of a delegated-review candidate and rejects without claiming if this session cannot preserve confirmed independent criteria.' },
        needs_confirmation: prop('boolean', 'For add_note: mark this shared note pending review. It stays hidden from other collaborators and out of task memory until the executor/user confirms it.'),
        node: prop('string', 'For update_node: node key or name (e.g. implement, 实现, regress, 回归).'),
        note: prop('string', 'Optional node note.'),
        next_step: prop('string', 'For set_next_step: plain-language action for whoever should move the task forward (what is next). Empty string clears the stored next step when no waiting_for remains.'),
        next_owner: prop('string', 'For set_next_step: who should do the next step (executor label, collaborator, user, external role); optional, defaults to the executor.'),
        waiting_for: prop('string', 'For set_next_step: none | collaborator | user | external. Declares who or what the task is waiting for; a non-blocking display hint that does not change status, assign or wake anyone.'),
        delivery_mode: { type: 'string', enum: Object.keys(TASK_DELIVERY_MODES), description: 'For set_delivery: required. Only the user may grant task_delivery. The user or executor may set read_only to revoke delivery without deleting past records.' },
        allowed_actions: { type: 'array', items: { type: 'string', enum: Object.keys(TASK_DELIVERY_ACTIONS) }, description: 'For set_delivery: provide one or more actions with task_delivery. Omit with read_only or pass an empty array.' },
        required: prop('boolean', 'For set_consensus: whether the task requires bilateral confirmation on the current draft before user acceptance. Default false for normal tasks.'),
        new_draft: prop('boolean', 'For set_consensus: publish a new draft (increments draft version); old agreements remain on the old draft and never carry over.'),
        draft_label: prop('string', 'For set_consensus: readable label of the current/new draft, e.g. 合并稿 v2.'),
        decision: { type: 'string', enum: Object.keys(CONSENSUS_DECISIONS), description: 'Required for review_consensus on an editable draft.' },
        draft_id: prop('string', 'Required for review_consensus: exact ID of the draft you actually reviewed. Do not replace a stale ID without reviewing the new draft.'),
        draft_version: { type: 'integer', minimum: 1, description: 'Required for review_consensus: version of the draft you actually reviewed, paired with draft_id.' },
        comment: prop('string', 'For review_consensus: reviewer comment; required when decision=changes_requested.'),
        report: prop('string', 'For deliver_report: the review/delivery report content saved as a task shared note before any progress/wake.'),
        reported_session_id: prop('string', 'For manual transcription via deliver_report: source session id of the original report; required for manual transcription and recorded with the transcriber.'),
        reported_from_label: prop('string', 'For manual transcription: optional readable label of the source session.'),
        result_summary: prop('string', 'For submit: required result summary; put each independent point on its own line (the fallback note and task memory render them as a numbered list).'),
        result_changes: prop('string', 'For submit: changed files / commits; put each file group or change item on its own line so the fallback handoff can show one nested item per change.'),
        result_tests: prop('string', 'For submit: automation/test evidence bound to this submission (read-only to reviewers; never counted in manual acceptance steps); put each verification item on its own line.'),
        result_key_points: prop('string', 'For submit: optional key result points, one per line.'),
        result_risks: prop('string', 'For submit: risks / open questions, one per line.'),
        result_next: prop('string', 'For submit: suggested next steps, one per line.'),
        result_delivery_disclosure: {
          type: 'object', additionalProperties: false,
          description: 'For submit: optional coverage and release declaration for this submission. Omit unknown fields; a declaration is not deployment evidence.',
          properties: { notDelivered: prop('string', 'What was not delivered.'), unverified: prop('string', 'What was not verified.'), releaseDeclaration: { type: 'string', enum: ['not_deployed', 'deployed', 'not_applicable'] } },
        },
        artifact_selection: {
          type: 'array', maxItems: 10,
          description: 'For submit: select already-registered drafts by ID and the exact draft version you inspected through hub_artifact. The Host freezes them atomically with the submission.',
          items: { type: 'object', additionalProperties: false, properties: { id: prop('string', 'Registered draft ID.'), draft_version: { type: 'integer', minimum: 1 } }, required: ['id', 'draft_version'] },
        },
        code_commit: prop('string', 'For delegated development submit only: full fixed Git commit (the whole integrated function for its review task). A branch, task summary, or commit ID alone does not authorize review.'),
        code_verification: { type: 'object', additionalProperties: false, description: 'For the primary development task: actual normal and exceptional results verified on the same full integrated commit, in addition to result_tests; name the exercised behavior and observed outcome.',
          properties: { success: prop('string', 'Whole-feature normal case and observed result.'), failure: prop('string', 'Whole-feature failure or boundary case and observed result.') }, required: ['success', 'failure'] },
        memory_candidates: prop('string', 'For submit: optional JSON array of {kind,title,content,scope} project-memory candidates produced by this task.'),
        confirm: prop('boolean', 'Must be true for cancel.'),
        stop_session: prop('boolean', 'For cancel: also stop the executor session current turn (default false).'),
        text: prop('string', 'For checklist_add: checklist item text.'),
        item_id: prop('string', 'For checklist_toggle / checklist_remove: checklist item id (c1 …).'),
        content: prop('string', 'For add_note: shared task note content; use the reference T-47/T-49/T-50 style: one or more `## 短分组标题`, each with flat numbered points (1., 2.) or numbered topics (1. 主题) plus indented 1.1/1.2 details; no `###` headings, no document-title outline, no long paragraph and one independent point per line; each numbered item is one short statement (no semicolons/multiple sentences inside one item). For add_evidence: post-submission verification evidence content.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        const payload = compactPayload(args, [
          'task_id', 'ids', 'title', 'description', 'acceptance', 'acceptance_steps', 'acceptance_note', 'step_id', 'type', 'priority', 'size', 'tags', 'module_id',
          'requirement_id', 'session_id', 'session_label', 'worktree', 'parent_session', 'name', 'host_task_id',
          'reason', 'node', 'note', 'result_summary', 'result_key_points', 'result_changes', 'result_tests', 'result_risks',
          'result_delivery_disclosure', 'artifact_selection', 'code_commit', 'code_verification',
          'result_next', 'memory_candidates', 'confirm', 'stop_session', 'text', 'item_id', 'content', 'invite_id', 'watch_id', 'note_id', 'needs_confirmation',
          'progress_key', 'progress_title', 'progress_description', 'progress_note', 'owner_session_id', 'signals', 'wait_mode', 'resume_hint', 'wait_id',
          'auto_dispatch', 'allow_subagent', 'delegated_claim', 'next_step', 'next_owner', 'waiting_for',
          'delivery_mode', 'allowed_actions', 'required', 'new_draft', 'draft_label', 'draft_id', 'draft_version', 'decision', 'comment', 'report', 'reported_session_id', 'reported_from_label',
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

  const reviewItem = {
    type: 'object', additionalProperties: false,
    properties: { expect: prop('string', 'Observable expected result.'), evidence: { type: 'string', enum: ['summary', 'tests'] }, required: prop('boolean', 'Whether this extra criterion is mandatory.') },
    required: ['expect', 'evidence', 'required'],
  };
  const reviewCheck = {
    type: 'object', additionalProperties: false,
    properties: { id: prop('string', 'The frozen criterion id.'), evidence: { type: 'string', enum: ['summary', 'tests'] }, note: prop('string', 'What you actually observed in that evidence.') },
    required: ['id', 'evidence', 'note'],
  };
  const reviewOperations = { type: 'array', minItems: 1, maxItems: 12, items: { type: 'object', additionalProperties: false,
    properties: { chainId: prop('string', 'One selected business chain.'), names: { type: 'array', minItems: 1, maxItems: 12,
      items: { type: 'string' } } }, required: ['chainId', 'names'] } };
  add(makeTool({
    name: 'hub_delegated_review',
    description: 'Use the independent review queue for user-authorized new docs, research, and scoped development work. For development the requirement coordinator or the creator of a standalone task records the complete function unit before work. In workspace mode, first read the task to see approved developmentProjects and use the correct project ID and business chains, never infer authorization from a task name. Read current criteria before confirming. After a submission is queued: claim, read frozen materials, confirm the frozen criteria yourself, and decide with observations. Rules, user acceptance, requirements and access cannot be changed here.',
    properties: {
      action: { type: 'string', enum: ['list', 'read', 'propose_development_unit', 'propose_criteria', 'confirm_criteria', 'claim', 'release', 'decide', 'acknowledge_dispatch'] },
      id: prop('string', 'Task id; omit for list.'),
      request_id: prop('string', 'For acknowledge_dispatch only: exact dispatch ID delivered to this session by the task center. It is not a task ID or an approval.'),
      unit: { type: 'object', additionalProperties: false, description: 'For propose_development_unit, id is the single whole-function review task. This records scope, never authorizes it.',
        properties: { expectedRevision: { type: 'integer', minimum: 0 },
          projectId: prop('string', 'In workspace development mode, select the actual project ID from this main task’s developmentProjects.'),
          operations: { ...reviewOperations, description: 'In workspace development mode, list the required operations with the exact approved names from developmentProjects.' },
          baseline: prop('string', 'Full fixed Git commit before the whole function is implemented.'),
           impact: prop('string', 'What the whole function changes and does not change.'),
          verificationPlan: { type: 'object', additionalProperties: false,
            properties: { unchanged: prop('string', 'Business behavior or boundary that remains unchanged.'),
              success: prop('string', 'How the expected whole-function behavior is checked.'),
              failure: prop('string', 'How its exceptional behavior, boundaries or side effects are checked.') }, required: ['unchanged', 'success', 'failure'] },
          risk: { type: 'string', enum: ['bounded', 'unknown', 'manual'] },
          memberIds: { type: 'array', minItems: 1, maxItems: 24, items: { type: 'string' } },
          chainIds: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string' } },
        }, required: ['expectedRevision', 'baseline', 'impact', 'verificationPlan', 'risk', 'memberIds', 'chainIds'] },
      expected_criteria_version: { type: 'integer', minimum: 0, description: 'For propose_criteria, use 0 only before the first criteria revision.' },
      items: { type: 'array', maxItems: 12, items: reviewItem, description: 'For propose_criteria; the server inherits all project hard rules separately.' },
      criteria_version: { type: 'integer', minimum: 1, description: 'Actual criteria version you saw, not a guessed version.' },
      submission_version: { type: 'integer', minimum: 0, description: 'Actual submission version. Only before submission use 0 for pre-work confirmation.' },
      claim_version: { type: 'integer', minimum: 0, description: 'Actual claim version. Only for pre-work confirmation use 0.' },
      development_unit_key: prop('string', 'For development pre-work confirm_criteria: the whole-feature expectedToken returned in developmentScope, after observing scope and members.'),
      evidence_key: prop('string', 'For decide: evidence key returned by read for the reviewed draft; refresh when it changes.'),
      decision: { type: 'string', enum: ['passed', 'changes_requested', 'insufficient_evidence'] },
      checks: { type: 'array', maxItems: 24, items: reviewCheck, description: 'For passed, provide observations from the named evidence for all hard criteria.' },
      code_observations: { type: 'object', additionalProperties: false, description: 'For passing a development review: report observed scope and one observation for each frozen feature member, including the primary task.',
         properties: { scope: prop('string', 'What the fixed differences show about the whole feature impact.'),
          success: prop('string', 'What you observed in the current whole-feature normal-path evidence.'),
          failure: prop('string', 'What you observed in the same-version failure or boundary evidence.'),
          observedChainIds: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string' }, description: 'Business chains actually affected, not inferred solely from the changed directories.' },
          observedOperations: { ...reviewOperations, description: 'In workspace development mode, report operations actually observed on the current fixed version. Unknown or different operations prevent passing.' },
          manualBoundary: { type: 'string', enum: ['not_touched', 'touched', 'unknown'], description: 'Whether actual effects reach an always-manual boundary. Only not_touched can pass.' },
          members: { type: 'array', minItems: 1, maxItems: 24, items: { type: 'object', additionalProperties: false,
            properties: { id: prop('string', 'Frozen member task ID.'), note: prop('string', 'What you observed in this member’s version-bound verification.') },
            required: ['id', 'note'] } } }, required: ['scope', 'success', 'failure', 'observedChainIds', 'manualBoundary', 'members'] },
      development_finding: { type: 'string', enum: ['scope_changed', 'manual_boundary', 'unclear'], description: 'For a nonpassing development review, pause the current authorization when actual business scope is wider, a manual-only boundary is touched, or its effects cannot be determined.' },
      comment: prop('string', 'For changes_requested or insufficient_evidence, describe what is missing or needs change.'),
    },
    required: ['action'],
    async execute(args, exec) {
      return service.handleDelegatedReview(agentOf(exec), args.action, args);
    },
  }));

  add(makeTool({
    name: 'hub_artifact',
    description: 'Manage authorized task artifact drafts as the current task executor. List, register, refresh or remove drafts. This tool cannot read downloaded/saved submission bytes, see any other task’s files, locate files on a desktop, revoke user access, or accept a task. Use hub_task submit with the returned draft ID and exact draft version to freeze a deliverable.',
    properties: {
      action: { type: 'string', enum: ['list', 'register', 'refresh', 'remove'] },
      task_id: prop('string', 'Task you are executing.'),
      artifact_id: prop('string', 'For refresh/remove: draft ID.'),
      draft_version: { type: 'integer', minimum: 1, description: 'For refresh/remove: exact registered draft version.' },
      name: prop('string', 'For register: optional display name.'),
      purpose: prop('string', 'For register: optional user-facing purpose.'),
      source: {
        type: 'object', additionalProperties: false,
        description: 'For register, provide a file within your authorized workspace or a regular file in an exact Git commit.',
        properties: {
          kind: { type: 'string', enum: ['file', 'git'] },
          path: prop('string', 'Source file path, or path relative to the Git repository.'),
          repository: prop('string', 'For git: optional repository path in your workspace.'),
          commit: prop('string', 'For git: full fixed commit ID, not a branch or tag.'),
        },
        required: ['kind', 'path'],
      },
    },
    required: ['action', 'task_id'],
    async execute(args, exec) {
      const agent = agentOf(exec);
      if (!agent) throw new HubError('成果草稿操作需要当前执行会话。', 'artifact/agent-required', 403);
      return service.handleArtifactRequest(null, args.action, {
        taskId: args.task_id, view: 'draft', artifactId: args.artifact_id, draftVersion: args.draft_version,
        name: args.name, purpose: args.purpose, source: args.source,
      }, { agent });
    },
  }));

  // ------------------------------------------------------------------
  add(
    makeTool({
      name: 'hub_memory',
      description:
        'Work with workspace memory. Actions: remember (create active project memory directly; kind, title, content, optional scope/module_id/tags), propose (candidate memory awaiting user confirmation), confirm (candidate -> active), edit, supersede (id + new content; creates a new active memory and marks old as superseded), archive, restore, search (query). Kinds: convention, decision, architecture, pitfall, summary. Task memories are created automatically by task submission; do not create them here. Memory is never auto-deleted; never archive or supersede without need. ' + PROJECT_MEMORY_GUIDE,
      properties: {
        action: prop('string', 'remember | propose | confirm | edit | supersede | archive | restore | search'),
        id: prop('string', 'Project memory id (W-01 …) for confirm/edit/supersede/archive/restore.'),
        kind: prop('string', 'convention | decision | architecture | pitfall | summary'),
        title: prop('string', 'Memory title.'),
        content: prop('string', 'Memory content. ' + PROJECT_MEMORY_GUIDE),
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
            .filter((m) => service.canViewProjectMemory(m, agent?.id)
              && (matches(m.title) || matches(m.content) || matches((m.tags || []).join(' ')) || matches(m.id)))
            .slice(0, limit)
            .map((m) => ({ id: m.id, kind: m.kind, title: m.title, content: m.content.slice(0, 600), status: m.status, scope: m.scope, moduleId: m.moduleId, sourceTaskId: m.sourceTaskId, needsReview: m.needsReview }));
          const restrictedTaskIds = service.restrictedTaskIds(state, agent?.id);
          const taskMems = state.taskMemories
            .filter((m) => !restrictedTaskIds.has(m.taskId) && (matches(m.title) || matches(m.content) || matches(m.taskId)))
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
        'Work with the current session\'s private memory and task collaboration. Actions: note (save a private session memory; content required, optional title, kind finding|decision|todo|question|note|summary, and task_id), share (the current executor shares its own private memory to a task; task_id defaults to the note target; set needs_confirmation=true for sensitive shares), propose (turn private memory id into a project-memory candidate; kind/title/content/scope/module_id optional; edits to title/content are allowed; candidate needs user confirmation), summarize (create a session-private summary candidate; a submission-time summary focuses on that task, while a manual summarize focuses on current or recent tasks and recent notes; it is not shared or proposed automatically and reuses an existing identical candidate), task_note (append a shared task note as executor; task_id and content required; supports needs_confirmation), confirm_note / reject_note (executor or user reviews a shared note), accept_invite / decline_invite (respond to an invitation addressed to the current session; decline needs reason), leave_collaboration (exit a task you joined), add_collaborator / remove_collaborator (task_id and session_id; user or current executor only; add is the direct-join fast path). Collaborators may read task notes and task memory. For user-authorized report delivery, use hub_task action=deliver_report. Fork children inherit private memory as a writable copy and task relations read-only; they must not be treated as executor. ' + COLLABORATION_GUIDE + ' ' + TASK_NOTE_GUIDE + ' ' + SESSION_MEMORY_GUIDE,
      properties: {
        action: prop('string', 'note | share | propose | summarize | task_note | confirm_note | reject_note | add_collaborator | remove_collaborator | accept_invite | decline_invite | leave_collaboration'),
        id: prop('string', 'Session memory id (SM-01 …) for share/propose.'),
        task_id: prop('string', 'Task id (T-01 …) for share/propose/task_note/collaborator actions.'),
        session_id: prop('string', 'Target session for add_collaborator/remove_collaborator.'),
        content: prop('string', 'Memory or shared note content. For a private note, use short section headings and numbered points instead of one long paragraph.'),
        invite_id: prop('string', 'Invitation id (INV-xx) for accept_invite / decline_invite; optional when the current session has one pending invitation for task_id.'),
        reason: prop('string', 'Reason for decline_invite (required) or leave_collaboration.'),
        note_id: prop('string', 'Shared task note id (TN-xx) for confirm_note / reject_note.'),
        needs_confirmation: prop('boolean', 'For task_note / share: mark the shared note pending review; it stays hidden from other collaborators and out of task memory until confirmed.'),
        kind: prop('string', 'Session memory kind for note (finding|decision|todo|question|note|summary) or project memory kind for propose (convention|decision|architecture|pitfall|summary).'),
        title: prop('string', 'Short readable title for a private note (recommended; defaults from the content) or the project-memory candidate title for propose.'),
        scope: prop('string', 'For propose: workspace (default) or module.'),
        module_id: prop('string', 'Module id when propose scope=module.'),
      },
      required: ['action'],
      async execute(args, exec) {
        const agent = agentOf(exec);
        const action = clean(args.action);
        const payload = compactPayload(args, ['id', 'task_id', 'session_id', 'content', 'kind', 'title', 'scope', 'module_id', 'invite_id', 'reason', 'note_id', 'needs_confirmation']);
        if (action === 'summarize') return run(agent, 'session.summarize', payload);
        if (action === 'note' || action === 'share' || action === 'propose') return run(agent, `session.${action === 'note' ? 'add_memory' : `${action}_memory`}`, payload);
        if (action === 'task_note') return run(agent, 'task.add_note', payload);
        if (action === 'add_collaborator') return run(agent, 'task.add_collaborator', payload);
        if (action === 'remove_collaborator') return run(agent, 'task.remove_collaborator', payload);
        if (action === 'accept_invite' || action === 'decline_invite' || action === 'leave_collaboration') return run(agent, `task.${action}`, payload);
        if (action === 'confirm_note' || action === 'reject_note') return run(agent, `task.${action}`, payload);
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
          sessionId: agent?.id || undefined,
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
        const options = { limit: args.limit, sessionId: agent?.id || undefined };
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
