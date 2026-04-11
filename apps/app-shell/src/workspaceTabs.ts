import type { MarkdownEditorViewState } from '@rorschach/editor';

export interface WorkspaceTabState {
  isLoading: boolean;
  isSaving: boolean;
  markdown: string;
  savedMarkdown: string;
  isDirty: boolean;
  errorMessage: string | null;
  viewState: MarkdownEditorViewState | null;
}

export function createWorkspaceTabState(markdown: string): WorkspaceTabState {
  return {
    isLoading: false,
    isSaving: false,
    markdown,
    savedMarkdown: markdown,
    isDirty: false,
    errorMessage: null,
    viewState: null
  };
}

export function markTabMarkdown(tab: WorkspaceTabState, markdown: string): WorkspaceTabState {
  return {
    ...tab,
    markdown,
    isDirty: markdown !== tab.savedMarkdown
  };
}

export function markTabSaved(tab: WorkspaceTabState, markdown: string): WorkspaceTabState {
  return {
    ...tab,
    markdown,
    savedMarkdown: markdown,
    isSaving: false,
    isDirty: false,
    errorMessage: null
  };
}

export function moveTabByStep(
  tabOrder: string[],
  filePath: string,
  direction: 'left' | 'right'
): string[] {
  const currentIndex = tabOrder.indexOf(filePath);
  if (currentIndex < 0) {
    return tabOrder;
  }

  const targetIndex = direction === 'left' ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= tabOrder.length) {
    return tabOrder;
  }

  const nextTabOrder = [...tabOrder];
  nextTabOrder[currentIndex] = tabOrder[targetIndex];
  nextTabOrder[targetIndex] = filePath;
  return nextTabOrder;
}

export function getDirtyTabPaths(tabOrder: string[], tabs: Record<string, WorkspaceTabState>): string[] {
  return tabOrder.filter((filePath) => {
    const tab = tabs[filePath];
    return Boolean(tab?.isDirty);
  });
}
