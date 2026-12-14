import { afterEach, describe, expect, it, vi } from 'vitest';

const { pdfSaveControl } = vi.hoisted(() => ({
  pdfSaveControl: { intercept: false, spy: vi.fn() },
}));

vi.mock('jspdf', async (importOriginal) => {
  const actual = await importOriginal();
  const RealJsPDF = actual.jsPDF;
  function WrappedJsPDF(...args) {
    const instance = new RealJsPDF(...args);
    const originalSave = instance.save.bind(instance);
    instance.save = (...saveArgs) => {
      if (pdfSaveControl.intercept) {
        pdfSaveControl.spy(...saveArgs);
        return instance;
      }
      return originalSave(...saveArgs);
    };
    return instance;
  }
  WrappedJsPDF.prototype = RealJsPDF.prototype;
  return { ...actual, jsPDF: WrappedJsPDF };
});
import {
  compareTimesChronologically,
  formatDateDisplay,
  formatTime12h,
  formatTimeDisplay,
  getTodayLocalIsoDate,
  parseTimeStringTo24h,
  sortCastChronologically,
  sortScenesChronologically,
  timeToMinutes,
} from '../timeUtils.js';
import {
  normalizeSceneNumber,
  validateCastInput,
  validateForGeneration,
  validateSceneInput,
  validateShootDetails,
} from '../validation.js';
import {
  clearAllLocalData,
  createEmptyDraft,
  deleteShootHistoryEntry,
  DRAFT_STORAGE_KEY,
  duplicateShootHistoryEntry,
  exportDraftJson,
  generateStableId,
  HISTORY_STORAGE_KEY,
  importDraftFromJson,
  loadDraft,
  loadPreferences,
  loadShootHistory,
  loadSnapshot,
  MAX_HISTORY_ENTRIES,
  normalizeDraft,
  PREFS_STORAGE_KEY,
  saveDraft,
  savePreferences,
  saveSnapshot,
  SNAPSHOT_STORAGE_KEY,
  upsertShootHistoryEntry,
} from '../storage.js';
import {
  buildCallSheetSnapshot,
  computeDraftSignature,
  isSnapshotOutdated,
} from '../callSheetGenerator.js';
import {
  buildShareUrl,
  buildShareUrlAsync,
  COMPRESSED_V2_PREFIX,
  COMPACT_V2_PREFIX,
  decodeUtf8Base64Url,
  encodeBytesToBase64Url,
  encodeUtf8Base64Url,
  extractShareTokenFromHash,
  parseAndValidateShareToken,
  parseAndValidateShareTokenAsync,
  SHARE_HASH_PREFIX,
  URL_HARD_MAX_LENGTH,
  URL_SOFT_WARN_LENGTH,
} from '../shareUtils.js';
import {
  normalizeAiScheduleExtraction,
  parsePlainTextScenes,
} from '../sceneImportParser.js';
import handler, {
  extractScheduleFromPayload,
  GROQ_IMAGE_MODEL,
  GROQ_IMAGE_MODELS,
  GROQ_TEXT_MODEL,
  GROQ_TEXT_MODELS,
} from '../../../api/extract-schedule.js';
import {
  buildCallSheetPdfFilename,
  downloadCallSheetPdf,
  generateCallSheetPdf,
} from '../pdfExport.js';

function createValidDraft() {
  return {
    schemaVersion: 1,
    shoot: {
      productionName: 'Project Alpha',
      shootDate: '2026-12-20',
      generalCallTime: '07:00',
      mainLocation: 'Stage 4 Studios',
      mainAddress: '100 Cinema Way, Mumbai 400053',
      contactName: 'Riya Kapoor',
      contactPhone: '+91 98200 12345',
    },
    scenes: [
      {
        id: 'scene_2',
        sceneNumber: '02',
        description: 'Rooftop confrontation',
        scheduledTime: '14:30',
        useMainLocation: false,
        location: 'Pier 9 Warehouse',
        address: '42 Harbor Road',
      },
      {
        id: 'scene_1',
        sceneNumber: '01',
        description: 'Hero enters loft',
        scheduledTime: '08:00',
        useMainLocation: true,
        location: '',
        address: '',
      },
    ],
    cast: [
      {
        id: 'cast_2',
        actorName: 'Vikram Rao',
        characterName: 'Antagonist',
        callTime: '12:00',
        sceneIds: ['scene_2'],
      },
      {
        id: 'cast_1',
        actorName: 'Asha Mehta',
        characterName: 'Protagonist',
        callTime: '06:30',
        sceneIds: ['scene_2', 'scene_1'],
      },
    ],
  };
}

describe('timeUtils', () => {
  it('formats valid YYYY-MM-DD dates without timezone shift and rejects invalid dates', () => {
    expect(formatDateDisplay('2026-12-20')).toBe('Sun, 20 Dec 2026');
    expect(formatDateDisplay('2026-01-01')).toBe('Thu, 01 Jan 2026');
    expect(formatDateDisplay('2024-02-29')).toBe('Thu, 29 Feb 2024');

    expect(formatDateDisplay('2026-02-30')).toBe('');
    expect(formatDateDisplay('2026-13-01')).toBe('');
    expect(formatDateDisplay('2026-04-31')).toBe('');
    expect(formatDateDisplay('2026-12-2')).toBe('');
    expect(formatDateDisplay('')).toBe('');
    expect(formatDateDisplay(null)).toBe('');
  });

  it('formats 24h HH:mm across midnight, noon, and PM boundaries', () => {
    expect(formatTime12h('00:00')).toBe('12:00 AM');
    expect(formatTime12h('00:15')).toBe('12:15 AM');
    expect(formatTime12h('07:00')).toBe('07:00 AM');
    expect(formatTime12h('12:00')).toBe('12:00 PM');
    expect(formatTime12h('14:30')).toBe('02:30 PM');
    expect(formatTime12h('23:59')).toBe('11:59 PM');

    expect(formatTime12h('24:00')).toBe('');
    expect(formatTime12h('12:60')).toBe('');
    expect(formatTime12h('7:00')).toBe('');
    expect(formatTime12h('invalid')).toBe('');
  });

  it('converts times to minutes and compares chronologically with Infinity for invalid values', () => {
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('07:30')).toBe(450);
    expect(timeToMinutes('23:59')).toBe(1439);
    expect(timeToMinutes('25:00')).toBe(Infinity);

    expect(compareTimesChronologically('08:00', '14:00')).toBe(-1);
    expect(compareTimesChronologically('14:00', '08:00')).toBe(1);
    expect(compareTimesChronologically('09:15', '09:15')).toBe(0);
    expect(compareTimesChronologically('bad', 'also-bad')).toBe(0);
    expect(compareTimesChronologically('23:59', 'bad')).toBe(-1);
  });

  it('sorts scenes and cast independently in chronological order while preserving ties', () => {
    const scenes = [
      { id: 's3', sceneNumber: '03', scheduledTime: '18:00' },
      { id: 's1a', sceneNumber: '01A', scheduledTime: '08:00' },
      { id: 's2', sceneNumber: '02', scheduledTime: '12:00' },
      { id: 's1b', sceneNumber: '01B', scheduledTime: '08:00' },
    ];
    const sortedScenes = sortScenesChronologically(scenes);

    expect(sortedScenes.map((s) => s.id)).toEqual(['s1a', 's1b', 's2', 's3']);
    // Does not mutate input
    expect(scenes.map((s) => s.id)).toEqual(['s3', 's1a', 's2', 's1b']);

    const cast = [
      { id: 'c3', actorName: 'C', callTime: '15:00' },
      { id: 'c1a', actorName: 'A1', callTime: '06:30' },
      { id: 'c1b', actorName: 'A2', callTime: '06:30' },
      { id: 'c2', actorName: 'B', callTime: '09:00' },
    ];
    const sortedCast = sortCastChronologically(cast);
    expect(sortedCast.map((c) => c.id)).toEqual(['c1a', 'c1b', 'c2', 'c3']);
    expect(cast.map((c) => c.id)).toEqual(['c3', 'c1a', 'c1b', 'c2']);
  });

  it('parses flexible time strings strictly into 24h HH:mm or null', () => {
    expect(parseTimeStringTo24h('08:00 AM')).toBe('08:00');
    expect(parseTimeStringTo24h('8:00 am')).toBe('08:00');
    expect(parseTimeStringTo24h('2 PM')).toBe('14:00');
    expect(parseTimeStringTo24h('12:00 AM')).toBe('00:00');
    expect(parseTimeStringTo24h('12:00 PM')).toBe('12:00');
    expect(parseTimeStringTo24h('14:30')).toBe('14:30');
    expect(parseTimeStringTo24h('0830')).toBe('08:30');
    expect(parseTimeStringTo24h('2359')).toBe('23:59');

    expect(parseTimeStringTo24h('13:00 PM')).toBeNull();
    expect(parseTimeStringTo24h('0:00 AM')).toBeNull();
    expect(parseTimeStringTo24h('24:00')).toBeNull();
    expect(parseTimeStringTo24h('12:60')).toBeNull();
    expect(parseTimeStringTo24h('0899')).toBeNull();
    expect(parseTimeStringTo24h('not a time')).toBeNull();
    expect(parseTimeStringTo24h('')).toBeNull();
  });
});

describe('validation', () => {
  it('normalizes scene numbers ignoring surrounding spaces, extra spaces, and case', () => {
    expect(normalizeSceneNumber('  Scene   1A ')).toBe('scene 1a');
    expect(normalizeSceneNumber(null)).toBe('');
  });

  it('validates shoot details including optional phone sanity check', () => {
    const valid = validateShootDetails(createValidDraft().shoot);
    expect(valid.isValid).toBe(true);
    expect(valid.errors).toEqual({});

    const noPhone = validateShootDetails({
      ...createValidDraft().shoot,
      contactName: '',
      contactPhone: '',
    });
    expect(noPhone.isValid).toBe(true);

    const badFields = validateShootDetails({
      productionName: '   ',
      shootDate: '2026-02-30',
      generalCallTime: '25:00',
      mainLocation: '',
      mainAddress: '',
      contactPhone: '123',
    });
    expect(badFields.isValid).toBe(false);
    expect(badFields.errors.productionName).toBeTruthy();
    expect(badFields.errors.shootDate).toBeTruthy();
    expect(badFields.errors.generalCallTime).toBeTruthy();
    expect(badFields.errors.mainLocation).toBeTruthy();
    expect(badFields.errors.mainAddress).toBeTruthy();
    expect(badFields.errors.contactPhone).toBeTruthy();
  });

  it('validates scene uniqueness case/whitespace-insensitively and requires off-site location+address', () => {
    const existing = [
      {
        id: 'scene_1',
        sceneNumber: '1A',
        description: 'Existing scene',
        scheduledTime: '08:00',
        useMainLocation: true,
      },
    ];

    const duplicate = validateSceneInput(
      {
        sceneNumber: '  1a ',
        description: 'Duplicate test',
        scheduledTime: '09:00',
        useMainLocation: true,
      },
      existing,
      null
    );
    expect(duplicate.isValid).toBe(false);
    expect(duplicate.errors.sceneNumber).toBeTruthy();

    // Editing the same scene ID should allow keeping its own sceneNumber
    const editingSame = validateSceneInput(
      {
        sceneNumber: '1a',
        description: 'Updated description',
        scheduledTime: '09:00',
        useMainLocation: true,
      },
      existing,
      'scene_1'
    );
    expect(editingSame.isValid).toBe(true);

    // Off-site scene missing location or address
    const missingOffSite = validateSceneInput(
      {
        sceneNumber: '02',
        description: 'Harbor fight',
        scheduledTime: '14:00',
        useMainLocation: false,
        location: 'Pier 9',
        address: '   ',
      },
      existing,
      null
    );
    expect(missingOffSite.isValid).toBe(false);
    expect(missingOffSite.errors.address).toBeTruthy();
    expect(missingOffSite.errors.location).toBeUndefined();
  });

  it('validates cast input with optional sceneIds', () => {
    expect(
      validateCastInput({
        actorName: 'Asha Mehta',
        characterName: 'Lead',
        callTime: '06:30',
      }).isValid
    ).toBe(true);

    const invalid = validateCastInput({
      actorName: '',
      characterName: '',
      callTime: '99:00',
    });
    expect(invalid.isValid).toBe(false);
    expect(invalid.errors.actorName).toBeTruthy();
    expect(invalid.errors.characterName).toBeTruthy();
    expect(invalid.errors.callTime).toBeTruthy();
  });

  it('gates generation on 0 scenes, open edits, duplicates, and off-site locations while allowing 0 cast', () => {
    const draftNoCast = { ...createValidDraft(), cast: [] };
    const passNoCast = validateForGeneration(draftNoCast);
    expect(passNoCast.isValid).toBe(true);
    expect(passNoCast.summaryErrors).toEqual([]);

    const draftNoScenes = { ...createValidDraft(), scenes: [] };
    const failNoScenes = validateForGeneration(draftNoScenes);
    expect(failNoScenes.isValid).toBe(false);
    expect(failNoScenes.scheduleErrors.scenes).toMatch(/at least one scene/i);

    const failOpenSceneEdit = validateForGeneration(createValidDraft(), {
      editingScene: true,
      editingCast: false,
    });
    expect(failOpenSceneEdit.isValid).toBe(false);
    expect(failOpenSceneEdit.scheduleErrors.editingScene).toMatch(/save or cancel/i);

    const failOpenCastEdit = validateForGeneration(createValidDraft(), {
      editingScene: false,
      editingCast: true,
    });
    expect(failOpenCastEdit.isValid).toBe(false);
    expect(failOpenCastEdit.scheduleErrors.editingCast).toMatch(/save or cancel/i);

    const dupDraft = createValidDraft();
    dupDraft.scenes.push({
      id: 'scene_3',
      sceneNumber: ' 01 ',
      description: 'Dup',
      scheduledTime: '16:00',
      useMainLocation: true,
    });
    const failDup = validateForGeneration(dupDraft);
    expect(failDup.isValid).toBe(false);
    expect(failDup.scheduleErrors.duplicateScenes).toBeTruthy();
  });
});

describe('storage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('exposes exact storage keys, empty draft factory, and unique ID generator', () => {
    expect(DRAFT_STORAGE_KEY).toBe('setsync_draft_v1');
    expect(SNAPSHOT_STORAGE_KEY).toBe('setsync_snapshot_v1');
    expect(createEmptyDraft().schemaVersion).toBe(1);

    const id1 = generateStableId('scene');
    const id2 = generateStableId('scene');
    expect(id1).toMatch(/^scene_/);
    expect(id1).not.toBe(id2);
  });

  it('normalizes partial/malformed drafts, deduplicates IDs, and prunes dangling sceneIds', () => {
    const normalized = normalizeDraft({
      shoot: { productionName: 'Indie Film', shootDate: 123 },
      scenes: [
        null,
        { id: 's1', sceneNumber: '1', description: 'Intro', scheduledTime: '08:00', useMainLocation: 'false' },
        { id: 's1', sceneNumber: '2', description: 'Duplicate ID', scheduledTime: '09:00' },
      ],
      cast: [
        {
          id: 'c1',
          actorName: 'Actor',
          characterName: 'Role',
          callTime: '07:00',
          sceneIds: ['s1', 'dangling_id', 's1'],
        },
      ],
    });

    expect(normalized.schemaVersion).toBe(1);
    expect(normalized.scenes).toHaveLength(2);
    expect(normalized.scenes[0].id).toBe('s1');
    expect(normalized.scenes[0].useMainLocation).toBe(false);
    expect(normalized.scenes[1].id).not.toBe('s1');
    expect(normalized.scenes[1].useMainLocation).toBe(true);
    expect(normalized.cast[0].sceneIds).toEqual(['s1']);
  });

  it('saves and loads drafts & snapshots and clears all local data', () => {
    const draft = createValidDraft();
    expect(saveDraft(draft).ok).toBe(true);
    const loaded = loadDraft();
    expect(loaded.storageAvailable).toBe(true);
    expect(loaded.recoveredFromError).toBe(false);
    expect(loaded.draft.shoot.productionName).toBe('Project Alpha');

    const snapshot = buildCallSheetSnapshot(draft);
    expect(saveSnapshot(snapshot).ok).toBe(true);
    expect(loadSnapshot()?.shoot.productionName).toBe('Project Alpha');

    expect(clearAllLocalData().ok).toBe(true);
    expect(loadSnapshot()).toBeNull();
    expect(loadDraft().draft).toEqual(createEmptyDraft());
  });

  it('recovers gracefully from malformed JSON and storage exceptions', () => {
    localStorage.setItem(DRAFT_STORAGE_KEY, '{corrupted json');
    const recovered = loadDraft();
    expect(recovered.storageAvailable).toBe(true);
    expect(recovered.recoveredFromError).toBe(true);
    expect(recovered.draft).toEqual(createEmptyDraft());

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    const unavailable = loadDraft();
    expect(unavailable.storageAvailable).toBe(false);
    expect(unavailable.recoveredFromError).toBe(false);
    expect(saveDraft(createEmptyDraft()).ok).toBe(false);
    expect(loadSnapshot()).toBeNull();
    expect(saveSnapshot({}).ok).toBe(false);
  });

  it('sanitizes malformed nested fields in setsync_snapshot_v1 and returns null for invalid top-level snapshots', () => {
    localStorage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        generatedAt: { invalid: true },
        shoot: {
          productionName: 'Tampered Film',
          shootDate: '2026-12-20',
          generalCallTime: '07:00',
          mainLocation: 'Stage A',
          mainAddress: '100 Main St',
          contactName: { nested: 'obj' },
          contactPhone: 9876543210,
        },
        scenes: [
          null,
          {
            id: 'dup_id',
            sceneNumber: '01',
            description: 'First',
            scheduledTime: '08:00',
            useMainLocation: 'false',
            location: 'Pier 9',
            address: '42 Dock Rd',
          },
          {
            id: 'dup_id',
            sceneNumber: '02',
            description: 'Second',
            scheduledTime: '09:00',
            useMainLocation: true,
          },
        ],
        cast: [
          'not-an-object',
          {
            id: 'cast_dup',
            actorName: 'Asha',
            characterName: 'Lead',
            callTime: '06:30',
            sceneIds: ['dup_id', 'dangling_id'],
          },
          {
            id: 'cast_dup',
            actorName: 'Vikram',
            characterName: 'Rival',
            callTime: '08:00',
            sceneIds: [],
          },
        ],
        locations: 'broken',
      })
    );

    const loaded = loadSnapshot();
    expect(loaded).not.toBeNull();
    expect(typeof loaded.generatedAt).toBe('string');
    expect(typeof loaded.shoot.contactName).toBe('string');
    expect(loaded.shoot.contactName).toBe('');
    expect(loaded.shoot.contactPhone).toBe('9876543210');
    expect(loaded.scenes).toHaveLength(2);
    expect(loaded.scenes[0].useMainLocation).toBe(false);
    expect(loaded.scenes[0].resolvedLocation).toBe('Pier 9');
    expect(loaded.scenes[1].id).not.toBe(loaded.scenes[0].id);
    expect(loaded.cast).toHaveLength(2);
    expect(loaded.cast[1].id).not.toBe(loaded.cast[0].id);
    expect(loaded.cast[0].sceneIds).toEqual(['dup_id']);
    expect(loaded.locations.main).toEqual({ name: 'Stage A', address: '100 Main St' });
    expect(loaded.locations.additional).toEqual([]);

    localStorage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, shoot: 'invalid', scenes: [], cast: [] })
    );
    expect(loadSnapshot()).toBeNull();
  });
});

describe('callSheetGenerator', () => {
  it('computes canonical signature immune to whitespace padding and key order, and detects staleness', () => {
    const draftA = createValidDraft();
    const snapshot = buildCallSheetSnapshot(draftA);
    expect(isSnapshotOutdated(draftA, null)).toBe(false);
    expect(isSnapshotOutdated(draftA, snapshot)).toBe(false);

    // Whitespace padding & reordered shoot keys should NOT trigger staleness
    const draftSameMeaning = {
      schemaVersion: 1,
      shoot: {
        contactPhone: '  +91 98200 12345 ',
        contactName: 'Riya Kapoor  ',
        mainAddress: ' 100 Cinema Way, Mumbai 400053 ',
        mainLocation: ' Stage 4 Studios ',
        generalCallTime: '07:00',
        shootDate: '2026-12-20',
        productionName: '  Project Alpha  ',
      },
      scenes: draftA.scenes.map((s) => ({ ...s, description: `  ${s.description} ` })),
      cast: draftA.cast.map((c) => ({ ...c, sceneIds: [...c.sceneIds].reverse() })),
    };

    expect(computeDraftSignature(draftSameMeaning)).toBe(computeDraftSignature(draftA));
    expect(isSnapshotOutdated(draftSameMeaning, snapshot)).toBe(false);

    // Real edit triggers staleness
    const edited = createValidDraft();
    edited.shoot.generalCallTime = '06:30';
    expect(isSnapshotOutdated(edited, snapshot)).toBe(true);
  });

  it('builds chronologically sorted snapshot resolving locations, deduplicating additional locations, and ordering cast scenes', () => {
    const draft = createValidDraft();
    draft.scenes.push({
      id: 'scene_3',
      sceneNumber: '03',
      description: 'Second harbor scene',
      scheduledTime: '17:00',
      useMainLocation: false,
      location: 'Pier 9 Warehouse',
      address: '42 Harbor Road',
    });
    draft.cast[1].sceneIds = ['scene_3', 'dangling_99', 'scene_1'];

    const snapshot = buildCallSheetSnapshot(draft);
    expect(snapshot.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(snapshot.generatedAt))).toBe(false);

    // Scenes sorted chronologically: 08:00 (01), 14:30 (02), 17:00 (03)
    expect(snapshot.scenes.map((s) => s.sceneNumber)).toEqual(['01', '02', '03']);
    expect(snapshot.scenes[0].resolvedLocation).toBe('Stage 4 Studios');
    expect(snapshot.scenes[0].resolvedAddress).toBe('100 Cinema Way, Mumbai 400053');
    expect(snapshot.scenes[1].resolvedLocation).toBe('Pier 9 Warehouse');

    // Cast sorted independently: 06:30 (Asha), 12:00 (Vikram)
    expect(snapshot.cast.map((c) => c.actorName)).toEqual(['Asha Mehta', 'Vikram Rao']);
    // Asha's assignedScenes sorted chronologically and dangling ID dropped
    expect(snapshot.cast[0].assignedScenes.map((s) => s.sceneNumber)).toEqual(['01', '03']);

    // Deduplicated additional locations
    expect(snapshot.locations.main).toEqual({
      name: 'Stage 4 Studios',
      address: '100 Cinema Way, Mumbai 400053',
    });
    expect(snapshot.locations.additional).toEqual([
      {
        location: 'Pier 9 Warehouse',
        address: '42 Harbor Road',
        sceneNumbers: ['02', '03'],
      },
    ]);
  });
});

describe('shareUtils', () => {
  it('roundtrips UTF-8 strings with emoji, Devanagari, and accented characters using URL-safe Base64URL', () => {
    const input = 'SetSync 🎬 दृश्य ०१ — Café Résumé Naïve + Mumbai Studios';
    const token = encodeUtf8Base64Url(input);
    expect(token).not.toMatch(/[+/=]/);
    expect(decodeUtf8Base64Url(token)).toBe(input);
  });

  it('builds valid share URLs without sourceSignature and handles warning/hard limits', () => {
    const draft = createValidDraft();
    draft.shoot.productionName = 'Café Mumbai 🎬 दृश्य';
    const snapshot = buildCallSheetSnapshot(draft);

    const res = buildShareUrl(snapshot, 'https://setsync.app/studio/?foo=1#/old');
    expect(res.ok).toBe(true);
    expect(res.warning).toBeNull();
    expect(res.url.startsWith(`https://setsync.app/studio/${SHARE_HASH_PREFIX}`)).toBe(true);

    const token = extractShareTokenFromHash(res.url.slice(res.url.indexOf('#')));
    const parsed = parseAndValidateShareToken(token);
    expect(parsed.ok).toBe(true);
    expect(parsed.snapshot.shoot.productionName).toBe('Café Mumbai 🎬 दृश्य');
    expect(parsed.snapshot.sourceSignature).toBeUndefined();

    // Soft warning > 4000 chars
    const warnDraft = createValidDraft();
    warnDraft.scenes[0].description = 'Long action beat '.repeat(260);
    const warnSnap = buildCallSheetSnapshot(warnDraft);
    const warnRes = buildShareUrl(warnSnap, 'https://setsync.app/');
    expect(warnRes.ok).toBe(true);
    expect(warnRes.urlLength).toBeGreaterThan(URL_SOFT_WARN_LENGTH);
    expect(warnRes.warning).toBeTruthy();

    // Hard rejection > 16000 chars
    const hugeDraft = createValidDraft();
    hugeDraft.scenes[0].description = Array.from({ length: 1400 }, (_, i) => `Beat${i}_xyz`).join(' ');
    const hugeSnap = buildCallSheetSnapshot(hugeDraft);
    const hugeRes = buildShareUrl(hugeSnap, 'https://setsync.app/');
    expect(hugeRes.ok).toBe(false);
    expect(hugeRes.urlLength).toBeGreaterThan(URL_HARD_MAX_LENGTH);
    expect(hugeRes.error).toBeTruthy();
  });

  it('extracts hash tokens cleanly and rejects malformed, truncated, or wrong-version payloads', () => {
    expect(extractShareTokenFromHash('')).toBeNull();
    expect(extractShareTokenFromHash('#/editor')).toBeNull();
    expect(extractShareTokenFromHash('#/share/')).toBe('');
    expect(extractShareTokenFromHash('#/share/abc_123-X?utm_source=wa')).toBe('abc_123-X');
    expect(extractShareTokenFromHash('share/abc_123')).toBe('abc_123');

    expect(parseAndValidateShareToken('').ok).toBe(false);
    expect(parseAndValidateShareToken('not!valid!token').ok).toBe(false);

    const snapshot = buildCallSheetSnapshot(createValidDraft());
    const validRes = buildShareUrl(snapshot, 'https://setsync.app/');
    const validToken = extractShareTokenFromHash(validRes.url.slice(validRes.url.indexOf('#')));
    // Truncated token
    expect(parseAndValidateShareToken(validToken.slice(0, -10)).ok).toBe(false);

    // Wrong schema version
    const wrongVerToken = encodeUtf8Base64Url(JSON.stringify({ ...snapshot, schemaVersion: 2 }));
    expect(parseAndValidateShareToken(wrongVerToken).ok).toBe(false);

    // Empty scenes / malformed cast
    const noScenesToken = encodeUtf8Base64Url(JSON.stringify({ ...snapshot, scenes: [] }));
    expect(parseAndValidateShareToken(noScenesToken).ok).toBe(false);

    const badCastToken = encodeUtf8Base64Url(JSON.stringify({ ...snapshot, cast: 'not-array' }));
    expect(parseAndValidateShareToken(badCastToken).ok).toBe(false);
  });

  it('rejects oversized incoming tokens, deduplicates repeated IDs, and derives locations.additional strictly from validated scenes', () => {
    const oversizedToken = 'A'.repeat(URL_HARD_MAX_LENGTH + 1);
    const oversizedRes = parseAndValidateShareToken(oversizedToken);
    expect(oversizedRes.ok).toBe(false);
    expect(oversizedRes.error).toMatch(/16000|limit/i);

    const baseSnapshot = buildCallSheetSnapshot(createValidDraft());
    const craftedPayload = {
      ...baseSnapshot,
      scenes: [
        { ...baseSnapshot.scenes[0], id: 'same_scene' },
        { ...baseSnapshot.scenes[1], id: 'same_scene' },
      ],
      cast: [
        { ...baseSnapshot.cast[0], id: 'same_cast' },
        { ...baseSnapshot.cast[1], id: 'same_cast' },
      ],
      locations: {
        main: { name: 'Spoofed Main', address: 'Spoofed Address' },
        additional: [
          {
            location: 'Injected Fake Location',
            address: '999 Phishing Blvd',
            sceneNumbers: ['99'],
          },
        ],
      },
    };

    const craftedToken = encodeUtf8Base64Url(JSON.stringify(craftedPayload));
    const parsed = parseAndValidateShareToken(craftedToken);
    expect(parsed.ok).toBe(true);
    expect(parsed.snapshot.scenes[0].id).not.toBe(parsed.snapshot.scenes[1].id);
    expect(parsed.snapshot.cast[0].id).not.toBe(parsed.snapshot.cast[1].id);
    expect(parsed.snapshot.locations.main).toEqual({
      name: 'Stage 4 Studios',
      address: '100 Cinema Way, Mumbai 400053',
    });
    expect(parsed.snapshot.locations.additional).toEqual([
      {
        location: 'Pier 9 Warehouse',
        address: '42 Harbor Road',
        sceneNumbers: ['02'],
      },
    ]);
  });

  it('builds compact c2. and deflate-compressed z2. URLs that are dramatically shorter while keeping legacy v1 decoding compatible', async () => {
    const draft = createValidDraft();
    draft.scenes.push(
      {
        id: 'scene_3',
        sceneNumber: '03',
        description: 'Platform confrontation scene',
        scheduledTime: '11:30',
        useMainLocation: true,
        location: '',
        address: '',
      },
      {
        id: 'scene_4',
        sceneNumber: '04',
        description: 'Final conversation at exit gate',
        scheduledTime: '15:00',
        useMainLocation: true,
        location: '',
        address: '',
      }
    );
    const snapshot = buildCallSheetSnapshot(draft);

    // Compare against legacy v1 uncompressed JSON size
    const legacyV1Url = `https://setsync.app/${SHARE_HASH_PREFIX}${encodeUtf8Base64Url(
      JSON.stringify({ ...snapshot, sourceSignature: undefined })
    )}`;

    const syncRes = buildShareUrl(snapshot, 'https://setsync.app/');
    expect(syncRes.ok).toBe(true);
    expect(syncRes.url).toContain(`${SHARE_HASH_PREFIX}${COMPACT_V2_PREFIX}`);
    expect(syncRes.urlLength).toBeLessThan(legacyV1Url.length);

    const asyncRes = await buildShareUrlAsync(snapshot, 'https://setsync.app/');
    expect(asyncRes.ok).toBe(true);
    expect(asyncRes.urlLength).toBeLessThanOrEqual(syncRes.urlLength);

    if (typeof CompressionStream === 'function') {
      expect(asyncRes.url).toContain(`${SHARE_HASH_PREFIX}${COMPRESSED_V2_PREFIX}`);
    }

    const asyncToken = extractShareTokenFromHash(asyncRes.url.slice(asyncRes.url.indexOf('#')));
    const asyncParsed = await parseAndValidateShareTokenAsync(asyncToken);
    expect(asyncParsed.ok).toBe(true);
    expect(asyncParsed.snapshot.shoot.productionName).toBe('Project Alpha');
    expect(asyncParsed.snapshot.scenes.map((s) => s.sceneNumber)).toEqual(
      snapshot.scenes.map((s) => s.sceneNumber)
    );
    expect(asyncParsed.snapshot.scenes.map((s) => s.sceneNumber)).toEqual([
      '01',
      '03',
      '02',
      '04',
    ]);
    expect(asyncParsed.snapshot.cast[0].assignedScenes.map((s) => s.sceneNumber)).toEqual(['01', '02']);
    expect(asyncParsed.snapshot.locations.additional).toEqual([
      { location: 'Pier 9 Warehouse', address: '42 Harbor Road', sceneNumbers: ['02'] },
    ]);

    // Legacy v1 payload remains supported via both sync & async parsers
    const legacyToken = extractShareTokenFromHash(legacyV1Url.slice(legacyV1Url.indexOf('#')));
    expect(parseAndValidateShareToken(legacyToken).ok).toBe(true);
    expect((await parseAndValidateShareTokenAsync(legacyToken)).ok).toBe(true);

    // Corrupted compressed tokens fail gracefully
    const badCompressed = `${COMPRESSED_V2_PREFIX}${encodeBytesToBase64Url(new Uint8Array([1, 2, 3, 4]))}`;
    expect((await parseAndValidateShareTokenAsync(badCompressed)).ok).toBe(false);
    expect(parseAndValidateShareToken(`${COMPACT_V2_PREFIX}invalid_json`).ok).toBe(false);
  });
});

describe('sceneImportParser', () => {
  it('parses multiple plain-text scene formats and flags duplicates and invalid lines', () => {
    const existingScenes = [{ id: 's1', sceneNumber: '01', description: 'Existing', scheduledTime: '07:00' }];
    const rawText = [
      'Scene 01 - Duplicate existing - 08:00 AM',
      '02 | Hero meets villain | 9:30 AM',
      'Scene 3: Chase sequence (14:00)',
      'Scene 04 - Rooftop talk - 0830',
      '02 | Duplicate inside batch | 11:00 AM',
      'Scene 5 - Bad time - 25:99',
      'Just random notes with no scene or time',
    ].join('\n');

    const result = parsePlainTextScenes(rawText, existingScenes);
    expect(result.validCount).toBe(3);
    expect(result.invalidCount).toBe(4);
    expect(result.items).toHaveLength(7);

    expect(result.items[0].status).toBe('duplicate');
    expect(result.items[1]).toMatchObject({
      valid: true,
      sceneNumber: '02',
      description: 'Hero meets villain',
      scheduledTime: '09:30',
    });
    expect(result.items[2]).toMatchObject({
      valid: true,
      sceneNumber: '3',
      description: 'Chase sequence',
      scheduledTime: '14:00',
    });
    expect(result.items[3]).toMatchObject({
      valid: true,
      sceneNumber: '04',
      description: 'Rooftop talk',
      scheduledTime: '08:30',
    });
    expect(result.items[4].status).toBe('duplicate');
    expect(result.items[5].status).toBe('invalid');
    expect(result.items[6].status).toBe('invalid');
  });

  it('normalizes AI-extracted shoot, scenes (duplicates & off-site flag), and cast cleanly', () => {
    const existingScenes = [
      { id: 's1', sceneNumber: '01', description: 'Existing', scheduledTime: '07:00' },
    ];

    const normalized = normalizeAiScheduleExtraction(
      {
        shoot: {
          productionName: '  Night Runner ',
          shootDate: '2026-12-20',
          generalCallTime: '7:00 am',
          mainLocation: ' Studio B ',
          mainAddress: ' 55 Film City Rd ',
          contactName: ' Meera ',
          contactPhone: '+91 98111 22233',
        },
        scenes: [
          {
            sceneNumber: ' 01 ',
            description: 'Already exists',
            scheduledTime: '08:00 AM',
            location: '',
            address: '',
          },
          {
            sceneNumber: '02',
            description: 'Main stage briefing',
            scheduledTime: '9:30 am',
            location: '',
            address: '',
          },
          {
            sceneNumber: '03',
            description: 'Harbor shootout',
            scheduledTime: '2 PM',
            location: 'Pier 9',
            address: '42 Harbor Rd',
          },
          {
            sceneNumber: '03',
            description: 'Batch duplicate',
            scheduledTime: '15:00',
            location: '',
            address: '',
          },
          {
            sceneNumber: '04',
            description: 'Missing time',
            scheduledTime: 'invalid-time',
          },
        ],
        cast: [
          {
            actorName: 'Asha Mehta',
            characterName: 'Lead',
            callTime: '6:30 am',
            sceneNumbers: ['02', '03', ' 02 '],
          },
          {
            actorName: 'Incomplete Cast',
            characterName: '',
            callTime: '08:00',
            sceneNumbers: ['02'],
          },
        ],
      },
      existingScenes
    );

    expect(normalized.hasShootData).toBe(true);
    expect(normalized.shoot).toEqual({
      productionName: 'Night Runner',
      shootDate: '2026-12-20',
      generalCallTime: '07:00',
      mainLocation: 'Studio B',
      mainAddress: '55 Film City Rd',
      contactName: 'Meera',
      contactPhone: '+91 98111 22233',
    });

    expect(normalized.validSceneCount).toBe(2);
    expect(normalized.invalidSceneCount).toBe(3);
    expect(normalized.scenes[0].status).toBe('duplicate');
    expect(normalized.scenes[1]).toMatchObject({
      valid: true,
      sceneNumber: '02',
      scheduledTime: '09:30',
      useMainLocation: true,
    });
    expect(normalized.scenes[2]).toMatchObject({
      valid: true,
      sceneNumber: '03',
      scheduledTime: '14:00',
      useMainLocation: false,
      location: 'Pier 9',
      address: '42 Harbor Rd',
    });
    expect(normalized.scenes[3].status).toBe('duplicate');
    expect(normalized.scenes[4].status).toBe('invalid');

    expect(normalized.validCastCount).toBe(1);
    expect(normalized.invalidCastCount).toBe(1);
    expect(normalized.cast[0]).toMatchObject({
      valid: true,
      actorName: 'Asha Mehta',
      characterName: 'Lead',
      callTime: '06:30',
      sceneNumbers: ['02', '03'],
    });
    expect(normalized.cast[1].valid).toBe(false);

    // Invalid shootDate in AI response is sanitized to empty string
    const badDate = normalizeAiScheduleExtraction({
      shoot: { shootDate: '2026-02-30', generalCallTime: '99:99' },
      scenes: [],
      cast: [],
    });
    expect(badDate.shoot.shootDate).toBe('');
    expect(badDate.shoot.generalCallTime).toBe('');
  });
});

describe('extractScheduleFromPayload (server endpoint)', () => {
  it('returns 503 when GROQ_API_KEY is missing and 405 on non-POST handler requests', async () => {
    const res = await extractScheduleFromPayload({
      body: { mode: 'text', text: 'Scene 1 - Intro - 08:00 AM' },
      apiKey: '',
    });
    expect(res.status).toBe(503);
    expect(res.data.ok).toBe(false);
    expect(res.data.error).toMatch(/GROQ_API_KEY/i);

    const mockRes = {
      statusCode: 0,
      headers: {},
      body: null,
      setHeader(k, v) {
        this.headers[k] = v;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
    await handler({ method: 'GET' }, mockRes);
    expect(mockRes.statusCode).toBe(405);
    expect(mockRes.body.ok).toBe(false);
  });

  it('rejects invalid image MIME types and unsupported modes with 400', async () => {
    const badMime = await extractScheduleFromPayload({
      body: { mode: 'image', imageDataUrl: 'data:image/gif;base64,R0lGODlh' },
      apiKey: 'gsk_dummy_key',
    });
    expect(badMime.status).toBe(400);
    expect(badMime.data.ok).toBe(false);

    const badMode = await extractScheduleFromPayload({
      body: { mode: 'audio', text: 'hello' },
      apiKey: 'gsk_dummy_key',
    });
    expect(badMode.status).toBe(400);
    expect(badMode.data.ok).toBe(false);
  });

  it('calls verified primary vision model for image mode and GPT-OSS-120B for text mode', async () => {
    const fakeExtracted = {
      shoot: {
        productionName: 'Paper Call Sheet',
        shootDate: '2026-12-20',
        generalCallTime: '07:00',
        mainLocation: 'Stage 1',
        mainAddress: 'Mumbai',
        contactName: '',
        contactPhone: '',
      },
      scenes: [
        {
          sceneNumber: '01',
          description: 'Opening shot',
          scheduledTime: '08:00',
          location: '',
          address: '',
        },
      ],
      cast: [],
    };

    const imageFetch = vi.fn(async (_url, init) => {
      const sentBody = JSON.parse(init.body);
      expect(sentBody.model).toBe(GROQ_IMAGE_MODEL);
      expect(GROQ_IMAGE_MODEL).toBe('qwen/qwen3.8-27b');
      expect(GROQ_IMAGE_MODELS[0]).toBe('qwen/qwen3.8-27b');
      expect(sentBody.messages[0].content[1].type).toBe('image_url');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(fakeExtracted)}\n\`\`\`` } }],
        }),
      };
    });

    const imageRes = await extractScheduleFromPayload({
      body: { mode: 'image', imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ' },
      apiKey: 'gsk_dummy_key',
      fetchImpl: imageFetch,
    });
    expect(imageFetch).toHaveBeenCalledTimes(1);
    expect(imageRes.status).toBe(200);
    expect(imageRes.data.ok).toBe(true);
    expect(imageRes.data.model).toBe('qwen/qwen3.8-27b');
    expect(imageRes.data.extracted.shoot.productionName).toBe('Paper Call Sheet');

    const textFetch = vi.fn(async (_url, init) => {
      const sentBody = JSON.parse(init.body);
      expect(sentBody.model).toBe(GROQ_TEXT_MODEL);
      expect(GROQ_TEXT_MODEL).toBe('openai/gpt-oss-120b');
      expect(GROQ_TEXT_MODELS).toContain('qwen/qwen3.8-27b');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify(fakeExtracted) } }],
        }),
      };
    });

    const textRes = await extractScheduleFromPayload({
      body: { mode: 'text', text: 'Shoot tomorrow 7am Stage 1, Sc 01 Opening 8am' },
      apiKey: 'gsk_dummy_key',
      fetchImpl: textFetch,
    });
    expect(textFetch).toHaveBeenCalledTimes(1);
    expect(textRes.status).toBe(200);
    expect(textRes.data.model).toBe('openai/gpt-oss-120b');
  });

  it('falls back across static models on 404/429 and discovers accessible models via /v1/models', async () => {
    const fakeExtracted = {
      shoot: {
        productionName: 'Fallback Film',
        shootDate: '2026-12-20',
        generalCallTime: '07:00',
        mainLocation: 'Stage 2',
        mainAddress: 'Bengaluru',
        contactName: '',
        contactPhone: '',
      },
      scenes: [
        {
          sceneNumber: '01',
          description: 'Walk and talk',
          scheduledTime: '08:00',
          location: '',
          address: '',
        },
      ],
      cast: [],
    };

    // Case 1: primary text model returns 429 rate-limit, second static model succeeds
    const textFallbackFetch = vi.fn(async (_url, init) => {
      const sentBody = JSON.parse(init.body);
      if (sentBody.model === GROQ_TEXT_MODELS[0]) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ error: { message: 'Rate limit reached' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify(fakeExtracted) } }],
        }),
      };
    });

    const textRes = await extractScheduleFromPayload({
      body: { mode: 'text', text: 'Fallback Film Stage 2' },
      apiKey: 'gsk_dummy_key',
      fetchImpl: textFallbackFetch,
    });
    expect(textRes.status).toBe(200);
    expect(textRes.data.ok).toBe(true);
    expect(textRes.data.model).toBe(GROQ_TEXT_MODELS[1]);
    expect(textFallbackFetch).toHaveBeenCalledTimes(2);

    // Case 2: all static image models return 404 -> dynamic /v1/models discovery finds accessible vision model
    const discoveredVisionId = 'qwen2.5-vl-32b-instruct';
    const dynamicFetch = vi.fn(async (url, init) => {
      if (url.endsWith('/models')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              { id: 'whisper-large-v3', active: true },
              { id: discoveredVisionId, active: true },
            ],
          }),
        };
      }
      const sentBody = JSON.parse(init.body);
      if (GROQ_IMAGE_MODELS.includes(sentBody.model)) {
        return {
          ok: false,
          status: 404,
          json: async () => ({
            error: { message: `The model \`${sentBody.model}\` does not exist` },
          }),
        };
      }
      if (sentBody.model === discoveredVisionId) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify(fakeExtracted) } }],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    const dynamicRes = await extractScheduleFromPayload({
      body: { mode: 'image', imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      apiKey: 'gsk_dummy_key',
      fetchImpl: dynamicFetch,
    });
    expect(dynamicRes.status).toBe(200);
    expect(dynamicRes.data.ok).toBe(true);
    expect(dynamicRes.data.model).toBe(discoveredVisionId);
    expect(dynamicFetch).toHaveBeenCalledTimes(GROQ_IMAGE_MODELS.length + 2);

    // Case 3: no vision model accessible anywhere returns actionable error listing tried models
    const noVisionFetch = vi.fn(async (url) => {
      if (url.endsWith('/models')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [{ id: 'allam-2-7b', active: true }] }),
        };
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'Model not found' } }),
      };
    });

    const noVisionRes = await extractScheduleFromPayload({
      body: { mode: 'image', imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      apiKey: 'gsk_dummy_key',
      fetchImpl: noVisionFetch,
    });
    expect(noVisionRes.status).toBe(502);
    expect(noVisionRes.data.ok).toBe(false);
    expect(noVisionRes.data.error).toMatch(/No accessible Groq vision model/i);

    // Case 4: primary accessible model returns 429 and remaining fallbacks return 404 -> preserves 429 status & rate-limit guidance
    const rateLimitThen404Fetch = vi.fn(async (_url, init) => {
      if (_url.endsWith('/models')) {
        return { ok: true, status: 200, json: async () => ({ data: [] }) };
      }
      const sentBody = JSON.parse(init.body);
      if (sentBody.model === GROQ_IMAGE_MODELS[0]) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ error: { message: 'Rate limit reached (ITPM)' } }),
        };
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'Model does not exist' } }),
      };
    });

    const rateRes = await extractScheduleFromPayload({
      body: { mode: 'image', imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      apiKey: 'gsk_dummy_key',
      fetchImpl: rateLimitThen404Fetch,
    });
    expect(rateRes.status).toBe(429);
    expect(rateRes.data.ok).toBe(false);
    expect(rateRes.data.error).toMatch(/rate limit/i);
  });

  it('handles malformed AI JSON cleanly and never leaks API keys in error messages', async () => {
    const secretKey = 'gsk_secret_token_never_leak_999';

    const malformedFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'Not valid JSON {oops' } }],
      }),
    }));
    const badJsonRes = await extractScheduleFromPayload({
      body: { mode: 'text', text: 'Scene 1' },
      apiKey: secretKey,
      fetchImpl: malformedFetch,
    });
    expect(badJsonRes.status).toBe(502);
    expect(badJsonRes.data.ok).toBe(false);

    const leakyErrorFetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({
        error: { message: `Upstream error with key ${secretKey}` },
      }),
    }));
    const errRes = await extractScheduleFromPayload({
      body: { mode: 'text', text: 'Scene 1' },
      apiKey: secretKey,
      fetchImpl: leakyErrorFetch,
    });
    expect(errRes.status).toBe(500);
    expect(errRes.data.ok).toBe(false);
    expect(errRes.data.error).not.toContain(secretKey);
  });
});

describe('workspace, preferences, history, requiredCast & time format upgrades', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('formats 12h and 24h time display and returns local YYYY-MM-DD today string', () => {
    expect(formatTimeDisplay('14:30', '12h')).toBe('02:30 PM');
    expect(formatTimeDisplay('14:30', '24h')).toBe('14:30');
    expect(formatTimeDisplay('00:05', '24h')).toBe('00:05');
    expect(formatTimeDisplay('invalid', '24h')).toBe('');

    const today = getTodayLocalIsoDate();
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    expect(today).toBe(expected);
  });

  it('persists studio preferences with safe defaults and sanitization', () => {
    expect(PREFS_STORAGE_KEY).toBe('setsync_prefs_v1');
    expect(loadPreferences()).toEqual({
      issuerName: '',
      issuerRole: '',
      timeFormat: '12h',
    });

    const saveRes = savePreferences({
      issuerName: 'Rahul Sharma',
      issuerRole: '1st Assistant Director',
      timeFormat: '24h',
    });
    expect(saveRes.ok).toBe(true);
    expect(loadPreferences()).toEqual({
      issuerName: 'Rahul Sharma',
      issuerRole: '1st Assistant Director',
      timeFormat: '24h',
    });

    // Invalid timeFormat falls back to 12h
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ issuerName: 'Alex', issuerRole: 123, timeFormat: 'invalid' })
    );
    expect(loadPreferences()).toEqual({
      issuerName: 'Alex',
      issuerRole: '123',
      timeFormat: '12h',
    });
  });

  it('supports shoot history upsert, upcoming/previous partitioning, duplicate with remapped IDs, and delete', () => {
    expect(HISTORY_STORAGE_KEY).toBe('setsync_history_v1');
    expect(MAX_HISTORY_ENTRIES).toBe(20);

    const today = getTodayLocalIsoDate();
    const upcomingDraft = createValidDraft();
    upcomingDraft.shoot.productionName = 'Upcoming Shoot';
    upcomingDraft.shoot.shootDate = '2099-12-20';
    const upcomingSnap = buildCallSheetSnapshot(upcomingDraft);

    const pastDraft = createValidDraft();
    pastDraft.shoot.productionName = 'Past Shoot';
    pastDraft.shoot.shootDate = '2020-01-15';

    const up1 = upsertShootHistoryEntry({
      draft: upcomingDraft,
      snapshot: upcomingSnap,
    });
    expect(up1.ok).toBe(true);
    expect(up1.entries).toHaveLength(1);

    const up2 = upsertShootHistoryEntry({
      id: 'past_1',
      draft: pastDraft,
      snapshot: null,
    });
    expect(up2.ok).toBe(true);
    expect(up2.entries).toHaveLength(2);

    // Updating existing entry replaces without duplicating
    upcomingDraft.shoot.shootDay = 'Day 2 of 5';
    const up1Again = upsertShootHistoryEntry({
      id: up1.entryId,
      draft: upcomingDraft,
      snapshot: buildCallSheetSnapshot(upcomingDraft),
    });
    expect(up1Again.entries).toHaveLength(2);
    expect(up1Again.entries[0].draft.shoot.shootDay).toBe('Day 2 of 5');

    // Partitioning into Upcoming vs Previous using getTodayLocalIsoDate()
    const loaded = loadShootHistory();
    const upcoming = loaded.filter((e) => !e.draft.shoot.shootDate || e.draft.shoot.shootDate >= today);
    const previous = loaded.filter((e) => Boolean(e.draft.shoot.shootDate) && e.draft.shoot.shootDate < today);
    expect(upcoming.map((e) => e.draft.shoot.productionName)).toEqual(['Upcoming Shoot']);
    expect(previous.map((e) => e.draft.shoot.productionName)).toEqual(['Past Shoot']);

    // Duplicate generates fresh IDs, "(Copy)" suffix, remapped cast sceneIds, and null snapshot
    const dupRes = duplicateShootHistoryEntry(up1.entryId);
    expect(dupRes.ok).toBe(true);
    expect(dupRes.duplicated.id).not.toBe(up1.entryId);
    expect(dupRes.duplicated.snapshot).toBeNull();
    expect(dupRes.duplicated.draft.shoot.productionName).toBe('Upcoming Shoot (Copy)');
    expect(dupRes.duplicated.draft.scenes[0].id).not.toBe(upcomingDraft.scenes[0].id);
    expect(dupRes.duplicated.draft.cast[0].sceneIds[0]).toBe(
      dupRes.duplicated.draft.scenes[0].id
    );

    // Delete entry
    const delRes = deleteShootHistoryEntry('past_1');
    expect(delRes.ok).toBe(true);
    expect(delRes.entries.some((e) => e.id === 'past_1')).toBe(false);
  });

  it('exports pretty JSON backup and imports valid backups while rejecting malformed JSON', () => {
    const draft = createValidDraft();
    draft.shoot.issuerName = 'Meera Nair';
    draft.shoot.parkingInfo = 'Gate B Lot';
    const jsonText = exportDraftJson(draft);
    const parsedExport = JSON.parse(jsonText);
    expect(parsedExport.schemaVersion).toBe(1);
    expect(parsedExport.exportedAt).toBeTruthy();

    const importOk = importDraftFromJson(jsonText);
    expect(importOk.ok).toBe(true);
    expect(importOk.draft.shoot.issuerName).toBe('Meera Nair');
    expect(importOk.draft.shoot.parkingInfo).toBe('Gate B Lot');

    expect(importDraftFromJson('').ok).toBe(false);
    expect(importDraftFromJson('{broken').ok).toBe(false);
    expect(importDraftFromJson(JSON.stringify({ schemaVersion: 2, shoot: {} })).ok).toBe(false);
  });

  it('derives requiredCast chronologically per scene and preserves optional logistics/issuer fields in snapshots & share links', () => {
    const draft = createValidDraft();
    draft.shoot.issuerName = 'Karan Johar';
    draft.shoot.issuerRole = '1st AD';
    draft.shoot.shootDay = 'Day 1 of 3';
    draft.shoot.parkingInfo = 'Crew parking behind Gate 2';
    draft.shoot.hospitalInfo = 'Manipal Hospital (1.2 km)';
    draft.shoot.productionNotes = 'Closed set after 13:00';

    const snapshot = buildCallSheetSnapshot(draft);
    // Scene 01 (08:00) has Asha Mehta (call 06:30); Scene 02 (14:30) has Asha (06:30) then Vikram (12:00)
    expect(snapshot.scenes[0].sceneNumber).toBe('01');
    expect(snapshot.scenes[0].requiredCast).toEqual([
      { id: 'cast_1', actorName: 'Asha Mehta', characterName: 'Protagonist', callTime: '06:30' },
    ]);
    expect(snapshot.scenes[1].sceneNumber).toBe('02');
    expect(snapshot.scenes[1].requiredCast).toEqual([
      { id: 'cast_1', actorName: 'Asha Mehta', characterName: 'Protagonist', callTime: '06:30' },
      { id: 'cast_2', actorName: 'Vikram Rao', characterName: 'Antagonist', callTime: '12:00' },
    ]);

    // Changing any optional logistics/issuer field marks snapshot outdated
    const edited = createValidDraft();
    edited.shoot = { ...draft.shoot, hospitalInfo: 'Apollo Clinic (0.8 km)' };
    expect(isSnapshotOutdated(edited, snapshot)).toBe(true);

    // Roundtrip through buildShareUrl -> parseAndValidateShareToken
    const shareRes = buildShareUrl(snapshot, 'https://setsync.app/');
    expect(shareRes.ok).toBe(true);
    const token = extractShareTokenFromHash(shareRes.url.slice(shareRes.url.indexOf('#')));
    const validated = parseAndValidateShareToken(token);
    expect(validated.ok).toBe(true);
    expect(validated.snapshot.shoot).toMatchObject({
      issuerName: 'Karan Johar',
      issuerRole: '1st AD',
      shootDay: 'Day 1 of 3',
      parkingInfo: 'Crew parking behind Gate 2',
      hospitalInfo: 'Manipal Hospital (1.2 km)',
      productionNotes: 'Closed set after 13:00',
    });
    expect(validated.snapshot.scenes[1].requiredCast).toHaveLength(2);
  });
});

describe('pdfExport', () => {
  it('builds sanitized PDF filenames with fallback defaults', () => {
    const snapshot = buildCallSheetSnapshot(createValidDraft());
    expect(buildCallSheetPdfFilename(snapshot)).toBe('project_alpha_call_sheet_2026-12-20.pdf');

    expect(
      buildCallSheetPdfFilename({
        shoot: { productionName: 'Café / Night Shoot #2!', shootDate: '2026-11-05' },
      })
    ).toBe('caf_night_shoot_2_call_sheet_2026-11-05.pdf');

    expect(buildCallSheetPdfFilename({ shoot: { productionName: 'Only Title' } })).toBe(
      'only_title_call_sheet.pdf'
    );
    expect(buildCallSheetPdfFilename({ shoot: {} })).toBe('setsync_call_sheet.pdf');
    expect(buildCallSheetPdfFilename(null)).toBe('setsync_call_sheet.pdf');
  });

  it('generates valid vector %PDF- output across full, 0-cast, and 24h modes and triggers download', () => {
    const draft = createValidDraft();
    draft.shoot.issuerName = 'Rahul Sharma';
    draft.shoot.issuerRole = '1st AD';
    draft.shoot.shootDay = 'Day 1 of 4';
    draft.shoot.parkingInfo = 'Gate B Base Camp';
    draft.shoot.hospitalInfo = 'Manipal Hospital (1.2 km)';
    draft.shoot.productionNotes = 'Closed set after 13:00';
    const fullSnapshot = buildCallSheetSnapshot(draft);

    const { doc, filename } = generateCallSheetPdf(fullSnapshot, { timeFormat: '12h' });
    expect(filename).toBe('project_alpha_call_sheet_2026-12-20.pdf');
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const header = String.fromCharCode(...bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    // 0-cast and 24h mode
    const noCastDraft = { ...createValidDraft(), cast: [] };
    const noCastSnapshot = buildCallSheetSnapshot(noCastDraft);
    const res24h = generateCallSheetPdf(noCastSnapshot, { timeFormat: '24h' });
    const bytes24h = new Uint8Array(res24h.doc.output('arraybuffer'));
    expect(String.fromCharCode(...bytes24h.slice(0, 5))).toBe('%PDF-');

    // downloadCallSheetPdf delegates to doc.save(filename) without writing a stray file in Node/jsdom
    pdfSaveControl.spy.mockClear();
    pdfSaveControl.intercept = true;
    try {
      const dlResult = downloadCallSheetPdf(fullSnapshot, { timeFormat: '24h' });
      expect(pdfSaveControl.spy).toHaveBeenCalledTimes(1);
      expect(pdfSaveControl.spy).toHaveBeenCalledWith(
        'project_alpha_call_sheet_2026-12-20.pdf'
      );
      expect(dlResult).toEqual({
        ok: true,
        filename: 'project_alpha_call_sheet_2026-12-20.pdf',
      });
    } finally {
      pdfSaveControl.intercept = false;
    }
  });
});

