/**
 * Publish plugin.
 *
 * Self-contained publish workflow:
 * - Registers FAB action + settings category
 * - Config stored in document frontmatter (publish_target, publish_folder)
 * - Status stored in document frontmatter (status: draft | in-review | published)
 * - Calls git operations via gitClient for commit + push
 *
 * Depends on: gitClient (Tauri IPC)
 * Settings stored in: rorschach.settings.plugins.publish.v1
 */

import { registerCategory, registerSetting } from '../settings/registry';
import { registerFabAction } from '../settings/fab-registry';
import { getPluginValue, setPluginValue } from '../settings/store';

const PLUGIN_ID = 'publish';

let openDrawerCallback: (() => void) | null = null;

export function onPublishDrawerOpen(cb: () => void): void {
  openDrawerCallback = cb;
}

export function registerPublishPlugin(): void {
  registerCategory({ id: 'publishing', label: 'Publishing', icon: '\uD83D\uDE80', order: 3 });

  registerSetting({
    id: 'publish.defaultSubfolder',
    label: 'Default PRD Folder',
    description: 'Subfolder in target repos where PRDs are placed (e.g. docs/, prds/)',
    category: 'publishing',
    type: 'text',
    placeholder: 'docs/',
    getValue: () => getPluginValue(PLUGIN_ID, 'defaultSubfolder') || 'docs/',
    setValue: (v) => setPluginValue(PLUGIN_ID, 'defaultSubfolder', v),
  });

  registerFabAction({
    id: 'publish',
    label: 'Publish',
    icon: '\u25B2',
    order: 1,
    accent: true,
    handler: () => {
      openDrawerCallback?.();
    },
  });
}
