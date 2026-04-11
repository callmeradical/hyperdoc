import type Anthropic from '@anthropic-ai/sdk';

export type ToolName =
  | 'replace_document'
  | 'insert_section'
  | 'replace_selection'
  | 'set_document_status'
  | 'remember_context'
  | 'search_documents';

export const AGENT_TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: 'replace_document',
    description: 'Replace the entire document content with new markdown. Use this when generating a full PRD or doing a complete rewrite.',
    input_schema: {
      type: 'object' as const,
      properties: {
        content: { type: 'string', description: 'The full markdown content to replace the document with' }
      },
      required: ['content']
    }
  },
  {
    name: 'insert_section',
    description: 'Append a new section to the end of the document. Use this when adding user stories, risks, acceptance criteria, or other new sections.',
    input_schema: {
      type: 'object' as const,
      properties: {
        content: { type: 'string', description: 'The markdown content to append to the document' }
      },
      required: ['content']
    }
  },
  {
    name: 'replace_selection',
    description: 'Replace specific text in the document with new text. Use this for targeted edits like rewriting a paragraph or fixing a section.',
    input_schema: {
      type: 'object' as const,
      properties: {
        find: { type: 'string', description: 'The exact text to find and replace in the document' },
        replacement: { type: 'string', description: 'The new text to replace it with' }
      },
      required: ['find', 'replacement']
    }
  },
  {
    name: 'set_document_status',
    description: 'Change the document workflow status. Use when the user asks to mark a document as ready for review or published.',
    input_schema: {
      type: 'object' as const,
      properties: {
        status: { type: 'string', enum: ['draft', 'in-review', 'published'], description: 'The new status' }
      },
      required: ['status']
    }
  },
  {
    name: 'remember_context',
    description: 'Store important context about the user or their work for future conversations. Use this when the user shares information about their role, team, product, or preferences.',
    input_schema: {
      type: 'object' as const,
      properties: {
        context: { type: 'string', description: 'The context to remember' }
      },
      required: ['context']
    }
  },
  {
    name: 'search_documents',
    description: 'Search across all documents in the workspace for relevant content. Use when the user references other documents or needs cross-document context.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: { type: 'string', description: 'The search query' }
      },
      required: ['query']
    }
  }
];

export interface ToolResult {
  toolName: ToolName;
  input: Record<string, string>;
}

export function extractToolCalls(response: Anthropic.Messages.Message): ToolResult[] {
  return response.content
    .filter((block): block is Anthropic.Messages.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({
      toolName: block.name as ToolName,
      input: block.input as Record<string, string>
    }));
}

export function extractTextContent(response: Anthropic.Messages.Message): string {
  return response.content
    .filter((block): block is Anthropic.Messages.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('\n\n');
}
