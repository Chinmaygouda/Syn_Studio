import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Pencil, Plus, Users, X } from 'lucide-react';
import { formatTime12h, sortScenesChronologically } from '../utils/timeUtils';
import { validateCastInput } from '../utils/validation';

function createEmptyCastForm() {
  return {
    actorName: '',
    characterName: '',
    callTime: '',
    sceneIds: [],
  };
}

/**
 * Add/Edit Cast Member form with individual reporting time preview and optional multi-select
 * scene checkboxes populated from existing scheduled scenes.
 */
export function CastForm({
  scenes = [],
  editingCast = null,
  resetSignal = 0,
  onSubmitCast,
  onCancelEdit,
}) {
  const [formState, setFormState] = useState(createEmptyCastForm);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const sortedScenes = useMemo(() => sortScenesChronologically(scenes), [scenes]);

  const validSceneIdSet = useMemo(
    () => new Set(sortedScenes.map((scene) => scene.id)),
    [sortedScenes]
  );

  useEffect(() => {
    if (editingCast) {
      const existingIds = Array.isArray(editingCast.sceneIds)
        ? editingCast.sceneIds.filter((id) => validSceneIdSet.has(id))
        : [];
      setFormState({
        actorName: editingCast.actorName ?? '',
        characterName: editingCast.characterName ?? '',
        callTime: editingCast.callTime ?? '',
        sceneIds: existingIds,
      });
    } else {
      setFormState(createEmptyCastForm());
    }
    setTouched({});
    setSubmitAttempted(false);
  }, [editingCast, resetSignal]);

  // Keep formState.sceneIds pruned if scenes are deleted while form is open
  useEffect(() => {
    setFormState((prev) => {
      const filtered = prev.sceneIds.filter((id) => validSceneIdSet.has(id));
      if (filtered.length === prev.sceneIds.length) return prev;
      return { ...prev, sceneIds: filtered };
    });
  }, [validSceneIdSet]);

  const { isValid, errors } = validateCastInput(formState);

  const showError = (field) =>
    touched[field] || submitAttempted ? errors[field] || '' : '';

  const handleChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleBlur = (field) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const handleToggleScene = (sceneId) => {
    setFormState((prev) => {
      const exists = prev.sceneIds.includes(sceneId);
      return {
        ...prev,
        sceneIds: exists
          ? prev.sceneIds.filter((id) => id !== sceneId)
          : [...prev.sceneIds, sceneId],
      };
    });
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitAttempted(true);
    if (!isValid) return;

    const cleanSceneIds = formState.sceneIds.filter((id) => validSceneIdSet.has(id));
    const payload = {
      actorName: formState.actorName.trim(),
      characterName: formState.characterName.trim(),
      callTime: formState.callTime.trim(),
      sceneIds: cleanSceneIds,
    };

    onSubmitCast?.(payload);

    if (!editingCast) {
      setFormState(createEmptyCastForm());
      setTouched({});
      setSubmitAttempted(false);
    }
  };

  const actorNameError = showError('actorName');
  const characterNameError = showError('characterName');
  const callTimeError = showError('callTime');
  const formattedCallTime = formatTime12h(formState.callTime);
  const isEditing = Boolean(editingCast);

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={`p-4 sm:p-5 border-2 border-[#202720] space-y-4 ${
        isEditing ? 'bg-[#fff1bf]' : 'bg-[#f6f3e9]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isEditing ? (
            <Pencil className="w-4 h-4 text-[#202720]" aria-hidden="true" />
          ) : (
            <Plus className="w-4 h-4 text-[#202720]" aria-hidden="true" />
          )}
          <h3 className="font-display text-base sm:text-lg font-bold text-[#202720]">
            {isEditing ? `Editing Cast: ${editingCast.actorName}` : 'Add Cast Member'}
          </h3>
        </div>
        {isEditing && (
          <span className="neo-badge neo-badge-gold">Save or cancel before generating</span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Actor Name */}
        <div>
          <label htmlFor="cast-actor-name" className="neo-label">
            Actor Name <span aria-hidden="true">*</span>
          </label>
          <input
            id="cast-actor-name"
            type="text"
            required
            value={formState.actorName}
            onChange={(e) => handleChange('actorName', e.target.value)}
            onBlur={() => handleBlur('actorName')}
            placeholder="e.g. Jordan Rivera"
            aria-invalid={Boolean(actorNameError)}
            aria-describedby={actorNameError ? 'cast-actor-name-error' : undefined}
            className={`neo-input ${actorNameError ? 'neo-input-error' : ''}`}
          />
          {actorNameError && (
            <p id="cast-actor-name-error" className="neo-error-text" role="alert">
              {actorNameError}
            </p>
          )}
        </div>

        {/* Character Name */}
        <div>
          <label htmlFor="cast-character-name" className="neo-label">
            Character Name <span aria-hidden="true">*</span>
          </label>
          <input
            id="cast-character-name"
            type="text"
            required
            value={formState.characterName}
            onChange={(e) => handleChange('characterName', e.target.value)}
            onBlur={() => handleBlur('characterName')}
            placeholder="e.g. Detective Vance"
            aria-invalid={Boolean(characterNameError)}
            aria-describedby={
              characterNameError ? 'cast-character-name-error' : undefined
            }
            className={`neo-input ${characterNameError ? 'neo-input-error' : ''}`}
          />
          {characterNameError && (
            <p id="cast-character-name-error" className="neo-error-text" role="alert">
              {characterNameError}
            </p>
          )}
        </div>

        {/* Individual Call Time */}
        <div>
          <label htmlFor="cast-call-time" className="neo-label">
            Individual Call / Reporting Time <span aria-hidden="true">*</span>
          </label>
          <input
            id="cast-call-time"
            type="time"
            required
            value={formState.callTime}
            onChange={(e) => handleChange('callTime', e.target.value)}
            onBlur={() => handleBlur('callTime')}
            aria-invalid={Boolean(callTimeError)}
            aria-describedby={
              callTimeError ? 'cast-call-time-error' : 'cast-call-time-hint'
            }
            className={`neo-input ${callTimeError ? 'neo-input-error' : ''}`}
          />
          <div id="cast-call-time-hint" className="mt-1.5">
            {formattedCallTime ? (
              <span className="neo-badge neo-badge-cream">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {formattedCallTime}
              </span>
            ) : (
              <span className="text-xs text-[#59645d]">
                May differ from general production call time.
              </span>
            )}
          </div>
          {callTimeError && (
            <p id="cast-call-time-error" className="neo-error-text" role="alert">
              {callTimeError}
            </p>
          )}
        </div>
      </div>

      {/* Assigned Scenes */}
      <fieldset className="p-3.5 bg-[#fffdf5] border-2 border-[#202720] space-y-2.5">
        <legend className="px-1.5 font-display font-bold text-sm text-[#202720]">
          Assigned Scenes <span className="font-sans font-medium text-[#59645d]">(Optional)</span>
        </legend>

        {sortedScenes.length === 0 ? (
          <div className="flex items-start gap-2 text-sm text-[#59645d] py-1">
            <Users className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              No scenes added to the schedule yet. You can add this cast member now and assign
              scenes later.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {sortedScenes.map((scene) => {
              const checked = formState.sceneIds.includes(scene.id);
              const checkboxId = `cast-scene-${scene.id}`;
              return (
                <label
                  key={scene.id}
                  htmlFor={checkboxId}
                  className={`flex items-start gap-2.5 p-2.5 min-h-[44px] border-2 border-[#202720] cursor-pointer select-none transition-colors ${
                    checked ? 'bg-[#c6eadb]' : 'bg-[#fffdf5] hover:bg-[#f6f3e9]'
                  }`}
                >
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleScene(scene.id)}
                    className="mt-0.5 w-4 h-4 accent-[#202720] cursor-pointer shrink-0"
                  />
                  <span className="min-w-0 text-xs sm:text-sm">
                    <span className="font-bold text-[#202720] block">
                      Scene {scene.sceneNumber} · {formatTime12h(scene.scheduledTime)}
                    </span>
                    <span className="text-[#4c574f] line-clamp-1 break-words">
                      {scene.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        {isEditing && (
          <button
            type="button"
            onClick={() => onCancelEdit?.()}
            className="neo-btn neo-btn-paper"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Cancel Editing</span>
          </button>
        )}
        <button
          type="submit"
          className={`neo-btn ${isEditing ? 'neo-btn-gold' : 'neo-btn-mint'}`}
        >
          {isEditing ? (
            <>
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Save Changes</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Cast Member</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

export default CastForm;

