export const DRAFT_STORAGE_KEY = 'setsync_draft_v1';
export const SNAPSHOT_STORAGE_KEY = 'setsync_snapshot_v1';
export const PREFS_STORAGE_KEY = 'setsync_prefs_v1';
export const HISTORY_STORAGE_KEY = 'setsync_history_v1';
export const MAX_HISTORY_ENTRIES = 20;

let fallbackCounter = 0;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeString(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function normalizeBoolean(value, defaultValue = true) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'false' || lower === '0' || lower === '') return false;
    if (lower === 'true' || lower === '1') return true;
  }
  return Boolean(value);
}

function getLocalStorageSafely() {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizeShootFields(rawShoot) {
  const src = isPlainObject(rawShoot) ? rawShoot : {};
  return {
    productionName: safeString(src.productionName),
    shootDate: safeString(src.shootDate),
    generalCallTime: safeString(src.generalCallTime),
    mainLocation: safeString(src.mainLocation),
    mainAddress: safeString(src.mainAddress),
    contactName: safeString(src.contactName),
    contactPhone: safeString(src.contactPhone),
    issuerName: safeString(src.issuerName),
    issuerRole: safeString(src.issuerRole),
    shootDay: safeString(src.shootDay),
    parkingInfo: safeString(src.parkingInfo),
    hospitalInfo: safeString(src.hospitalInfo),
    productionNotes: safeString(src.productionNotes),
  };
}

/**
 * Creates a clean empty SetSync v1 draft object.
 */
export function createEmptyDraft() {
  return {
    schemaVersion: 1,
    shoot: sanitizeShootFields({}),
    scenes: [],
    cast: [],
  };
}

/**
 * Generates a unique stable ID using crypto.randomUUID() with a monotonic fallback.
 */
export function generateStableId(prefix = 'id') {
  const cleanPrefix = safeString(prefix).trim() || 'id';
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return `${cleanPrefix}_${globalThis.crypto.randomUUID()}`;
    }
  } catch {
    // Fallback below when crypto.randomUUID is unavailable
  }

  fallbackCounter += 1;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}_${ts}_${fallbackCounter.toString(36)}_${rand}`;
}

/**
 * Sanitizes unknown or partial parsed JSON into a valid schemaVersion 1 draft,
 * ensuring unique IDs, boolean useMainLocation, and sceneIds pruned against scenes.
 */
export function normalizeDraft(raw) {
  const empty = createEmptyDraft();
  if (!isPlainObject(raw)) return empty;

  const shoot = sanitizeShootFields(raw.shoot);

  const seenSceneIds = new Set();
  const scenes = [];
  if (Array.isArray(raw.scenes)) {
    for (const item of raw.scenes) {
      if (!isPlainObject(item)) continue;

      let id = safeString(item.id).trim();
      if (!id || seenSceneIds.has(id)) {
        id = generateStableId('scene');
      }
      seenSceneIds.add(id);

      scenes.push({
        id,
        sceneNumber: safeString(item.sceneNumber),
        description: safeString(item.description),
        scheduledTime: safeString(item.scheduledTime),
        useMainLocation: normalizeBoolean(item.useMainLocation, true),
        location: safeString(item.location),
        address: safeString(item.address),
      });
    }
  }

  const seenCastIds = new Set();
  const cast = [];
  if (Array.isArray(raw.cast)) {
    for (const item of raw.cast) {
      if (!isPlainObject(item)) continue;

      let id = safeString(item.id).trim();
      if (!id || seenCastIds.has(id)) {
        id = generateStableId('cast');
      }
      seenCastIds.add(id);

      const validSceneIds = [];
      const seenAssigned = new Set();
      if (Array.isArray(item.sceneIds)) {
        for (const sid of item.sceneIds) {
          if (typeof sid === 'string' && seenSceneIds.has(sid) && !seenAssigned.has(sid)) {
            seenAssigned.add(sid);
            validSceneIds.push(sid);
          }
        }
      }

      cast.push({
        id,
        actorName: safeString(item.actorName),
        characterName: safeString(item.characterName),
        callTime: safeString(item.callTime),
        sceneIds: validSceneIds,
      });
    }
  }

  return {
    schemaVersion: 1,
    shoot,
    scenes,
    cast,
  };
}

/**
 * Loads the draft safely from localStorage.
 * Returns { draft, storageAvailable, recoveredFromError }.
 */
export function loadDraft() {
  const storage = getLocalStorageSafely();
  if (!storage) {
    return {
      draft: createEmptyDraft(),
      storageAvailable: false,
      recoveredFromError: false,
    };
  }

  let rawText = null;
  try {
    rawText = storage.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return {
      draft: createEmptyDraft(),
      storageAvailable: false,
      recoveredFromError: false,
    };
  }

  if (rawText === null || rawText === '') {
    return {
      draft: createEmptyDraft(),
      storageAvailable: true,
      recoveredFromError: false,
    };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (
      !isPlainObject(parsed) ||
      (parsed.schemaVersion !== undefined && parsed.schemaVersion !== 1)
    ) {
      return {
        draft: createEmptyDraft(),
        storageAvailable: true,
        recoveredFromError: true,
      };
    }

    return {
      draft: normalizeDraft(parsed),
      storageAvailable: true,
      recoveredFromError: false,
    };
  } catch {
    return {
      draft: createEmptyDraft(),
      storageAvailable: true,
      recoveredFromError: true,
    };
  }
}

/**
 * Persists the draft safely to localStorage.
 * Returns { ok, error }.
 */
export function saveDraft(draft) {
  const storage = getLocalStorageSafely();
  if (!storage) {
    return { ok: false, error: 'Local storage is unavailable in this browser.' };
  }

  try {
    const normalized = normalizeDraft(draft);
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(normalized));
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Unable to save draft to local storage.',
    };
  }
}

function normalizeSnapshot(raw) {
  if (
    !isPlainObject(raw) ||
    raw.schemaVersion !== 1 ||
    !isPlainObject(raw.shoot) ||
    !Array.isArray(raw.scenes) ||
    !Array.isArray(raw.cast)
  ) {
    return null;
  }

  const shoot = sanitizeShootFields(raw.shoot);

  const seenSceneIds = new Set();
  const sceneById = new Map();
  const scenes = [];
  for (const item of raw.scenes) {
    if (!isPlainObject(item)) continue;

    let id = safeString(item.id).trim();
    if (!id || seenSceneIds.has(id)) {
      id = generateStableId('scene');
    }
    seenSceneIds.add(id);

    const useMainLocation = normalizeBoolean(item.useMainLocation, true);
    const location = useMainLocation ? '' : safeString(item.location);
    const address = useMainLocation ? '' : safeString(item.address);
    const resolvedLocation =
      safeString(item.resolvedLocation) ||
      (useMainLocation ? shoot.mainLocation : location);
    const resolvedAddress =
      safeString(item.resolvedAddress) ||
      (useMainLocation ? shoot.mainAddress : address);

    const sanitizedScene = {
      id,
      sceneNumber: safeString(item.sceneNumber),
      description: safeString(item.description),
      scheduledTime: safeString(item.scheduledTime),
      useMainLocation,
      location,
      address,
      resolvedLocation,
      resolvedAddress,
    };
    if (Array.isArray(item.requiredCast)) {
      sanitizedScene.requiredCast = item.requiredCast
        .filter(isPlainObject)
        .map((rc) => ({
          id: safeString(rc.id).trim() || generateStableId('cast'),
          actorName: safeString(rc.actorName),
          characterName: safeString(rc.characterName),
          callTime: safeString(rc.callTime),
        }))
        .filter((rc) => rc.actorName);
    }
    scenes.push(sanitizedScene);
    sceneById.set(id, sanitizedScene);
  }

  const seenCastIds = new Set();
  const cast = [];
  for (const member of raw.cast) {
    if (!isPlainObject(member)) continue;

    let id = safeString(member.id).trim();
    if (!id || seenCastIds.has(id)) {
      id = generateStableId('cast');
    }
    seenCastIds.add(id);

    const validSceneIds = [];
    const seenMemberSceneIds = new Set();
    if (Array.isArray(member.sceneIds)) {
      for (const sid of member.sceneIds) {
        const cleanSid = safeString(sid).trim();
        if (cleanSid && seenSceneIds.has(cleanSid) && !seenMemberSceneIds.has(cleanSid)) {
          seenMemberSceneIds.add(cleanSid);
          validSceneIds.push(cleanSid);
        }
      }
    }

    let assignedScenes = [];
    if (Array.isArray(member.assignedScenes)) {
      const seenAssignedIds = new Set();
      for (const assigned of member.assignedScenes) {
        if (!isPlainObject(assigned)) continue;
        const sceneNumber = safeString(assigned.sceneNumber);
        if (!sceneNumber) continue;
        let assignedId = safeString(assigned.id).trim();
        if (!assignedId || seenAssignedIds.has(assignedId)) {
          assignedId = generateStableId('assigned');
        }
        seenAssignedIds.add(assignedId);
        assignedScenes.push({
          id: assignedId,
          sceneNumber,
          scheduledTime: safeString(assigned.scheduledTime),
        });
      }
    } else if (validSceneIds.length > 0) {
      assignedScenes = validSceneIds
        .map((sid) => sceneById.get(sid))
        .filter(Boolean)
        .map((sc) => ({
          id: sc.id,
          sceneNumber: sc.sceneNumber,
          scheduledTime: sc.scheduledTime,
        }));
    }

    cast.push({
      id,
      actorName: safeString(member.actorName),
      characterName: safeString(member.characterName),
      callTime: safeString(member.callTime),
      sceneIds: validSceneIds,
      assignedScenes,
    });
  }

  const rawLocations = isPlainObject(raw.locations) ? raw.locations : {};
  const rawMain = isPlainObject(rawLocations.main) ? rawLocations.main : {};
  const additional = [];
  if (Array.isArray(rawLocations.additional)) {
    for (const loc of rawLocations.additional) {
      if (!isPlainObject(loc)) continue;
      const locationName = safeString(loc.location);
      const locationAddr = safeString(loc.address);
      if (!locationName && !locationAddr) continue;
      const sceneNumbers = Array.isArray(loc.sceneNumbers)
        ? loc.sceneNumbers.map((num) => safeString(num)).filter(Boolean)
        : [];
      additional.push({
        location: locationName,
        address: locationAddr,
        sceneNumbers,
      });
    }
  }

  return {
    schemaVersion: 1,
    generatedAt: safeString(raw.generatedAt),
    sourceSignature:
      typeof raw.sourceSignature === 'string' ? raw.sourceSignature : '',
    shoot,
    scenes,
    cast,
    locations: {
      main: {
        name: safeString(rawMain.name) || shoot.mainLocation,
        address: safeString(rawMain.address) || shoot.mainAddress,
      },
      additional,
    },
  };
}

/**
 * Loads the last generated call sheet snapshot safely from localStorage, or null.
 */
export function loadSnapshot() {
  const storage = getLocalStorageSafely();
  if (!storage) return null;

  try {
    const rawText = storage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    return normalizeSnapshot(parsed);
  } catch {
    return null;
  }
}

/**
 * Saves the generated call sheet snapshot safely to localStorage.
 * Returns { ok, error }.
 */
export function saveSnapshot(snapshot) {
  const storage = getLocalStorageSafely();
  if (!storage) {
    return { ok: false, error: 'Local storage is unavailable in this browser.' };
  }

  try {
    storage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Unable to save call sheet snapshot to local storage.',
    };
  }
}

/**
 * Clears all SetSync localStorage entries safely.
 * Returns { ok, error }.
 */
export function clearAllLocalData() {
  const storage = getLocalStorageSafely();
  if (!storage) {
    return { ok: false, error: 'Local storage is unavailable in this browser.' };
  }

  try {
    storage.removeItem(DRAFT_STORAGE_KEY);
    storage.removeItem(SNAPSHOT_STORAGE_KEY);
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Unable to clear SetSync local storage.',
    };
  }
}

function normalizePreferences(raw) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    issuerName: safeString(src.issuerName),
    issuerRole: safeString(src.issuerRole),
    timeFormat: src.timeFormat === '24h' ? '24h' : '12h',
  };
}

/**
 * Loads studio preferences safely from localStorage.
 * Returns { issuerName, issuerRole, timeFormat }.
 */
export function loadPreferences() {
  const storage = getLocalStorageSafely();
  if (!storage) {
    return normalizePreferences({});
  }

  try {
    const rawText = storage.getItem(PREFS_STORAGE_KEY);
    if (!rawText) return normalizePreferences({});
    const parsed = JSON.parse(rawText);
    return normalizePreferences(parsed);
  } catch {
    return normalizePreferences({});
  }
}

/**
 * Saves studio preferences safely to localStorage.
 * Returns { ok, error }.
 */
export function savePreferences(prefs) {
  const storage = getLocalStorageSafely();
  if (!storage) {
    return { ok: false, error: 'Local storage is unavailable in this browser.' };
  }

  try {
    const normalized = normalizePreferences(prefs);
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(normalized));
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Unable to save studio preferences.',
    };
  }
}

function sanitizeHistoryEntries(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set();
  const sanitized = [];

  for (const item of rawList) {
    if (!isPlainObject(item)) continue;
    const id = safeString(item.id).trim();
    if (!id || seenIds.has(id)) continue;
    if (!isPlainObject(item.draft)) continue;

    seenIds.add(id);
    sanitized.push({
      id,
      updatedAt: safeString(item.updatedAt) || new Date().toISOString(),
      draft: normalizeDraft(item.draft),
      snapshot: item.snapshot ? normalizeSnapshot(item.snapshot) : null,
    });

    if (sanitized.length >= MAX_HISTORY_ENTRIES) break;
  }

  return sanitized;
}

function writeShootHistory(storage, entries) {
  try {
    const capped = entries.slice(0, MAX_HISTORY_ENTRIES);
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(capped));
    return { ok: true, entries: capped, error: null };
  } catch (err) {
    return {
      ok: false,
      entries,
      error: err?.message || 'Unable to save shoot history to local storage.',
    };
  }
}

/**
 * Loads saved shoots history safely from localStorage.
 */
export function loadShootHistory() {
  const storage = getLocalStorageSafely();
  if (!storage) return [];

  try {
    const rawText = storage.getItem(HISTORY_STORAGE_KEY);
    if (!rawText) return [];
    const parsed = JSON.parse(rawText);
    return sanitizeHistoryEntries(parsed);
  } catch {
    return [];
  }
}

/**
 * Inserts or updates a shoot entry in local history (capped at MAX_HISTORY_ENTRIES).
 * Returns { ok, entries, entryId, error }.
 */
export function upsertShootHistoryEntry({ id, draft, snapshot = null } = {}) {
  const existingEntries = loadShootHistory();
  const entryId = safeString(id).trim() || generateStableId('shoot');
  const nextEntry = {
    id: entryId,
    updatedAt: new Date().toISOString(),
    draft: normalizeDraft(draft),
    snapshot: snapshot ? normalizeSnapshot(snapshot) : null,
  };

  const nextEntries = [
    nextEntry,
    ...existingEntries.filter((entry) => entry.id !== entryId),
  ].slice(0, MAX_HISTORY_ENTRIES);

  const storage = getLocalStorageSafely();
  if (!storage) {
    return {
      ok: false,
      entries: existingEntries,
      entryId,
      error: 'Local storage is unavailable in this browser.',
    };
  }

  const writeResult = writeShootHistory(storage, nextEntries);
  if (!writeResult.ok) {
    return {
      ok: false,
      entries: existingEntries,
      entryId,
      error: writeResult.error,
    };
  }

  return {
    ok: true,
    entries: writeResult.entries,
    entryId,
    error: null,
  };
}

/**
 * Deletes a shoot entry by ID from local history.
 * Returns { ok, entries, error }.
 */
export function deleteShootHistoryEntry(entryId) {
  const existingEntries = loadShootHistory();
  const cleanId = safeString(entryId).trim();
  const nextEntries = existingEntries.filter((entry) => entry.id !== cleanId);

  const storage = getLocalStorageSafely();
  if (!storage) {
    return {
      ok: false,
      entries: existingEntries,
      error: 'Local storage is unavailable in this browser.',
    };
  }

  const writeResult = writeShootHistory(storage, nextEntries);
  if (!writeResult.ok) {
    return {
      ok: false,
      entries: existingEntries,
      error: writeResult.error,
    };
  }

  return {
    ok: true,
    entries: writeResult.entries,
    error: null,
  };
}

/**
 * Duplicates a saved shoot entry with fresh scene/cast IDs, "(Copy)" title suffix,
 * and cleared snapshot so it can be edited independently.
 * Returns { ok, entries, duplicated, error }.
 */
export function duplicateShootHistoryEntry(entryId) {
  const existingEntries = loadShootHistory();
  const cleanId = safeString(entryId).trim();
  const source = existingEntries.find((entry) => entry.id === cleanId);

  if (!source) {
    return {
      ok: false,
      entries: existingEntries,
      duplicated: null,
      error: 'Saved shoot entry was not found.',
    };
  }

  const sceneIdMap = new Map();
  const clonedScenes = source.draft.scenes.map((scene) => {
    const newSceneId = generateStableId('scene');
    sceneIdMap.set(scene.id, newSceneId);
    return {
      ...scene,
      id: newSceneId,
    };
  });

  const clonedCast = source.draft.cast.map((member) => ({
    ...member,
    id: generateStableId('cast'),
    sceneIds: (member.sceneIds || [])
      .map((oldId) => sceneIdMap.get(oldId))
      .filter(Boolean),
  }));

  const baseName = source.draft.shoot.productionName.trim() || 'Untitled Shoot';
  const clonedDraft = {
    schemaVersion: 1,
    shoot: {
      ...source.draft.shoot,
      productionName: `${baseName} (Copy)`,
    },
    scenes: clonedScenes,
    cast: clonedCast,
  };

  const duplicated = {
    id: generateStableId('shoot'),
    updatedAt: new Date().toISOString(),
    draft: normalizeDraft(clonedDraft),
    snapshot: null,
  };

  const nextEntries = [duplicated, ...existingEntries].slice(0, MAX_HISTORY_ENTRIES);

  const storage = getLocalStorageSafely();
  if (!storage) {
    return {
      ok: false,
      entries: existingEntries,
      duplicated: null,
      error: 'Local storage is unavailable in this browser.',
    };
  }

  const writeResult = writeShootHistory(storage, nextEntries);
  if (!writeResult.ok) {
    return {
      ok: false,
      entries: existingEntries,
      duplicated: null,
      error: writeResult.error,
    };
  }

  return {
    ok: true,
    entries: writeResult.entries,
    duplicated,
    error: null,
  };
}

/**
 * Serializes a SetSync draft into pretty JSON backup text.
 */
export function exportDraftJson(draft) {
  const normalized = normalizeDraft(draft);
  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      shoot: normalized.shoot,
      scenes: normalized.scenes,
      cast: normalized.cast,
    },
    null,
    2
  );
}

/**
 * Parses and validates a JSON backup string into a normalized v1 SetSync draft.
 * Returns { ok, draft, error }.
 */
export function importDraftFromJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return {
      ok: false,
      draft: null,
      error: 'Selected JSON file is empty.',
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      draft: null,
      error: 'Invalid JSON file format. Please choose a valid SetSync .json backup.',
    };
  }

  if (
    !isPlainObject(parsed) ||
    parsed.schemaVersion !== 1 ||
    !isPlainObject(parsed.shoot)
  ) {
    return {
      ok: false,
      draft: null,
      error: 'Unsupported JSON structure. Expected a SetSync v1 backup file.',
    };
  }

  return {
    ok: true,
    draft: normalizeDraft(parsed),
    error: null,
  };
}

