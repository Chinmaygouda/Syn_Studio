import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Check, FileText, Upload, X } from 'lucide-react';
import { parsePlainTextScenes } from '../utils/sceneImportParser';
import { formatTime12h } from '../utils/timeUtils';

const EXAMPLE_TEXT = [
  'Scene 01 - INT. DINER - Dawn conversation - 07:30 AM',
  '02 | EXT. ALLEYWAY - Rain confrontation | 9:45 AM',
  'Scene 3: INT. OFFICE - Chief briefing (14:00)',
].join('\n');

/**
 * Native <dialog> modal allowing coordinators to paste plain-text lines, run the
 * deterministic rule-based parser, inspect valid vs duplicate/invalid rows, and import valid scenes.
 */
export function SceneImportDialog({
  open,
  existingScenes = [],
  onImportScenes,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [rawText, setRawText] = useState('');
  const [parseResult, setParseResult] = useState(null);
  const [parsedSourceText, setParsedSourceText] = useState('');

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
      setRawText('');
      setParseResult(null);
      setParsedSourceText('');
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

  const handleParseLines = () => {
    const result = parsePlainTextScenes(rawText, existingScenes);
    setParseResult(result);
    setParsedSourceText(rawText);
  };

  const handleConfirmImport = () => {
    if (!parseResult || isStale) return;
    const validItems = parseResult.items.filter((item) => item.valid);
    if (validItems.length === 0) return;
    onImportScenes?.(validItems);
    onClose?.();
  };

  const isStale = Boolean(parseResult && rawText !== parsedSourceText);
  const validCount = parseResult && !isStale ? parseResult.validCount : 0;

  return (
    <dialog
      ref={dialogRef}
      className="neo-dialog max-w-3xl"
      aria-labelledby={titleId}
      onCancel={handleCancelEvent}
      onClick={handleBackdropClick}
    >
      <div className="bg-[#fffdf5]">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#fff1bf] border-b-2 border-[#202720]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="font-display text-lg sm:text-xl font-bold truncate">
              Import Scenes from Plain Text
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="neo-btn neo-btn-paper neo-btn-sm px-2.5"
            aria-label="Close import scenes dialog"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="neo-badge neo-badge-cream">
              Rule-Based Text Parser · Deterministic &amp; Offline (Non-AI)
            </span>
            <button
              type="button"
              onClick={() => {
                setRawText(EXAMPLE_TEXT);
                setParseResult(null);
              }}
              className="neo-btn neo-btn-paper neo-btn-sm"
            >
              Insert Format Examples
            </button>
          </div>

          <div className="p-3.5 bg-[#f6f3e9] border-2 border-[#202720] text-xs sm:text-sm space-y-1.5">
            <p className="font-bold text-[#202720]">Supported line formats (one scene per line):</p>
            <ul className="list-disc pl-5 text-[#4c574f] space-y-0.5 font-mono text-xs">
              <li>Scene 01 - Hero introduction - 08:00 AM</li>
              <li>02 | Hero meets villain | 9:30 AM</li>
              <li>Scene 3: Chase sequence (14:00)</li>
            </ul>
            <p className="text-xs text-[#59645d]">
              Imported scenes default to your Main Shooting Location. You can edit any scene
              afterwards to set an off-site location.
            </p>
          </div>

          <div>
            <label htmlFor="scene-import-textarea" className="neo-label">
              Paste Scene Lines
            </label>
            <textarea
              id="scene-import-textarea"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste one scene per line with Scene #, Description, and Time..."
              className="neo-textarea font-mono text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleParseLines}
              disabled={!rawText.trim()}
              className="neo-btn neo-btn-gold"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Parse Lines</span>
            </button>

            {parseResult && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="neo-badge neo-badge-mint">
                  Valid: {parseResult.validCount}
                </span>
                <span
                  className={`neo-badge ${
                    parseResult.invalidCount > 0 ? 'neo-badge-danger' : ''
                  }`}
                >
                  Skipped (Duplicate / Invalid): {parseResult.invalidCount}
                </span>
              </div>
            )}
          </div>

          {isStale && (
            <div className="neo-card-callout p-3 flex items-center gap-2 text-sm" role="status">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Text was edited after parsing. Click &ldquo;Parse Lines&rdquo; to refresh the preview.</span>
            </div>
          )}

          {parseResult && parseResult.items.length === 0 && (
            <div className="p-4 bg-[#efe9d6] border-2 border-[#202720] text-sm text-[#4c574f]">
              No non-empty lines found to parse. Paste at least one scene line above.
            </div>
          )}

          {parseResult && parseResult.items.length > 0 && (
            <div className="border-2 border-[#202720] overflow-x-auto bg-[#fffdf5]">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#efe9d6] border-b-2 border-[#202720]">
                    <th className="py-2 px-3 font-display font-bold">Line</th>
                    <th className="py-2 px-3 font-display font-bold">Status</th>
                    <th className="py-2 px-3 font-display font-bold">Scene #</th>
                    <th className="py-2 px-3 font-display font-bold">Time</th>
                    <th className="py-2 px-3 font-display font-bold">Description / Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {parseResult.items.map((item) => {
                    const rowBg = item.valid
                      ? 'bg-[#e7f1e8]'
                      : item.isDuplicate
                        ? 'bg-[#fff1bf]'
                        : 'bg-[#ffd8c9]';
                    return (
                      <tr
                        key={`${item.lineNumber}-${item.rawLine}`}
                        className={`border-b border-[#bbc2bb] last:border-b-0 ${rowBg}`}
                      >
                        <td className="py-2 px-3 font-mono text-xs align-top">
                          #{item.lineNumber}
                        </td>
                        <td className="py-2 px-3 align-top whitespace-nowrap">
                          {item.valid ? (
                            <span className="neo-badge neo-badge-mint">Ready</span>
                          ) : item.isDuplicate ? (
                            <span className="neo-badge neo-badge-gold">Duplicate</span>
                          ) : (
                            <span className="neo-badge neo-badge-danger">Invalid</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-bold align-top">
                          {item.sceneNumber || '—'}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap align-top">
                          {item.scheduledTime ? formatTime12h(item.scheduledTime) : '—'}
                        </td>
                        <td className="py-2 px-3 align-top">
                          {item.valid ? (
                            <span>{item.description}</span>
                          ) : (
                            <div className="space-y-1">
                              <p className="font-mono text-xs text-[#4c574f] break-all">
                                {item.rawLine}
                              </p>
                              <p className="text-xs font-bold text-[#792b20]">{item.error}</p>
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
              onClick={handleConfirmImport}
              disabled={validCount === 0}
              className="neo-btn neo-btn-mint"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>
                Import {validCount} Valid Scene{validCount === 1 ? '' : 's'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default SceneImportDialog;
