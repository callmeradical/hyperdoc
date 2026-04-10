export interface PrdGate {
  id: string;
  label: string;
  description: string;
  check(content: string): boolean;
}

export interface GateResult {
  gate: PrdGate;
  passed: boolean;
}

export interface PrdScore {
  percentage: number;
  results: GateResult[];
  passed: number;
  total: number;
}

function hasSection(content: string, ...keywords: string[]): boolean {
  const lower = content.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

function headingCount(content: string): number {
  return (content.match(/^#{1,3}\s+/gm) ?? []).length;
}

function wordCount(content: string): number {
  return content.split(/\s+/).filter((w) => w.length > 0).length;
}

export const DEFAULT_PRD_GATES: PrdGate[] = [
  {
    id: 'has-title',
    label: 'Title',
    description: 'Document has a top-level heading',
    check: (c) => /^#\s+.+/m.test(c)
  },
  {
    id: 'has-overview',
    label: 'Overview',
    description: 'Includes an overview or summary section',
    check: (c) => hasSection(c, '## overview', '## summary', '## executive summary', '## introduction', '## background')
  },
  {
    id: 'has-goals',
    label: 'Goals',
    description: 'Defines goals or objectives',
    check: (c) => hasSection(c, '## goal', '## objective', '## purpose', 'goals', 'objectives')
  },
  {
    id: 'has-requirements',
    label: 'Requirements',
    description: 'Lists requirements, user stories, or specifications',
    check: (c) => hasSection(c, 'requirement', 'user stor', 'specification', 'acceptance criteria', 'functional')
  },
  {
    id: 'has-metrics',
    label: 'Success Metrics',
    description: 'Defines success metrics or KPIs',
    check: (c) => hasSection(c, 'metric', 'kpi', 'success criteria', 'measure', 'okr')
  },
  {
    id: 'has-timeline',
    label: 'Timeline',
    description: 'Includes a timeline, milestones, or phases',
    check: (c) => hasSection(c, 'timeline', 'milestone', 'phase', 'schedule', 'roadmap', 'deadline')
  },
  {
    id: 'has-risks',
    label: 'Risks',
    description: 'Addresses risks, dependencies, or assumptions',
    check: (c) => hasSection(c, 'risk', 'dependency', 'dependencies', 'assumption', 'constraint', 'limitation')
  },
  {
    id: 'has-structure',
    label: 'Structure',
    description: 'Has at least 3 sections (headings)',
    check: (c) => headingCount(c) >= 3
  },
  {
    id: 'min-length',
    label: 'Substance',
    description: 'At least 200 words of content',
    check: (c) => wordCount(c) >= 200
  }
];

export function scorePrd(content: string, gates: PrdGate[] = DEFAULT_PRD_GATES): PrdScore {
  const results: GateResult[] = gates.map((gate) => ({
    gate,
    passed: gate.check(content)
  }));

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  const percentage = total > 0 ? Math.round((passed / total) * 100) : 0;

  return { percentage, results, passed, total };
}
