import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  FileText,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  normalizeAiScheduleExtraction,
  parsePlainTextScenes,
} from '../utils/sceneImportParser';
import { formatDateDisplay, formatTime12h } from '../utils/timeUtils';

const EXAMPLE_TEXT = [
  'Scene 01 - INT. DINER - Dawn conversation - 07:30 AM',
  '02 | EXT. ALLEYWAY - Rain confrontation | 9:45 AM',
  'Scene 3: INT. OFFICE - Chief briefing (14:00)',
].join('\n');

const MAX_UPLOAD_DATA_URL_LENGTH = 4_500_000;

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image.'));
    img.src = src;
  });
}

/**
 * Client-side HTML5 canvas image resizer/compressor (maxDimension = 1280, min 32px, JPEG quality 0.82)
 * producing a compact data:image/jpeg;base64,... URL well under Vercel's 4.5MB limit & Groq's token budget.
 */
export async function compressImageFileToDataUrl(
  file,
  { maxDimension = 1280, quality = 0.82 } = {}
) {
  if (!file) {
    throw new Error('Select an image file first.');
  }
  const hasImageMime = typeof file.type === 'string' && file.type.startsWith('image/');
  const hasImageExt = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || '');
  if (!hasImageMime && !hasImageExt) {
    throw new Error('Please choose a valid image file (JPEG, PNG, or WebP).');
  }

  let objectUrl = '';
  let sourceSrc = '';
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        objectUrl = URL.createObjectURL(file);
        sourceSrc = objectUrl;
      } catch {
        objectUrl = '';
        sourceSrc = await readBlobAsDataUrl(file);
      }
    } else {
      sourceSrc = await readBlobAsDataUrl(file);
    }

    const img = await loadImageElement(sourceSrc);
    const naturalWidth = img.naturalWidth || img.width || 1;
    const naturalHeight = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
    const drawnWidth = Math.max(1, Math.round(naturalWidth * scale));
    const drawnHeight = Math.max(1, Math.round(naturalHeight * scale));
    const width = Math.max(32, drawnWidth);
    const height = Math.max(32, drawnHeight);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable for image compression.');
    }

    // Paint solid white backdrop so transparent PNGs or tiny images padded to >=32px encode cleanly
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    const offsetX = Math.floor((width - drawnWidth) / 2);
    const offsetY = Math.floor((height - drawnHeight) / 2);
    ctx.drawImage(img, offsetX, offsetY, drawnWidth, drawnHeight);

    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > MAX_UPLOAD_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (!dataUrl.startsWith('data:image/jpeg;base64,')) {
      throw new Error('Could not encode image as JPEG for upload.');
    }
    if (dataUrl.length > MAX_UPLOAD_DATA_URL_LENGTH) {
      throw new Error('Compressed image is still too large (>4.5MB). Try cropping closer to the schedule.');
    }

    return {
      dataUrl,
      width,
      height,
      fileName: file.name || 'schedule-photo.jpg',
      originalBytes: file.size || 0,
      compressedBytes: Math.round((dataUrl.length * 3) / 4),
    };
  } finally {
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function formatSizeKb(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

function buildReviewStateFromAi(extracted, existingScenes, sourceLabel, modelName) {
  const normalized = normalizeAiScheduleExtraction(extracted, existingScenes);
  return {
    mode: 'ai',
    sourceLabel,
    modelName,
    hasShootData: normalized.hasShootData,
    shoot: normalized.shoot,
    applyShoot: normalized.hasShootData,
    scenes: normalized.scenes.map((scene) => ({
      ...scene,
      selected: Boolean(scene.valid),
    })),
    cast: normalized.cast.map((member) => ({
      ...member,
      selected: Boolean(member.valid),
    })),
    validSceneCount: normalized.validSceneCount,
    invalidSceneCount: normalized.invalidSceneCount,
    validCastCount: normalized.validCastCount,
    invalidCastCount: normalized.invalidCastCount,
  };
}

function buildReviewStateFromRules(ruleResult) {
  return {
    mode: 'rules',
    sourceLabel: 'Offline Rule-Based Parser (Deterministic · Non-AI)',
    modelName: null,
    hasShootData: false,
    shoot: null,
    applyShoot: false,
    scenes: ruleResult.items.map((item) => ({
      lineNumber: item.lineNumber,
      rawLine: item.rawLine,
      valid: item.valid,
      isDuplicate: item.isDuplicate,
      status: item.status,
      error: item.error,
      warning: null,
      sceneNumber: item.sceneNumber,
      description: item.description,
      scheduledTime: item.scheduledTime,
      useMainLocation: true,
      location: '',
      address: '',
      selected: Boolean(item.valid),
    })),
    cast: [],
    validSceneCount: ruleResult.validCount,
    invalidSceneCount: ruleResult.invalidCount,
    validCastCount: 0,
    invalidCastCount: 0,
  };
}

/**
 * Native <dialog> modal supporting:
 * 1. Photo / Paper Sheet (AI) extraction via client-side JPEG compression + /api/extract-schedule
 * 2. Paste Text with both deterministic Offline Rule-Based parsing and optional Smart AI Parse
 * 3. Unified coordinator review & selective merge for Production Details, Scenes, and Cast.
 */
export function SceneImportDialog({
  open,
  existingScenes = [],
  onApplyExtractedData,
  onImportScenes,
  onClose,
}) {
  const dialogRef = useRef(null);
  const fileInputRef = useRef(null);
  const titleId = useId();

  const [activeTab, setActiveTab] = useState('photo'); // 'photo' | 'text'
  const [photoAsset, setPhotoAsset] = useState(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [rawText, setRawText] = useState('');
  const [parsedSourceText, setParsedSourceText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [reviewState, setReviewState] = useState(null);

  const resetModalState = () => {
    setActiveTab('photo');
    setPhotoAsset(null);
    setIsCompressing(false);
    setRawText('');
    setParsedSourceText('');
    setIsExtracting(false);
    setExtractError('');
    setReviewState(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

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
      resetModalState();
    }
  }, [open]);

  const handleCancelEvent = (event) => {
    event.preventDefault();
    onClose?.();
  };

  const handleBackdropClick = (event) => {
    if (event.target === dialogRef.current) {
      onClose?.();
    }
  };

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setExtractError('');
  };

  const handleFileSelection = async (file) => {
    if (!file) return;
    setExtractError('');
    setIsCompressing(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 1600,
        quality: 0.82,
      });
      setPhotoAsset(compressed);
      setReviewState(null);
    } catch (err) {
      setPhotoAsset(null);
      setExtractError(err?.message || 'Unable to process the selected photo.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleClearPhoto = () => {
    setPhotoAsset(null);
    setExtractError('');
    setReviewState(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const runAiExtraction = async (payload, sourceLabel) => {
    setExtractError('');
    setIsExtracting(true);
    try {
      const response = await fetch('/api/extract-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        const message =
          data?.error ||
          `AI extraction failed (HTTP ${response.status}). Ensure GROQ_API_KEY is configured or use Offline Rules.`;
        setExtractError(message);
        return;
      }

      const review = buildReviewStateFromAi(
        data.extracted,
        existingScenes,
        sourceLabel,
        data.model || ''
      );
      setReviewState(review);
      if (payload.mode === 'text') {
        setParsedSourceText(rawText);
      }
    } catch (err) {
      setExtractError(
        err?.message ||
          'Network error calling /api/extract-schedule. You can still use Paste Text -> Parse Lines (Offline Rules).'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractFromPhoto = () => {
    if (!photoAsset?.dataUrl || isExtracting) return;
    runAiExtraction(
      { mode: 'image', imageDataUrl: photoAsset.dataUrl },
      'Groq Vision AI (Paper / Photo Schedule)'
    );
  };

  const handleParseLinesOffline = () => {
    setExtractError('');
    const result = parsePlainTextScenes(rawText, existingScenes);
    setReviewState(buildReviewStateFromRules(result));
    setParsedSourceText(rawText);
  };

  const handleSmartAiParseText = () => {
    if (!rawText.trim() || isExtracting) return;
    runAiExtraction(
      { mode: 'text', text: rawText },
      'Groq Smart AI Text Parser'
    );
  };

  const handleToggleApplyShoot = (checked) => {
    setReviewState((prev) => (prev ? { ...prev, applyShoot: checked } : prev));
  };

  const handleToggleScene = (lineNumber) => {
    setReviewState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((scene) =>
          scene.lineNumber === lineNumber && scene.valid
            ? { ...scene, selected: !scene.selected }
            : scene
        ),
      };
    });
  };

  const handleToggleAllValidScenes = (selected) => {
    setReviewState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((scene) =>
          scene.valid ? { ...scene, selected } : scene
        ),
      };
    });
  };

  const handleToggleCast = (index) => {
    setReviewState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        cast: prev.cast.map((member) =>
          member.index === index && member.valid
            ? { ...member, selected: !member.selected }
            : member
        ),
      };
    });
  };

  const isTextStale = Boolean(
    reviewState && activeTab === 'text' && rawText !== parsedSourceText
  );

  const selectedScenes = reviewState
    ? reviewState.scenes.filter((scene) => scene.valid && scene.selected)
    : [];
  const selectedCast = reviewState
    ? reviewState.cast.filter((member) => member.valid && member.selected)
    : [];
  const willApplyShoot = Boolean(reviewState?.hasShootData && reviewState?.applyShoot);

  const hasAnythingToApply =
    !isTextStale && (willApplyShoot || selectedScenes.length > 0 || selectedCast.length > 0);

  const handleApplySelected = () => {
    if (!reviewState || !hasAnythingToApply) return;

    const shootPatch = {};
    if (willApplyShoot && reviewState.shoot) {
      for (const [key, value] of Object.entries(reviewState.shoot)) {
        if (typeof value === 'string' && value.trim()) {
          shootPatch[key] = value.trim();
        }
      }
    }

    const cleanScenes = selectedScenes.map((scene) => ({
      sceneNumber: scene.sceneNumber,
      description: scene.description,
      scheduledTime: scene.scheduledTime,
      useMainLocation: Boolean(scene.useMainLocation),
      location: scene.useMainLocation ? '' : scene.location || '',
      address: scene.useMainLocation ? '' : scene.address || '',
    }));

    const cleanCast = selectedCast.map((member) => ({
      actorName: member.actorName,
      characterName: member.characterName,
      callTime: member.callTime,
      sceneNumbers: Array.isArray(member.sceneNumbers) ? member.sceneNumbers : [],
    }));

    if (typeof onApplyExtractedData === 'function') {
      onApplyExtractedData({
        shootPatch,
        scenes: cleanScenes,
        cast: cleanCast,
      });
    } else if (cleanScenes.length > 0) {
      onImportScenes?.(cleanScenes);
    }

    onClose?.();
  };

  return (
    <dialog
      ref={dialogRef}
      className="neo-dialog max-w-4xl"
      aria-labelledby={titleId}
      onCancel={handleCancelEvent}
      onClick={handleBackdropClick}
    >
      <div className="bg-[#fffdf5]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#fff1bf] border-b-2 border-[#202720]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Camera className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="font-display text-lg sm:text-xl font-bold truncate">
              Import Schedule from Photo or Text
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="neo-btn neo-btn-paper neo-btn-sm px-2.5"
            aria-label="Close import schedule dialog"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Import method"
            className="flex flex-wrap items-center gap-2.5 pb-3 border-b-2 border-[#202720]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'photo'}
              onClick={() => handleTabSwitch('photo')}
              className={`neo-nav-pill ${
                activeTab === 'photo' ? 'neo-nav-pill-active' : ''
              }`}
            >
              <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Photo / Paper Sheet (AI)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'text'}
              onClick={() => handleTabSwitch('text')}
              className={`neo-nav-pill ${
                activeTab === 'text' ? 'neo-nav-pill-active' : ''
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Paste Text</span>
            </button>
          </div>

          {/* Photo / Paper Sheet (AI) Panel */}
          {activeTab === 'photo' && (
            <div role="tabpanel" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="neo-badge neo-badge-cream">
                  Groq Vision AI · Paper Call Sheet / Handwritten Notes
                </span>
                <span className="text-xs text-[#59645d]">
                  Auto-resized on device (&le;1280px JPEG) before upload
                </span>
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer?.files?.[0];
                  if (dropped) handleFileSelection(dropped);
                }}
                className="p-5 bg-[#f6f3e9] border-2 border-dashed border-[#202720] space-y-3"
              >
                <input
                  ref={fileInputRef}
                  id="schedule-photo-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleFileSelection(e.target.files?.[0])}
                  className="sr-only"
                />

                {!photoAsset ? (
                  <div className="text-center space-y-3 py-2">
                    <ImagePlus className="w-8 h-8 mx-auto text-[#202720]" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-display font-bold text-base text-[#202720]">
                        Snap or upload a paper schedule photo
                      </p>
                      <p className="text-xs sm:text-sm text-[#4c574f]">
                        Supports JPEG, PNG, or WebP photos of printed sheets, whiteboards, or
                        handwritten breakdowns.
                      </p>
                    </div>
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isCompressing}
                        className="neo-btn neo-btn-cream"
                      >
                        {isCompressing ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>Compressing Photo...</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-4 h-4" aria-hidden="true" />
                            <span>Choose / Take Photo</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    <img
                      src={photoAsset.dataUrl}
                      alt="Preview of uploaded production schedule"
                      className="w-full sm:w-44 h-40 object-contain bg-[#fffdf5] border-2 border-[#202720] shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div>
                        <p className="font-display font-bold text-sm text-[#202720] break-words">
                          {photoAsset.fileName}
                        </p>
                        <p className="text-xs text-[#4c574f]">
                          Resized to {photoAsset.width}&times;{photoAsset.height}px
                          {photoAsset.compressedBytes
                            ? ` · ${formatSizeKb(photoAsset.compressedBytes)} JPEG`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={handleExtractFromPhoto}
                          disabled={isExtracting}
                          className="neo-btn neo-btn-gold"
                        >
                          {isExtracting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              <span>Extracting Schedule...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4" aria-hidden="true" />
                              <span>Extract from Photo (AI)</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isExtracting || isCompressing}
                          className="neo-btn neo-btn-paper neo-btn-sm"
                        >
                          <span>Replace Photo</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleClearPhoto}
                          disabled={isExtracting}
                          className="neo-btn neo-btn-danger neo-btn-sm"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                          <span>Clear Photo</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Paste Text Panel */}
          {activeTab === 'text' && (
            <div role="tabpanel" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="neo-badge neo-badge-cream">
                  Choose Offline Rule-Based Parser or Smart AI Parse (Groq AI)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRawText(EXAMPLE_TEXT);
                    setReviewState(null);
                    setExtractError('');
                  }}
                  className="neo-btn neo-btn-paper neo-btn-sm"
                >
                  Insert Format Examples
                </button>
              </div>

              <div className="p-3.5 bg-[#f6f3e9] border-2 border-[#202720] text-xs sm:text-sm space-y-1.5">
                <p className="font-bold text-[#202720]">
                  Structured lines (for Offline Rules) or messy production notes (for Smart AI):
                </p>
                <ul className="list-disc pl-5 text-[#4c574f] space-y-0.5 font-mono text-xs">
                  <li>Scene 01 - Hero introduction - 08:00 AM</li>
                  <li>02 | Hero meets villain | 9:30 AM</li>
                  <li>Scene 3: Chase sequence (14:00)</li>
                </ul>
              </div>

              <div>
                <label htmlFor="scene-import-textarea" className="neo-label">
                  Paste Schedule Text or Production Notes
                </label>
                <textarea
                  id="scene-import-textarea"
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste structured scene lines OR unstructured WhatsApp/email call sheet notes..."
                  className="neo-textarea font-mono text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleParseLinesOffline}
                  disabled={!rawText.trim() || isExtracting}
                  className="neo-btn neo-btn-gold"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Parse Lines (Offline Rules)</span>
                </button>

                <button
                  type="button"
                  onClick={handleSmartAiParseText}
                  disabled={!rawText.trim() || isExtracting}
                  className="neo-btn neo-btn-mint"
                >
                  {isExtracting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Parsing with AI...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Smart AI Parse</span>
                    </>
                  )}
                </button>
              </div>

              {isTextStale && (
                <div className="neo-card-callout p-3 flex items-center gap-2 text-sm" role="status">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Text was edited after parsing. Click{' '}
                    <strong>Parse Lines (Offline Rules)</strong> or{' '}
                    <strong>Smart AI Parse</strong> to refresh the review list.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Extraction Error Banner */}
          {extractError && (
            <div className="neo-card-danger p-4 flex items-start gap-2.5 text-sm" role="alert">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold">Extraction Error</p>
                <p>{extractError}</p>
              </div>
            </div>
          )}

          {/* Unified Review Extracted Schedule */}
          {reviewState && (
            <section
              aria-label="Review Extracted Schedule"
              className="p-4 bg-[#f6f3e9] border-2 border-[#202720] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#202720]">
                <div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-[#202720]">
                    Review Extracted Schedule
                  </h3>
                  <p className="text-xs text-[#4c574f]">
                    Source: {reviewState.sourceLabel}
                    {reviewState.modelName ? ` · ${reviewState.modelName}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="neo-badge neo-badge-mint">
                    Valid Scenes: {reviewState.validSceneCount}
                  </span>
                  {reviewState.invalidSceneCount > 0 && (
                    <span className="neo-badge neo-badge-danger">
                      Skipped Scenes: {reviewState.invalidSceneCount}
                    </span>
                  )}
                  {reviewState.cast.length > 0 && (
                    <span className="neo-badge neo-badge-cream">
                      Valid Cast: {reviewState.validCastCount}
                    </span>
                  )}
                </div>
              </div>

              {/* Extracted Production Details */}
              {reviewState.hasShootData && reviewState.shoot && (
                <div className="p-3.5 bg-[#fffdf5] border-2 border-[#202720] space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none min-h-[44px] py-1">
                    <input
                      type="checkbox"
                      checked={reviewState.applyShoot}
                      onChange={(e) => handleToggleApplyShoot(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#202720] cursor-pointer shrink-0"
                    />
                    <span>
                      <span className="font-display font-bold text-sm text-[#202720] block">
                        Apply extracted production details
                      </span>
                      <span className="text-xs text-[#59645d]">
                        Only non-empty fields below will update Production Details.
                      </span>
                    </span>
                  </label>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-[#f6f3e9] p-3 border border-[#bbc2bb]">
                    {reviewState.shoot.productionName && (
                      <div>
                        <dt className="font-bold text-[#59645d]">Production</dt>
                        <dd className="font-semibold text-[#202720]">
                          {reviewState.shoot.productionName}
                        </dd>
                      </div>
                    )}
                    {reviewState.shoot.shootDate && (
                      <div>
                        <dt className="font-bold text-[#59645d]">Shoot Date</dt>
                        <dd className="font-semibold text-[#202720]">
                          {formatDateDisplay(reviewState.shoot.shootDate) ||
                            reviewState.shoot.shootDate}
                        </dd>
                      </div>
                    )}
                    {reviewState.shoot.generalCallTime && (
                      <div>
                        <dt className="font-bold text-[#59645d]">General Call</dt>
                        <dd className="font-semibold text-[#202720]">
                          {formatTime12h(reviewState.shoot.generalCallTime) ||
                            reviewState.shoot.generalCallTime}
                        </dd>
                      </div>
                    )}
                    {reviewState.shoot.mainLocation && (
                      <div>
                        <dt className="font-bold text-[#59645d]">Main Location</dt>
                        <dd className="font-semibold text-[#202720]">
                          {reviewState.shoot.mainLocation}
                        </dd>
                      </div>
                    )}
                    {reviewState.shoot.mainAddress && (
                      <div className="sm:col-span-2">
                        <dt className="font-bold text-[#59645d]">Main Address</dt>
                        <dd className="text-[#202720] whitespace-pre-line">
                          {reviewState.shoot.mainAddress}
                        </dd>
                      </div>
                    )}
                    {(reviewState.shoot.contactName || reviewState.shoot.contactPhone) && (
                      <div className="sm:col-span-2">
                        <dt className="font-bold text-[#59645d]">Production Contact</dt>
                        <dd className="text-[#202720]">
                          {[reviewState.shoot.contactName, reviewState.shoot.contactPhone]
                            .filter(Boolean)
                            .join(' · ')}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}

              {/* Extracted Scenes */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display font-bold text-sm text-[#202720]">
                    Extracted Scenes ({reviewState.scenes.length})
                  </h4>
                  {reviewState.validSceneCount > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleAllValidScenes(true)}
                        className="neo-btn neo-btn-paper neo-btn-sm text-xs"
                      >
                        Select all valid
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleAllValidScenes(false)}
                        className="neo-btn neo-btn-paper neo-btn-sm text-xs"
                      >
                        Deselect all
                      </button>
                    </div>
                  )}
                </div>

                {reviewState.scenes.length === 0 ? (
                  <div className="p-3 bg-[#fffdf5] border-2 border-[#202720] text-sm text-[#4c574f]">
                    No scenes found in the provided input.
                  </div>
                ) : (
                  <div className="border-2 border-[#202720] overflow-x-auto bg-[#fffdf5]">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[#efe9d6] border-b-2 border-[#202720]">
                          <th className="py-2 px-2.5 font-display font-bold w-10">Pick</th>
                          <th className="py-2 px-2.5 font-display font-bold">Status</th>
                          <th className="py-2 px-2.5 font-display font-bold">Scene #</th>
                          <th className="py-2 px-2.5 font-display font-bold">Time</th>
                          <th className="py-2 px-2.5 font-display font-bold">
                            Description &amp; Location
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {reviewState.scenes.map((scene) => {
                          const rowBg = scene.valid
                            ? 'bg-[#e7f1e8]'
                            : scene.isDuplicate
                              ? 'bg-[#fff1bf]'
                              : 'bg-[#ffd8c9]';
                          return (
                            <tr
                              key={`${scene.lineNumber}-${scene.sceneNumber || scene.rawLine}`}
                              className={`border-b border-[#bbc2bb] last:border-b-0 ${rowBg}`}
                            >
                              <td className="py-2 px-2.5 align-top">
                                <input
                                  type="checkbox"
                                  disabled={!scene.valid}
                                  checked={Boolean(scene.valid && scene.selected)}
                                  onChange={() => handleToggleScene(scene.lineNumber)}
                                  aria-label={`Select Scene ${scene.sceneNumber || scene.lineNumber}`}
                                  className="mt-1 w-4 h-4 accent-[#202720] cursor-pointer disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="py-2 px-2.5 align-top whitespace-nowrap">
                                {scene.valid ? (
                                  <span className="neo-badge neo-badge-mint">Ready</span>
                                ) : scene.isDuplicate ? (
                                  <span className="neo-badge neo-badge-gold">Duplicate</span>
                                ) : (
                                  <span className="neo-badge neo-badge-danger">Invalid</span>
                                )}
                              </td>
                              <td className="py-2 px-2.5 font-bold align-top whitespace-nowrap">
                                {scene.sceneNumber || '—'}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap align-top">
                                {scene.scheduledTime ? formatTime12h(scene.scheduledTime) : '—'}
                              </td>
                              <td className="py-2 px-2.5 align-top space-y-1">
                                {scene.description && <p>{scene.description}</p>}
                                {!scene.useMainLocation && (scene.location || scene.address) && (
                                  <p className="text-xs font-semibold text-[#4c574f]">
                                    Off-site: {[scene.location, scene.address].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                                {scene.warning && (
                                  <p className="text-xs font-bold text-[#792b20]">{scene.warning}</p>
                                )}
                                {!scene.valid && (
                                  <div className="space-y-0.5">
                                    {scene.rawLine && (
                                      <p className="font-mono text-xs text-[#4c574f] break-all">
                                        {scene.rawLine}
                                      </p>
                                    )}
                                    <p className="text-xs font-bold text-[#792b20]">
                                      {scene.error}
                                    </p>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Extracted Cast Members */}
              {reviewState.cast.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-display font-bold text-sm text-[#202720] flex items-center gap-1.5">
                    <Users className="w-4 h-4" aria-hidden="true" />
                    <span>Extracted Cast Members ({reviewState.cast.length})</span>
                  </h4>

                  <div className="space-y-2">
                    {reviewState.cast.map((member) => (
                      <label
                        key={`${member.index}-${member.actorName}`}
                        className={`flex items-start gap-2.5 p-3 border-2 border-[#202720] text-sm ${
                          member.valid
                            ? 'bg-[#fffdf5] cursor-pointer'
                            : 'bg-[#ffd8c9] cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!member.valid}
                          checked={Boolean(member.valid && member.selected)}
                          onChange={() => handleToggleCast(member.index)}
                          className="mt-1 w-4 h-4 accent-[#202720] shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`neo-badge text-xs ${
                                member.valid ? 'neo-badge-mint' : 'neo-badge-danger'
                              }`}
                            >
                              {member.valid ? 'Ready' : 'Invalid'}
                            </span>
                            <span className="font-display font-bold text-[#202720]">
                              {member.actorName || '(Missing actor)'}
                            </span>
                            {member.characterName && (
                              <span className="text-[#4c574f]">as {member.characterName}</span>
                            )}
                            {member.callTime && (
                              <span className="neo-badge neo-badge-cream text-xs">
                                {formatTime12h(member.callTime)}
                              </span>
                            )}
                          </div>
                          {member.sceneNumbers.length > 0 && (
                            <p className="text-xs text-[#4c574f]">
                              Scenes: {member.sceneNumbers.join(', ')}
                            </p>
                          )}
                          {member.error && (
                            <p className="text-xs font-bold text-[#792b20]">{member.error}</p>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t-2 border-[#d5d9d0]">
            <button
              type="button"
              onClick={() => onClose?.()}
              className="neo-btn neo-btn-paper"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplySelected}
              disabled={!hasAnythingToApply || isExtracting}
              className="neo-btn neo-btn-gold"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Apply Selected to Shoot</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default SceneImportDialog;
