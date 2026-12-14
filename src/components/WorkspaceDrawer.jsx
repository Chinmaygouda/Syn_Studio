import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Calendar,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  FolderOpen,
  PlayCircle,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  exportDraftJson,
  importDraftFromJson,
} from '../utils/storage';
import {
  formatDateDisplay,
  getTodayLocalIsoDate,
} from '../utils/timeUtils';

function slugifyFilename(name) {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'setsync-shoot';
}

function readTextFile(file) {
  if (typeof file?.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected JSON file.'));
    reader.readAsText(file);
  });
}

/**
 * Slide-out Workspace Drawer (native <dialog>) for managing Saved Shoots history
 * (Upcoming vs Previous), Studio Preferences (issuer defaults & 12h/24h format),
 * JSON Backup export/import, and quick creation tools.
 */
export function WorkspaceDrawer({
  open,
  onClose,
  historyEntries = [],
  activeHistoryId = null,
  hasDraftContent = false,
  draft,
  preferences,
  onSaveCurrentToHistory,
  onOpenHistoryEntry,
  onPreviewHistoryEntry,
  onDuplicateHistoryEntry,
  onDeleteHistoryEntry,
  onSavePreferences,
  onImportBackupJson,
  onOpenImportModal,
  onLoadDemoShoot,
  onRequestNewShoot,
}) {
  const dialogRef = useRef(null);
  const jsonInputRef = useRef(null);
  const saveTimerRef = useRef(null);
  const historyTimerRef = useRef(null);
  const titleId = useId();

  const [prefsForm, setPrefsForm] = useState(() => ({
    issuerName: preferences?.issuerName || '',
    issuerRole: preferences?.issuerRole || '',
    timeFormat: preferences?.timeFormat === '24h' ? '24h' : '12h',
  }));
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [historySaved, setHistorySaved] = useState(false);
  const [jsonError, setJsonError] = useState('');

  useEffect(() => {
    setPrefsForm({
      issuerName: preferences?.issuerName || '',
      issuerRole: preferences?.issuerRole || '',
      timeFormat: preferences?.timeFormat === '24h' ? '24h' : '12h',
    });
  }, [preferences, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
      setJsonError('');
      setPrefsSaved(false);
      setHistorySaved(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    };
  }, []);

  const { upcomingShoots, previousSheets } = useMemo(() => {
    const today = getTodayLocalIsoDate();
    const upcoming = [];
    const previous = [];

    for (const entry of Array.isArray(historyEntries) ? historyEntries : []) {
      const shootDate = entry?.draft?.shoot?.shootDate || '';
      if (!shootDate || shootDate >= today) {
        upcoming.push(entry);
      } else {
        previous.push(entry);
      }
    }

    return { upcomingShoots: upcoming, previousSheets: previous };
  }, [historyEntries]);

  const handleCancelEvent = (event) => {
    event.preventDefault();
    onClose?.();
  };

  const handleBackdropClick = (event) => {
    if (event.target === dialogRef.current) {
      onClose?.();
    }
  };

  const handleSaveCurrent = () => {
    if (!hasDraftContent) return;
    onSaveCurrentToHistory?.();
    setHistorySaved(true);
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    historyTimerRef.current = setTimeout(() => setHistorySaved(false), 2200);
  };

  const handleSavePrefsSubmit = (event) => {
    event.preventDefault();
    onSavePreferences?.({
      issuerName: prefsForm.issuerName.trim(),
      issuerRole: prefsForm.issuerRole.trim(),
      timeFormat: prefsForm.timeFormat === '24h' ? '24h' : '12h',
    });
    setPrefsSaved(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setPrefsSaved(false), 2200);
  };

  const handleExportJson = () => {
    setJsonError('');
    try {
      const jsonText = exportDraftJson(draft);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${slugifyFilename(draft?.shoot?.productionName)}-callsheet.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 100);
    } catch (err) {
      setJsonError(err?.message || 'Unable to export JSON backup.');
    }
  };

  const handleImportJsonFile = async (file) => {
    if (!file) return;
    setJsonError('');
    try {
      const rawText = await readTextFile(file);
      const result = importDraftFromJson(rawText);
      if (!result.ok) {
        setJsonError(result.error || 'Could not import JSON backup.');
        return;
      }
      onImportBackupJson?.(result.draft);
      onClose?.();
    } catch (err) {
      setJsonError(err?.message || 'Unable to read selected JSON file.');
    } finally {
      if (jsonInputRef.current) {
        jsonInputRef.current.value = '';
      }
    }
  };

  const renderEntryCard = (entry) => {
    const shoot = entry.draft?.shoot || {};
    const scenesCount = Array.isArray(entry.draft?.scenes) ? entry.draft.scenes.length : 0;
    const castCount = Array.isArray(entry.draft?.cast) ? entry.draft.cast.length : 0;
    const isActive = entry.id === activeHistoryId;
    const dateLabel = formatDateDisplay(shoot.shootDate) || 'Date TBD';

    return (
      <article
        key={entry.id}
        className={`p-3.5 border-2 border-[#202720] neo-shadow-sm space-y-2.5 ${
          isActive ? 'bg-[#fff1bf]' : 'bg-[#fffdf5]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="font-display font-bold text-sm sm:text-base text-[#202720] break-words">
              {shoot.productionName || 'Untitled Shoot'}
            </h4>
            <p className="text-xs text-[#4c574f] flex items-center gap-1.5 mt-0.5">
              <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{dateLabel}</span>
              <span>·</span>
              <span>
                {scenesCount} {scenesCount === 1 ? 'scene' : 'scenes'}
              </span>
              <span>·</span>
              <span>{castCount} cast</span>
            </p>
          </div>
          {isActive && <span className="neo-badge neo-badge-gold text-xs">Active</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onOpenHistoryEntry?.(entry);
              onClose?.();
            }}
            className="neo-btn neo-btn-paper neo-btn-sm"
          >
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open</span>
          </button>

          {entry.snapshot && (
            <button
              type="button"
              onClick={() => {
                onPreviewHistoryEntry?.(entry);
                onClose?.();
              }}
              className="neo-btn neo-btn-mint neo-btn-sm"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onDuplicateHistoryEntry?.(entry.id)}
            className="neo-btn neo-btn-cream neo-btn-sm"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Duplicate</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteHistoryEntry?.(entry.id)}
            className="neo-btn neo-btn-danger neo-btn-sm"
            aria-label={`Delete ${shoot.productionName || 'Untitled Shoot'} from history`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="neo-dialog ml-auto mr-0 my-0 h-dvh max-h-dvh w-full max-w-lg border-y-0 border-r-0 border-l-[3px] border-[#202720] bg-[#f6f3e9]"
      aria-labelledby={titleId}
      onCancel={handleCancelEvent}
      onClick={handleBackdropClick}
    >
      <div className="min-h-full bg-[#f6f3e9] flex flex-col">
        {/* Drawer Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 bg-[#f9db65] border-b-[3px] border-[#202720]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderOpen className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="font-display text-lg sm:text-xl font-bold truncate">
              Production Workspace
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="neo-btn neo-btn-paper neo-btn-sm px-2.5"
            aria-label="Close workspace drawer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-6 flex-1">
          {/* Section A — Saved Shoots (Upcoming & Previous) */}
          <section aria-labelledby="drawer-history-heading" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-[#202720]">
              <div>
                <h3
                  id="drawer-history-heading"
                  className="font-display text-base font-bold text-[#202720]"
                >
                  Saved Shoots
                </h3>
                <p className="text-xs text-[#4c574f]">
                  Local browser shoot history (up to 20 recent shoots).
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveCurrent}
                disabled={!hasDraftContent}
                className={`neo-btn neo-btn-sm ${
                  historySaved ? 'neo-btn-mint' : 'neo-btn-gold'
                }`}
              >
                {historySaved ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                    <span>Save Current Shoot to History</span>
                  </>
                )}
              </button>
            </div>

            {historyEntries.length === 0 ? (
              <div className="p-4 bg-[#fffdf5] border-2 border-dashed border-[#202720] text-sm text-[#4c574f]">
                No saved shoots yet. Generate a call sheet or click{' '}
                <strong>Save Current Shoot to History</strong> above.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="neo-badge neo-badge-mint">
                      Upcoming Shoots ({upcomingShoots.length})
                    </span>
                  </div>
                  {upcomingShoots.length === 0 ? (
                    <p className="text-xs text-[#59645d] p-3 bg-[#fffdf5] border border-[#bbc2bb]">
                      No upcoming shoots saved.
                    </p>
                  ) : (
                    <div className="space-y-2.5">{upcomingShoots.map(renderEntryCard)}</div>
                  )}
                </div>

                {previousSheets.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="neo-badge">
                        Previous Sheets ({previousSheets.length})
                      </span>
                    </div>
                    <div className="space-y-2.5">{previousSheets.map(renderEntryCard)}</div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Section B — Studio Preferences */}
          <section aria-labelledby="drawer-prefs-heading" className="space-y-3">
            <div className="pb-2 border-b-2 border-[#202720]">
              <h3
                id="drawer-prefs-heading"
                className="font-display text-base font-bold text-[#202720]"
              >
                Studio Preferences
              </h3>
              <p className="text-xs text-[#4c574f]">
                Default issuer attribution for new shoots and preferred time display.
              </p>
            </div>

            <form
              onSubmit={handleSavePrefsSubmit}
              className="p-4 bg-[#fffdf5] border-2 border-[#202720] space-y-3.5"
            >
              <div>
                <label htmlFor="pref-issuer-name" className="neo-label">
                  Prepared By (Name)
                </label>
                <input
                  id="pref-issuer-name"
                  type="text"
                  value={prefsForm.issuerName}
                  onChange={(e) =>
                    setPrefsForm((prev) => ({ ...prev, issuerName: e.target.value }))
                  }
                  placeholder="e.g. Alex Rivera"
                  className="neo-input"
                />
              </div>

              <div>
                <label htmlFor="pref-issuer-role" className="neo-label">
                  Role
                </label>
                <input
                  id="pref-issuer-role"
                  type="text"
                  value={prefsForm.issuerRole}
                  onChange={(e) =>
                    setPrefsForm((prev) => ({ ...prev, issuerRole: e.target.value }))
                  }
                  placeholder="e.g. 1st Assistant Director"
                  className="neo-input"
                />
              </div>

              <div>
                <span className="neo-label">Time Format</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Default time format">
                  <button
                    type="button"
                    aria-pressed={prefsForm.timeFormat === '12h'}
                    onClick={() =>
                      setPrefsForm((prev) => ({ ...prev, timeFormat: '12h' }))
                    }
                    className={`neo-nav-pill flex-1 ${
                      prefsForm.timeFormat === '12h' ? 'neo-nav-pill-active' : ''
                    }`}
                  >
                    <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>12-Hour</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={prefsForm.timeFormat === '24h'}
                    onClick={() =>
                      setPrefsForm((prev) => ({ ...prev, timeFormat: '24h' }))
                    }
                    className={`neo-nav-pill flex-1 ${
                      prefsForm.timeFormat === '24h' ? 'neo-nav-pill-active' : ''
                    }`}
                  >
                    <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>24-Hour</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end pt-1">
                <button
                  type="submit"
                  className={`neo-btn ${prefsSaved ? 'neo-btn-mint' : 'neo-btn-gold'}`}
                >
                  {prefsSaved ? (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>Saved!</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>Save Defaults</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* Section C — JSON Backup & Quick Tools */}
          <section aria-labelledby="drawer-backup-heading" className="space-y-3">
            <div className="pb-2 border-b-2 border-[#202720]">
              <h3
                id="drawer-backup-heading"
                className="font-display text-base font-bold text-[#202720]"
              >
                JSON Backup &amp; Quick Tools
              </h3>
              <p className="text-xs text-[#4c574f]">
                Export or restore a portable SetSync JSON backup, or launch quick actions.
              </p>
            </div>

            <div className="p-4 bg-[#fffdf5] border-2 border-[#202720] space-y-3">
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                aria-label="Import SetSync JSON backup file"
                onChange={(e) => handleImportJsonFile(e.target.files?.[0])}
                className="sr-only"
              />

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="neo-btn neo-btn-paper neo-btn-sm flex-1"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Export .json</span>
                </button>

                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="neo-btn neo-btn-cream neo-btn-sm flex-1"
                >
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Import .json</span>
                </button>
              </div>

              {jsonError && (
                <div className="neo-card-danger p-3 flex items-start gap-2 text-xs font-bold" role="alert">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{jsonError}</span>
                </div>
              )}

              <div className="pt-3 border-t-2 border-[#d5d9d0] flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onOpenImportModal?.();
                  }}
                  className="neo-btn neo-btn-cream neo-btn-sm"
                >
                  <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Upload Paper / AI Auto-Fill</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onLoadDemoShoot?.();
                  }}
                  className="neo-btn neo-btn-mint neo-btn-sm"
                >
                  <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Load Demo Shoot</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onRequestNewShoot?.();
                  }}
                  className="neo-btn neo-btn-paper neo-btn-sm"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Start New Shoot</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </dialog>
  );
}

export default WorkspaceDrawer;
