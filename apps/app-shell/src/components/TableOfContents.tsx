import { useMemo } from 'react';

export interface TocEntry {
  level: number;
  text: string;
  index: number;
}

export interface TableOfContentsProps {
  markdown: string;
}

function extractHeadings(markdown: string): TocEntry[] {
  const headings: TocEntry[] = [];
  const lines = markdown.split('\n');
  let index = 0;
  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)/);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].replace(/[*_`~[\]]/g, '').trim(),
        index: index++
      });
    }
  }
  return headings;
}

export function TableOfContents({ markdown }: TableOfContentsProps) {
  const headings = useMemo(() => extractHeadings(markdown), [markdown]);

  if (headings.length === 0) return null;

  const handleClick = (entry: TocEntry) => {
    // Find the heading in the rendered editor by matching text content
    const editorEl = document.querySelector('.rorschach-editor-content');
    if (!editorEl) return;

    const hTags = editorEl.querySelectorAll('h1, h2, h3, h4, h5, h6');
    let matchIndex = 0;
    for (const el of hTags) {
      if (el.textContent?.trim() === entry.text) {
        if (matchIndex === entry.index) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      matchIndex++;
    }

    // Fallback: scroll to nth heading
    const target = hTags[entry.index];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <nav className="toc" aria-label="Table of contents">
      <h3 className="toc-title">Contents</h3>
      <ul className="toc-list">
        {headings.map((entry, i) => (
          <li key={i}>
            <button
              type="button"
              className={`toc-item toc-item-h${entry.level}`}
              onClick={() => handleClick(entry)}
              title={entry.text}
            >
              {entry.text}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
