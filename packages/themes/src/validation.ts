export interface ThemeValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const REQUIRED_TOKENS: readonly string[] = [
  '--hd-bg', '--hd-fg', '--hd-fg-muted', '--hd-fg-subtle',
  '--hd-border', '--hd-border-subtle',
  '--hd-surface', '--hd-surface-raised', '--hd-surface-active',
  '--hd-accent', '--hd-accent-solid', '--hd-accent-muted', '--hd-accent-subtle',
  '--hd-success', '--hd-danger', '--hd-warning', '--hd-cyan',
];

export function validateThemeDefinition(input: unknown): ThemeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Input must be a non-null object'], warnings };
  }

  const obj = input as Record<string, unknown>;

  // Required string fields
  for (const field of ['key', 'name', 'family'] as const) {
    if (typeof obj[field] !== 'string' || (obj[field] as string).trim().length === 0) {
      errors.push(`"${field}" must be a non-empty string`);
    }
  }

  // Appearance
  if (obj.appearance !== 'light' && obj.appearance !== 'dark') {
    errors.push('"appearance" must be "light" or "dark"');
  }

  // Tokens
  if (!obj.tokens || typeof obj.tokens !== 'object' || Array.isArray(obj.tokens)) {
    errors.push('"tokens" must be an object');
  } else {
    const tokens = obj.tokens as Record<string, unknown>;
    const missing = REQUIRED_TOKENS.filter((t) => typeof tokens[t] !== 'string' || (tokens[t] as string).trim().length === 0);
    if (missing.length > 0) {
      errors.push(`Missing required tokens: ${missing.join(', ')}`);
    }

    // Warn about unknown tokens
    for (const key of Object.keys(tokens)) {
      if (!REQUIRED_TOKENS.includes(key)) {
        warnings.push(`Unknown token: ${key}`);
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
