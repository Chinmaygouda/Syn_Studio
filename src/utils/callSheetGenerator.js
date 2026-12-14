import {
  sortCastChronologically,
  sortScenesChronologically,
} from './timeUtils.js';

function cleanTrim(value) {
  return typeof value === 'string'
    ? value.trim()
    : typeof value === 'number' && Number.isFinite(value)
      ? String(value).trim()
      : '';
}

function canonicalizeShoot(shoot) {
  const src = shoot && typeof shoot === 'object' ? shoot : {};
  return {
    productionName: cleanTrim(src.productionName),
    shootDate: cleanTrim(src.shootDate),
    generalCallTime: cleanTrim(src.generalCallTime),
    mainLocation: cleanTrim(src.mainLocation),
    mainAddress: cleanTrim(src.mainAddress),
    contactName: cleanTrim(src.contactName),
    contactPhone: cleanTrim(src.contactPhone),
    issuerName: cleanTrim(src.issuerName),
    issuerRole: cleanTrim(src.issuerRole),
    shootDay: cleanTrim(src.shootDay),
    parkingInfo: cleanTrim(src.parkingInfo),
    hospitalInfo: cleanTrim(src.hospitalInfo),
    productionNotes: cleanTrim(src.productionNotes),
  };
}

function canonicalizeScenes(scenes) {
  if (!Array.isArray(scenes)) return [];
  return scenes.map((scene) => {
    const useMainLocation = Boolean(scene?.useMainLocation);
    return {
      id: cleanTrim(scene?.id),
      sceneNumber: cleanTrim(scene?.sceneNumber),
      description: cleanTrim(scene?.description),
      scheduledTime: cleanTrim(scene?.scheduledTime),
      useMainLocation,
      location: useMainLocation ? '' : cleanTrim(scene?.location),
      address: useMainLocation ? '' : cleanTrim(scene?.address),
    };
  });
}

function canonicalizeCast(cast, validSceneIds) {
  if (!Array.isArray(cast)) return [];
  return cast.map((member) => {
    const rawIds = Array.isArray(member?.sceneIds) ? member.sceneIds : [];
    const sceneIds = Array.from(
      new Set(
        rawIds
          .map((id) => cleanTrim(id))
          .filter((id) => id && validSceneIds.has(id))
      )
    ).sort();

    return {
      id: cleanTrim(member?.id),
      actorName: cleanTrim(member?.actorName),
      characterName: cleanTrim(member?.characterName),
      callTime: cleanTrim(member?.callTime),
      sceneIds,
    };
  });
}

/**
 * Produces a deterministic canonical JSON signature of the draft so key order
 * or whitespace-only padding never triggers false snapshot staleness.
 */
export function computeDraftSignature(draft) {
  const safeDraft = draft && typeof draft === 'object' ? draft : {};
  const scenes = canonicalizeScenes(safeDraft.scenes);
  const validSceneIds = new Set(scenes.map((s) => s.id).filter(Boolean));

  const canonical = {
    schemaVersion: 1,
    shoot: canonicalizeShoot(safeDraft.shoot),
    scenes,
    cast: canonicalizeCast(safeDraft.cast, validSceneIds),
  };

  return JSON.stringify(canonical);
}

/**
 * Returns true if a snapshot exists and differs from the current draft signature.
 * Returns false when no snapshot has been generated yet.
 */
export function isSnapshotOutdated(draft, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  if (typeof snapshot.sourceSignature !== 'string') return true;
  return computeDraftSignature(draft) !== snapshot.sourceSignature;
}

/**
 * Generates an immutable call sheet snapshot from the current draft:
 * - Resolves scene locations/addresses from main or off-site values
 * - Sorts scenes and cast independently in chronological order
 * - Resolves cast assignedScenes ordered by the sorted schedule (dropping dangling IDs)
 * - Deduplicates distinct additional off-site locations with associated scene numbers
 */
export function buildCallSheetSnapshot(draft) {
  const safeDraft = draft && typeof draft === 'object' ? draft : {};
  const shoot = canonicalizeShoot(safeDraft.shoot);
  const rawScenes = Array.isArray(safeDraft.scenes) ? safeDraft.scenes : [];

  const resolvedScenes = rawScenes.map((scene) => {
    const useMainLocation = Boolean(scene?.useMainLocation);
    const location = useMainLocation ? '' : cleanTrim(scene?.location);
    const address = useMainLocation ? '' : cleanTrim(scene?.address);

    return {
      id: cleanTrim(scene?.id),
      sceneNumber: cleanTrim(scene?.sceneNumber),
      description: cleanTrim(scene?.description),
      scheduledTime: cleanTrim(scene?.scheduledTime),
      useMainLocation,
      location,
      address,
      resolvedLocation: useMainLocation ? shoot.mainLocation : location,
      resolvedAddress: useMainLocation ? shoot.mainAddress : address,
    };
  });

  const sortedScenes = sortScenesChronologically(resolvedScenes);

  const sceneById = new Map();
  const sceneOrderIndex = new Map();
  sortedScenes.forEach((scene, index) => {
    if (scene.id) {
      sceneById.set(scene.id, scene);
      sceneOrderIndex.set(scene.id, index);
    }
  });

  // Deduplicate distinct separate (off-site) location + address pairs
  const additionalMap = new Map();
  for (const scene of sortedScenes) {
    if (scene.useMainLocation) continue;
    const loc = scene.resolvedLocation;
    const addr = scene.resolvedAddress;
    if (!loc && !addr) continue;

    const dedupeKey = `${loc.toLowerCase()}||${addr.toLowerCase()}`;
    if (!additionalMap.has(dedupeKey)) {
      additionalMap.set(dedupeKey, {
        location: loc,
        address: addr,
        sceneNumbers: [],
      });
    }
    const entry = additionalMap.get(dedupeKey);
    if (scene.sceneNumber && !entry.sceneNumbers.includes(scene.sceneNumber)) {
      entry.sceneNumbers.push(scene.sceneNumber);
    }
  }

  const rawCast = Array.isArray(safeDraft.cast) ? safeDraft.cast : [];
  const sortedCast = sortCastChronologically(rawCast).map((member) => {
    const rawIds = Array.isArray(member?.sceneIds) ? member.sceneIds : [];
    const validIds = Array.from(
      new Set(rawIds.map((id) => cleanTrim(id)).filter((id) => sceneById.has(id)))
    ).sort((a, b) => sceneOrderIndex.get(a) - sceneOrderIndex.get(b));

    const assignedScenes = validIds.map((id) => {
      const sc = sceneById.get(id);
      return {
        id: sc.id,
        sceneNumber: sc.sceneNumber,
        scheduledTime: sc.scheduledTime,
      };
    });

    return {
      id: cleanTrim(member?.id),
      actorName: cleanTrim(member?.actorName),
      characterName: cleanTrim(member?.characterName),
      callTime: cleanTrim(member?.callTime),
      sceneIds: validIds,
      assignedScenes,
    };
  });

  // Enrich each scene with chronologically ordered cast required for that scene
  const requiredCastBySceneId = new Map();
  for (const member of sortedCast) {
    for (const sid of member.sceneIds) {
      if (!requiredCastBySceneId.has(sid)) {
        requiredCastBySceneId.set(sid, []);
      }
      requiredCastBySceneId.get(sid).push({
        id: member.id,
        actorName: member.actorName,
        characterName: member.characterName,
        callTime: member.callTime,
      });
    }
  }

  const enrichedScenes = sortedScenes.map((scene) => ({
    ...scene,
    requiredCast: scene.id ? requiredCastBySceneId.get(scene.id) || [] : [],
  }));

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    sourceSignature: computeDraftSignature(safeDraft),
    shoot,
    scenes: enrichedScenes,
    cast: sortedCast,
    locations: {
      main: {
        name: shoot.mainLocation,
        address: shoot.mainAddress,
      },
      additional: Array.from(additionalMap.values()),
    },
  };
}

