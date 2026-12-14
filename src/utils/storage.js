export const DRAFT_STORAGE_KEY = 'setsync_draft_v1';
export const SNAPSHOT_STORAGE_KEY = 'setsync_snapshot_v1';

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

/**
 * Creates a clean empty SetSync v1 draft object.
 */
export function createEmptyDraft() {
  return {
    schemaVersion: 1,
    shoot: {
      productionName: '',
      shootDate: '',
      generalCallTime: '',
      mainLocation: '',
      mainAddress: '',
      contactName: '',
      contactPhone: '',
    },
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

  const rawShoot = isPlainObject(raw.shoot) ? raw.shoot : {};
  const shoot = {
    productionName: safeString(rawShoot.productionName),
    shootDate: safeString(rawShoot.shootDate),
    generalCallTime: safeString(rawShoot.generalCallTime),
    mainLocation: safeString(rawShoot.mainLocation),
    mainAddress: safeString(rawShoot.mainAddress),
    contactName: safeString(rawShoot.contactName),
    contactPhone: safeString(rawShoot.contactPhone),
  };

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

  const shoot = {
    productionName: safeString(raw.shoot.productionName),
    shootDate: safeString(raw.shoot.shootDate),
    generalCallTime: safeString(raw.shoot.generalCallTime),
    mainLocation: safeString(raw.shoot.mainLocation),
    mainAddress: safeString(raw.shoot.mainAddress),
    contactName: safeString(raw.shoot.contactName),
    contactPhone: safeString(raw.shoot.contactPhone),
  };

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

