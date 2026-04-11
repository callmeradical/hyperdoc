import { useCallback, useEffect, useMemo, useState } from 'react';
import { gitClient, type SshKeyStatus } from '../gitClient';
import { getPluginValue } from '../settings/store';
import {
  readPublishFrontmatter,
  writePublishFrontmatter,
  type PublishFrontmatter,
  type PublishStatus,
} from './publish-frontmatter';

const STATUS_OPTIONS: { value: PublishStatus; label: string; color: string }[] = [
  { value: 'draft', label: 'Draft', color: 'var(--hd-fg-subtle)' },
  { value: 'in-review', label: 'In Review', color: 'var(--hd-warning)' },
  { value: 'published', label: 'Published', color: 'var(--hd-success)' },
];

export interface PublishDrawerProps {
  isOpen: boolean;
  documentPath: string | null;
  markdown: string;
  onClose(): void;
  onMarkdownChange(markdown: string): void;
  onSave(markdown: string): void;
}

export function PublishDrawer({
  isOpen,
  documentPath,
  markdown,
  onClose,
  onMarkdownChange,
  onSave,
}: PublishDrawerProps) {
  const fm = useMemo(() => readPublishFrontmatter(markdown), [markdown]);
  const fileName = documentPath?.split('/').pop() ?? null;

  const [targetPath, setTargetPath] = useState(fm.publishTarget ?? '');
  const [subfolder, setSubfolder] = useState(
    fm.publishFolder || getPluginValue('publish', 'defaultSubfolder') || 'docs/'
  );
  const [commitMessage, setCommitMessage] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [sshStatus, setSshStatus] = useState<SshKeyStatus | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string; hash?: string } | null>(null);

  // Sync from frontmatter when document changes
  useEffect(() => {
    setTargetPath(fm.publishTarget ?? '');
    setSubfolder(fm.publishFolder || getPluginValue('publish', 'defaultSubfolder') || 'docs/');
    setResult(null);
  }, [documentPath, fm.publishTarget, fm.publishFolder]);

  const destinationPath = useMemo(() => {
    if (!fileName) return null;
    const sub = subfolder.replace(/\/+$/, '');
    return sub ? `${sub}/${fileName}` : fileName;
  }, [fileName, subfolder]);

  const updateFrontmatter = useCallback(
    (updates: Partial<PublishFrontmatter>) => {
      const next = writePublishFrontmatter(markdown, updates);
      onMarkdownChange(next);
      onSave(next);
    },
    [markdown, onMarkdownChange, onSave]
  );

  const handleBrowse = useCallback(async () => {
    const folder = await gitClient.pickFolder();
    if (folder) setTargetPath(folder);
  }, []);

  const handleSaveConfig = useCallback(() => {
    if (!targetPath.trim()) return;
    updateFrontmatter({
      publishTarget: targetPath.trim(),
      publishFolder: subfolder,
    });
  }, [targetPath, subfolder, updateFrontmatter]);

  const handlePublish = useCallback(async () => {
    if (!targetPath.trim() || !documentPath || !destinationPath || !commitMessage.trim()) return;

    setIsPublishing(true);
    setResult(null);
    try {
      // Open or init target repo
      let targetRepo;
      try {
        targetRepo = await gitClient.repoOpen(targetPath);
      } catch {
        targetRepo = await gitClient.repoInit(targetPath);
      }

      // Write file to target repo at configured subfolder
      await gitClient.fileWrite(targetRepo.rootPath, destinationPath, markdown);
      const commit = await gitClient.repoCommit(targetRepo.rootPath, commitMessage.trim());

      // Update frontmatter status
      updateFrontmatter({ status: 'published' });
      setCommitMessage('');

      // Check SSH for push
      const ssh = await gitClient.detectSshKeys();
      setSshStatus(ssh);

      setResult({
        ok: true,
        message: `Published to ${targetRepo.rootPath}/${destinationPath}`,
        hash: commit.hash,
      });
    } catch (error) {
      setResult({ ok: false, message: `Publish failed: ${error instanceof Error ? error.message : String(error)}` });
    } finally {
      setIsPublishing(false);
    }
  }, [targetPath, documentPath, destinationPath, commitMessage, markdown, updateFrontmatter]);

  const handlePush = useCallback(async () => {
    if (!targetPath.trim()) return;
    try {
      const pushResult = await gitClient.repoPush(targetPath);
      setResult({ ok: pushResult.status === 'pushed', message: pushResult.message });
    } catch (error) {
      setResult({ ok: false, message: `Push failed: ${error instanceof Error ? error.message : String(error)}` });
    }
  }, [targetPath]);

  if (!isOpen) return null;

  return (
    <div className="publish-overlay">
      <div className="publish-panel">
        {/* Header */}
        <div className="publish-panel-header">
          <span className="publish-panel-title">
            {fileName ? `Publish "${fileName}"` : 'Publish'}
          </span>
          <button type="button" className="publish-bar-dismiss" onClick={() => { onClose(); setResult(null); }}>
            Esc
          </button>
        </div>

        {!documentPath && (
          <span className="publish-bar-hint">Select a document first.</span>
        )}

        {/* Status row */}
        {documentPath && (
          <div className="publish-status-row">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`drawer-status-btn${fm.status === opt.value ? ' drawer-status-btn-active' : ''}`}
                onClick={() => updateFrontmatter({ status: opt.value })}
              >
                <span className="status-dot" style={{ background: opt.color }} />
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Setup: no target configured yet */}
        {documentPath && !fm.publishTarget && !result && (
          <div className="publish-setup">
            <p className="publish-setup-prompt">
              Where does this project's repository live?
            </p>
            <div className="publish-config-row">
              <input
                className="publish-bar-input"
                type="text"
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                placeholder="/path/to/project-repo"
                onKeyDown={(e) => { if (e.key === 'Enter' && targetPath.trim()) handleSaveConfig(); if (e.key === 'Escape') onClose(); }}
              />
              <button type="button" className="publish-bar-action" onClick={() => void handleBrowse()}>
                Browse...
              </button>
            </div>
            <div className="publish-config-row">
              <label className="publish-label">PRD folder in repo:</label>
              <input
                className="publish-bar-input publish-subfolder-input"
                type="text"
                value={subfolder}
                onChange={(e) => setSubfolder(e.target.value)}
                placeholder="docs/"
              />
            </div>
            <button
              type="button"
              className="publish-bar-send"
              onClick={handleSaveConfig}
              disabled={!targetPath.trim()}
            >
              Save &amp; Continue
            </button>
          </div>
        )}

        {/* Ready to publish */}
        {documentPath && fm.publishTarget && !result && (
          <div className="publish-ready">
            <p className="publish-destination">
              {fm.publishTarget}/{destinationPath}
              <button type="button" className="publish-edit-btn" onClick={() => updateFrontmatter({ publishTarget: null })}>
                Edit
              </button>
            </p>
            <div className="publish-commit-row">
              <input
                className="publish-bar-input"
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="Describe this document's purpose..."
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && commitMessage.trim()) void handlePublish();
                  if (e.key === 'Escape') onClose();
                }}
              />
              <button
                type="button"
                className="publish-bar-send"
                onClick={() => void handlePublish()}
                disabled={isPublishing || !commitMessage.trim()}
              >
                {isPublishing ? 'Publishing...' : 'Publish'}
              </button>
            </div>
          </div>
        )}

        {/* Result */}
        {result && (
          <div className={`publish-result ${result.ok ? 'publish-result-ok' : 'publish-result-err'}`}>
            <p>{result.message}</p>
            {result.hash && <p className="publish-result-hash">Commit: {result.hash.slice(0, 8)}</p>}
            {result.ok && sshStatus?.hasKeys && (
              <button type="button" className="publish-bar-send" onClick={() => void handlePush()}>
                Push to remote
              </button>
            )}
            {result.ok && sshStatus && !sshStatus.hasKeys && (
              <p className="publish-bar-hint">No SSH keys found. Set up SSH keys to push to GitHub.</p>
            )}
            <button type="button" className="publish-bar-action" onClick={() => { setResult(null); onClose(); }}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
