export type FileTreeNode = DirectoryTreeNode | FileTreeLeafNode;

export interface DirectoryTreeNode {
  kind: 'directory';
  path: string;
  name: string;
}

export interface FileTreeLeafNode {
  kind: 'file';
  path: string;
  name: string;
}

export interface FileTreeIndex {
  childrenByDirectory: Record<string, FileTreeNode[]>;
}

export interface VisibleFileTreeNode {
  node: FileTreeNode;
  depth: number;
  isExpanded: boolean;
}

function normalizePathSegments(path: string): string[] {
  return path
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

function compareNodes(left: FileTreeNode, right: FileTreeNode): number {
  if (left.kind !== right.kind) {
    return left.kind === 'directory' ? -1 : 1;
  }

  return left.name.localeCompare(right.name, undefined, {
    sensitivity: 'base',
    numeric: true
  });
}

function listIncludesNode(nodes: FileTreeNode[] | undefined, kind: FileTreeNode['kind'], path: string): boolean {
  if (!nodes) {
    return false;
  }

  return nodes.some((node) => node.kind === kind && node.path === path);
}

export function buildFileTreeIndex(filePaths: string[]): FileTreeIndex {
  const childrenByDirectory = new Map<string, FileTreeNode[]>();
  childrenByDirectory.set('', []);

  filePaths.forEach((rawPath) => {
    const segments = normalizePathSegments(rawPath);
    if (segments.length === 0) {
      return;
    }

    let parentDirectory = '';

    segments.forEach((segment, index) => {
      const isFile = index === segments.length - 1;
      const nodePath = parentDirectory ? `${parentDirectory}/${segment}` : segment;
      const siblingNodes = childrenByDirectory.get(parentDirectory) ?? [];

      if (isFile) {
        if (!listIncludesNode(siblingNodes, 'file', nodePath)) {
          siblingNodes.push({
            kind: 'file',
            path: nodePath,
            name: segment
          });
          childrenByDirectory.set(parentDirectory, siblingNodes);
        }
        return;
      }

      if (!listIncludesNode(siblingNodes, 'directory', nodePath)) {
        siblingNodes.push({
          kind: 'directory',
          path: nodePath,
          name: segment
        });
        childrenByDirectory.set(parentDirectory, siblingNodes);
      }

      if (!childrenByDirectory.has(nodePath)) {
        childrenByDirectory.set(nodePath, []);
      }

      parentDirectory = nodePath;
    });
  });

  const normalizedChildren: Record<string, FileTreeNode[]> = {};
  childrenByDirectory.forEach((nodes, directoryPath) => {
    normalizedChildren[directoryPath] = [...nodes].sort(compareNodes);
  });

  return {
    childrenByDirectory: normalizedChildren
  };
}

export function listVisibleFileTreeNodes(
  index: FileTreeIndex,
  expandedDirectoryPaths: ReadonlySet<string>
): VisibleFileTreeNode[] {
  const visibleNodes: VisibleFileTreeNode[] = [];

  const visit = (directoryPath: string, depth: number) => {
    const children = index.childrenByDirectory[directoryPath] ?? [];

    children.forEach((node) => {
      const isExpanded = node.kind === 'directory' && expandedDirectoryPaths.has(node.path);
      visibleNodes.push({
        node,
        depth,
        isExpanded
      });

      if (node.kind === 'directory' && isExpanded) {
        visit(node.path, depth + 1);
      }
    });
  };

  visit('', 0);

  return visibleNodes;
}

export interface ProjectGroup {
  directoryPath: string;
  label: string;
  documents: FileTreeLeafNode[];
  subDirectories: DirectoryTreeNode[];
}

function humanProjectName(dirName: string): string {
  return dirName
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const TRASH_DIR = '.trash';

export function groupFileTreeByProject(index: FileTreeIndex): {
  projects: ProjectGroup[];
  uncategorizedDocs: FileTreeLeafNode[];
  trash: FileTreeLeafNode[];
} {
  const rootChildren = index.childrenByDirectory[''] ?? [];
  const projects: ProjectGroup[] = [];
  const uncategorizedDocs: FileTreeLeafNode[] = [];
  let trash: FileTreeLeafNode[] = [];

  for (const node of rootChildren) {
    if (node.kind === 'directory') {
      if (node.name === TRASH_DIR) {
        const children = index.childrenByDirectory[node.path] ?? [];
        trash = children.filter((c): c is FileTreeLeafNode => c.kind === 'file');
        continue;
      }
      const children = index.childrenByDirectory[node.path] ?? [];
      const documents = children.filter((c): c is FileTreeLeafNode => c.kind === 'file');
      const subDirectories = children.filter((c): c is DirectoryTreeNode => c.kind === 'directory');
      projects.push({
        directoryPath: node.path,
        label: humanProjectName(node.name),
        documents,
        subDirectories
      });
    } else {
      uncategorizedDocs.push(node);
    }
  }

  return { projects, uncategorizedDocs, trash };
}

export function resolveDirectoryIcon(isExpanded: boolean): string {
  return isExpanded ? '📂' : '📁';
}

export function resolveFileIcon(filePath: string): string {
  const extension = filePath.split('.').pop()?.toLowerCase() ?? '';

  if (extension === 'md') {
    return '📝';
  }

  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)) {
    return '🖼️';
  }

  if (['ts', 'tsx', 'js', 'jsx', 'rs'].includes(extension)) {
    return '⌨️';
  }

  if (['json', 'yaml', 'yml', 'toml'].includes(extension)) {
    return '🧩';
  }

  return '📄';
}
