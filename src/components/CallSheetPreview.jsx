import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Car,
  Check,
  Clapperboard,
  Clock,
  Compass,
  Copy,
  Download,
  Eye,
  Film,
  Hospital,
  Info,
  MapPin,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  TriangleAlert,
  User,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  formatDateDisplay,
  formatTime12h,
  formatTimeDisplay,
  sortCastChronologically,
  sortScenesChronologically,
} from '../utils/timeUtils.js';
import { downloadCallSheetPdf } from '../utils/pdfExport.js';

function formatGeneratedTimestamp(isoStr) {
  if (typeof isoStr !== 'string' || !isoStr.trim()) return '';
  const date = new Date(isoStr.trim());
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function safeStr(value) {
  return typeof value === 'string' ? value.trim() : '';
}

async function copyAddressText(text) {
  const value = safeStr(text);
  if (!value) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== 'undefined' && document.body) {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, value.length);
      return Boolean(document.execCommand?.('copy'));
    } catch {
      return false;
    } finally {
      document.body.removeChild(textarea);
    }
  }

  return false;
}

export function CallSheetPreview({
  snapshot,
  isOutdated = false,
  isPublic = false,
  timeFormat,
  onToggleTimeFormat,
  onBackToEditor,
  onRegenerate,
  onOpenShare,
  onPrint,
}) {
  const [selectedActorKey, setSelectedActorKey] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);
  const [pdfStatus, setPdfStatus] = useState('idle'); // 'idle' | 'downloaded' | 'error'
  const [pdfError, setPdfError] = useState('');
  const [internalTimeFormat, setInternalTimeFormat] = useState(() =>
    timeFormat === '24h' ? '24h' : '12h'
  );
  const copyTimerRef = useRef(null);
  const pdfTimerRef = useRef(null);

  const isControlledTime = typeof onToggleTimeFormat === 'function';
  const activeTimeFormat = isControlledTime
    ? timeFormat === '24h'
      ? '24h'
      : '12h'
    : internalTimeFormat;

  const handleToggleTime = () => {
    const nextFormat = activeTimeFormat === '24h' ? '12h' : '24h';
    if (isControlledTime) {
      onToggleTimeFormat(nextFormat);
    } else {
      setInternalTimeFormat(nextFormat);
    }
  };

  useEffect(() => {
    if (!isControlledTime && (timeFormat === '12h' || timeFormat === '24h')) {
      setInternalTimeFormat(timeFormat);
    }
  }, [timeFormat, isControlledTime]);

  useEffect(() => {
    setSelectedActorKey(null);
    setPdfStatus('idle');
    setPdfError('');
  }, [snapshot]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      if (pdfTimerRef.current) {
        clearTimeout(pdfTimerRef.current);
      }
    };
  }, []);

  const handleCopyAddress = async (key, addressText) => {
    const ok = await copyAddressText(addressText);
    if (!ok) return;
    setCopiedKey(key);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2200);
  };

  const scrollToSection = (sectionId) => {
    if (typeof document === 'undefined') return;
    const target = document.getElementById(sectionId);
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const handlePrint = () => {
    if (typeof onPrint === 'function') {
      onPrint();
    } else if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleDownloadPdf = () => {
    if (!normalized) return;
    setPdfError('');
    try {
      const exportSnapshot = {
        ...snapshot,
        shoot: normalized.shoot,
        scenes: normalized.sortedScenes,
        cast: normalized.sortedCast,
        locations: {
          main: {
            name: normalized.mainLocation,
            address: normalized.mainAddress,
          },
          additional: normalized.additionalLocations,
        },
      };
      downloadCallSheetPdf(exportSnapshot, { timeFormat: activeTimeFormat });
      setPdfStatus('downloaded');
      if (pdfTimerRef.current) {
        clearTimeout(pdfTimerRef.current);
      }
      pdfTimerRef.current = setTimeout(() => {
        setPdfStatus((prev) => (prev === 'downloaded' ? 'idle' : prev));
      }, 2500);
    } catch (err) {
      setPdfStatus('error');
      setPdfError(
        err?.message || 'Unable to generate PDF file. Use Print as an alternative.'
      );
    }
  };

  const normalized = useMemo(() => {
    if (!snapshot || typeof snapshot !== 'object') return null;

    const shoot = snapshot.shoot && typeof snapshot.shoot === 'object' ? snapshot.shoot : {};
    const mainLocation = snapshot.locations?.main?.name || shoot.mainLocation || '';
    const mainAddress = snapshot.locations?.main?.address || shoot.mainAddress || '';

    const rawScenes = Array.isArray(snapshot.scenes) ? snapshot.scenes : [];
    const baseSortedScenes = sortScenesChronologically(
      rawScenes.map((scene) => {
        const useMain = Boolean(scene?.useMainLocation);
        return {
          ...scene,
          resolvedLocation:
            scene?.resolvedLocation || (useMain ? mainLocation : scene?.location || ''),
          resolvedAddress:
            scene?.resolvedAddress || (useMain ? mainAddress : scene?.address || ''),
        };
      })
    );

    const sceneById = new Map();
    const sceneOrderIndex = new Map();
    baseSortedScenes.forEach((sc, index) => {
      if (sc?.id) {
        sceneById.set(sc.id, sc);
        sceneOrderIndex.set(sc.id, index);
      }
    });

    const rawCast = Array.isArray(snapshot.cast) ? snapshot.cast : [];
    const sortedCast = sortCastChronologically(rawCast).map((member) => {
      let assignedScenes = Array.isArray(member?.assignedScenes)
        ? member.assignedScenes.filter((item) => item && item.sceneNumber)
        : [];

      if (assignedScenes.length === 0 && Array.isArray(member?.sceneIds)) {
        assignedScenes = member.sceneIds
          .map((id) => sceneById.get(id))
          .filter(Boolean)
          .sort((a, b) => (sceneOrderIndex.get(a.id) ?? 0) - (sceneOrderIndex.get(b.id) ?? 0))
          .map((sc) => ({
            id: sc.id,
            sceneNumber: sc.sceneNumber,
            scheduledTime: sc.scheduledTime,
          }));
      }

      return {
        ...member,
        assignedScenes,
      };
    });

    // Resolve requiredCast per scene (preferring precomputed scene.requiredCast, falling back to cast matching)
    const sortedScenes = baseSortedScenes.map((scene) => {
      const precomputed = Array.isArray(scene?.requiredCast)
        ? scene.requiredCast
            .map((rc) => ({
              id: safeStr(rc?.id),
              actorName: safeStr(rc?.actorName),
              characterName: safeStr(rc?.characterName),
              callTime: safeStr(rc?.callTime),
            }))
            .filter((rc) => rc.actorName.length > 0)
        : [];

      if (precomputed.length > 0) {
        return { ...scene, requiredCast: precomputed };
      }

      const sid = safeStr(scene?.id);
      const snum = safeStr(scene?.sceneNumber).toLowerCase();
      const matched = [];
      const seenKeys = new Set();

      for (const member of sortedCast) {
        const memberIds = Array.isArray(member?.sceneIds)
          ? member.sceneIds.map((id) => safeStr(id))
          : [];
        const assignedList = Array.isArray(member?.assignedScenes) ? member.assignedScenes : [];
        const matchesScene =
          (sid && memberIds.includes(sid)) ||
          assignedList.some(
            (assigned) =>
              (sid && safeStr(assigned?.id) === sid) ||
              (snum && safeStr(assigned?.sceneNumber).toLowerCase() === snum)
          );

        if (!matchesScene) continue;

        const actorName = safeStr(member?.actorName);
        if (!actorName) continue;
        const characterName = safeStr(member?.characterName);
        const dedupeKey = safeStr(member?.id) || `${actorName.toLowerCase()}||${characterName.toLowerCase()}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        matched.push({
          id: safeStr(member?.id),
          actorName,
          characterName,
          callTime: safeStr(member?.callTime),
        });
      }

      return { ...scene, requiredCast: matched };
    });

    const additionalLocations = Array.isArray(snapshot.locations?.additional)
      ? snapshot.locations.additional
      : [];

    return {
      shoot,
      mainLocation,
      mainAddress,
      sortedScenes,
      sortedCast,
      additionalLocations,
      generatedDisplay: formatGeneratedTimestamp(snapshot.generatedAt),
    };
  }, [snapshot]);

  if (!normalized) {
    return (
      <section className="neo-card p-6 sm:p-8 text-center">
        <h2 className="font-display text-xl font-bold mb-2">No Call Sheet Generated Yet</h2>
        <p className="text-[var(--ink-muted)] mb-5">
          Complete your production details and add at least one scene to generate a call sheet.
        </p>
        {!isPublic && typeof onBackToEditor === 'function' ? (
          <button type="button" onClick={onBackToEditor} className="neo-btn neo-btn-gold">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Editor</span>
          </button>
        ) : null}
      </section>
    );
  }

  const {
    shoot,
    mainLocation,
    mainAddress,
    sortedScenes,
    sortedCast,
    additionalLocations,
    generatedDisplay,
  } = normalized;

  const formattedShootDate =
    formatDateDisplay(shoot.shootDate) || safeStr(shoot.shootDate) || 'Date TBD';
  const formattedGeneralCall =
    formatTimeDisplay(shoot.generalCallTime, activeTimeFormat) ||
    safeStr(shoot.generalCallTime) ||
    'TBD';
  const contactNameStr = safeStr(shoot.contactName);
  const contactPhoneStr = safeStr(shoot.contactPhone);
  const hasContactName = contactNameStr.length > 0;
  const hasContactPhone = contactPhoneStr.length > 0;
  const telHrefValue = contactPhoneStr.replace(/(?!^\+)[^\d]/g, '');
  const hasDialableDigits = /\d/.test(telHrefValue);

  const shootDayStr = safeStr(shoot.shootDay);
  const issuerNameStr = safeStr(shoot.issuerName);
  const issuerRoleStr = safeStr(shoot.issuerRole);
  const hasIssuer = issuerNameStr.length > 0 || issuerRoleStr.length > 0;
  const issuerDisplay =
    issuerNameStr && issuerRoleStr
      ? `${issuerNameStr} (${issuerRoleStr})`
      : issuerNameStr || issuerRoleStr;
  const parkingInfoStr = safeStr(shoot.parkingInfo);
  const hospitalInfoStr = safeStr(shoot.hospitalInfo);
  const productionNotesStr = safeStr(shoot.productionNotes);

  const firstScene = sortedScenes[0] || null;
  const firstSceneTime = firstScene
    ? formatTimeDisplay(firstScene.scheduledTime, activeTimeFormat) ||
      safeStr(firstScene.scheduledTime)
    : '';
  const firstSceneNum = firstScene ? safeStr(firstScene.sceneNumber) : '';
  const offSiteCount = additionalLocations.length;
  const mainCopyText = safeStr(mainAddress) || safeStr(mainLocation);

  const getActorKey = (member, idx) => safeStr(member?.id) || `cast-${idx}`;
  const selectedActorEntry =
    selectedActorKey !== null
      ? sortedCast
          .map((member, idx) => ({ member, key: getActorKey(member, idx) }))
          .find((entry) => entry.key === selectedActorKey) || null
      : null;
  const selectedActor = selectedActorEntry?.member || null;

  const selectedSceneIds = new Set();
  const selectedSceneNumbers = new Set();
  if (selectedActor && Array.isArray(selectedActor.assignedScenes)) {
    for (const assigned of selectedActor.assignedScenes) {
      const aid = safeStr(assigned?.id);
      const anum = safeStr(assigned?.sceneNumber).toLowerCase();
      if (aid) selectedSceneIds.add(aid);
      if (anum) selectedSceneNumbers.add(anum);
    }
  }

  const sceneMatchesSelectedActor = (scene) => {
    if (!selectedActor) return true;
    const sid = safeStr(scene?.id);
    const snum = safeStr(scene?.sceneNumber).toLowerCase();
    return (sid && selectedSceneIds.has(sid)) || (snum && selectedSceneNumbers.has(snum));
  };

  const visibleScenes = selectedActor
    ? sortedScenes.filter(sceneMatchesSelectedActor)
    : sortedScenes;
  const firstAssignedFullScene = selectedActor ? visibleScenes[0] || null : null;
  const briefingLocation = firstAssignedFullScene
    ? safeStr(firstAssignedFullScene.resolvedLocation) || mainLocation
    : mainLocation;
  const briefingAddress = firstAssignedFullScene
    ? safeStr(firstAssignedFullScene.resolvedAddress) || mainAddress
    : mainAddress;
  const briefingCopyText = safeStr(briefingAddress) || safeStr(briefingLocation);

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-paper)] border-2 border-[var(--ink)] p-3 sm:p-4 neo-shadow">
        {isPublic ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="neo-badge neo-badge-lavender">
                <Eye className="w-4 h-4" aria-hidden="true" />
                <span>Read-Only Public Call Sheet</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTime}
                aria-pressed={activeTimeFormat === '24h'}
                aria-label={`Toggle time display format (currently ${activeTimeFormat})`}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span>12h / 24h</span>
                <span className="neo-badge neo-badge-cream text-xs py-0 px-1.5">
                  {activeTimeFormat}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="neo-btn neo-btn-gold"
              >
                {pdfStatus === 'downloaded' ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Downloaded!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
              <button type="button" onClick={handlePrint} className="neo-btn neo-btn-paper">
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onBackToEditor}
                className="neo-btn neo-btn-paper"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back to Editor</span>
              </button>

              <button
                type="button"
                onClick={onRegenerate}
                className={`neo-btn ${isOutdated ? 'neo-btn-gold' : 'neo-btn-sand'}`}
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Regenerate Call Sheet</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleTime}
                aria-pressed={activeTimeFormat === '24h'}
                aria-label={`Toggle time display format (currently ${activeTimeFormat})`}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span>12h / 24h</span>
                <span className="neo-badge neo-badge-cream text-xs py-0 px-1.5">
                  {activeTimeFormat}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenShare}
                className="neo-btn neo-btn-mint"
              >
                <Share2 className="w-4 h-4" aria-hidden="true" />
                <span>Share Call Sheet</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                className={`neo-btn ${isOutdated ? 'neo-btn-paper' : 'neo-btn-gold'}`}
              >
                {pdfStatus === 'downloaded' ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Downloaded!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="neo-btn neo-btn-paper"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          </>
        )}
      </div>

      {pdfStatus === 'error' && pdfError ? (
        <div role="alert" className="no-print neo-card-danger p-3.5 text-sm font-medium">
          <strong>PDF Export Error:</strong> {pdfError}
        </div>
      ) : null}

      {/* Outdated Snapshot Warning Banner (Editor Preview Only) */}
      {!isPublic && isOutdated ? (
        <div
          role="status"
          className="no-print bg-[#fff1bf] border-2 border-[#202720] p-4 neo-shadow-sm flex items-start gap-3"
        >
          <TriangleAlert
            className="w-5 h-5 shrink-0 mt-0.5 text-[var(--ink)]"
            aria-hidden="true"
          />
          <div className="text-sm sm:text-base font-medium text-[var(--ink)]">
            <strong className="font-bold">Unpublished edits detected:</strong> You made changes in
            the editor after this call sheet was generated. Click{' '}
            <strong className="font-bold">Regenerate Call Sheet</strong> above to update this
            document and include your latest edits before sharing or printing.
          </div>
        </div>
      ) : null}

      {/* Printable Call Sheet Document */}
      <article
        aria-label={`Call Sheet for ${shoot.productionName || 'Production'}`}
        className="call-sheet-paper p-5 sm:p-7 md:p-9 print:border-0 print:shadow-none print:bg-white print:p-0"
      >
        {/* A. Production Header */}
        <header className="border-b-2 border-[var(--ink)] pb-5 mb-5 print-keep">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--bg-sand-soft)] border-2 border-[var(--ink)] text-xs font-bold tracking-wide">
                  <Clapperboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>SetSync Production Call Sheet</span>
                </div>
                {shootDayStr ? (
                  <span className="neo-badge neo-badge-cream text-xs">{shootDayStr}</span>
                ) : null}
              </div>

              <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight break-words">
                {shoot.productionName || 'Untitled Production'}
              </h1>

              {generatedDisplay ? (
                <p className="mt-2 text-xs sm:text-sm font-medium text-[var(--ink-muted)]">
                  Generated {generatedDisplay}
                </p>
              ) : null}

              {hasIssuer ? (
                <div className="mt-2 text-xs sm:text-sm text-[var(--ink)] space-y-0.5">
                  <div className="inline-flex items-center gap-1.5 font-semibold">
                    <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Issued by: {issuerDisplay}</span>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Self-reported issuer details · verify unfamiliar links with your production
                    office.
                  </p>
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {firstScene ? (
                  <span className="neo-badge neo-badge-cream text-xs">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      First Scene: {firstSceneTime}
                      {firstSceneNum ? ` (Sc. ${firstSceneNum})` : ''}
                    </span>
                  </span>
                ) : null}
                <span
                  className={`neo-badge text-xs ${
                    offSiteCount === 0 ? 'neo-badge-mint' : 'neo-badge-gold'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {offSiteCount === 0
                      ? 'All at main venue'
                      : `${offSiteCount} off-site ${offSiteCount === 1 ? 'unit' : 'units'}`}
                  </span>
                </span>
              </div>
            </div>

            {/* General Call & Shoot Date Callout Box */}
            <div className="shrink-0 w-full md:w-auto md:min-w-[230px] border-2 border-[var(--ink)] bg-[var(--bg-paper)] print:bg-white">
              <div className="bg-[var(--accent-gold)] border-b-2 border-[var(--ink)] px-3.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-[var(--ink)]">
                  General Production Call
                </span>
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </div>
              <div className="px-3.5 py-2.5">
                <div className="font-display text-2xl font-bold leading-tight text-[var(--ink)]">
                  {formattedGeneralCall}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-subtle)]">
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{formattedShootDate}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Core Production Metadata Grid */}
          <div
            className={`mt-5 grid grid-cols-1 ${
              hasContactName || hasContactPhone ? 'md:grid-cols-2' : ''
            } gap-3`}
          >
            <div className="border-2 border-[var(--ink)] bg-[var(--bg-canvas)]/50 print:bg-white p-3.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-muted)]">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Main Shooting Location</span>
                </div>
                {mainCopyText ? (
                  <button
                    type="button"
                    onClick={() => handleCopyAddress('header-main', mainCopyText)}
                    aria-label={`Copy address for ${mainLocation || 'Main Shooting Location'}`}
                    className="no-print neo-btn neo-btn-paper neo-btn-sm"
                  >
                    {copiedKey === 'header-main' ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Address</span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>
              <div className="font-display font-bold text-base break-words [overflow-wrap:anywhere]">
                {mainLocation || 'Not specified'}
              </div>
              {mainAddress ? (
                <div className="mt-1 text-sm text-[var(--ink-subtle)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                  {mainAddress}
                </div>
              ) : null}
            </div>

            {hasContactName || hasContactPhone ? (
              <div className="border-2 border-[var(--ink)] bg-[var(--bg-canvas)]/50 print:bg-white p-3.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-muted)] mb-1">
                  <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Production Contact</span>
                </div>
                <div className="space-y-1">
                  {hasContactName ? (
                    <div className="font-display font-bold text-base break-words [overflow-wrap:anywhere]">
                      {contactNameStr}
                    </div>
                  ) : null}
                  {hasContactPhone ? (
                    <div className="text-sm font-semibold text-[var(--ink-subtle)] break-words">
                      {hasDialableDigits ? (
                        <a
                          href={`tel:${telHrefValue}`}
                          className="underline decoration-1 underline-offset-2 print:no-underline text-[var(--ink)]"
                        >
                          {contactPhoneStr}
                        </a>
                      ) : (
                        <span className="text-[var(--ink)]">{contactPhoneStr}</span>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </header>

        {/* E. Important Schedule Information Callout */}
        <section
          aria-labelledby="schedule-callout-heading"
          className="print-keep bg-[#fff1bf] border-2 border-[#202720] border-l-[6px] p-4 mb-6"
        >
          <div className="flex items-start gap-2.5">
            <Info className="w-5 h-5 shrink-0 mt-0.5 text-[var(--ink)]" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="schedule-callout-heading"
                className="font-display text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Important Schedule Information
              </h2>
              <ul className="text-sm space-y-1 text-[var(--ink)]">
                <li>
                  <strong>General Production Call ({formattedGeneralCall}):</strong> Base unit call
                  time for overall crew arrival and set readiness.
                </li>
                <li>
                  <strong>Scene Shooting Times:</strong> Planned camera start windows for each
                  scheduled scene below.
                </li>
                <li>
                  <strong>Individual Actor Reporting Times:</strong> Specific talent check-in times
                  for wardrobe, hair, and makeup.{' '}
                  <strong>
                    Actor reporting times may differ from the general production call time and scene
                    shooting times.
                  </strong>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Production & Safety Notices (if provided) */}
        {productionNotesStr ? (
          <section
            aria-labelledby="production-safety-heading"
            className="print-keep neo-card-callout bg-[var(--bg-paper)] print:bg-white p-4 mb-6"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className="w-5 h-5 shrink-0 mt-0.5 text-[var(--ink)]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <h2
                  id="production-safety-heading"
                  className="font-display text-base font-bold text-[var(--ink)] mb-1"
                >
                  Production &amp; Safety Notices
                </h2>
                <p className="text-sm text-[var(--ink)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                  {productionNotesStr}
                </p>
              </div>
            </div>
          </section>
        ) : null}

        {/* Quick-Lookup & Urgent Call Briefing Bar (Screen Only) */}
        <section
          aria-labelledby="quick-lookup-heading"
          className="no-print border-2 border-[var(--ink)] bg-[#fff1bf] p-4 mb-6 space-y-3 neo-shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2
              id="quick-lookup-heading"
              className="font-display text-base font-bold flex items-center gap-2 text-[var(--ink)]"
            >
              <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>In a Hurry? Find Your Call &amp; Location</span>
            </h2>

            <nav aria-label="Jump to call sheet section" className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => scrollToSection('shooting-schedule-heading')}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Schedule</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('cast-schedule-heading')}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                <span>Cast</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('location-info-heading')}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                <span>Locations</span>
              </button>
            </nav>
          </div>

          {sortedCast.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--ink-subtle)]">
                Filter by cast member for instant call time &amp; reporting address:
              </div>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter schedule by cast member">
                <button
                  type="button"
                  onClick={() => setSelectedActorKey(null)}
                  aria-pressed={selectedActor === null}
                  className={`neo-btn neo-btn-sm ${
                    selectedActor === null ? 'neo-btn-gold' : 'neo-btn-paper'
                  }`}
                >
                  <span>All</span>
                </button>
                {sortedCast.map((member, idx) => {
                  const key = getActorKey(member, idx);
                  const isActive = selectedActorEntry?.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedActorKey(isActive ? null : key)}
                      aria-pressed={isActive}
                      className={`neo-btn neo-btn-sm ${
                        isActive ? 'neo-btn-gold' : 'neo-btn-paper'
                      }`}
                    >
                      <span>
                        {member.actorName} ({member.characterName})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {selectedActor ? (
            <div
              role="region"
              aria-label={`Urgent Call Briefing for ${selectedActor.actorName}`}
              className="neo-card-callout bg-[var(--bg-paper)] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-[var(--ink)]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="neo-badge neo-badge-gold">Urgent Call Briefing</span>
                  <span className="font-display font-bold text-base sm:text-lg">
                    {selectedActor.actorName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedActorKey(null)}
                  className="neo-btn neo-btn-sand neo-btn-sm"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset / Show Full Sheet</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div className="border-2 border-[var(--ink)] bg-[var(--accent-cream)] p-2.5">
                  <div className="text-xs font-bold text-[var(--ink-muted)]">Report At</div>
                  <div className="font-display text-lg font-bold text-[var(--ink)]">
                    {formatTimeDisplay(selectedActor.callTime, activeTimeFormat) ||
                      selectedActor.callTime}
                  </div>
                </div>

                <div className="border-2 border-[var(--ink)] bg-[var(--bg-canvas)]/60 p-2.5 min-w-0">
                  <div className="text-xs font-bold text-[var(--ink-muted)]">Role</div>
                  <div className="font-display font-bold text-base break-words [overflow-wrap:anywhere]">
                    {selectedActor.characterName}
                  </div>
                </div>

                <div className="border-2 border-[var(--ink)] bg-[var(--bg-canvas)]/60 p-2.5 min-w-0">
                  <div className="text-xs font-bold text-[var(--ink-muted)]">
                    First Assigned Scene &amp; Time
                  </div>
                  <div className="font-display font-bold text-base break-words [overflow-wrap:anywhere]">
                    {firstAssignedFullScene
                      ? `Sc. ${firstAssignedFullScene.sceneNumber} at ${
                          formatTimeDisplay(firstAssignedFullScene.scheduledTime, activeTimeFormat) ||
                          firstAssignedFullScene.scheduledTime
                        }`
                      : 'No scenes assigned yet'}
                  </div>
                </div>

                <div className="border-2 border-[var(--ink)] bg-[var(--bg-canvas)]/60 p-2.5 min-w-0 space-y-1.5">
                  <div className="text-xs font-bold text-[var(--ink-muted)]">Where to Report</div>
                  <div className="font-display font-bold text-sm break-words [overflow-wrap:anywhere]">
                    {briefingLocation || 'Main Shooting Location'}
                  </div>
                  {briefingAddress ? (
                    <div className="text-xs text-[var(--ink-subtle)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                      {briefingAddress}
                    </div>
                  ) : null}
                  {briefingCopyText ? (
                    <button
                      type="button"
                      onClick={() => handleCopyAddress('briefing', briefingCopyText)}
                      aria-label={`Copy reporting address for ${selectedActor.actorName}`}
                      className="neo-btn neo-btn-mint neo-btn-sm"
                    >
                      {copiedKey === 'briefing' ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy Address</span>
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* B. Daily Shooting Schedule */}
        <section aria-labelledby="shooting-schedule-heading" className="mb-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3 border-b-2 border-[var(--ink)]">
            <h2
              id="shooting-schedule-heading"
              className="font-display text-lg sm:text-xl font-bold flex items-center gap-2"
            >
              <Film className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>Daily Shooting Schedule</span>
            </h2>
            <span className="neo-badge bg-[var(--bg-sand-soft)]">
              {sortedScenes.length} {sortedScenes.length === 1 ? 'Scene' : 'Scenes'}
            </span>
          </div>

          {selectedActor ? (
            <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--ink)] bg-[var(--accent-cream)] px-3.5 py-2 text-sm font-medium">
              <span>
                Showing <strong>{visibleScenes.length}</strong> of{' '}
                <strong>{sortedScenes.length}</strong>{' '}
                {sortedScenes.length === 1 ? 'scene' : 'scenes'} for{' '}
                <strong>{selectedActor.actorName}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedActorKey(null)}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                Show all
              </button>
            </div>
          ) : null}

          {sortedScenes.length === 0 ? (
            <div className="border-2 border-[var(--ink)] bg-[var(--bg-sand-soft)]/50 p-4 text-sm text-[var(--ink-muted)]">
              No scenes scheduled.
            </div>
          ) : (
            <>
              {selectedActor && visibleScenes.length === 0 ? (
                <div className="no-print border-2 border-[var(--ink)] bg-[var(--bg-sand-soft)]/50 p-4 text-sm text-[var(--ink-muted)] mb-3">
                  No scenes assigned to <strong>{selectedActor.actorName}</strong> yet.
                </div>
              ) : null}

              {/* Desktop & Print Table (always prints complete schedule cleanly) */}
              <table
                className={`${
                  selectedActor && visibleScenes.length === 0
                    ? 'hidden print:table'
                    : 'hidden md:table print:table'
                } print-table w-full border-collapse text-left border-2 border-[var(--ink)]`}
              >
                <thead>
                  <tr className="bg-[var(--bg-sand-soft)] border-b-2 border-[var(--ink)]">
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)] w-20">
                      Scene #
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)]">
                      Description
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)] w-28">
                      Shooting Time
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)] w-40">
                      Shooting Location
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)] w-44">
                      Shooting Address
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold w-40">
                      Required Cast
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedScenes.map((scene, index) => {
                    const isMatch = sceneMatchesSelectedActor(scene);
                    const requiredCastList = Array.isArray(scene.requiredCast)
                      ? scene.requiredCast
                      : [];
                    return (
                      <tr
                        key={scene.id || `${scene.sceneNumber}-${index}`}
                        className={`border-b border-[var(--ink)] last:border-b-0 align-top break-inside-avoid ${
                          index % 2 === 1
                            ? 'bg-[var(--bg-canvas)]/40 print:bg-white'
                            : 'bg-[var(--bg-paper)] print:bg-white'
                        } ${selectedActor && !isMatch ? 'hidden print:table-row' : ''}`}
                      >
                        <td className="py-2.5 px-3 font-display font-bold text-sm border-r border-[var(--ink)] whitespace-nowrap">
                          {scene.sceneNumber}
                        </td>
                        <td className="py-2.5 px-3 text-sm border-r border-[var(--ink)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                          {scene.description}
                        </td>
                        <td className="py-2.5 px-3 text-sm font-bold border-r border-[var(--ink)] whitespace-nowrap">
                          {formatTimeDisplay(scene.scheduledTime, activeTimeFormat) ||
                            scene.scheduledTime}
                        </td>
                        <td className="py-2.5 px-3 text-sm font-semibold border-r border-[var(--ink)] break-words [overflow-wrap:anywhere]">
                          {scene.resolvedLocation}
                          {!scene.useMainLocation ? (
                            <span className="block mt-1 text-xs font-bold text-[var(--ink-muted)]">
                              Off-site location
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 text-sm text-[var(--ink-subtle)] border-r border-[var(--ink)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                          {scene.resolvedAddress}
                        </td>
                        <td className="py-2.5 px-3 text-sm">
                          {requiredCastList.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {requiredCastList.map((rc, rcIdx) => (
                                <span
                                  key={rc.id || `${rc.actorName}-${rcIdx}`}
                                  title={
                                    rc.characterName
                                      ? `${rc.actorName} (${rc.characterName})`
                                      : rc.actorName
                                  }
                                  className="inline-flex items-center px-1.5 py-0.5 text-xs font-bold bg-[var(--bg-sand-soft)] border border-[var(--ink)]"
                                >
                                  {rc.actorName}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--ink-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobile Stacked Scene Cards */}
              <div className="md:hidden print:hidden space-y-3">
                {visibleScenes.map((scene, index) => {
                  const requiredCastList = Array.isArray(scene.requiredCast)
                    ? scene.requiredCast
                    : [];
                  return (
                    <div
                      key={scene.id || `${scene.sceneNumber}-${index}`}
                      className="border-2 border-[var(--ink)] bg-[var(--bg-paper)] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="neo-badge neo-badge-gold font-display">
                          Scene {scene.sceneNumber}
                        </span>
                        <span className="neo-badge bg-[var(--bg-sand-soft)]">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {formatTimeDisplay(scene.scheduledTime, activeTimeFormat) ||
                              scene.scheduledTime}
                          </span>
                        </span>
                      </div>
                      <p className="text-sm font-medium whitespace-pre-line break-words [overflow-wrap:anywhere]">
                        {scene.description}
                      </p>
                      <div className="pt-2 border-t border-[var(--rule)] text-xs flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[var(--ink-muted)]">Cast:</span>
                        {requiredCastList.length > 0 ? (
                          requiredCastList.map((rc, rcIdx) => (
                            <span
                              key={rc.id || `${rc.actorName}-${rcIdx}`}
                              className="inline-flex items-center px-1.5 py-0.5 text-xs font-bold bg-[var(--bg-sand-soft)] border border-[var(--ink)]"
                            >
                              {rc.actorName}
                            </span>
                          ))
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </div>
                      <div className="pt-2 border-t border-[var(--rule)] text-xs space-y-0.5">
                        <div className="font-bold text-[var(--ink)] break-words [overflow-wrap:anywhere]">
                          {scene.resolvedLocation}
                          {!scene.useMainLocation ? ' (Off-site)' : ''}
                        </div>
                        <div className="text-[var(--ink-subtle)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                          {scene.resolvedAddress}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* C. Cast Reporting Schedule */}
        <section aria-labelledby="cast-schedule-heading" className="mb-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3 border-b-2 border-[var(--ink)]">
            <h2
              id="cast-schedule-heading"
              className="font-display text-lg sm:text-xl font-bold flex items-center gap-2"
            >
              <Users className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>Cast Reporting Schedule</span>
            </h2>
            <span className="neo-badge bg-[var(--bg-sand-soft)]">
              {sortedCast.length} {sortedCast.length === 1 ? 'Cast Member' : 'Cast Members'}
            </span>
          </div>

          {selectedActor ? (
            <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--ink)] bg-[var(--accent-cream)] px-3.5 py-2 text-sm font-medium">
              <span>
                Showing call for <strong>{selectedActor.actorName}</strong> (1 of{' '}
                {sortedCast.length})
              </span>
              <button
                type="button"
                onClick={() => setSelectedActorKey(null)}
                className="neo-btn neo-btn-paper neo-btn-sm"
              >
                Show all
              </button>
            </div>
          ) : null}

          {sortedCast.length === 0 ? (
            <div className="print-keep border-2 border-[var(--ink)] bg-[var(--bg-sand-soft)]/60 p-4 text-sm font-medium text-[var(--ink-muted)]">
              No cast members scheduled yet.
            </div>
          ) : (
            <>
              {/* Desktop & Print Table (always prints complete cast cleanly) */}
              <table className="hidden md:table print:table print-table w-full border-collapse text-left border-2 border-[var(--ink)]">
                <thead>
                  <tr className="bg-[var(--bg-sand-soft)] border-b-2 border-[var(--ink)]">
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)]">
                      Actor Name
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)]">
                      Character
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold border-r border-[var(--ink)] w-44">
                      Individual Reporting Time
                    </th>
                    <th className="py-2.5 px-3 font-display text-sm font-bold">
                      Assigned Scene Numbers
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedCast.map((member, index) => {
                    const key = getActorKey(member, index);
                    const isMatch = !selectedActor || selectedActorEntry?.key === key;
                    return (
                      <tr
                        key={key}
                        className={`border-b border-[var(--ink)] last:border-b-0 align-top break-inside-avoid ${
                          index % 2 === 1
                            ? 'bg-[var(--bg-canvas)]/40 print:bg-white'
                            : 'bg-[var(--bg-paper)] print:bg-white'
                        } ${!isMatch ? 'hidden print:table-row' : ''}`}
                      >
                        <td className="py-2.5 px-3 font-display font-bold text-sm border-r border-[var(--ink)] break-words [overflow-wrap:anywhere]">
                          {member.actorName}
                        </td>
                        <td className="py-2.5 px-3 text-sm font-medium border-r border-[var(--ink)] break-words [overflow-wrap:anywhere]">
                          {member.characterName}
                        </td>
                        <td className="py-2.5 px-3 text-sm font-bold border-r border-[var(--ink)] whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 bg-[var(--accent-cream)] border border-[var(--ink)]">
                            {formatTimeDisplay(member.callTime, activeTimeFormat) ||
                              member.callTime}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-sm">
                          {member.assignedScenes.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {member.assignedScenes.map((sc, scIdx) => (
                                <span
                                  key={sc.id || `${sc.sceneNumber}-${scIdx}`}
                                  title={
                                    sc.scheduledTime
                                      ? `Scene ${sc.sceneNumber} (${formatTimeDisplay(sc.scheduledTime, activeTimeFormat)})`
                                      : `Scene ${sc.sceneNumber}`
                                  }
                                  className="inline-flex items-center px-2 py-0.5 text-xs font-bold bg-[var(--bg-sand-soft)] border border-[var(--ink)]"
                                >
                                  Sc. {sc.sceneNumber}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--ink-muted)]">No scenes assigned</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobile Stacked Cast Cards */}
              <div className="md:hidden print:hidden space-y-3">
                {(selectedActor ? [selectedActor] : sortedCast).map((member, index) => (
                  <div
                    key={getActorKey(member, index)}
                    className="border-2 border-[var(--ink)] bg-[var(--bg-paper)] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display font-bold text-base flex items-center gap-1.5 break-words [overflow-wrap:anywhere]">
                          <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{member.actorName}</span>
                        </div>
                        <div className="text-sm text-[var(--ink-subtle)] break-words [overflow-wrap:anywhere]">
                          as {member.characterName}
                        </div>
                      </div>
                      <span className="neo-badge neo-badge-cream shrink-0">
                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {formatTimeDisplay(member.callTime, activeTimeFormat) || member.callTime}
                        </span>
                      </span>
                    </div>

                    <div className="pt-2 border-t border-[var(--rule)]">
                      <div className="text-xs font-bold text-[var(--ink-muted)] mb-1">
                        Assigned Scenes
                      </div>
                      {member.assignedScenes.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {member.assignedScenes.map((sc, scIdx) => (
                            <span
                              key={sc.id || `${sc.sceneNumber}-${scIdx}`}
                              className="inline-flex items-center px-2 py-0.5 text-xs font-bold bg-[var(--bg-sand-soft)] border border-[var(--ink)]"
                            >
                              Sc. {sc.sceneNumber}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--ink-muted)]">No scenes assigned</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* D. Location & Logistics Information */}
        <section aria-labelledby="location-info-heading" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3 border-b-2 border-[var(--ink)]">
            <h2
              id="location-info-heading"
              className="font-display text-lg sm:text-xl font-bold flex items-center gap-2"
            >
              <MapPin className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>Location &amp; Logistics Information</span>
            </h2>
          </div>

          <div className="space-y-3">
            <div className="print-keep border-2 border-[var(--ink)] bg-[var(--bg-sand-soft)]/50 print:bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="font-display font-bold text-base break-words [overflow-wrap:anywhere]">
                  {mainLocation || 'Main Shooting Location'}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="neo-badge neo-badge-mint">Primary Base / Main Location</span>
                  {mainCopyText ? (
                    <button
                      type="button"
                      onClick={() => handleCopyAddress('loc-main', mainCopyText)}
                      aria-label={`Copy address for ${mainLocation || 'Main Shooting Location'}`}
                      className="no-print neo-btn neo-btn-paper neo-btn-sm"
                    >
                      {copiedKey === 'loc-main' ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy Address</span>
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="text-sm text-[var(--ink-subtle)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                {mainAddress || 'Address not specified'}
              </p>
            </div>

            {additionalLocations.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {additionalLocations.map((loc, index) => {
                  const locCopyText = safeStr(loc.address) || safeStr(loc.location);
                  const copyId = `loc-extra-${index}`;
                  return (
                    <div
                      key={`${loc.location}-${index}`}
                      className="print-keep border-2 border-[var(--ink)] bg-[var(--bg-paper)] print:bg-white p-3.5 min-w-0 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="font-display font-bold text-sm sm:text-base break-words [overflow-wrap:anywhere]">
                          {loc.location}
                        </span>
                        {Array.isArray(loc.sceneNumbers) && loc.sceneNumbers.length > 0 ? (
                          <span className="neo-badge bg-[var(--accent-cream)] text-xs">
                            Scenes: {loc.sceneNumbers.join(', ')}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm text-[var(--ink-subtle)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                        {loc.address}
                      </p>
                      {locCopyText ? (
                        <div>
                          <button
                            type="button"
                            onClick={() => handleCopyAddress(copyId, locCopyText)}
                            aria-label={`Copy address for ${loc.location || 'additional location'}`}
                            className="no-print neo-btn neo-btn-paper neo-btn-sm"
                          >
                            {copiedKey === copyId ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copy Address</span>
                              </>
                            )}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
                All scheduled scenes are filming at the main shooting location above.
              </p>
            )}

            {parkingInfoStr || hospitalInfoStr ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {parkingInfoStr ? (
                  <div className="print-keep border-2 border-[var(--ink)] bg-[var(--bg-paper)] print:bg-white p-3.5 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-muted)]">
                      <Car className="w-4 h-4 shrink-0 text-[var(--ink)]" aria-hidden="true" />
                      <span>Parking / Base Camp</span>
                    </div>
                    <p className="text-sm text-[var(--ink)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                      {parkingInfoStr}
                    </p>
                  </div>
                ) : null}

                {hospitalInfoStr ? (
                  <div className="print-keep border-2 border-[var(--ink)] bg-[var(--danger-bg)]/50 print:bg-white p-3.5 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--danger-ink)]">
                      <Hospital className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Nearest Hospital / Emergency</span>
                    </div>
                    <p className="text-sm font-medium text-[var(--ink)] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                      {hospitalInfoStr}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {/* Compact Document Footer */}
        <footer className="print-keep border-t-2 border-[var(--ink)] pt-3 mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <div className="font-medium">
            SetSync Call Sheet{generatedDisplay ? ` · Snapshot generated ${generatedDisplay}` : ''}
          </div>
          <div>
            Read-only schedule snapshot · Contact production office for any updates on set.
          </div>
        </footer>
      </article>
    </div>
  );
}

export default CallSheetPreview;
