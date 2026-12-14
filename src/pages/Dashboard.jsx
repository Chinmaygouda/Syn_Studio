import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Clapperboard,
  Film,
  PlayCircle,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { CallSheetPreview } from '../components/CallSheetPreview';
import { CastManager } from '../components/CastManager';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Header } from '../components/Header';
import { SceneImportDialog } from '../components/SceneImportDialog';
import { SceneManager } from '../components/SceneManager';
import { ShareDialog } from '../components/ShareDialog';
import { ShootDetailsForm } from '../components/ShootDetailsForm';
import { WorkspaceDrawer } from '../components/WorkspaceDrawer';
import { buildCallSheetSnapshot, isSnapshotOutdated } from '../utils/callSheetGenerator';
import {
  clearAllLocalData,
  createEmptyDraft,
  deleteShootHistoryEntry,
  duplicateShootHistoryEntry,
  generateStableId,
  loadDraft,
  loadPreferences,
  loadShootHistory,
  loadSnapshot,
  saveDraft,
  savePreferences,
  saveSnapshot,
  upsertShootHistoryEntry,
} from '../utils/storage';
import { normalizeSceneNumber, validateForGeneration } from '../utils/validation';

function hasDraftContent(draft, prefs = null) {
  if (!draft || typeof draft !== 'object') return false;
  const shoot = draft.shoot || {};
  const prefName = prefs?.issuerName?.trim() || '';
  const prefRole = prefs?.issuerRole?.trim() || '';

  const hasShootText = Object.entries(shoot).some(([key, val]) => {
    if (typeof val !== 'string') return false;
    const trimmed = val.trim();
    if (!trimmed) return false;
    if (key === 'issuerName' && prefName && trimmed === prefName) return false;
    if (key === 'issuerRole' && prefRole && trimmed === prefRole) return false;
    return true;
  });

  return (
    hasShootText ||
    (Array.isArray(draft.scenes) && draft.scenes.length > 0) ||
    (Array.isArray(draft.cast) && draft.cast.length > 0)
  );
}

function buildDemoDraft() {
  const scene1Id = generateStableId('scene');
  const scene2Id = generateStableId('scene');
  const scene3Id = generateStableId('scene');

  return {
    schemaVersion: 1,
    shoot: {
      productionName: 'Project Alpha',
      shootDate: '2026-12-20',
      generalCallTime: '07:00',
      mainLocation: 'Bangalore Film Studio',
      mainAddress: 'Whitefield, Bengaluru, Karnataka, India',
      contactName: 'Rahul Sharma (1st AD)',
      contactPhone: '+91 98765 43210',
    },
    scenes: [
      {
        id: scene3Id,
        sceneNumber: '03',
        description: 'EXT. ACTION BACKLOT – Standoff & chase sequence',
        scheduledTime: '11:00',
        useMainLocation: false,
        location: 'Outdoor Action Backlot',
        address: 'Sarjapur Road, Bengaluru, Karnataka',
      },
      {
        id: scene1Id,
        sceneNumber: '01',
        description: 'INT. STUDIO LOBBY – Hero arrives with briefing dossier',
        scheduledTime: '08:00',
        useMainLocation: true,
        location: '',
        address: '',
      },
      {
        id: scene2Id,
        sceneNumber: '02',
        description: 'EXT. COURTYARD – Walk and talk with camera dolly',
        scheduledTime: '09:30',
        useMainLocation: true,
        location: '',
        address: '',
      },
    ],
    cast: [
      {
        id: generateStableId('cast'),
        actorName: 'Arjun Verma',
        characterName: 'Inspector Arjun',
        callTime: '10:00',
        sceneIds: [scene3Id],
      },
      {
        id: generateStableId('cast'),
        actorName: 'Rahul Nair',
        characterName: 'Agent Vikram',
        callTime: '07:00',
        sceneIds: [scene1Id, scene2Id],
      },
      {
        id: generateStableId('cast'),
        actorName: 'Priya Menon',
        characterName: 'Dr. Meera Rao',
        callTime: '08:30',
        sceneIds: [scene2Id],
      },
    ],
  };
}

/**
 * Main SetSync Coordinator Workspace: manages draft state, localStorage persistence,
 * validation gate, immutable snapshot generation, editor/preview switching, and dialogs.
 */
export function Dashboard() {
  const [initialHydration] = useState(() => loadDraft());
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [historyEntries, setHistoryEntries] = useState(() => loadShootHistory());
  const [activeHistoryId, setActiveHistoryId] = useState(null);
  const [draft, setDraft] = useState(() => initialHydration.draft);
  const [snapshot, setSnapshot] = useState(() => loadSnapshot());
  const [viewMode, setViewMode] = useState('editor');
  const [editingSceneId, setEditingSceneId] = useState(null);
  const [editingCastId, setEditingCastId] = useState(null);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [recoveryNoticeDismissed, setRecoveryNoticeDismissed] = useState(false);
  const [storageSaveError, setStorageSaveError] = useState('');

  const isFirstRenderRef = useRef(true);
  const skipNextSaveRef = useRef(false);
  const errorBannerRef = useRef(null);

  // Auto-save draft changes cleanly to localStorage
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    const result = saveDraft(draft);
    if (!result.ok) {
      setStorageSaveError(result.error || 'Unable to save draft locally.');
    } else {
      setStorageSaveError((prev) => (prev ? '' : prev));
    }
  }, [draft]);

  const isOutdated = useMemo(
    () => isSnapshotOutdated(draft, snapshot),
    [draft, snapshot]
  );

  const liveValidation = useMemo(() => {
    if (!validationAttempted) {
      return {
        isValid: true,
        shootErrors: {},
        scheduleErrors: {},
        summaryErrors: [],
      };
    }
    return validateForGeneration(draft, {
      editingScene: Boolean(editingSceneId),
      editingCast: Boolean(editingCastId),
    });
  }, [validationAttempted, draft, editingSceneId, editingCastId]);

  useEffect(() => {
    if (validationAttempted && liveValidation.isValid) {
      setValidationAttempted(false);
    }
  }, [validationAttempted, liveValidation.isValid]);

  const draftHasContent = useMemo(() => hasDraftContent(draft, prefs), [draft, prefs]);

  const statusState = useMemo(() => {
    if (snapshot) {
      return isOutdated ? 'pending' : 'generated';
    }
    if (
      initialHydration.storageAvailable &&
      !storageSaveError &&
      draftHasContent
    ) {
      return 'saved';
    }
    return 'draft';
  }, [
    snapshot,
    isOutdated,
    initialHydration.storageAvailable,
    storageSaveError,
    draftHasContent,
  ]);

  const handleChangeShootField = (field, value) => {
    setDraft((prev) => ({
      ...prev,
      shoot: {
        ...prev.shoot,
        [field]: value,
      },
    }));
  };

  // Scene handlers
  const handleAddScene = (sceneInput) => {
    const newScene = {
      id: generateStableId('scene'),
      ...sceneInput,
    };
    setDraft((prev) => ({
      ...prev,
      scenes: [...prev.scenes, newScene],
    }));
  };

  const handleUpdateScene = (sceneId, sceneInput) => {
    setDraft((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) =>
        scene.id === sceneId ? { ...scene, ...sceneInput } : scene
      ),
    }));
    setEditingSceneId(null);
  };

  const handleRequestDeleteScene = (scene) => {
    setConfirmState({ type: 'delete-scene', scene });
  };

  const handleImportScenes = (validItems) => {
    const created = validItems.map((item) => ({
      id: generateStableId('scene'),
      sceneNumber: item.sceneNumber,
      description: item.description,
      scheduledTime: item.scheduledTime,
      useMainLocation: true,
      location: '',
      address: '',
    }));
    setDraft((prev) => ({
      ...prev,
      scenes: [...prev.scenes, ...created],
    }));
  };

  const handleApplyExtractedData = ({ shootPatch = {}, scenes = [], cast = [] }) => {
    setDraft((prev) => {
      const nextShoot = { ...prev.shoot };
      if (shootPatch && typeof shootPatch === 'object') {
        for (const [key, value] of Object.entries(shootPatch)) {
          if (key in nextShoot && typeof value === 'string' && value.trim()) {
            nextShoot[key] = value.trim();
          }
        }
      }

      const existingSceneSet = new Set(
        prev.scenes.map((sc) => normalizeSceneNumber(sc.sceneNumber)).filter(Boolean)
      );
      const createdScenes = [];
      for (const item of Array.isArray(scenes) ? scenes : []) {
        const norm = normalizeSceneNumber(item?.sceneNumber);
        if (!norm || existingSceneSet.has(norm)) continue;
        existingSceneSet.add(norm);
        const useMain =
          item.useMainLocation !== undefined ? Boolean(item.useMainLocation) : true;
        createdScenes.push({
          id: generateStableId('scene'),
          sceneNumber: String(item.sceneNumber).trim(),
          description: String(item.description || '').trim(),
          scheduledTime: String(item.scheduledTime || '').trim(),
          useMainLocation: useMain,
          location: useMain ? '' : String(item.location || '').trim(),
          address: useMain ? '' : String(item.address || '').trim(),
        });
      }

      const allScenes = [...prev.scenes, ...createdScenes];
      const sceneIdByNormNumber = new Map();
      for (const sc of allScenes) {
        const norm = normalizeSceneNumber(sc.sceneNumber);
        if (norm && !sceneIdByNormNumber.has(norm)) {
          sceneIdByNormNumber.set(norm, sc.id);
        }
      }

      const createdCast = [];
      for (const member of Array.isArray(cast) ? cast : []) {
        const actorName = String(member?.actorName || '').trim();
        const characterName = String(member?.characterName || '').trim();
        const callTime = String(member?.callTime || '').trim();
        if (!actorName || !characterName || !callTime) continue;

        const linkedSceneIds = [];
        const seenIds = new Set();
        for (const num of Array.isArray(member.sceneNumbers) ? member.sceneNumbers : []) {
          const id = sceneIdByNormNumber.get(normalizeSceneNumber(num));
          if (id && !seenIds.has(id)) {
            seenIds.add(id);
            linkedSceneIds.push(id);
          }
        }

        createdCast.push({
          id: generateStableId('cast'),
          actorName,
          characterName,
          callTime,
          sceneIds: linkedSceneIds,
        });
      }

      return {
        ...prev,
        shoot: nextShoot,
        scenes: allScenes,
        cast: [...prev.cast, ...createdCast],
      };
    });
  };

  // Cast handlers
  const handleAddCast = (castInput) => {
    const newMember = {
      id: generateStableId('cast'),
      ...castInput,
    };
    setDraft((prev) => ({
      ...prev,
      cast: [...prev.cast, newMember],
    }));
  };

  const handleUpdateCast = (castId, castInput) => {
    setDraft((prev) => ({
      ...prev,
      cast: prev.cast.map((member) =>
        member.id === castId ? { ...member, ...castInput } : member
      ),
    }));
    setEditingCastId(null);
  };

  const handleRequestDeleteCast = (member) => {
    setConfirmState({ type: 'delete-cast', member });
  };

  // Generate Call Sheet
  const handleGenerateCallSheet = () => {
    const check = validateForGeneration(draft, {
      editingScene: Boolean(editingSceneId),
      editingCast: Boolean(editingCastId),
    });

    if (!check.isValid) {
      setValidationAttempted(true);
      setViewMode('editor');
      requestAnimationFrame(() => {
        errorBannerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        errorBannerRef.current?.focus?.({ preventScroll: true });
      });
      return;
    }

    setValidationAttempted(false);
    const nextSnapshot = buildCallSheetSnapshot(draft);
    const saveResult = saveSnapshot(nextSnapshot);
    if (!saveResult.ok) {
      setStorageSaveError(saveResult.error || 'Unable to save call sheet snapshot locally.');
    } else if (storageSaveError) {
      setStorageSaveError('');
    }
    setSnapshot(nextSnapshot);
    const histRes = upsertShootHistoryEntry({
      id: activeHistoryId,
      draft,
      snapshot: nextSnapshot,
    });
    if (Array.isArray(histRes.entries)) {
      setHistoryEntries(histRes.entries);
    }
    if (histRes.ok && histRes.entryId) {
      setActiveHistoryId(histRes.entryId);
    }
    setViewMode('preview');
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const applyDemoDraft = () => {
    clearAllLocalData();
    setDraft(buildDemoDraft());
    setSnapshot(null);
    setActiveHistoryId(null);
    setViewMode('editor');
    setEditingSceneId(null);
    setEditingCastId(null);
    setValidationAttempted(false);
    setStorageSaveError('');
    setRecoveryNoticeDismissed(true);
    setResetSignal((n) => n + 1);
  };

  const handleRequestLoadDemo = () => {
    if (!draftHasContent) {
      applyDemoDraft();
      return;
    }
    setConfirmState({ type: 'load-demo' });
  };

  // Workspace Drawer handlers
  const handleToggleTimeFormat = () => {
    const nextPrefs = {
      ...prefs,
      timeFormat: prefs.timeFormat === '24h' ? '12h' : '24h',
    };
    savePreferences(nextPrefs);
    setPrefs(nextPrefs);
  };

  const handleSavePreferences = (nextPrefs) => {
    savePreferences(nextPrefs);
    setPrefs(nextPrefs);
  };

  const handleSaveCurrentToHistory = () => {
    const res = upsertShootHistoryEntry({
      id: activeHistoryId,
      draft,
      snapshot,
    });
    if (Array.isArray(res.entries)) {
      setHistoryEntries(res.entries);
    }
    if (res.ok && res.entryId) {
      setActiveHistoryId(res.entryId);
    }
  };

  const loadHistoryEntryIntoWorkspace = (entry, targetMode = 'editor') => {
    if (!entry?.draft) return;
    clearAllLocalData();
    if (entry.snapshot) {
      saveSnapshot(entry.snapshot);
    }
    setDraft(entry.draft);
    setSnapshot(entry.snapshot || null);
    setActiveHistoryId(entry.id);
    setViewMode(targetMode === 'preview' && entry.snapshot ? 'preview' : 'editor');
    setEditingSceneId(null);
    setEditingCastId(null);
    setValidationAttempted(false);
    setStorageSaveError('');
    setRecoveryNoticeDismissed(true);
    setResetSignal((n) => n + 1);
  };

  const handleDuplicateHistoryEntry = (entryId) => {
    const res = duplicateShootHistoryEntry(entryId);
    if (Array.isArray(res.entries)) {
      setHistoryEntries(res.entries);
    }
  };

  const handleDeleteHistoryEntry = (entryId) => {
    const res = deleteShootHistoryEntry(entryId);
    if (Array.isArray(res.entries)) {
      setHistoryEntries(res.entries);
    }
    if (activeHistoryId === entryId) {
      setActiveHistoryId(null);
    }
  };

  const handleImportBackupJson = (importedDraft) => {
    clearAllLocalData();
    setDraft(importedDraft);
    setSnapshot(null);
    setActiveHistoryId(null);
    setViewMode('editor');
    setEditingSceneId(null);
    setEditingCastId(null);
    setValidationAttempted(false);
    setStorageSaveError('');
    setRecoveryNoticeDismissed(true);
    setResetSignal((n) => n + 1);
  };

  // Confirm Dialog actions
  const handleConfirmAction = () => {
    if (!confirmState) return;

    if (confirmState.type === 'load-demo') {
      applyDemoDraft();
    } else if (confirmState.type === 'new-shoot') {
      clearAllLocalData();
      skipNextSaveRef.current = true;
      const freshDraft = createEmptyDraft();
      if (prefs.issuerName?.trim()) {
        freshDraft.shoot.issuerName = prefs.issuerName.trim();
      }
      if (prefs.issuerRole?.trim()) {
        freshDraft.shoot.issuerRole = prefs.issuerRole.trim();
      }
      setDraft(freshDraft);
      setSnapshot(null);
      setActiveHistoryId(null);
      setViewMode('editor');
      setEditingSceneId(null);
      setEditingCastId(null);
      setValidationAttempted(false);
      setStorageSaveError('');
      setRecoveryNoticeDismissed(true);
      setResetSignal((n) => n + 1);
    } else if (confirmState.type === 'delete-scene') {
      const targetId = confirmState.scene.id;
      setDraft((prev) => ({
        ...prev,
        scenes: prev.scenes.filter((scene) => scene.id !== targetId),
        // Safely prune deleted scene ID from every cast member
        cast: prev.cast.map((member) => ({
          ...member,
          sceneIds: Array.isArray(member.sceneIds)
            ? member.sceneIds.filter((sid) => sid !== targetId)
            : [],
        })),
      }));
      if (editingSceneId === targetId) {
        setEditingSceneId(null);
      }
    } else if (confirmState.type === 'delete-cast') {
      const targetId = confirmState.member.id;
      setDraft((prev) => ({
        ...prev,
        cast: prev.cast.filter((member) => member.id !== targetId),
      }));
      if (editingCastId === targetId) {
        setEditingCastId(null);
      }
    }

    setConfirmState(null);
  };

  const confirmDialogConfig = useMemo(() => {
    if (!confirmState) return null;

    if (confirmState.type === 'load-demo') {
      return {
        title: 'Replace Current Shoot with Demo Data?',
        message:
          'Loading the Project Alpha demo shoot will replace your current shoot details, scenes, cast members, and clear any active generated snapshot in this browser.',
        confirmLabel: 'Load Demo Shoot',
        cancelLabel: 'Keep Current Shoot',
        tone: 'gold',
      };
    }

    if (confirmState.type === 'new-shoot') {
      return {
        title: 'Start a New Shoot?',
        message:
          'This will clear all current production details, scheduled scenes, cast members, and the generated call sheet snapshot from this browser. Previously copied share links remain intact.',
        confirmLabel: 'Clear & Start New Shoot',
        cancelLabel: 'Keep Working',
        tone: 'danger',
      };
    }

    if (confirmState.type === 'delete-scene') {
      const targetId = confirmState.scene.id;
      const assignedCount = draft.cast.filter(
        (m) => Array.isArray(m.sceneIds) && m.sceneIds.includes(targetId)
      ).length;
      const castNote =
        assignedCount > 0
          ? ` It will also be removed from ${assignedCount} cast ${
              assignedCount === 1 ? 'member’s' : 'members’'
            } assigned scenes.`
          : '';
      return {
        title: `Delete Scene ${confirmState.scene.sceneNumber}?`,
        message: `Are you sure you want to remove Scene ${confirmState.scene.sceneNumber} from the schedule?${castNote}`,
        confirmLabel: 'Delete Scene',
        cancelLabel: 'Cancel',
        tone: 'danger',
      };
    }

    if (confirmState.type === 'delete-cast') {
      return {
        title: `Remove ${confirmState.member.actorName}?`,
        message: `Remove ${confirmState.member.actorName} (${confirmState.member.characterName}) from Cast & Talent?`,
        confirmLabel: 'Remove Cast Member',
        cancelLabel: 'Cancel',
        tone: 'danger',
      };
    }

    return null;
  }, [confirmState, draft.cast]);

  const jumpToSection = (sectionId) => {
    const el = document.getElementById(sectionId);
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const showPreview = viewMode === 'preview' && Boolean(snapshot);

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        statusState={statusState}
        hasSnapshot={Boolean(snapshot)}
        isOutdated={isOutdated}
        viewMode={showPreview ? 'preview' : 'editor'}
        historyCount={historyEntries.length}
        timeFormat={prefs.timeFormat}
        onChangeView={(mode) => {
          if (mode === 'preview' && !snapshot) return;
          setViewMode(mode);
        }}
        onOpenWorkspace={() => setWorkspaceOpen(true)}
        onToggleTimeFormat={handleToggleTimeFormat}
        onRequestNewShoot={() => setConfirmState({ type: 'new-shoot' })}
        onGenerateCallSheet={handleGenerateCallSheet}
      />

      <main id="main-content" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Storage / Recovery Alerts */}
        {!initialHydration.storageAvailable && (
          <div className="no-print neo-card-callout p-4 flex items-start gap-3" role="status">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm">
              <strong>Browser local storage is unavailable:</strong> Your shoot details work
              normally in this tab, but cannot auto-save across browser reloads.
            </p>
          </div>
        )}

        {initialHydration.storageAvailable &&
          initialHydration.recoveredFromError &&
          !recoveryNoticeDismissed && (
            <div
              className="no-print neo-card-callout p-4 flex items-start justify-between gap-3"
              role="status"
            >
              <div className="flex items-start gap-3 text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <strong>Recovered from damaged local draft:</strong> Previous saved browser data
                  was unreadable, so SetSync started cleanly with an empty shoot.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecoveryNoticeDismissed(true)}
                className="neo-btn neo-btn-paper neo-btn-sm px-2.5 shrink-0"
                aria-label="Dismiss recovery notice"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

        {storageSaveError && initialHydration.storageAvailable && (
          <div className="no-print neo-card-danger p-4 flex items-start gap-3" role="alert">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm font-medium">
              <strong>Local save warning:</strong> {storageSaveError}
            </p>
          </div>
        )}

        {showPreview ? (
          <CallSheetPreview
            snapshot={snapshot}
            isOutdated={isOutdated}
            isPublic={false}
            timeFormat={prefs.timeFormat}
            onToggleTimeFormat={handleToggleTimeFormat}
            onBackToEditor={() => setViewMode('editor')}
            onRegenerate={handleGenerateCallSheet}
            onOpenShare={() => setShareOpen(true)}
            onPrint={() => window.print()}
          />
        ) : (
          <>
            {/* Compact VTUMATE Hero Strip (Editor View Only) */}
            <section
              aria-labelledby="hero-heading"
              className="neo-primary-hero bg-[#fffdf5] p-5 sm:p-7 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="neo-badge neo-badge-cream">
                  Film &amp; Video Production Call Sheet Generator
                </span>
                {snapshot && (
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className="neo-btn neo-btn-mint neo-btn-sm"
                  >
                    View Generated Call Sheet
                  </button>
                )}
              </div>

              <div className="max-w-3xl space-y-2.5">
                <h1
                  id="hero-heading"
                  className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#202720]"
                >
                  One shoot brief. One clean call sheet.
                </h1>
                <p className="text-base text-[#4c574f] leading-relaxed">
                  Enter shooting information once, automatically generate a professional call sheet,
                  and share it with the entire production team through one link.
                </p>
              </div>

              <div className="space-y-3 pt-1">
                {/* Primary Quick-Start Helpers */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="neo-btn neo-btn-gold px-3 sm:px-4 text-sm sm:text-[0.9375rem]"
                  >
                    <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Upload Paper / AI Auto-Fill</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRequestLoadDemo}
                    className="neo-btn neo-btn-mint px-3 sm:px-4 text-sm sm:text-[0.9375rem]"
                  >
                    <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Load Demo Shoot</span>
                  </button>
                </div>

                {/* Section Quick-Jump Strip */}
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-3 border-t-2 border-[#d5d9d0]">
                  <span className="text-xs font-bold text-[#59645d] mr-0.5 sm:mr-1">
                    Jump to:
                  </span>

                  <button
                    type="button"
                    onClick={() => jumpToSection('section-shoot-details')}
                    className="neo-btn neo-btn-paper neo-btn-sm px-2.5 sm:px-3 text-xs sm:text-sm"
                  >
                    <Clapperboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="sm:hidden">Details</span>{' '}
                      <span className="hidden sm:inline">Production Details</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToSection('section-scene-schedule')}
                    className="neo-btn neo-btn-paper neo-btn-sm px-2.5 sm:px-3 text-xs sm:text-sm"
                  >
                    <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="sm:hidden">Scenes ({draft.scenes.length})</span>{' '}
                      <span className="hidden sm:inline">
                        Scene Schedule ({draft.scenes.length})
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToSection('section-cast-talent')}
                    className="neo-btn neo-btn-paper neo-btn-sm px-2.5 sm:px-3 text-xs sm:text-sm"
                  >
                    <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="sm:hidden">Cast ({draft.cast.length})</span>{' '}
                      <span className="hidden sm:inline">
                        Cast &amp; Talent ({draft.cast.length})
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            </section>

            {/* Validation Summary Banner */}
            {validationAttempted && !liveValidation.isValid && (
              <div
                ref={errorBannerRef}
                tabIndex={-1}
                role="alert"
                className="neo-card-danger p-4 sm:p-5 space-y-2"
              >
                <div className="flex items-center gap-2 font-display font-bold text-base">
                  <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Fix the following before generating your call sheet:</span>
                </div>
                <ul className="list-disc pl-6 text-sm space-y-1 font-medium">
                  {liveValidation.summaryErrors.map((errMsg) => (
                    <li key={errMsg}>{errMsg}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Editor Sections */}
            <ShootDetailsForm
              shoot={draft.shoot}
              timeFormat={prefs.timeFormat}
              forceShowErrors={validationAttempted}
              resetSignal={resetSignal}
              onChangeField={handleChangeShootField}
            />

            <SceneManager
              scenes={draft.scenes}
              mainLocation={draft.shoot.mainLocation}
              mainAddress={draft.shoot.mainAddress}
              editingSceneId={editingSceneId}
              scheduleErrors={liveValidation.scheduleErrors}
              timeFormat={prefs.timeFormat}
              resetSignal={resetSignal}
              onAddScene={handleAddScene}
              onUpdateScene={handleUpdateScene}
              onStartEditScene={(id) => setEditingSceneId(id)}
              onCancelEditScene={() => setEditingSceneId(null)}
              onDeleteScene={handleRequestDeleteScene}
              onOpenImport={() => setImportOpen(true)}
            />

            <CastManager
              cast={draft.cast}
              scenes={draft.scenes}
              editingCastId={editingCastId}
              scheduleErrors={liveValidation.scheduleErrors}
              timeFormat={prefs.timeFormat}
              resetSignal={resetSignal}
              onAddCast={handleAddCast}
              onUpdateCast={handleUpdateCast}
              onStartEditCast={(id) => setEditingCastId(id)}
              onCancelEditCast={() => setEditingCastId(null)}
              onDeleteCast={handleRequestDeleteCast}
            />

            {/* Bottom Generate CTA bar */}
            <div className="neo-card-cream p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-display font-bold text-base text-[#202720]">
                  Ready to produce today&apos;s call sheet?
                </p>
                <p className="text-sm text-[#4c574f]">
                  {draft.scenes.length} {draft.scenes.length === 1 ? 'scene' : 'scenes'} ·{' '}
                  {draft.cast.length} {draft.cast.length === 1 ? 'cast member' : 'cast members'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateCallSheet}
                className="neo-btn neo-btn-gold border-[3px] neo-shadow-md"
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Generate Call Sheet</span>
              </button>
            </div>
          </>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(confirmDialogConfig)}
        title={confirmDialogConfig?.title || ''}
        message={confirmDialogConfig?.message || ''}
        confirmLabel={confirmDialogConfig?.confirmLabel || 'Confirm'}
        cancelLabel={confirmDialogConfig?.cancelLabel || 'Cancel'}
        tone={confirmDialogConfig?.tone || 'danger'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState(null)}
      />

      <SceneImportDialog
        open={importOpen}
        existingScenes={draft.scenes}
        onApplyExtractedData={handleApplyExtractedData}
        onImportScenes={handleImportScenes}
        onClose={() => setImportOpen(false)}
      />

      <WorkspaceDrawer
        open={workspaceOpen}
        onClose={() => setWorkspaceOpen(false)}
        historyEntries={historyEntries}
        activeHistoryId={activeHistoryId}
        hasDraftContent={draftHasContent}
        draft={draft}
        preferences={prefs}
        onSaveCurrentToHistory={handleSaveCurrentToHistory}
        onOpenHistoryEntry={(entry) => loadHistoryEntryIntoWorkspace(entry, 'editor')}
        onPreviewHistoryEntry={(entry) => loadHistoryEntryIntoWorkspace(entry, 'preview')}
        onDuplicateHistoryEntry={handleDuplicateHistoryEntry}
        onDeleteHistoryEntry={handleDeleteHistoryEntry}
        onSavePreferences={handleSavePreferences}
        onImportBackupJson={handleImportBackupJson}
        onOpenImportModal={() => setImportOpen(true)}
        onLoadDemoShoot={handleRequestLoadDemo}
        onRequestNewShoot={() => setConfirmState({ type: 'new-shoot' })}
      />

      <ShareDialog
        open={shareOpen}
        snapshot={snapshot}
        isOutdated={isOutdated}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}

export default Dashboard;
