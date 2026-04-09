import type { AnyExtension } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import StarterKit from '@tiptap/starter-kit';
import { firstPartyPluginExtensions } from './plugins';

export const coreMarkdownExtensions: AnyExtension[] = [
  StarterKit.configure({
    codeBlock: false
  }),
  Link.configure({
    openOnClick: false,
    autolink: true,
    protocols: ['http', 'https', 'mailto']
  }),
  Image,
  Table.configure({
    resizable: false
  }),
  TableRow,
  TableHeader,
  TableCell,
  ...firstPartyPluginExtensions
];

export function createCoreMarkdownExtensions(): AnyExtension[] {
  return [...coreMarkdownExtensions];
}
