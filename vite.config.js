import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {
  extractScheduleFromPayload,
  MAX_PAYLOAD_BYTES,
} from './api/extract-schedule.js';

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = MAX_PAYLOAD_BYTES) {
  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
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

function groqDevApiPlugin(apiKey) {
  return {
    name: 'groq-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/extract-schedule', async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        if (pathname && pathname !== '/') {
          return next();
        }
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          return sendJson(res, 405, {
            ok: false,
            error: 'Method not allowed. Use POST.',
          });
        }

        const parsed = await readJsonBody(req);
        if (parsed.error) {
          return sendJson(res, parsed.errorStatus, {
            ok: false,
            error: parsed.error,
          });
        }

        try {
          const result = await extractScheduleFromPayload({
            body: parsed.body,
            apiKey,
          });
          return sendJson(res, result.status, result.data);
        } catch {
          return sendJson(res, 500, {
            ok: false,
            error: 'Unexpected error while extracting schedule.',
          });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiKey = env.GROQ_API_KEY || process.env.GROQ_API_KEY || '';

  return {
    plugins: [react(), tailwindcss(), groqDevApiPlugin(apiKey)],
    test: {
      environment: 'jsdom',
      globals: true,
    },
  };
});
