const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_IMAGE_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';
export const GROQ_TEXT_MODEL = 'openai/gpt-oss-120b';
export const MAX_PAYLOAD_BYTES = 4_500_000;
export const MAX_IMAGE_DATA_URL_LENGTH = 4_500_000;
export const MAX_TEXT_INPUT_LENGTH = 20_000;

const IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function buildExtractionPrompt() {
  return [
    'You are a film production schedule extractor. Extract structured call sheet data from the provided input.',
    'Return ONLY a valid JSON object matching this exact schema:',
    '{',
    '  "shoot": {',
    '    "productionName": "",',
    '    "shootDate": "",',
    '    "generalCallTime": "",',
    '    "mainLocation": "",',
    '    "mainAddress": "",',
    '    "contactName": "",',
    '    "contactPhone": ""',
    '  },',
    '  "scenes": [',
    '    {',
    '      "sceneNumber": "",',
    '      "description": "",',
    '      "scheduledTime": "",',
    '      "location": "",',
    '      "address": ""',
    '    }',
    '  ],',
    '  "cast": [',
    '    {',
    '      "actorName": "",',
    '      "characterName": "",',
    '      "callTime": "",',
    '      "sceneNumbers": []',
    '    }',
    '  ]',
    '}',
    'Rules:',
    '- Format shootDate as YYYY-MM-DD when clearly present; otherwise "".',
    '- Format times (generalCallTime, scheduledTime, callTime) in 24-hour HH:mm if clear, or preserve exact written time string; leave "" if missing or illegible.',
    '- NEVER invent or guess missing dates, times, names, scenes, or addresses.',
    '- If a scene uses the main location or specifies no separate venue, leave scene location and address as "".',
    '- Return "" for missing strings and [] for missing arrays.',
  ].join('\n');
}

function stripMarkdownCodeFences(rawText) {
  const trimmed = rawText.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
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

/**
 * Shared schedule extraction routine used by both the Vercel Serverless Function
 * and the Vite dev-server middleware. Never exposes or logs the API key.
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
  let model;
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

    model = GROQ_IMAGE_MODEL;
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

    model = GROQ_TEXT_MODEL;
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

  let groqResponse;
  try {
    groqResponse = await fetchImpl(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        response_format: { type: 'json_object' },
      }),
    });
  } catch {
    return {
      status: 502,
      data: {
        ok: false,
        error: 'Could not reach the Groq extraction service. Check your connection and try again.',
      },
    };
  }

  let groqPayload = null;
  try {
    groqPayload = await groqResponse.json();
  } catch {
    groqPayload = null;
  }

  if (!groqResponse.ok) {
    const upstreamMsg = redactSecret(groqPayload?.error?.message, cleanKey);
    const status =
      groqResponse.status === 401 || groqResponse.status === 403
        ? 502
        : groqResponse.status >= 400 && groqResponse.status < 600
          ? groqResponse.status
          : 502;
    return {
      status,
      data: {
        ok: false,
        error:
          groqResponse.status === 401
            ? 'Server GROQ_API_KEY was rejected by Groq. Check your environment configuration.'
            : upstreamMsg || `Groq extraction failed (status ${groqResponse.status}).`,
      },
    };
  }

  const content = groqPayload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    return {
      status: 502,
      data: {
        ok: false,
        error: 'AI extractor returned an empty response. Try a clearer image or text.',
      },
    };
  }

  let parsedJson;
  try {
    parsedJson = JSON.parse(stripMarkdownCodeFences(content));
  } catch {
    return {
      status: 502,
      data: {
        ok: false,
        error: 'AI extractor returned invalid JSON. Please try again or paste plain text.',
      },
    };
  }

  if (!isPlainObject(parsedJson)) {
    return {
      status: 502,
      data: {
        ok: false,
        error: 'AI extractor returned an unexpected response structure.',
      },
    };
  }

  return {
    status: 200,
    data: {
      ok: true,
      model,
      extracted: sanitizeExtractedPayload(parsedJson),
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
