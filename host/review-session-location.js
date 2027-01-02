import path from 'node:path';

export function currentLocalReviewDirectory(service, agent) {
  try {
    const directories = service.ctx.get?.('workingDirectory') ?? service.ctx.workingDirectory;
    if (!agent?.session || typeof directories?.get !== 'function' || typeof directories?.host !== 'function'
      || directories.host(agent.session) !== undefined) return null;
    const directory = directories.get(agent.session);
    return typeof directory === 'string' && path.isAbsolute(directory) ? directory : null;
  } catch { return null; }
}

export function withinReviewProject(root, directory) {
  if (typeof root !== 'string' || typeof directory !== 'string' || !path.isAbsolute(root) || !path.isAbsolute(directory)) return false;
  const diff = path.relative(root, directory);
  return diff === '' || (!path.isAbsolute(diff) && diff !== '..' && !diff.startsWith('..' + path.sep));
}
