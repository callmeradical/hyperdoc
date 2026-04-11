/**
 * Read and write publish metadata in document frontmatter.
 *
 * Frontmatter fields:
 *   status: draft | in-review | published
 *   publish_target: /path/to/repo
 *   publish_folder: docs/
 */

export type PublishStatus = 'draft' | 'in-review' | 'published';

export interface PublishFrontmatter {
  status: PublishStatus;
  publishTarget: string | null;
  publishFolder: string;
}

const STATUS_VALUES = new Set<PublishStatus>(['draft', 'in-review', 'published']);
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---/;

function parseFrontmatterFields(raw: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const match = line.match(/^(\w[\w_-]*)\s*:\s*(.*)$/);
    if (match) {
      fields[match[1]] = match[2].trim();
    }
  }
  return fields;
}

export function readPublishFrontmatter(markdown: string): PublishFrontmatter {
  const match = markdown.match(FRONTMATTER_RE);
  if (!match) {
    return { status: 'draft', publishTarget: null, publishFolder: 'docs/' };
  }

  const fields = parseFrontmatterFields(match[1]);
  const status = STATUS_VALUES.has(fields.status as PublishStatus)
    ? (fields.status as PublishStatus)
    : 'draft';

  return {
    status,
    publishTarget: fields.publish_target || null,
    publishFolder: fields.publish_folder || 'docs/',
  };
}

export function writePublishFrontmatter(
  markdown: string,
  updates: Partial<PublishFrontmatter>
): string {
  const current = readPublishFrontmatter(markdown);
  const merged = { ...current, ...updates };

  const lines: string[] = [];
  lines.push(`status: ${merged.status}`);
  if (merged.publishTarget) {
    lines.push(`publish_target: ${merged.publishTarget}`);
  }
  if (merged.publishFolder && merged.publishFolder !== 'docs/') {
    lines.push(`publish_folder: ${merged.publishFolder}`);
  }

  const frontmatterBlock = `---\n${lines.join('\n')}\n---`;

  const match = markdown.match(FRONTMATTER_RE);
  if (match) {
    // Preserve any non-publish fields in existing frontmatter
    const existingFields = parseFrontmatterFields(match[1]);
    const allLines: string[] = [];
    // Keep non-publish fields first
    for (const [key, value] of Object.entries(existingFields)) {
      if (key !== 'status' && key !== 'publish_target' && key !== 'publish_folder') {
        allLines.push(`${key}: ${value}`);
      }
    }
    // Add publish fields
    allLines.push(`status: ${merged.status}`);
    if (merged.publishTarget) {
      allLines.push(`publish_target: ${merged.publishTarget}`);
    }
    if (merged.publishFolder && merged.publishFolder !== 'docs/') {
      allLines.push(`publish_folder: ${merged.publishFolder}`);
    }

    return markdown.replace(FRONTMATTER_RE, `---\n${allLines.join('\n')}\n---`);
  }

  // No existing frontmatter — prepend
  return `${frontmatterBlock}\n\n${markdown}`;
}
