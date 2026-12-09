import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
]);

function normalizeAudioMimeType(rawMime: unknown): string {
  if (typeof rawMime !== 'string') return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIME_TYPES.has(base)) {
    return base;
  }
  return 'audio/webm';
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  const configuredCorsOrigin = (process.env.CORS_ORIGIN || '*').trim();
  const allowedOrigins = configuredCorsOrigin === '*'
    ? null
    : new Set(configuredCorsOrigin.split(',').map((o) => o.trim()).filter(Boolean));

  app.use((req, res, next) => {
    const requestOrigin = req.headers.origin;
    if (!allowedOrigins) {
      res.header('Access-Control-Allow-Origin', '*');
    } else if (requestOrigin && allowedOrigins.has(requestOrigin)) {
      res.header('Access-Control-Allow-Origin', requestOrigin);
      res.header('Vary', 'Origin');
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/transcribe', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable voice transcription.',
        });
        return;
      }

      const { audioBase64, mimeType } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || audioBase64.trim().length === 0) {
        res.status(400).json({ error: 'Audio recording data is required.' });
        return;
      }

      const cleanBase64 = audioBase64.includes(',')
        ? audioBase64.split(',')[1]
        : audioBase64;
      const safeMimeType = normalizeAudioMimeType(mimeType);

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMimeType,
                data: cleanBase64,
              },
            },
            {
              text: 'Transcribe the spoken audio accurately into clean plain text with natural punctuation. Return only the transcribed text.',
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      res.json({ text: transcript });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Transcription request failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/analyze-notes', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI note notifications.',
        });
        return;
      }

      const { notes, preferences } = req.body ?? {};
      if (!Array.isArray(notes)) {
        res.status(400).json({ error: 'Notes array is required.' });
        return;
      }

      const prefs = {
        proactiveReminders: preferences?.proactiveReminders !== false,
        morningDigest: preferences?.morningDigest !== false,
        deadlineDetection: preferences?.deadlineDetection !== false,
      };

      if (
        !prefs.proactiveReminders &&
        !prefs.morningDigest &&
        !prefs.deadlineDetection
      ) {
        res.json({ alerts: [] });
        return;
      }

      const cleanedNotes = notes
        .slice(0, 20)
        .map((n: { id?: unknown; title?: unknown; content?: unknown }) => {
          const id = typeof n.id === 'string' ? n.id : '';
          const title = typeof n.title === 'string' ? n.title.trim() : '';
          const rawContent =
            typeof n.content === 'string'
              ? n.content
                  .replace(/<br\s*\/?>/gi, '\n')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim()
              : '';
          return { id, title, content: rawContent };
        })
        .filter((n) => n.id && (n.title || n.content));

      if (cleanedNotes.length === 0) {
        res.json({ alerts: [] });
        return;
      }

      const validIds = new Set(cleanedNotes.map((n) => n.id));
      const nowIso = new Date().toISOString();

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          currentTime: nowIso,
          preferences: prefs,
          notes: cleanedNotes,
        }),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a proactive notepad notification assistant. Read the provided notes and extract only real, actionable notifications that the user should be reminded about based on their enabled preferences: ' +
            '(1) proactiveReminders: tasks, errands, or follow-ups; ' +
            '(2) deadlineDetection: specific times, dates, or deadlines mentioned in notes; ' +
            '(3) morningDigest: at most one concise daily summary notification if there are multiple open items across notes. ' +
            'Return an empty array if there are no actionable items. Keep titles under 7 words and summaries to 1 clear sentence.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                noteId: {
                  type: Type.STRING,
                  description: 'Exact id of the source note.',
                },
                category: {
                  type: Type.STRING,
                  description:
                    'Short label such as Reminder, Deadline, Errand, or Summary.',
                },
                dueLabel: {
                  type: Type.STRING,
                  description:
                    'Concise time or timing label like Today 3:00 PM, Tomorrow, or Daily Brief.',
                },
                title: {
                  type: Type.STRING,
                  description: 'Short notification title under 7 words.',
                },
                summary: {
                  type: Type.STRING,
                  description:
                    'One clear sentence explaining what to act on from the note.',
                },
              },
              required: ['noteId', 'category', 'dueLabel', 'title', 'summary'],
            },
          },
        },
      });

      const rawJson = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawJson) as Array<Record<string, unknown>>;
      const safeAlerts = (Array.isArray(parsed) ? parsed : [])
        .slice(0, 8)
        .map((item, idx) => {
          const rawNoteId =
            typeof item.noteId === 'string' && validIds.has(item.noteId)
              ? item.noteId
              : cleanedNotes[0].id;
          return {
            id: `ai-alert-${rawNoteId}-${idx}-${Date.now()}`,
            noteId: rawNoteId,
            category:
              typeof item.category === 'string' && item.category.trim()
                ? item.category.trim()
                : 'Reminder',
            dueLabel:
              typeof item.dueLabel === 'string' && item.dueLabel.trim()
                ? item.dueLabel.trim()
                : 'Upcoming',
            title:
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim()
                : 'Note reminder',
            summary:
              typeof item.summary === 'string' && item.summary.trim()
                ? item.summary.trim()
                : 'Actionable item detected in your note.',
          };
        });

      res.json({ alerts: safeAlerts });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'AI note analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
