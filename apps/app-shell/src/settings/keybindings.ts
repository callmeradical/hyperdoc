/**
 * Keybinding registry — all keyboard shortcuts are registered here.
 * Settings and the overlay both read from this.
 */

export interface Keybinding {
  id: string;
  label: string;
  keys: string;
  category: string;
  handler?(): void;
}

const bindings: Keybinding[] = [];

export function registerKeybinding(binding: Keybinding): void {
  const existing = bindings.findIndex((b) => b.id === binding.id);
  if (existing >= 0) {
    bindings[existing] = binding;
  } else {
    bindings.push(binding);
  }
}

export function getKeybindings(): Keybinding[] {
  return [...bindings];
}

export function getKeybindingsByCategory(category: string): Keybinding[] {
  return bindings.filter((b) => b.category === category);
}

export function getKeybindingCategories(): string[] {
  return [...new Set(bindings.map((b) => b.category))];
}
