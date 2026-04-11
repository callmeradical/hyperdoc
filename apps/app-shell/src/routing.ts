export type Route =
  | { kind: 'welcome' }
  | { kind: 'workspace'; repoId: string; filePath: string | null }
  | { kind: 'settings'; repoId: string }
  | { kind: 'history'; repoId: string; filePath: string }
  | { kind: 'collab'; roomId: string };

function decodeRouteSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function decodeFilePath(encodedPath: string): string {
  return encodedPath
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => decodeRouteSegment(segment))
    .join('/');
}

export function encodeFilePath(filePath: string): string {
  return filePath
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function parseRoute(pathname: string): Route {
  if (pathname === '/welcome' || pathname === '/') {
    return { kind: 'welcome' };
  }

  const collabMatch = pathname.match(/^\/collab\/([^/]+)$/);
  if (collabMatch) {
    return {
      kind: 'collab',
      roomId: decodeRouteSegment(collabMatch[1])
    };
  }

  const settingsMatch = pathname.match(/^\/repo\/([^/]+)\/settings$/);
  if (settingsMatch) {
    return {
      kind: 'settings',
      repoId: decodeRouteSegment(settingsMatch[1])
    };
  }

  const historyMatch = pathname.match(/^\/repo\/([^/]+)\/history\/(.+)$/);
  if (historyMatch) {
    return {
      kind: 'history',
      repoId: decodeRouteSegment(historyMatch[1]),
      filePath: decodeFilePath(historyMatch[2])
    };
  }

  const workspaceMatch = pathname.match(/^\/repo\/([^/]+)\/file(?:\/(.*))?$/);
  if (workspaceMatch) {
    const repoId = decodeRouteSegment(workspaceMatch[1]);
    const filePath = workspaceMatch[2] ? decodeFilePath(workspaceMatch[2]) : null;
    return {
      kind: 'workspace',
      repoId,
      filePath
    };
  }

  return { kind: 'welcome' };
}

export function buildWorkspacePath(repoId: string, filePath: string | null): string {
  const encodedRepoId = encodeURIComponent(repoId);
  if (!filePath) {
    return `/repo/${encodedRepoId}/file`;
  }

  return `/repo/${encodedRepoId}/file/${encodeFilePath(filePath)}`;
}
