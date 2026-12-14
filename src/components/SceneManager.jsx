import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Film,
  FileText,
  MapPin,
  Pencil,
  Trash2,
} from 'lucide-react';
import { formatTime12h, sortScenesChronologically } from '../utils/timeUtils';
import { SceneForm } from './SceneForm';
import { SceneImportDialog } from './SceneImportDialog';

/**
 * Scene Schedule manager: renders inline Add/Edit SceneForm, batch plain-text import dialog,
 * and chronologically sorted scene table (desktop) + stacked cards (mobile).
 */
export function SceneManager({
  scenes,
  mainLocation = '',
  mainAddress = '',
  editingSceneId = null,
  scheduleErrors = {},
  resetSignal = 0,
  onAddScene,
  onUpdateScene,
  onStartEditScene,
  onCancelEditScene,
  onDeleteScene,
  onImportScenes,
}) {
  const [importOpen, setImportOpen] = useState(false);
  const formAnchorRef = useRef(null);

  const sortedScenes = useMemo(() => sortScenesChronologically(scenes), [scenes]);

  const editingScene = useMemo(
    () => scenes.find((scene) => scene.id === editingSceneId) || null,
    [scenes, editingSceneId]
  );

  const handleSubmitScene = (payload) => {
    if (editingScene) {
      onUpdateScene?.(editingScene.id, payload);
    } else {
      onAddScene?.(payload);
    }
  };

  const handleEditClick = (sceneId) => {
    onStartEditScene?.(sceneId);
    formAnchorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  const sceneErrorMessages = [
    scheduleErrors.editingScene,
    scheduleErrors.scenes,
    scheduleErrors.duplicateScenes,
    scheduleErrors.invalidScenes,
    scheduleErrors.offSiteLocations,
  ].filter(Boolean);

  const resolveLocationDisplay = (scene) => {
    if (scene.useMainLocation) {
      return {
        label: 'Main Location',
        location: mainLocation.trim() || 'Main location not set yet',
        address: mainAddress.trim() || 'Enter complete main address above',
        isMain: true,
      };
    }
    return {
      label: 'Separate Location',
      location: scene.location?.trim() || 'Missing location',
      address: scene.address?.trim() || 'Missing address',
      isMain: false,
    };
  };

  return (
    <section
      id="section-scene-schedule"
      aria-labelledby="scene-schedule-heading"
      className="neo-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b-2 border-[#202720]">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="neo-badge neo-badge-cream">Section 2 · Required (1+ scene)</span>
            <span className="neo-badge">
              {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}
            </span>
          </div>
          <h2
            id="scene-schedule-heading"
            className="font-display text-xl sm:text-2xl font-bold text-[#202720]"
          >
            Scene Schedule
          </h2>
          <p className="text-sm text-[#4c574f] mt-1">
            Add scenes in any order—the schedule sorts automatically by shooting time.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setImportOpen(true)}
          className="neo-btn neo-btn-cream neo-btn-sm"
        >
          <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Import from Text</span>
        </button>
      </div>

      {sceneErrorMessages.length > 0 && (
        <div className="neo-card-danger p-4 space-y-1" role="alert">
          {sceneErrorMessages.map((msg) => (
            <p key={msg} className="text-sm font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{msg}</span>
            </p>
          ))}
        </div>
      )}

      <div ref={formAnchorRef}>
        <SceneForm
          existingScenes={scenes}
          editingScene={editingScene}
          mainLocation={mainLocation}
          mainAddress={mainAddress}
          resetSignal={resetSignal}
          onSubmitScene={handleSubmitScene}
          onCancelEdit={onCancelEditScene}
        />
      </div>

      {sortedScenes.length === 0 ? (
        <div className="p-6 bg-[#f6f3e9] border-2 border-dashed border-[#202720] text-center space-y-2">
          <Film className="w-7 h-7 mx-auto text-[#59645d]" aria-hidden="true" />
          <p className="font-display font-bold text-base text-[#202720]">
            No scenes added yet
          </p>
          <p className="text-sm text-[#4c574f] max-w-md mx-auto">
            Add your first scene above, or click <strong>Import from Text</strong> to paste
            multiple scene lines at once.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block border-2 border-[#202720] overflow-x-auto bg-[#fffdf5]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#efe9d6] border-b-2 border-[#202720] text-sm">
                  <th className="py-2.5 px-3.5 font-display font-bold">Scene #</th>
                  <th className="py-2.5 px-3.5 font-display font-bold">Shooting Time</th>
                  <th className="py-2.5 px-3.5 font-display font-bold">Description</th>
                  <th className="py-2.5 px-3.5 font-display font-bold">Location &amp; Address</th>
                  <th className="py-2.5 px-3.5 font-display font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedScenes.map((scene) => {
                  const loc = resolveLocationDisplay(scene);
                  const isBeingEdited = scene.id === editingSceneId;
                  return (
                    <tr
                      key={scene.id}
                      className={`border-b border-[#d5d9d0] last:border-b-0 ${
                        isBeingEdited ? 'bg-[#fff1bf]' : 'bg-[#fffdf5]'
                      }`}
                    >
                      <td className="py-3 px-3.5 align-top whitespace-nowrap">
                        <span className="neo-badge neo-badge-gold">{scene.sceneNumber}</span>
                      </td>
                      <td className="py-3 px-3.5 align-top whitespace-nowrap font-bold text-sm">
                        {formatTime12h(scene.scheduledTime) || scene.scheduledTime}
                      </td>
                      <td className="py-3 px-3.5 align-top text-sm text-[#202720] max-w-xs whitespace-pre-line break-words">
                        {scene.description}
                      </td>
                      <td className="py-3 px-3.5 align-top text-sm max-w-xs">
                        <div className="space-y-1">
                          <span
                            className={`neo-badge text-xs ${
                              loc.isMain ? '' : 'neo-badge-lavender'
                            }`}
                          >
                            {loc.label}
                          </span>
                          <p className="font-bold text-[#202720] break-words">
                            {loc.location}
                          </p>
                          <p className="text-xs text-[#4c574f] whitespace-pre-line break-words">
                            {loc.address}
                          </p>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditClick(scene.id)}
                            className="neo-btn neo-btn-paper neo-btn-sm"
                            aria-label={`Edit Scene ${scene.sceneNumber}`}
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteScene?.(scene)}
                            className="neo-btn neo-btn-danger neo-btn-sm"
                            aria-label={`Delete Scene ${scene.sceneNumber}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            {sortedScenes.map((scene) => {
              const loc = resolveLocationDisplay(scene);
              const isBeingEdited = scene.id === editingSceneId;
              return (
                <article
                  key={scene.id}
                  className={`p-4 border-2 border-[#202720] neo-shadow-sm space-y-2.5 ${
                    isBeingEdited ? 'bg-[#fff1bf]' : 'bg-[#fffdf5]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="neo-badge neo-badge-gold">
                      Scene {scene.sceneNumber}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-[#202720]">
                      <Clock className="w-4 h-4" aria-hidden="true" />
                      {formatTime12h(scene.scheduledTime) || scene.scheduledTime}
                    </span>
                  </div>

                  <p className="text-sm text-[#202720] whitespace-pre-line break-words">
                    {scene.description}
                  </p>

                  <div className="p-2.5 bg-[#f6f3e9] border border-[#bbc2bb] text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-[#202720]">
                      <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{loc.label}:</span>
                      <span>{loc.location}</span>
                    </div>
                    <p className="text-[#4c574f] whitespace-pre-line break-words">
                      {loc.address}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleEditClick(scene.id)}
                      className="neo-btn neo-btn-paper neo-btn-sm"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteScene?.(scene)}
                      className="neo-btn neo-btn-danger neo-btn-sm"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <SceneImportDialog
        open={importOpen}
        existingScenes={scenes}
        onImportScenes={(validItems) => onImportScenes?.(validItems)}
        onClose={() => setImportOpen(false)}
      />
    </section>
  );
}

export default SceneManager;
