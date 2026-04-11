import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildFileTreeIndex,
  groupFileTreeByProject,
  type ProjectGroup
} from '../workspaceFileTree';
import { resolveDocumentStatus, statusOption, type DocumentStatus } from '../documentStatus';

export interface FilePreview {
  path: string;
  snippet: string;
}

export interface SidebarFileTreeProps {
  files: string[];
  activeFile: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  onSelectFile(filePath: string): void;
  documentStatusMap: Record<string, DocumentStatus>;
  filePreviews?: FilePreview[];
  onNewDocument?(projectPath?: string): void;
  onNewProject?(): void;
  onDeleteDocument?(filePath: string): void;
  onRenameDocument?(filePath: string): void;
  onMoveDocument?(filePath: string): void;
  onDuplicateDocument?(filePath: string): void;
  onRestoreDocument?(filePath: string): void;
  onPermanentlyDelete?(filePath: string): void;
  onOpenSettings?(): void;
  isSettingsOpen?: boolean;
  onDropDocumentToProject?(filePath: string, targetProject: string): void;
}

function humanDocName(filePath: string): string {
  const base = filePath.split('/').pop() ?? filePath;
  return base.replace(/\.md$/i, '');
}

function DocItem({
  filePath,
  isActive,
  snippet,
  status,
  onClick,
  onDelete,
  onRename,
  onMove,
  onDuplicate
}: {
  filePath: string;
  isActive: boolean;
  snippet: string;
  status: DocumentStatus;
  onClick(): void;
  onDelete?(): void;
  onRename?(): void;
  onMove?(): void;
  onDuplicate?(): void;
}) {
  const opt = statusOption(status);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  return (
    <div
      className={`doc-list-item-wrap${isActive ? ' doc-list-item-wrap-active' : ''}`}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', filePath); e.dataTransfer.effectAllowed = 'move'; }}
    >
      <button
        type="button"
        className={`doc-list-item${isActive ? ' doc-list-item-active' : ''}`}
        onClick={onClick}
      >
        <span className="doc-list-item-title">
          <span className="doc-icon" aria-hidden="true">{'\uD83D\uDCC4'}</span>
          {humanDocName(filePath)}
          <span className="status-dot" style={{ background: opt.cssColor }} title={opt.label} />
        </span>
        {snippet && <span className="doc-list-item-snippet">{snippet}</span>}
      </button>
      {onDelete && (
        <div className="doc-item-actions" ref={menuRef}>
          <button
            type="button"
            className="doc-item-more"
            onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
            aria-label="More actions"
          >
            &middot;&middot;&middot;
          </button>
          {menuOpen && (
            <div className="ctx-menu ctx-menu-inline">
              {onRename && (
                <button type="button" className="ctx-menu-item" onClick={() => { setMenuOpen(false); onRename(); }}>
                  Rename
                </button>
              )}
              {onDuplicate && (
                <button type="button" className="ctx-menu-item" onClick={() => { setMenuOpen(false); onDuplicate(); }}>
                  Duplicate
                </button>
              )}
              {onMove && (
                <button type="button" className="ctx-menu-item" onClick={() => { setMenuOpen(false); onMove(); }}>
                  Move to...
                </button>
              )}
              <div className="ctx-menu-separator" />
              {onDelete && (
                <button type="button" className="ctx-menu-item ctx-menu-danger" onClick={() => { setMenuOpen(false); onDelete(); }}>
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ProjectSection({
  project,
  activeFile,
  documentStatusMap,
  previewMap,
  isExpanded,
  onToggle,
  onSelectFile,
  onNewDocument,
  onDeleteDocument,
  onRenameDocument,
  onMoveDocument,
  onDuplicateDocument,
  onDrop
}: {
  project: ProjectGroup;
  activeFile: string | null;
  documentStatusMap: Record<string, DocumentStatus>;
  previewMap: Map<string, string>;
  isExpanded: boolean;
  onToggle(): void;
  onSelectFile(path: string): void;
  onNewDocument?(projectPath: string): void;
  onDeleteDocument?(filePath: string): void;
  onRenameDocument?(filePath: string): void;
  onMoveDocument?(filePath: string): void;
  onDuplicateDocument?(filePath: string): void;
  onDrop?(filePath: string): void;
}) {
  const docCount = project.documents.length;
  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      className={`project-section${dragOver ? ' project-section-dragover' : ''}`}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const filePath = e.dataTransfer.getData('text/plain');
        if (filePath && onDrop) onDrop(filePath);
      }}
    >
      <button type="button" className="project-header" onClick={onToggle} aria-expanded={isExpanded}>
        <span className="project-chevron">{isExpanded ? '\u25BE' : '\u25B8'}</span>
        <span className="project-icon" aria-hidden="true">{isExpanded ? '\uD83D\uDCC2' : '\uD83D\uDCC1'}</span>
        <span className="project-name">{project.label}</span>
        <span className="project-count">{docCount}</span>
      </button>
      {isExpanded && (
        <div className="project-body">
          {project.documents.map((doc) => (
            <DocItem
              key={doc.path}
              filePath={doc.path}
              isActive={activeFile === doc.path}
              snippet={previewMap.get(doc.path) ?? ''}
              status={resolveDocumentStatus(documentStatusMap, doc.path)}
              onClick={() => onSelectFile(doc.path)}
              onDelete={onDeleteDocument ? () => onDeleteDocument(doc.path) : undefined}
              onRename={onRenameDocument ? () => onRenameDocument(doc.path) : undefined}
              onMove={onMoveDocument ? () => onMoveDocument(doc.path) : undefined}
              onDuplicate={onDuplicateDocument ? () => onDuplicateDocument(doc.path) : undefined}
            />
          ))}
          {project.subDirectories.map((sub) => (
            <div key={sub.path} className="project-subfolder">
              <span className="project-subfolder-label">{sub.name}</span>
            </div>
          ))}
          {docCount === 0 && (
            <p className="project-empty">No documents yet</p>
          )}
          {onNewDocument && (
            <button
              type="button"
              className="project-add-doc"
              onClick={() => onNewDocument(project.directoryPath)}
            >
              + New document
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SidebarAddMenu({ onNewDocument, onNewProject }: { onNewDocument?(): void; onNewProject?(): void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  if (!onNewDocument && !onNewProject) return null;

  return (
    <div className="sidebar-add-menu" ref={ref}>
      <button type="button" className="sidebar-header-btn" onClick={() => setOpen((o) => !o)} title="New...">{'\u2795'}</button>
      {open && (
        <div className="sidebar-add-dropdown">
          {onNewDocument && (
            <button type="button" className="sidebar-add-option" onClick={() => { setOpen(false); onNewDocument(); }}>
              New Document
            </button>
          )}
          {onNewProject && (
            <button type="button" className="sidebar-add-option" onClick={() => { setOpen(false); onNewProject(); }}>
              New Project
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SidebarFileTree({
  files,
  activeFile,
  isLoading,
  errorMessage,
  onSelectFile,
  documentStatusMap,
  filePreviews,
  onNewDocument,
  onNewProject,
  onDeleteDocument,
  onRenameDocument,
  onMoveDocument,
  onDuplicateDocument,
  onRestoreDocument,
  onPermanentlyDelete,
  onOpenSettings,
  isSettingsOpen,
  onDropDocumentToProject
}: SidebarFileTreeProps) {
  const treeIndex = useMemo(() => buildFileTreeIndex(files), [files]);
  const { projects, uncategorizedDocs, trash } = useMemo(() => groupFileTreeByProject(treeIndex), [treeIndex]);

  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(() => new Set<string>());
  const [trashExpanded, setTrashExpanded] = useState(false);

  const previewMap = useMemo(() => {
    const map = new Map<string, string>();
    if (filePreviews) {
      for (const fp of filePreviews) {
        map.set(fp.path, fp.snippet);
      }
    }
    return map;
  }, [filePreviews]);

  // Auto-expand the project containing the active file
  useEffect(() => {
    if (!activeFile) return;
    const projectPath = activeFile.includes('/') ? activeFile.split('/')[0] : null;
    if (projectPath) {
      setExpandedProjects((prev) => {
        if (prev.has(projectPath)) return prev;
        const next = new Set(prev);
        next.add(projectPath);
        return next;
      });
    }
  }, [activeFile]);

  const toggleProject = (dirPath: string) => {
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) {
        next.delete(dirPath);
      } else {
        next.add(dirPath);
      }
      return next;
    });
  };

  return (
    <aside className="doc-sidebar" aria-label="Documents">
      {/* Sidebar header */}
      <div className="sidebar-header">
        <span className="sidebar-header-label">rorschach.md</span>
        <div className="sidebar-header-actions">
          <SidebarAddMenu onNewDocument={onNewDocument ? () => onNewDocument() : undefined} onNewProject={onNewProject} />
        </div>
      </div>

      {isLoading ? <p className="panel-state sidebar-state">Loading...</p> : null}
      {!isLoading && errorMessage ? <p className="panel-state panel-state-error sidebar-state">{errorMessage}</p> : null}

      {!isLoading && !errorMessage && projects.length === 0 && uncategorizedDocs.length === 0 ? (
        <div className="doc-sidebar-empty">
          <p>No projects yet</p>
          <p className="doc-sidebar-empty-hint">
            {onNewProject ? (
              <button type="button" className="doc-sidebar-empty-action" onClick={onNewProject}>
                Create your first project
              </button>
            ) : 'Create a project to get started.'}
          </p>
        </div>
      ) : null}

      {!isLoading && !errorMessage && (
        <div className="sidebar-scroll">
          {/* Projects */}
          {projects.map((project) => (
            <ProjectSection
              key={project.directoryPath}
              project={project}
              activeFile={activeFile}
              documentStatusMap={documentStatusMap}
              previewMap={previewMap}
              isExpanded={expandedProjects.has(project.directoryPath)}
              onToggle={() => toggleProject(project.directoryPath)}
              onSelectFile={onSelectFile}
              onNewDocument={onNewDocument}
              onDeleteDocument={onDeleteDocument}
              onRenameDocument={onRenameDocument}
              onMoveDocument={onMoveDocument}
              onDuplicateDocument={onDuplicateDocument}
              onDrop={onDropDocumentToProject ? (filePath) => onDropDocumentToProject(filePath, project.directoryPath) : undefined}
            />
          ))}

          {/* Uncategorized docs */}
          {uncategorizedDocs.length > 0 && (
            <div className="project-section">
              <div className="uncategorized-header">Documents</div>
              <div className="project-body">
                {uncategorizedDocs.map((doc) => (
                  <DocItem
                    key={doc.path}
                    filePath={doc.path}
                    isActive={activeFile === doc.path}
                    snippet={previewMap.get(doc.path) ?? ''}
                    status={resolveDocumentStatus(documentStatusMap, doc.path)}
                    onClick={() => onSelectFile(doc.path)}
                    onDelete={onDeleteDocument ? () => onDeleteDocument(doc.path) : undefined}
                    onRename={onRenameDocument ? () => onRenameDocument(doc.path) : undefined}
                    onMove={onMoveDocument ? () => onMoveDocument(doc.path) : undefined}
                    onDuplicate={onDuplicateDocument ? () => onDuplicateDocument(doc.path) : undefined}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Trash */}
          {trash.length > 0 && (
            <div className="trash-section">
              <button
                type="button"
                className="trash-header"
                onClick={() => setTrashExpanded((v) => !v)}
                aria-expanded={trashExpanded}
              >
                <span className="project-chevron">{trashExpanded ? '\u25BE' : '\u25B8'}</span>
                <span className="trash-label">Trash</span>
                <span className="project-count">{trash.length}</span>
              </button>
              {trashExpanded && (
                <div className="project-body">
                  {trash.map((doc) => (
                    <div key={doc.path} className="trash-item">
                      <span className="trash-item-name">{humanDocName(doc.path)}</span>
                      <div className="trash-item-actions">
                        {onRestoreDocument && (
                          <button type="button" className="trash-action" onClick={() => onRestoreDocument(doc.path)} title="Restore">
                            Restore
                          </button>
                        )}
                        {onPermanentlyDelete && (
                          <button type="button" className="trash-action trash-action-danger" onClick={() => onPermanentlyDelete(doc.path)} title="Delete permanently">
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Settings - anchored to bottom */}
      {onOpenSettings && (
        <div className="sidebar-footer">
          <button
            type="button"
            className={`sidebar-settings-btn${isSettingsOpen ? ' sidebar-settings-btn-active' : ''}`}
            onClick={onOpenSettings}
          >
            <span className="sidebar-settings-icon">&#9881;</span>
            <span>Settings</span>
          </button>
        </div>
      )}
    </aside>
  );
}
