export type SettingType = 'toggle' | 'select' | 'text' | 'password' | 'number' | 'pills' | 'stepper';

export interface SettingOption {
  value: string;
  label: string;
}

export interface SettingDefinition {
  id: string;
  label: string;
  description?: string;
  category: string;
  /** Visual grouping within a category (e.g. provider name) */
  group?: string;
  type: SettingType;
  options?: SettingOption[];
  /** Async loader for options — if provided, replaces static options once resolved */
  loadOptions?(): Promise<SettingOption[]>;
  placeholder?: string;
  getValue(): string;
  setValue(value: string): void;
}

export interface SettingsCategory {
  id: string;
  label: string;
  icon: string;
  order: number;
}

const categories: SettingsCategory[] = [];
const settings: SettingDefinition[] = [];

export function registerCategory(category: SettingsCategory): void {
  const existing = categories.findIndex((c) => c.id === category.id);
  if (existing >= 0) {
    categories[existing] = category;
  } else {
    categories.push(category);
  }
  categories.sort((a, b) => a.order - b.order);
}

export function registerSetting(setting: SettingDefinition): void {
  const existing = settings.findIndex((s) => s.id === setting.id);
  if (existing >= 0) {
    settings[existing] = setting;
  } else {
    settings.push(setting);
  }
}

export function getCategories(): SettingsCategory[] {
  return [...categories];
}

export function getSettings(): SettingDefinition[] {
  return [...settings];
}

export function getSettingsByCategory(categoryId: string): SettingDefinition[] {
  return settings.filter((s) => s.category === categoryId);
}

export function searchSettings(query: string): SettingDefinition[] {
  if (!query.trim()) return [...settings];
  const lower = query.toLowerCase();
  const terms = lower.split(/\s+/);
  return settings.filter((s) => {
    const haystack = `${s.id} ${s.label} ${s.description ?? ''} ${s.category}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}
