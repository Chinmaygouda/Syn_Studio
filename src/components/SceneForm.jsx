import { useEffect, useState } from 'react';
import { Check, Clock, MapPin, Pencil, Plus, X } from 'lucide-react';
import { formatTime12h } from '../utils/timeUtils';
import { validateSceneInput } from '../utils/validation';

function createEmptySceneForm() {
  return {
    sceneNumber: '',
    description: '',
    scheduledTime: '',
    useMainLocation: true,
    location: '',
    address: '',
  };
}

/**
 * Add/Edit Scene form with main-vs-separate location toggling, duplicate scene number
 * validation, and live 12h shooting time preview.
 */
export function SceneForm({
  existingScenes,
  editingScene = null,
  mainLocation = '',
  mainAddress = '',
  resetSignal = 0,
  onSubmitScene,
  onCancelEdit,
}) {
  const [formState, setFormState] = useState(createEmptySceneForm);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  useEffect(() => {
    if (editingScene) {
      setFormState({
        sceneNumber: editingScene.sceneNumber ?? '',
        description: editingScene.description ?? '',
        scheduledTime: editingScene.scheduledTime ?? '',
        useMainLocation: Boolean(editingScene.useMainLocation),
        location: editingScene.location ?? '',
        address: editingScene.address ?? '',
      });
    } else {
      setFormState(createEmptySceneForm());
    }
    setTouched({});
    setSubmitAttempted(false);
  }, [editingScene, resetSignal]);

  const { isValid, errors } = validateSceneInput(
    formState,
    existingScenes,
    editingScene?.id ?? null
  );

  const showError = (field) =>
    touched[field] || submitAttempted ? errors[field] || '' : '';

  const handleChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleBlur = (field) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitAttempted(true);
    if (!isValid) return;

    const payload = {
      sceneNumber: formState.sceneNumber.trim(),
      description: formState.description.trim(),
      scheduledTime: formState.scheduledTime.trim(),
      useMainLocation: Boolean(formState.useMainLocation),
      location: formState.useMainLocation ? '' : formState.location.trim(),
      address: formState.useMainLocation ? '' : formState.address.trim(),
    };

    onSubmitScene?.(payload);

    if (!editingScene) {
      setFormState(createEmptySceneForm());
      setTouched({});
      setSubmitAttempted(false);
    }
  };

  const sceneNumberError = showError('sceneNumber');
  const scheduledTimeError = showError('scheduledTime');
  const descriptionError = showError('description');
  const locationError = showError('location');
  const addressError = showError('address');
  const formattedTime = formatTime12h(formState.scheduledTime);

  const isEditing = Boolean(editingScene);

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
            {isEditing ? `Editing Scene ${editingScene.sceneNumber}` : 'Add a Scene'}
          </h3>
        </div>
        {isEditing && (
          <span className="neo-badge neo-badge-gold">Save or cancel before generating</span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Scene Number */}
        <div>
          <label htmlFor="scene-number-input" className="neo-label">
            Scene # <span aria-hidden="true">*</span>
          </label>
          <input
            id="scene-number-input"
            type="text"
            required
            value={formState.sceneNumber}
            onChange={(e) => handleChange('sceneNumber', e.target.value)}
            onBlur={() => handleBlur('sceneNumber')}
            placeholder="e.g. 01, 2A, INT-4"
            aria-invalid={Boolean(sceneNumberError)}
            aria-describedby={sceneNumberError ? 'scene-number-error' : undefined}
            className={`neo-input ${sceneNumberError ? 'neo-input-error' : ''}`}
          />
          {sceneNumberError && (
            <p id="scene-number-error" className="neo-error-text" role="alert">
              {sceneNumberError}
            </p>
          )}
        </div>

        {/* Scheduled Time */}
        <div>
          <label htmlFor="scene-time-input" className="neo-label">
            Scheduled Shooting Time <span aria-hidden="true">*</span>
          </label>
          <input
            id="scene-time-input"
            type="time"
            required
            value={formState.scheduledTime}
            onChange={(e) => handleChange('scheduledTime', e.target.value)}
            onBlur={() => handleBlur('scheduledTime')}
            aria-invalid={Boolean(scheduledTimeError)}
            aria-describedby={
              scheduledTimeError ? 'scene-time-error' : 'scene-time-hint'
            }
            className={`neo-input ${scheduledTimeError ? 'neo-input-error' : ''}`}
          />
          <div id="scene-time-hint" className="mt-1.5">
            {formattedTime ? (
              <span className="neo-badge neo-badge-cream">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {formattedTime}
              </span>
            ) : (
              <span className="text-xs text-[#59645d]">
                Scenes sort automatically by shooting time.
              </span>
            )}
          </div>
          {scheduledTimeError && (
            <p id="scene-time-error" className="neo-error-text" role="alert">
              {scheduledTimeError}
            </p>
          )}
        </div>

        {/* Description */}
        <div className="md:col-span-2">
          <label htmlFor="scene-description-input" className="neo-label">
            Scene Description <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="scene-description-input"
            rows={2}
            required
            value={formState.description}
            onChange={(e) => handleChange('description', e.target.value)}
            onBlur={() => handleBlur('description')}
            placeholder="e.g. INT. WAREHOUSE - NIGHT — Detective inspects security footage"
            aria-invalid={Boolean(descriptionError)}
            aria-describedby={descriptionError ? 'scene-description-error' : undefined}
            className={`neo-textarea min-h-[48px] ${
              descriptionError ? 'neo-input-error' : ''
            }`}
          />
          {descriptionError && (
            <p id="scene-description-error" className="neo-error-text" role="alert">
              {descriptionError}
            </p>
          )}
        </div>
      </div>

      {/* Location toggle */}
      <div className="p-3.5 bg-[#fffdf5] border-2 border-[#202720] space-y-3">
        <label
          htmlFor="scene-use-main-location"
          className="flex items-start gap-3 cursor-pointer select-none min-h-[44px] py-1"
        >
          <input
            id="scene-use-main-location"
            type="checkbox"
            checked={formState.useMainLocation}
            onChange={(e) => handleChange('useMainLocation', e.target.checked)}
            className="mt-0.5 w-5 h-5 accent-[#202720] cursor-pointer shrink-0"
          />
          <span>
            <span className="font-bold text-[#202720] block">
              Use Main Shooting Location
            </span>
            <span className="text-xs sm:text-sm text-[#4c574f]">
              Keep checked to inherit the primary location &amp; address above. Uncheck if this
              scene films at a separate unit or off-site location.
            </span>
          </span>
        </label>

        {formState.useMainLocation && (
          <div className="p-3 bg-[#f0eee5] border-2 border-[#bbc2bb] text-sm space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-[#202720]">
              <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Resolved Main Location:</span>
            </div>
            {mainLocation.trim() || mainAddress.trim() ? (
              <div className="text-[#4c574f]">
                <p className="font-semibold text-[#202720]">
                  {mainLocation.trim() || '(Main location name not entered yet)'}
                </p>
                <p className="whitespace-pre-line">
                  {mainAddress.trim() || '(Main address not entered yet)'}
                </p>
              </div>
            ) : (
              <p className="text-[#59645d]">
                Enter Main Shooting Location &amp; Address in Production Details above to
                preview the resolved address here.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="scene-location-input" className="neo-label">
              Scene Location {!formState.useMainLocation && <span aria-hidden="true">*</span>}
            </label>
            <input
              id="scene-location-input"
              type="text"
              disabled={formState.useMainLocation}
              value={formState.useMainLocation ? mainLocation : formState.location}
              onChange={(e) => handleChange('location', e.target.value)}
              onBlur={() => handleBlur('location')}
              placeholder={
                formState.useMainLocation
                  ? 'Using Main Shooting Location'
                  : 'e.g. Harbor Pier 9'
              }
              aria-invalid={Boolean(locationError)}
              aria-describedby={locationError ? 'scene-location-error' : undefined}
              className={`neo-input ${locationError ? 'neo-input-error' : ''}`}
            />
            {locationError && (
              <p id="scene-location-error" className="neo-error-text" role="alert">
                {locationError}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="scene-address-input" className="neo-label">
              Scene Address {!formState.useMainLocation && <span aria-hidden="true">*</span>}
            </label>
            <textarea
              id="scene-address-input"
              rows={2}
              disabled={formState.useMainLocation}
              value={formState.useMainLocation ? mainAddress : formState.address}
              onChange={(e) => handleChange('address', e.target.value)}
              onBlur={() => handleBlur('address')}
              placeholder={
                formState.useMainLocation
                  ? 'Using Main Shooting Address'
                  : 'Complete address & parking/entry instructions'
              }
              aria-invalid={Boolean(addressError)}
              aria-describedby={addressError ? 'scene-address-error' : undefined}
              className={`neo-textarea min-h-[44px] ${
                addressError ? 'neo-input-error' : ''
              }`}
            />
            {addressError && (
              <p id="scene-address-error" className="neo-error-text" role="alert">
                {addressError}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Form submit / cancel */}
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
              <span>Add Scene</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

export default SceneForm;

