const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';

export const GROQ_IMAGE_MODELS = [
  'qwen/qwen3.8-27b',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
];

export const GROQ_TEXT_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'allam-2-7b',
];

export const GROQ_IMAGE_MODEL = GROQ_IMAGE_MODELS[0];
export const GROQ_TEXT_MODEL = GROQ_TEXT_MODELS[0];
export const MAX_PAYLOAD_BYTES = 4_500_000;
export const MAX_IMAGE_DATA_URL_LENGTH = 4_500_000;
export const MAX_TEXT_INPUT_LENGTH = 20_000;

const IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;
const FALLBACK_HTTP_STATUSES = new Set([400, 403, 404, 429]);
const NON_EXTRACTION_MODEL_RE =
  /whisper|tts|orpheus|playai|guard|safeguard|embed|rerank|moderation/i;
const DYNAMIC_VISION_MODEL_RE =
  /qwen3\.8|qwen2\.5-vl|qwen.*vl|llama-4|scout|maverick|vision|vl\b|pixtral|llava|multimodal|gemma-3/i;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function buildExtractionPrompt() {
  return [
    'Extract film production schedule data as valid JSON matching this schema:',
    '{"shoot":{"productionName":"","shootDate":"","generalCallTime":"","mainLocation":"","mainAddress":"","contactName":"","contactPhone":""},"scenes":[{"sceneNumber":"","description":"","scheduledTime":"","location":"","address":""}],"cast":[{"actorName":"","characterName":"","callTime":"","sceneNumbers":[]}]}',
    'Rules: use YYYY-MM-DD for shootDate if clear else ""; use 24h HH:mm or exact written time else ""; never invent missing data; leave scene location/address "" when using main venue; return "" or [] when missing.',
  ].join('\n');
}

function stripReasoningAndFences(rawText) {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(withoutThink);
  return fenceMatch ? fenceMatch[1].trim() : withoutThink;
}

function sanitizeExtractedPayload(raw) {
  const safe = isPlainObject(raw) ? raw : {};
  const rawShoot = isPlainObject(safe.shoot) ? safe.shoot : {};

  return {
    shoot: {
      productionName:
        typeof rawShoot.productionName === 'string' ? rawShoot.productionName : '',
      shootDate: typeof rawShoot.shootDate === 'string' ? rawShoot.shootDate : '',
      generalCallTime:
        typeof rawShoot.generalCallTime === 'string' ? rawShoot.generalCallTime : '',
      mainLocation:
        typeof rawShoot.mainLocation === 'string' ? rawShoot.mainLocation : '',
      mainAddress:
        typeof rawShoot.mainAddress === 'string' ? rawShoot.mainAddress : '',
      contactName:
        typeof rawShoot.contactName === 'string' ? rawShoot.contactName : '',
      contactPhone:
        typeof rawShoot.contactPhone === 'string' ? rawShoot.contactPhone : '',
    },
    scenes: Array.isArray(safe.scenes)
      ? safe.scenes.filter(isPlainObject).map((scene) => ({
          sceneNumber:
            typeof scene.sceneNumber === 'string' || typeof scene.sceneNumber === 'number'
              ? String(scene.sceneNumber)
              : '',
          description: typeof scene.description === 'string' ? scene.description : '',
          scheduledTime:
            typeof scene.scheduledTime === 'string' ? scene.scheduledTime : '',
          location: typeof scene.location === 'string' ? scene.location : '',
          address: typeof scene.address === 'string' ? scene.address : '',
        }))
      : [],
    cast: Array.isArray(safe.cast)
      ? safe.cast.filter(isPlainObject).map((member) => ({
          actorName: typeof member.actorName === 'string' ? member.actorName : '',
          characterName:
            typeof member.characterName === 'string' ? member.characterName : '',
          callTime: typeof member.callTime === 'string' ? member.callTime : '',
          sceneNumbers: Array.isArray(member.sceneNumbers)
            ? member.sceneNumbers
                .filter((num) => typeof num === 'string' || typeof num === 'number')
                .map((num) => String(num))
            : [],
        }))
      : [],
  };
}

function redactSecret(message, apiKey) {
  let text = typeof message === 'string' ? message : 'Upstream AI request failed.';
  if (apiKey && text.includes(apiKey)) {
    text = text.split(apiKey).join('[REDACTED]');
  }
  return text.replace(/gsk_[A-Za-z0-9_-]+/g, '[REDACTED]');
}

async function attemptGroqCompletion({ model, messages, apiKey, fetchImpl }) {
  const maxTokens = 1536;
  let groqResponse;

  try {
    groqResponse = await fetchImpl(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      }),
    });
  } catch {
    return {
      ok: false,
      retryableModelError: false,
      status: 502,
      error:
        'Could not reach the Groq extraction service. Check your connection and try again.',
    };
  }

  let groqPayload = null;
  try {
    groqPayload = await groqResponse.json();
  } catch {
    groqPayload = null;
  }

  if (!groqResponse.ok) {
    if (groqResponse.status === 401) {
      return {
        ok: false,
        retryableModelError: false,
        status: 502,
        error:
          'Server GROQ_API_KEY was rejected by Groq. Check your environment configuration.',
      };
    }

    const upstreamMsg = redactSecret(groqPayload?.error?.message, apiKey);
    const status =
      groqResponse.status >= 400 && groqResponse.status < 600
        ? groqResponse.status
        : 502;
    return {
      ok: false,
      retryableModelError: FALLBACK_HTTP_STATUSES.has(groqResponse.status),
      status,
      error: upstreamMsg || `Groq extraction failed (status ${groqResponse.status}).`,
    };
  }

  const content = groqPayload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    return {
      ok: false,
      retryableModelError: false,
      status: 502,
      error: 'AI extractor returned an empty response. Try a clearer image or text.',
    };
  }

  let parsedJson;
  try {
    parsedJson = JSON.parse(stripReasoningAndFences(content));
  } catch {
    return {
      ok: false,
      retryableModelError: false,
      status: 502,
      error:
        'AI extractor returned invalid JSON. Please try again or paste plain text.',
    };
  }

  if (!isPlainObject(parsedJson)) {
    return {
      ok: false,
      retryableModelError: false,
      status: 502,
      error: 'AI extractor returned an unexpected response structure.',
    };
  }

  return {
    ok: true,
    model,
    extracted: sanitizeExtractedPayload(parsedJson),
  };
}

async function discoverAccessibleModels({ mode, triedModels, apiKey, fetchImpl }) {
  try {
    const modelsResponse = await fetchImpl(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });
    if (!modelsResponse || !modelsResponse.ok) return [];

    const modelsPayload = await modelsResponse.json().catch(() => null);
    const list = Array.isArray(modelsPayload?.data) ? modelsPayload.data : [];
    const activeIds = list
      .filter((entry) => entry && typeof entry.id === 'string' && entry.active !== false)
      .map((entry) => entry.id.trim())
      .filter(
        (id) =>
          id &&
          !triedModels.has(id) &&
          !NON_EXTRACTION_MODEL_RE.test(id)
      );

    if (mode === 'image') {
      return activeIds.filter((id) => DYNAMIC_VISION_MODEL_RE.test(id));
    }
    return activeIds;
  } catch {
    return [];
  }
}

/**
 * Shared schedule extraction routine used by both the Vercel Serverless Function
 * and the Vite dev-server middleware. Never exposes or logs the API key.
 * Automatically falls back across verified models and dynamic /v1/models discovery.
 * Returns { status, data }.
 */
export async function extractScheduleFromPayload({
  body,
  apiKey,
  fetchImpl = fetch,
} = {}) {
  if (!isPlainObject(body)) {
    return {
      status: 400,
      data: { ok: false, error: 'Request body must be a JSON object.' },
    };
  }

  const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!cleanKey) {
    return {
      status: 503,
      data: {
        ok: false,
        error:
          'GROQ_API_KEY is not configured on the server. Add GROQ_API_KEY in .env.local (dev) or Vercel Environment Variables (prod).',
      },
    };
  }

  const mode = body.mode;
  let staticCandidates;
  let messages;

  if (mode === 'image') {
    const imageDataUrl = body.imageDataUrl;
    if (typeof imageDataUrl !== 'string' || !imageDataUrl.trim()) {
      return {
        status: 400,
        data: { ok: false, error: 'Please provide an imageDataUrl to extract.' },
      };
    }

    const trimmedDataUrl = imageDataUrl.trim();
    if (trimmedDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
      return {
        status: 413,
        data: {
          ok: false,
          error: 'Image payload exceeds the 4.5MB limit. Try a smaller photo.',
        },
      };
    }

    const commaIndex = trimmedDataUrl.indexOf(',');
    const base64Body = commaIndex >= 0 ? trimmedDataUrl.slice(commaIndex + 1).trim() : '';
    if (!IMAGE_DATA_URL_RE.test(trimmedDataUrl) || !base64Body) {
      return {
        status: 400,
        data: {
          ok: false,
          error: 'Image must be a base64 JPEG, PNG, or WebP data URL.',
        },
      };
    }

    staticCandidates = GROQ_IMAGE_MODELS;
    messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: buildExtractionPrompt() },
          { type: 'image_url', image_url: { url: trimmedDataUrl } },
        ],
      },
    ];
  } else if (mode === 'text') {
    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) {
      return {
        status: 400,
        data: { ok: false, error: 'Please enter schedule text to extract.' },
      };
    }
    if (rawText.length > MAX_TEXT_INPUT_LENGTH) {
      return {
        status: 413,
        data: {
          ok: false,
          error: `Text input exceeds the ${MAX_TEXT_INPUT_LENGTH}-character limit.`,
        },
      };
    }

    staticCandidates = GROQ_TEXT_MODELS;
    messages = [
      { role: 'system', content: buildExtractionPrompt() },
      { role: 'user', content: rawText },
    ];
  } else {
    return {
      status: 400,
      data: {
        ok: false,
        error: 'Unsupported extraction mode. Expected "image" or "text".',
      },
    };
  }

  const triedModels = new Set();
  const failures = [];
  let allRetryable = true;

  for (const model of staticCandidates) {
    triedModels.add(model);
    const attempt = await attemptGroqCompletion({
      model,
      messages,
      apiKey: cleanKey,
      fetchImpl,
    });
    if (attempt.ok) {
      return {
        status: 200,
        data: {
          ok: true,
          model: attempt.model,
          extracted: attempt.extracted,
        },
      };
    }
    failures.push(attempt);
    if (!attempt.retryableModelError) {
      allRetryable = false;
      break;
    }
  }

  if (allRetryable) {
    const discoveredModels = await discoverAccessibleModels({
      mode,
      triedModels,
      apiKey: cleanKey,
      fetchImpl,
    });

    for (const model of discoveredModels) {
      triedModels.add(model);
      const attempt = await attemptGroqCompletion({
        model,
        messages,
        apiKey: cleanKey,
        fetchImpl,
      });
      if (attempt.ok) {
        return {
          status: 200,
          data: {
            ok: true,
            model: attempt.model,
            extracted: attempt.extracted,
          },
        };
      }
      failures.push(attempt);
      if (!attempt.retryableModelError) {
        break;
      }
    }
  }

  // Prefer rate-limit (429) or accessible-model validation (400) errors over later 404 model-missing errors
  const rateLimitFailure = failures.find((f) => f.status === 429);
  const accessibleFailure = failures.find((f) => f.status !== 404 && f.status !== 403);
  const lastFailure = failures[failures.length - 1] || null;
  const primaryFailure = rateLimitFailure || accessibleFailure || lastFailure;

  if (rateLimitFailure) {
    return {
      status: 429,
      data: {
        ok: false,
        error: `Groq rate limit reached right now (${rateLimitFailure.error}). Wait ~15–30 seconds and retry, or use Paste Text -> Parse Lines (Offline Rules).`,
      },
    };
  }

  if (mode === 'image' && primaryFailure?.retryableModelError) {
    const triedList = Array.from(triedModels).join(', ');
    return {
      status: primaryFailure.status === 400 ? 400 : 502,
      data: {
        ok: false,
        error: `No accessible Groq vision model succeeded for this image (tried: ${triedList}). Last error: ${primaryFailure.error} You can still use the Paste Text tab.`,
      },
    };
  }

  return {
    status: primaryFailure?.status || 502,
    data: {
      ok: false,
      error: primaryFailure?.error || 'Groq extraction failed.',
    },
  };
}

function sendJson(res, status, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(data);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

async function readRequestJsonBody(req) {
  if (isPlainObject(req.body)) {
    const serializedBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (serializedBytes > MAX_PAYLOAD_BYTES) {
      return { errorStatus: 413, error: 'Request payload exceeds the 4.5MB limit.' };
    }
    return { body: req.body };
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_PAYLOAD_BYTES) {
      return { errorStatus: 413, error: 'Request payload exceeds the 4.5MB limit.' };
    }
    try {
      return { body: JSON.parse(req.body) };
    } catch {
      return { errorStatus: 400, error: 'Invalid JSON request body.' };
    }
  }

  if (req.body !== undefined) {
    return { errorStatus: 400, error: 'Request body must be a JSON object.' };
  }

  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_PAYLOAD_BYTES) {
        settled = true;
        resolve({ errorStatus: 413, error: 'Request payload exceeds the 4.5MB limit.' });
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({ errorStatus: 400, error: 'Request body cannot be empty.' });
        return;
      }
      try {
        resolve({ body: JSON.parse(raw) });
      } catch {
        resolve({ errorStatus: 400, error: 'Invalid JSON request body.' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ errorStatus: 400, error: 'Unable to read request body.' });
    });
  });
}

/**
 * Vercel Serverless Function entry point for POST /api/extract-schedule.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Allow', 'POST');
    }
    return sendJson(res, 405, {
      ok: false,
      error: 'Method not allowed. Use POST.',
    });
  }

  const parsedReq = await readRequestJsonBody(req);
  if (parsedReq.error) {
    return sendJson(res, parsedReq.errorStatus, {
      ok: false,
      error: parsedReq.error,
    });
  }

  const result = await extractScheduleFromPayload({
    body: parsedReq.body,
    apiKey: process.env.GROQ_API_KEY,
  });

  return sendJson(res, result.status, result.data);
}
