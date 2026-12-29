import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Film,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useEditorStore } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import {
  deleteSavedProject,
  duplicateSavedProject,
  listSavedProjects,
  loadProjectById,
  renameSavedProject,
  saveProjectToIndexedDB,
  type SavedProjectMeta,
} from '@/lib/projectPersistence';
import {
  exportProjectBackup,
  importProjectBackupToIndexedDB,
  triggerProjectBackupDownload,
} from '@/lib/projectBackup';
import { formatTime } from '@/lib/formatBytes';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface ProjectsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatUpdatedAt(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

async function persistActiveProjectIfNeeded(): Promise<void> {
  const editor = useEditorStore.getState();
  const keyframes = useKeyframeStore.getState().keyframes;
  const captions = useCaptionsStore.getState();
  const hasContent =
    editor.mediaFiles.length > 0 ||
    Object.keys(editor.clips).length > 0 ||
    captions.segments.length > 0 ||
    keyframes.length > 0 ||
    editor.chapters.length > 0 ||
    editor.projectName !== 'Untitled Project';

  if (!hasContent) return;

  const activeId = editor.activeProjectId || editor.projectId;
  const savedAt = await saveProjectToIndexedDB(
    activeId,
    {
      projectName: editor.projectName,
      aspectRatio: editor.aspectRatio,
      fps: editor.fps,
      tracks: editor.tracks,
      clips: editor.clips,
      chapters: editor.chapters,
      duration: editor.duration,
      playhead: editor.playhead,
      zoom: editor.zoom,
      beatMarkers: editor.beatMarkers,
      bpm: editor.bpm,
      rippleMode: editor.rippleMode,
      updatedAt: Date.now(),
    },
    editor.mediaFiles,
    keyframes,
    captions.segments,
    captions.sourceClipId,
  );
  if (savedAt !== null) {
    const after = useEditorStore.getState();
    after.setSaveStatus('saved');
    after.setHasUnsavedChanges(false);
    after.setLastSavedAt(savedAt);
  }
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsText(file);
  });
}

export function ProjectsModal({ open, onOpenChange }: ProjectsModalProps) {
  const activeProjectId = useEditorStore((s) => s.activeProjectId || s.projectId);
  const [projects, setProjects] = useState<SavedProjectMeta[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SavedProjectMeta | null>(null);
  const [importNotice, setImportNotice] = useState<{
    projectName: string;
    missingMediaNames: string[];
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const refreshProjects = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await listSavedProjects();
      setProjects(list);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setRenamingId(null);
      setPendingDelete(null);
      setImportNotice(null);
      return;
    }
    void refreshProjects();
  }, [open, refreshProjects]);

  const handleSwitchProject = async (target: SavedProjectMeta) => {
    if (target.id === activeProjectId) {
      onOpenChange(false);
      return;
    }
    setBusyId(target.id);
    try {
      await persistActiveProjectIfNeeded();
      const loaded = await loadProjectById(target.id);
      if (!loaded) {
        toast.error(`Could not load "${target.projectName}"`);
        await refreshProjects();
        return;
      }
      useEditorStore.getState().hydrateProject(loaded.state, loaded.mediaFiles, target.id);
      useKeyframeStore.setState({ keyframes: loaded.keyframes });
      if (loaded.captions.length > 0) {
        useCaptionsStore.getState().setSegments(loaded.captions, loaded.captionSourceClipId || 'restored');
      } else {
        useCaptionsStore.getState().clear();
      }
      toast.success(`Switched to "${loaded.state.projectName || 'Untitled Project'}"`);
      onOpenChange(false);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateBlankProject = async () => {
    setBusyId('__new__');
    try {
      await persistActiveProjectIfNeeded();
      const nextId = `proj-${crypto.randomUUID().slice(0, 8)}`;
      useCaptionsStore.getState().clear();
      useKeyframeStore.setState({ keyframes: [] });
      useEditorStore.getState().resetProject(nextId);
      toast.success('Started a new blank project');
      onOpenChange(false);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicateProject = async (project: SavedProjectMeta) => {
    setBusyId(project.id);
    try {
      if (project.id === activeProjectId) {
        await persistActiveProjectIfNeeded();
      }
      const copy = await duplicateSavedProject(project.id);
      if (copy) {
        toast.success(`Duplicated "${project.projectName}"`);
        await refreshProjects();
      } else {
        toast.error('Failed to duplicate project');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCommitRename = async (projectId: string) => {
    const trimmed = renameValue.trim() || 'Untitled Project';
    setBusyId(projectId);
    try {
      const ok = await renameSavedProject(projectId, trimmed);
      if (ok) {
        if (projectId === activeProjectId) {
          useEditorStore.getState().setProjectName(trimmed);
        }
        toast.success(`Renamed to "${trimmed}"`);
        await refreshProjects();
      }
    } finally {
      setRenamingId(null);
      setBusyId(null);
    }
  };

  const handleExportProjectJson = async (project: SavedProjectMeta) => {
    setBusyId(project.id);
    try {
      if (project.id === activeProjectId) {
        await persistActiveProjectIfNeeded();
      }
      const exported = await exportProjectBackup(project.id);
      if (!exported) {
        toast.error(`Could not export "${project.projectName}"`);
        return;
      }
      triggerProjectBackupDownload(exported.filename, exported.json);
      toast.success(`Exported "${exported.filename}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export project JSON');
    } finally {
      setBusyId(null);
    }
  };

  const handleImportProjectFile = async (file: File | null) => {
    if (!file) return;
    setBusyId('__import__');
    setImportNotice(null);
    try {
      const rawJson = await readFileAsText(file);
      const result = await importProjectBackupToIndexedDB(rawJson);
      await refreshProjects();
      if (result.missingMediaNames.length > 0) {
        setImportNotice({
          projectName: result.projectName,
          missingMediaNames: result.missingMediaNames,
        });
        toast.success(
          `Imported "${result.projectName}". Re-import ${result.missingMediaNames.length} local media ${result.missingMediaNames.length === 1 ? 'file' : 'files'} to relink clips.`,
        );
      } else {
        toast.success(`Imported "${result.projectName}"`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import project JSON');
    } finally {
      setBusyId(null);
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setBusyId(target.id);
    try {
      await deleteSavedProject(target.id);
      const remaining = await listSavedProjects();
      setProjects(remaining);
      if (target.id === activeProjectId) {
        const nextId = `proj-${crypto.randomUUID().slice(0, 8)}`;
        useCaptionsStore.getState().clear();
        useKeyframeStore.setState({ keyframes: [] });
        useEditorStore.getState().resetProject(nextId);
      }
      toast.success(`Deleted "${target.projectName}"`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>Local Projects</span>
            </DialogTitle>
            <DialogDescription>
              Saved privately in your browser&apos;s IndexedDB workspace. Switch, duplicate, or start a new project without losing drafts.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {projects.length} {projects.length === 1 ? 'saved project' : 'saved projects'}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.clipsafe.json,application/json"
                className="sr-only"
                aria-label="Import project JSON file"
                data-testid="import-project-json-input"
                onChange={(e) => {
                  const selectedFile = e.target.files?.[0] ?? null;
                  void handleImportProjectFile(selectedFile);
                }}
              />
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                disabled={busyId !== null}
                onClick={() => importInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{busyId === '__import__' ? 'Importing...' : 'Import Project JSON'}</span>
              </Button>
              <Button
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={busyId !== null}
                onClick={() => { void handleCreateBlankProject(); }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Blank Project</span>
              </Button>
            </div>
          </div>

          {importNotice && (
            <div
              role="status"
              data-testid="import-missing-media-notice"
              className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-foreground"
            >
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">
                  Imported &ldquo;{importNotice.projectName}&rdquo; — local media needs re-import
                </p>
                <p className="text-muted-foreground">
                  JSON backups stay lightweight by omitting video/audio binaries. Open the project and re-import:{' '}
                  <span className="font-mono text-foreground">
                    {importNotice.missingMediaNames.join(', ')}
                  </span>
                </p>
              </div>
              <IconButton
                variant="ghost"
                className="h-6 w-6 shrink-0"
                onClick={() => setImportNotice(null)}
                aria-label="Dismiss import notice"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </div>
          )}

          <div className="flex-1 min-h-[180px] max-h-[50vh] overflow-y-auto space-y-2 pr-1">
            {isLoading && projects.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Loading local projects...
              </div>
            ) : projects.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-lg border border-dashed border-border bg-muted/20">
                <Film className="w-6 h-6 mx-auto mb-2 text-muted-foreground/70" aria-hidden="true" />
                <p className="text-xs font-medium text-foreground">No saved projects yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Import media or edit the timeline and ClipSafe will autosave your project locally.
                </p>
              </div>
            ) : (
              projects.map((project) => {
                const isActive = project.id === activeProjectId;
                const isRenaming = renamingId === project.id;
                const isRowBusy = busyId === project.id;

                return (
                  <div
                    key={project.id}
                    data-testid={`saved-project-row-${project.id}`}
                    className={cn(
                      'flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border p-3 transition-colors',
                      isActive
                        ? 'border-primary/50 bg-primary/5'
                        : 'border-border bg-card hover:bg-muted/30',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5">
                          <Input
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void handleCommitRename(project.id);
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                            aria-label={`Rename ${project.projectName}`}
                            className="h-7 text-xs"
                            autoFocus
                          />
                          <IconButton
                            variant="ghost"
                            className="h-7 w-7 shrink-0"
                            onClick={() => { void handleCommitRename(project.id); }}
                            aria-label="Save project name"
                          >
                            <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                          </IconButton>
                          <IconButton
                            variant="ghost"
                            className="h-7 w-7 shrink-0"
                            onClick={() => setRenamingId(null)}
                            aria-label="Cancel rename"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </IconButton>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-medium text-foreground truncate">
                            {project.projectName}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center rounded-full bg-primary/15 px-2 py-0.5 text-2xs font-medium text-primary shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-2xs text-muted-foreground">
                        <span>
                          {project.clipCount} {project.clipCount === 1 ? 'clip' : 'clips'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTime(project.duration)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Updated {formatUpdatedAt(project.updatedAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isActive && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-7 px-2.5 text-xs"
                          disabled={busyId !== null}
                          onClick={() => { void handleSwitchProject(project); }}
                        >
                          {isRowBusy ? 'Opening...' : 'Open'}
                        </Button>
                      )}
                      <IconButton
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={busyId !== null}
                        onClick={() => {
                          setRenamingId(project.id);
                          setRenameValue(project.projectName);
                        }}
                        aria-label={`Rename ${project.projectName}`}
                        title="Rename project"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={busyId !== null}
                        onClick={() => { void handleExportProjectJson(project); }}
                        aria-label={`Export ${project.projectName} as JSON`}
                        title="Export JSON backup (.clipsafe.json)"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={busyId !== null}
                        onClick={() => { void handleDuplicateProject(project); }}
                        aria-label={`Duplicate ${project.projectName}`}
                        title="Duplicate project"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:text-destructive"
                        disabled={busyId !== null}
                        onClick={() => setPendingDelete(project)}
                        aria-label={`Delete ${project.projectName}`}
                        title="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </IconButton>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{pendingDelete?.projectName}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes this saved project from your browser&apos;s local workspace. Media blobs still used by other saved projects will be preserved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { void handleConfirmDelete(); }}
            >
              Delete Project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
