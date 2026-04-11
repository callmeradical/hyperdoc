/**
 * FAB action registry — plugins can register actions
 * that appear in the floating action button menu.
 */

export interface FabAction {
  id: string;
  label: string;
  icon: string;
  order: number;
  accent?: boolean;
  handler(context: FabActionContext): void;
}

export interface FabActionContext {
  documentPath: string | null;
  documentContent: string;
}

const actions: FabAction[] = [];

export function registerFabAction(action: FabAction): void {
  const existing = actions.findIndex((a) => a.id === action.id);
  if (existing >= 0) {
    actions[existing] = action;
  } else {
    actions.push(action);
  }
  actions.sort((a, b) => a.order - b.order);
}

export function getFabActions(): FabAction[] {
  return [...actions];
}
