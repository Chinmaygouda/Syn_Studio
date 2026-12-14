import { isValid24hTime } from './timeUtils.js';
import { validateShootDetails } from './validation.js';

export const SHARE_HASH_PREFIX = '#/share/';
export const URL_SOFT_WARN_LENGTH = 4000;
export const URL_HARD_MAX_LENGTH = 16000;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
// eslint-disable-next-line no-control-regex
const UNSAFE_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeText(value, allowNewlines = false) {
  if (typeof value !== 'string') {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value).trim();
    }
    return '';
  }
  let cleaned = value.replace(UNSAFE_CONTROL_CHARS_RE, '');
  if (!allowNewlines) {
    cleaned = cleaned.replace(/[\r\n\t]+/g, ' ');
  }
  return cleaned.trim();
}

/**
 * Encodes a UTF-8 string into unpadded URL-safe Base64URL using TextEncoder
 * in chunk-safe slices for arbitrarily large call sheets.
 */
export function encodeUtf8Base64Url(str) {
  const bytes = new TextEncoder().encode(String(str ?? ''));
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  const base64 = btoa(parts.join(''));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodes an unpadded Base64URL token back into a strict UTF-8 string.
 * Throws on invalid Base64URL syntax or invalid/truncated UTF-8 sequences.
 */
export function decodeUtf8Base64Url(token) {
  if (typeof token !== 'string' || !token) {
    throw new Error('Share token must be a non-empty string.');
  }
  if (!BASE64URL_RE.test(token)) {
    throw new Error('Share token contains invalid Base64URL characters.');
  }

  let base64 = token.replace(/-/g, '+').replace(/_/g, '/');
  const mod = base64.length % 4;
  if (mod === 1) {
    throw new Error('Share token has an invalid Base64URL length.');
  }
  if (mod > 0) {
    base64 += '='.repeat(4 - mod);
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function resolveBaseOriginPath(baseHref) {
  const fallback =
    typeof window !== 'undefined' && window.location
      ? `${window.location.origin}${window.location.pathname}`
      : 'http://localhost/';
  const candidate = baseHref || fallback;

  try {
    const parsed = new URL(candidate);
    if (parsed.origin && parsed.origin !== 'null') {
      return `${parsed.origin}${parsed.pathname}`;
    }
  } catch {
    // Fallback below if candidate is not a standard absolute URL
  }

  return String(candidate).split('#')[0].split('?')[0];
}

/**
 * Builds a static shareable URL containing the read-only snapshot payload
 * (excluding internal editor sourceSignature).
 * Returns { ok: true, url, warning, urlLength } or { ok: false, error, urlLength }.
 */
export function buildShareUrl(snapshot, baseHref) {
  if (!isPlainObject(snapshot)) {
    return {
      ok: false,
      error: 'Generate a valid call sheet before building a share link.',
      urlLength: 0,
    };
  }

  const payload = {
    schemaVersion: snapshot.schemaVersion ?? 1,
    generatedAt: snapshot.generatedAt ?? '',
    shoot: snapshot.shoot ?? {},
    scenes: Array.isArray(snapshot.scenes) ? snapshot.scenes : [],
    cast: Array.isArray(snapshot.cast) ? snapshot.cast : [],
    locations: isPlainObject(snapshot.locations) ? snapshot.locations : undefined,
  };

  const token = encodeUtf8Base64Url(JSON.stringify(payload));
  const base = resolveBaseOriginPath(baseHref);
  const url = `${base}${SHARE_HASH_PREFIX}${token}`;
  const urlLength = url.length;

  if (urlLength > URL_HARD_MAX_LENGTH) {
    return {
      ok: false,
      error: `Share link is ${urlLength} characters, exceeding the ${URL_HARD_MAX_LENGTH}-character limit. Trim descriptions or use Print / Save as PDF instead.`,
      urlLength,
    };
  }

  if (urlLength > URL_SOFT_WARN_LENGTH) {
    return {
      ok: true,
      url,
      warning: `This share link is ${urlLength} characters long (over ${URL_SOFT_WARN_LENGTH}). Some chat apps may truncate long URLs — test the pasted link or share a PDF.`,
      urlLength,
    };
  }

  return {
    ok: true,
    url,
    warning: null,
    urlLength,
  };
}

/**
 * Extracts the share token from a hash string like "#/share/<token>".
 * Returns "" when "#/share/" is matched with an empty token (so the viewer can show
 * an explicit invalid-link state), or null when the hash is not a share route.
 */
export function extractShareTokenFromHash(hash) {
  if (typeof hash !== 'string') return null;
  const trimmed = hash.trim();
  if (!trimmed) return null;

  let path = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (path === 'share' || path.startsWith('share/')) {
    path = `/${path}`;
  }

  path = path.split('?')[0];

  if (path === '/share' || path === '/share/') {
    return '';
  }

  if (path.startsWith('/share/')) {
    return path.slice('/share/'.length).replace(/\/+$/, '');
  }

  return null;
}

/**
 * Decodes and strictly validates a share token into a sanitized read-only snapshot.
 * Returns { ok: true, snapshot } or { ok: false, error }.
 */
export function parseAndValidateShareToken(token) {
  if (typeof token !== 'string') {
    return {
      ok: false,
      error: 'This share link is missing a call sheet payload.',
    };
  }

  const trimmedToken = token.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      error: 'This share link is missing a call sheet payload.',
    };
  }

  if (trimmedToken.length > URL_HARD_MAX_LENGTH) {
    return {
      ok: false,
      error: `This share link exceeds the ${URL_HARD_MAX_LENGTH}-character safety limit.`,
    };
  }

  let parsed;
  try {
    const json = decodeUtf8Base64Url(trimmedToken);
    parsed = JSON.parse(json);
  } catch {
    return {
      ok: false,
      error: 'This call sheet link is malformed, truncated, or corrupted.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: 'Invalid call sheet link payload format.',
    };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: 'This call sheet link uses an unsupported version.',
    };
  }

  if (!isPlainObject(parsed.shoot)) {
    return {
      ok: false,
      error: 'Shared call sheet is missing production details.',
    };
  }

  const shoot = {
    productionName: sanitizeText(parsed.shoot.productionName),
    shootDate: sanitizeText(parsed.shoot.shootDate),
    generalCallTime: sanitizeText(parsed.shoot.generalCallTime),
    mainLocation: sanitizeText(parsed.shoot.mainLocation),
    mainAddress: sanitizeText(parsed.shoot.mainAddress, true),
    contactName: sanitizeText(parsed.shoot.contactName),
    contactPhone: sanitizeText(parsed.shoot.contactPhone),
  };

  const shootValidation = validateShootDetails(shoot);
  if (!shootValidation.isValid) {
    return {
      ok: false,
      error: 'Shared call sheet has incomplete or invalid production details.',
    };
  }

  if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    return {
      ok: false,
      error: 'Shared call sheet must include at least one valid scene.',
    };
  }

  const scenes = [];
  const sceneById = new Map();
  const seenSceneIds = new Set();
  for (let i = 0; i < parsed.scenes.length; i += 1) {
    const item = parsed.scenes[i];
    if (!isPlainObject(item)) {
      return {
        ok: false,
        error: 'Shared call sheet contains malformed scene data.',
      };
    }

    const sceneNumber = sanitizeText(item.sceneNumber);
    const description = sanitizeText(item.description, true);
    const scheduledTime = sanitizeText(item.scheduledTime);
    const useMainLocation =
      typeof item.useMainLocation === 'boolean' ? item.useMainLocation : true;

    const rawLoc = sanitizeText(item.location);
    const rawAddr = sanitizeText(item.address, true);
    const resolvedLocation =
      sanitizeText(item.resolvedLocation) ||
      (useMainLocation ? shoot.mainLocation : rawLoc);
    const resolvedAddress =
      sanitizeText(item.resolvedAddress, true) ||
      (useMainLocation ? shoot.mainAddress : rawAddr);

    if (
      !sceneNumber ||
      !description ||
      !isValid24hTime(scheduledTime) ||
      !resolvedLocation ||
      !resolvedAddress
    ) {
      return {
        ok: false,
        error: 'Shared call sheet contains an incomplete or invalid scene.',
      };
    }

    let id = sanitizeText(item.id);
    if (!id || seenSceneIds.has(id)) {
      id = `scene_${i + 1}`;
      let suffix = 1;
      while (seenSceneIds.has(id)) {
        suffix += 1;
        id = `scene_${i + 1}_${suffix}`;
      }
    }
    seenSceneIds.add(id);

    const sanitizedScene = {
      id,
      sceneNumber,
      description,
      scheduledTime,
      useMainLocation,
      location: useMainLocation ? '' : rawLoc || resolvedLocation,
      address: useMainLocation ? '' : rawAddr || resolvedAddress,
      resolvedLocation,
      resolvedAddress,
    };
    scenes.push(sanitizedScene);
    sceneById.set(id, sanitizedScene);
  }

  if (!Array.isArray(parsed.cast)) {
    return {
      ok: false,
      error: 'Shared call sheet contains malformed cast data.',
    };
  }

  const cast = [];
  const seenCastIds = new Set();
  for (let i = 0; i < parsed.cast.length; i += 1) {
    const member = parsed.cast[i];
    if (!isPlainObject(member)) {
      return {
        ok: false,
        error: 'Shared call sheet contains a malformed cast entry.',
      };
    }

    const actorName = sanitizeText(member.actorName);
    const characterName = sanitizeText(member.characterName);
    const callTime = sanitizeText(member.callTime);

    if (!actorName || !characterName || !isValid24hTime(callTime)) {
      return {
        ok: false,
        error: 'Shared call sheet contains an incomplete or invalid cast entry.',
      };
    }

    let id = sanitizeText(member.id);
    if (!id || seenCastIds.has(id)) {
      id = `cast_${i + 1}`;
      let suffix = 1;
      while (seenCastIds.has(id)) {
        suffix += 1;
        id = `cast_${i + 1}_${suffix}`;
      }
    }
    seenCastIds.add(id);

    const sceneIds = Array.isArray(member.sceneIds)
      ? Array.from(
          new Set(member.sceneIds.map((sid) => sanitizeText(sid)).filter(Boolean))
        )
      : [];

    let assignedScenes = [];
    if (Array.isArray(member.assignedScenes)) {
      const seenAssignedKeys = new Set();
      for (let j = 0; j < member.assignedScenes.length; j += 1) {
        const assigned = member.assignedScenes[j];
        if (!isPlainObject(assigned)) {
          return {
            ok: false,
            error: 'Shared call sheet contains malformed scene assignment data.',
          };
        }
        const assignedNum = sanitizeText(assigned.sceneNumber);
        if (!assignedNum) continue;
        let assignedId = sanitizeText(assigned.id);
        if (!assignedId || seenAssignedKeys.has(assignedId)) {
          assignedId = `assigned_${i + 1}_${j + 1}`;
        }
        seenAssignedKeys.add(assignedId);
        assignedScenes.push({
          id: assignedId,
          sceneNumber: assignedNum,
          scheduledTime: sanitizeText(assigned.scheduledTime),
        });
      }
    } else if (sceneIds.length > 0) {
      assignedScenes = sceneIds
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
      actorName,
      characterName,
      callTime,
      sceneIds,
      assignedScenes,
    });
  }

  if (parsed.locations !== undefined && !isPlainObject(parsed.locations)) {
    return {
      ok: false,
      error: 'Shared call sheet contains malformed location metadata.',
    };
  }

  // Always derive additional locations strictly from validated scenes
  const additionalMap = new Map();
  for (const scene of scenes) {
    if (scene.useMainLocation) continue;
    const key = `${scene.resolvedLocation.toLowerCase()}||${scene.resolvedAddress.toLowerCase()}`;
    if (!additionalMap.has(key)) {
      additionalMap.set(key, {
        location: scene.resolvedLocation,
        address: scene.resolvedAddress,
        sceneNumbers: [],
      });
    }
    const entry = additionalMap.get(key);
    if (!entry.sceneNumbers.includes(scene.sceneNumber)) {
      entry.sceneNumbers.push(scene.sceneNumber);
    }
  }

  const additionalLocations = Array.from(additionalMap.values());

  const generatedAt = sanitizeText(parsed.generatedAt);

  return {
    ok: true,
    snapshot: {
      schemaVersion: 1,
      generatedAt,
      shoot,
      scenes,
      cast,
      locations: {
        main: {
          name: shoot.mainLocation,
          address: shoot.mainAddress,
        },
        additional: additionalLocations,
      },
    },
  };
}

