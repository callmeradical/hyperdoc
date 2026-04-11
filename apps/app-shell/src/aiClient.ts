import MarkdownIt from 'markdown-it';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const API_KEY_STORAGE_KEY = 'rorschach.anthropic-api-key.v1';

const md = new MarkdownIt({ html: false, linkify: true, breaks: true });

export function renderMarkdown(text: string): string {
  return md.render(text);
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export function getApiKey(): string | null {
  if (typeof window === 'undefined') return null;
  // Check new LLM config first, fall back to legacy key
  try {
    const config = window.localStorage.getItem('rorschach.llm-config.v1');
    if (config) {
      const parsed = JSON.parse(config);
      if (parsed.anthropicApiKey) return parsed.anthropicApiKey;
    }
  } catch { /* ignore */ }
  return window.localStorage.getItem(API_KEY_STORAGE_KEY);
}

export function setApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(API_KEY_STORAGE_KEY, key);
  // Also update the new LLM config
  try {
    const raw = window.localStorage.getItem('rorschach.llm-config.v1');
    const config = raw ? JSON.parse(raw) : {};
    config.anthropicApiKey = key;
    window.localStorage.setItem('rorschach.llm-config.v1', JSON.stringify(config));
  } catch { /* ignore */ }
}

export interface AiResponse {
  text: string;
  error: string | null;
}

export interface QuickAction {
  id: string;
  label: string;
  icon: string;
  prompt: string;
  insertsIntoDoc: boolean;
}

export const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'generate-prd',
    label: 'Generate PRD',
    icon: '\uD83D\uDCDD',
    prompt: 'Generate a complete PRD (Product Requirements Document) based on the title and any existing content. Include these sections: Overview, Goals, User Stories, Requirements, Success Metrics, Timeline, Risks & Dependencies. Use markdown formatting with proper headings.',
    insertsIntoDoc: true
  },
  {
    id: 'expand-section',
    label: 'Expand current section',
    icon: '\u2195',
    prompt: 'Expand and add more detail to the current document. Add depth to existing sections, flesh out bullet points into full paragraphs, and add missing context. Return the full improved document in markdown.',
    insertsIntoDoc: true
  },
  {
    id: 'add-user-stories',
    label: 'Add user stories',
    icon: '\uD83D\uDC64',
    prompt: 'Based on the document context, generate a comprehensive set of user stories in the format "As a [user], I want [goal], so that [benefit]". Return them as a markdown section with ## User Stories heading.',
    insertsIntoDoc: true
  },
  {
    id: 'add-acceptance-criteria',
    label: 'Add acceptance criteria',
    icon: '\u2705',
    prompt: 'Based on the requirements in this document, generate detailed acceptance criteria for each feature or requirement. Use checkbox format (- [ ]) under an ## Acceptance Criteria heading.',
    insertsIntoDoc: true
  },
  {
    id: 'add-risks',
    label: 'Add risks & mitigations',
    icon: '\u26A0',
    prompt: 'Analyze this PRD and generate a ## Risks & Mitigations section. Identify technical risks, business risks, timeline risks, and dependencies. For each risk, suggest a mitigation strategy.',
    insertsIntoDoc: true
  },
  {
    id: 'improve-writing',
    label: 'Improve writing',
    icon: '\u270E',
    prompt: 'Improve the writing quality of this document. Fix grammar, improve clarity, make it more concise and professional. Return the full improved document in markdown.',
    insertsIntoDoc: true
  },
  {
    id: 'summarize',
    label: 'Summarize',
    icon: '\uD83D\uDCCB',
    prompt: 'Write a concise executive summary of this PRD in 3-5 bullet points, highlighting the key goals, approach, and expected outcomes.',
    insertsIntoDoc: false
  },
  {
    id: 'critique',
    label: 'Critique this PRD',
    icon: '\uD83E\uDD14',
    prompt: 'Review this PRD critically. What is missing? What is unclear? What assumptions need validation? What could be improved? Be specific and actionable.',
    insertsIntoDoc: false
  }
];

export function getContextualActions(markdown: string): QuickAction[] {
  const lower = markdown.toLowerCase();
  const wordCount = markdown.split(/\s+/).filter((w) => w.length > 0).length;
  const hasHeadings = /^#{1,3}\s+/m.test(markdown);
  const picks: QuickAction[] = [];

  // Empty or near-empty doc → generate PRD
  if (wordCount < 30) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'generate-prd')!);
    return picks;
  }

  // Short doc → expand
  if (wordCount < 150) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'expand-section')!);
  }

  // Missing sections → suggest adding them
  if (!lower.includes('user stor') && !lower.includes('as a ')) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'add-user-stories')!);
  }
  if (!lower.includes('acceptance') && !lower.includes('- [ ]')) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'add-acceptance-criteria')!);
  }
  if (!lower.includes('risk') && !lower.includes('mitigation')) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'add-risks')!);
  }

  // Has content → offer improvements
  if (wordCount > 100 && hasHeadings) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'improve-writing')!);
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'critique')!);
  }

  // Always offer summarize if there's enough content
  if (wordCount > 80) {
    picks.push(QUICK_ACTIONS.find((a) => a.id === 'summarize')!);
  }

  // Limit to 4
  return picks.slice(0, 4);
}

export function looksInsertable(text: string): boolean {
  // Contains markdown headings or structured content worth inserting
  if (/^#{1,3}\s+/m.test(text)) return true;
  // Has multiple bullet points or numbered items
  if ((text.match(/^[-*]\s+/gm) ?? []).length >= 3) return true;
  if ((text.match(/^\d+\.\s+/gm) ?? []).length >= 3) return true;
  // Has substantial length (not a short conversational reply)
  const words = text.split(/\s+/).length;
  if (words > 80) return true;
  return false;
}

export async function askClaude(prompt: string, documentContent: string, history: ChatMessage[] = []): Promise<AiResponse> {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { text: '', error: 'No API key configured. Add your Anthropic API key in Settings.' };
  }

  const messages: { role: string; content: string }[] = [];

  // Add conversation history
  for (const msg of history) {
    messages.push({ role: msg.role, content: msg.content });
  }

  // Add current prompt with document context
  messages.push({
    role: 'user',
    content: history.length === 0
      ? `Here is my current document:\n\n---\n${documentContent}\n---\n\n${prompt}`
      : prompt
  });

  try {
    const response = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: `You are an AI writing assistant embedded in a PRD (Product Requirements Document) editor called rorschach.md. The user is working on a document and may ask you questions about it, request edits, summaries, or improvements. Be concise and helpful. Always respond in well-formatted markdown.`,
        messages
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      return { text: '', error: `API error (${response.status}): ${errorBody.slice(0, 200)}` };
    }

    const data = await response.json();
    const text = data.content
      ?.filter((block: { type: string }) => block.type === 'text')
      .map((block: { text: string }) => block.text)
      .join('\n\n') ?? '';

    return { text, error: null };
  } catch (error) {
    return { text: '', error: `Request failed: ${error instanceof Error ? error.message : String(error)}` };
  }
}
