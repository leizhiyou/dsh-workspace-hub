import { createHash } from 'node:crypto';
import { readReviewProjectDeclarations } from './artifact-source.js';
import { HubError } from './constants.js';
import { isDevelopmentReviewType, normalizeDevelopmentScopes } from './delegated-development.js';
import { requireDelegatedOwner } from './delegated-policy.js';

const MANIFEST_KEYS = ['version', 'project', 'chains', 'manualPaths', 'manualExceptions'];
const CHAIN_KEYS = ['id', 'title', 'paths', 'operations', 'taskTypes'];
const NON_DISPLAY = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const SCOPE_KEY = 'project-catalog';
const hash = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

const malformed = () => new HubError('项目业务清单格式无效。', 'delegated-review/invalid-project-declaration', 400);

function requireShape(value, names) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length !== names.length || names.some((key) => !Object.hasOwn(value, key))) throw malformed();
}

function checkedText(value, length) {
  if (typeof value !== 'string' || !value || !value.isWellFormed() || value !== value.trim()
      || value.length > length || NON_DISPLAY.test(value)) throw malformed();
  return value;
}

function checkedList(values, length, validate, empty = false) {
  if (!Array.isArray(values) || values.length > length || (!empty && !values.length)) throw malformed();
  const list = values.map(validate);
  if (new Set(list).size !== list.length) throw malformed();
  return list;
}

function catalogItems({ repository, text, fingerprint, anchor }) {
  const raw = JSON.parse(text);
  requireShape(raw, MANIFEST_KEYS);
  if (raw.version !== 1) throw malformed();
  const project = checkedText(raw.project, 100);
  checkedText(repository, 400);
  const chains = checkedList(raw.chains, 12, (chain) => {
    requireShape(chain, CHAIN_KEYS);
    const taskTypes = checkedList(chain.taskTypes, 2, (type) => {
      if (!isDevelopmentReviewType(type)) throw malformed();
      return type;
    });
    return {
      id: checkedText(chain.id, 48), title: checkedText(chain.title, 100),
      paths: checkedList(chain.paths, 40, (name) => checkedText(name, 400)),
      operations: checkedList(chain.operations, 12, (name) => checkedText(name, 160)), taskTypes,
    };
  });
  const manualPaths = checkedList(raw.manualPaths, 40, (name) => checkedText(name, 400), true);
  const manualExceptions = checkedList(raw.manualExceptions, 12, (name) => checkedText(name, 160), true);
  // With the shape checked, these are the only objects in the document. Count
  // keys in the valid JSON as well, so JSON.parse's last-key-wins behavior
  // cannot silently replace an earlier declaration.
  let fields = 0;
  for (const [, separator] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/gu)) if (separator) fields++;
  if (fields !== MANIFEST_KEYS.length + chains.length * CHAIN_KEYS.length) throw malformed();
  // Check the entire declaration together so an invalid or overlapping chain
  // cannot be discarded to turn the remainder into an apparent grant.
  const [scope] = normalizeDevelopmentScopes([{ requirementId: SCOPE_KEY, repository, chains, manualPaths }], [SCOPE_KEY]);
  const chainsById = new Map(chains.map((chain) => [chain.id, chain]));
  return scope.chains.map((chain) => {
    const id = hash(['dsh-review-project-id-v1', anchor.workspaceId, repository, chain.id]);
    const { operations, taskTypes } = chainsById.get(chain.id);
    return { id, repository, project, business: chain.title, operations, taskTypes, manualExceptions: [...manualExceptions],
      confirmationToken: hash(['dsh-review-project-confirmation-v1', id, fingerprint, anchor]),
      chain, manualPaths: [...scope.manualPaths], anchor: { ...anchor } };
  });
}

/**
 * Owner-only preview. The caller must freshly discover on confirmation and
 * compare the submitted id/token before using this separate rule input. Never
 * publish the private anchor or treat discovery itself as an authorization.
 */
export async function discoverDevelopmentCatalog(service, c) {
  requireDelegatedOwner(c?.delegatedOwner, c?.agent);
  const workspaceId = c?.ws?.id;
  service.requireManagedWorkspace(workspaceId);
  let declarations;
  try {
    declarations = await readReviewProjectDeclarations(service, c);
  } catch (error) {
    if (error instanceof HubError && error.code.startsWith('artifact/source-')) return [];
    throw error;
  }
  service.requireManagedWorkspace(workspaceId);
  const items = [];
  for (const declaration of declarations) {
    try {
      items.push(...catalogItems(declaration));
    } catch (error) {
      if (!(error instanceof SyntaxError) && !(error instanceof HubError)) throw error;
    }
  }
  return items;
}
