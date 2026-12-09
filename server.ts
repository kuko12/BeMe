import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENT_HEADERS = {
  'User-Agent': 'aistudio-build',
};

const apiKeyAtBoot = process.env.GEMINI_API_KEY || '';

// Shared default Gemini client (v1) for generateContent, chats, search/maps grounding
const ai = new GoogleGenAI({
  apiKey: apiKeyAtBoot,
  httpOptions: { headers: USER_AGENT_HEADERS },
});

// Dedicated v1beta client for Decisions API (gemini-decision-1)
const decisionsAi = new GoogleGenAI({
  apiKey: apiKeyAtBoot,
  apiVersion: 'v1beta',
  httpOptions: { headers: USER_AGENT_HEADERS },
});

// Dedicated v1beta client for Gemini Live API (live transcription & speech translation)
const liveAi = new GoogleGenAI({
  apiKey: apiKeyAtBoot,
  apiVersion: 'v1beta',
  httpOptions: { headers: USER_AGENT_HEADERS },
});

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
]);

function normalizeAudioMimeType(rawMime: unknown): string {
  if (typeof rawMime !== 'string') return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (ALLOWED_AUDIO_MIME_TYPES.has(base)) {
    return base;
  }
  return 'audio/webm';
}

function stripHtmlForAi(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TRIAGE_URGENCY_CRITERIA = [
  'Low urgency: reference note, general idea, or no deadline.',
  'Normal priority: helpful task or errand without immediate time pressure.',
  'High priority: upcoming deadline today/tomorrow or key deliverable.',
  'Critical: immediate same-day action or time-sensitive commitment.',
];

async function handleLiveWebSocket(
  clientWs: WebSocket,
  pathname: string,
  searchParams: URLSearchParams,
) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    clientWs.send(
      JSON.stringify({
        error:
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable live audio AI.',
      }),
    );
    clientWs.close();
    return;
  }

  let closed = false;
  let sessionRef: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  const pendingAudioQueue: string[] = [];

  const isTranslate = pathname === '/ws/translate-live';
  const targetLanguageCode = (searchParams.get('targetLanguageCode') || 'es')
    .trim()
    .slice(0, 16);
  const voiceName = (searchParams.get('voiceName') || '').trim().slice(0, 64);

  const sessionPromise = isTranslate
    ? liveAi.live.connect({
        model: 'gemini-4-live-translate',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
          ...(voiceName
            ? {
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              }
            : {}),
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true, mode: 'translate' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  inputTranscript: content.inputTranscription.text,
                }),
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  outputTranscript: content.outputTranscription.text,
                }),
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    audio: part.inlineData.data,
                  }),
                );
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              const message =
                err instanceof Error ? err.message : 'Live translation error.';
              clientWs.send(JSON.stringify({ error: message }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      })
    : liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: [],
          },
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true, mode: 'transcribe' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  interimTranscript: content.interimInputTranscription.text,
                }),
              );
            }
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  transcript: content.inputTranscription.text,
                }),
              );
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              const message =
                err instanceof Error ? err.message : 'Live transcription error.';
              clientWs.send(JSON.stringify({ error: message }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      });

  sessionPromise
    .then((session) => {
      if (closed) {
        session.close();
        return;
      }
      sessionRef = session;
      while (pendingAudioQueue.length > 0) {
        const audio = pendingAudioQueue.shift();
        if (audio) {
          session.sendRealtimeInput({
            audio: { data: audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    })
    .catch((err) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to connect to Gemini Live session.';
        clientWs.send(JSON.stringify({ error: message }));
        clientWs.close();
      }
    });

  clientWs.on('message', (data) => {
    try {
      const parsed = JSON.parse(data.toString()) as { audio?: unknown };
      if (typeof parsed.audio !== 'string' || parsed.audio.length === 0) return;

      if (sessionRef) {
        sessionRef.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (pendingAudioQueue.length < 40) {
        pendingAudioQueue.push(parsed.audio);
      }
    } catch {
      // Ignore malformed client audio packets
    }
  });

  clientWs.on('close', () => {
    closed = true;
    pendingAudioQueue.length = 0;
    if (sessionRef) {
      try {
        sessionRef.close();
      } catch {
        // Ignore close errors
      }
      sessionRef = null;
    }
  });
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  const configuredCorsOrigin = (process.env.CORS_ORIGIN || '*').trim();
  const allowedOrigins =
    configuredCorsOrigin === '*'
      ? null
      : new Set(
          configuredCorsOrigin
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean),
        );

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
      hasMapsKey: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY),
    });
  });

  // Pre-recorded / uploaded audio transcription (gemini-3.5-transcribe)
  app.post('/api/transcribe', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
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

  // Proactive alerts extraction (gemini-4-hydrogen)
  app.post('/api/analyze-notes', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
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
        .map((n: { id?: unknown; title?: unknown; content?: unknown }) => ({
          id: typeof n.id === 'string' ? n.id : '',
          title: typeof n.title === 'string' ? n.title.trim() : '',
          content: stripHtmlForAi(n.content),
        }))
        .filter((n) => n.id && (n.title || n.content));

      if (cleanedNotes.length === 0) {
        res.json({ alerts: [] });
        return;
      }

      const validIds = new Set(cleanedNotes.map((n) => n.id));
      const nowIso = new Date().toISOString();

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

  // Sort, score & decide (Decisions API via gemini-decision-1 on v1beta)
  app.post('/api/ai/triage', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to score and sort notes.',
        });
        return;
      }

      const { notes } = req.body ?? {};
      if (!Array.isArray(notes) || notes.length === 0) {
        res.status(400).json({ error: 'At least one note is required for triage.' });
        return;
      }

      const cleanedNotes = notes
        .slice(0, 15)
        .map((n: { id?: unknown; title?: unknown; content?: unknown }) => ({
          id: typeof n.id === 'string' ? n.id : '',
          title: typeof n.title === 'string' ? n.title.trim() : '',
          content: stripHtmlForAi(n.content),
        }))
        .filter((n) => n.id && (n.title || n.content));

      if (cleanedNotes.length === 0) {
        res.json({ results: [] });
        return;
      }

      const results = await Promise.all(
        cleanedNotes.map(async (note) => {
          const decisionInput = JSON.stringify({
            title: note.title || 'Untitled',
            body: note.content || '',
          });

          const decision = await decisionsAi.decisions.create({
            model: 'gemini-decision-1',
            input: decisionInput,
            questions: {
              is_actionable: {
                type: 'noul',
                instructions:
                  'Does this note contain an actionable task, errand, deadline, or follow-up item?',
                criteria: {
                  true_description:
                    'Contains a to-do item, errand, shopping item, appointment, deadline, or next step.',
                  false_description:
                    'Reference material, finished item, or open-ended reading thought with no concrete action required.',
                },
              },
              category: {
                type: 'choice',
                instructions: 'Which category best describes this note?',
                criteria: {
                  errand: 'Groceries, shopping, pickups, or physical errands.',
                  idea: 'Brainstorming, reading thoughts, creative concepts, or exploration.',
                  meeting: 'Meeting notes, check-ins, team coordination, or agendas.',
                  reference: 'Saved facts, addresses, links, or informational notes.',
                  task: 'Action items, checklists, deadlines, or work deliverables.',
                },
              },
              urgency: {
                type: 'score',
                instructions: 'How urgent or time-sensitive is this note?',
                criteria: TRIAGE_URGENCY_CRITERIA,
              },
            },
          });

          if (!decision.answers) {
            const blockReason =
              decision.prompt_feedback?.block_reason ?? 'blocked input';
            throw new Error(
              `Note "${note.title || note.id}" could not be scored (${blockReason}).`,
            );
          }

          const actionableAnswer = decision.answers.is_actionable;
          const categoryAnswer = decision.answers.category;
          const urgencyAnswer = decision.answers.urgency;

          const actionableProb =
            actionableAnswer?.type === 'noul' ? actionableAnswer.noul : 0.5;
          const actionableConfidence =
            actionableAnswer?.type === 'noul'
              ? actionableAnswer.confidence
              : 0.5;

          const category =
            categoryAnswer?.type === 'choice'
              ? categoryAnswer.choice
              : 'reference';
          const categoryConfidence =
            categoryAnswer?.type === 'choice' ? categoryAnswer.confidence : 0;

          const urgencyScore =
            urgencyAnswer?.type === 'score' ? urgencyAnswer.score : 0;
          const urgencyConfidence =
            urgencyAnswer?.type === 'score' ? urgencyAnswer.confidence : 0;
          const topUrgencyIndex =
            urgencyAnswer?.type === 'score'
              ? Number(
                  Object.entries(urgencyAnswer.probabilities).sort(
                    ([, a], [, b]) => b - a,
                  )[0]?.[0] ?? '0',
                )
              : 0;
          const urgencyLabels = ['Low', 'Normal', 'High', 'Critical'];

          return {
            noteId: note.id,
            isActionable: actionableProb >= 0.55,
            actionableProb,
            actionableConfidence,
            category,
            categoryConfidence,
            urgencyScore,
            urgencyMax: TRIAGE_URGENCY_CRITERIA.length - 1,
            urgencyLabel: urgencyLabels[topUrgencyIndex] ?? 'Normal',
            urgencyConfidence,
          };
        }),
      );

      results.sort((a, b) => b.urgencyScore - a.urgencyScore);
      res.json({ results });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Note scoring failed.';
      res.status(500).json({ error: message });
    }
  });

  // Multi-turn Gemini Chatbot (ai.chats.create)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use AI Chat.',
        });
        return;
      }

      const {
        messages,
        activeNote,
        includeNoteContext = true,
        mode = 'general',
        customInstruction,
      } = req.body ?? {};

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Chat messages array is required.' });
        return;
      }

      const cleanedMessages = messages
        .filter(
          (m: { role?: unknown; text?: unknown }) =>
            (m.role === 'user' || m.role === 'model') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0,
        )
        .map((m: { role: 'user' | 'model'; text: string }) => ({
          role: m.role,
          text: m.text.trim(),
        }));

      const lastMsg = cleanedMessages[cleanedMessages.length - 1];
      if (!lastMsg || lastMsg.role !== 'user') {
        res.status(400).json({ error: 'Latest chat message must be from the user.' });
        return;
      }

      const history = cleanedMessages.slice(0, -1).map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

      let model = 'gemini-4-hydrogen';
      let thinkingLevel = ThinkingLevel.LOW;
      if (mode === 'quick') {
        model = 'gemini-3.1-flash-lite';
        thinkingLevel = ThinkingLevel.MINIMAL;
      } else if (mode === 'deep') {
        model = 'gemini-4-hydrogen';
        thinkingLevel = ThinkingLevel.HIGH;
      } else if (mode === 'plan') {
        model = 'gemini-4-hydrogen';
        thinkingLevel = ThinkingLevel.XHIGH;
      }

      const noteTitle =
        typeof activeNote?.title === 'string' ? activeNote.title.trim() : '';
      const noteText = stripHtmlForAi(activeNote?.content);

      const instructionParts = [
        'You are Notefy Assistant, a concise, practical writing and productivity partner inside a notepad app.',
        'Format responses cleanly in plain text or light lists suitable for pasting directly into a note.',
      ];

      if (includeNoteContext && (noteTitle || noteText)) {
        instructionParts.push(
          `Active note context:\nTitle: ${noteTitle || 'Untitled'}\nContent: ${noteText || '(empty)'}`,
        );
      }

      if (typeof customInstruction === 'string' && customInstruction.trim()) {
        instructionParts.push(`User preference: ${customInstruction.trim()}`);
      }

      const chat = ai.chats.create({
        model,
        history,
        config: {
          systemInstruction: instructionParts.join('\n\n'),
          thinkingConfig: { thinkingLevel },
        },
      });

      const response = await chat.sendMessage({ message: lastMsg.text });
      res.json({
        reply: (response.text ?? '').trim(),
        modelUsed: model,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Chat request failed.';
      res.status(500).json({ error: message });
    }
  });

  // Google Search Grounding (googleSearch tool)
  app.post('/api/ai/search', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use Google Search grounding.',
        });
        return;
      }

      const { query, noteContext } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }

      const prompt =
        typeof noteContext === 'string' && noteContext.trim()
          ? `${query.trim()}\n\nActive note context for reference:\n${stripHtmlForAi(noteContext)}`
          : query.trim();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const metadata = response.candidates?.[0]?.groundingMetadata;
      const chunks = metadata?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const sources = chunks
        .map((chunk) => chunk.web)
        .filter((web): web is { uri?: string; title?: string } => Boolean(web?.uri))
        .filter((web) => {
          const uri = web.uri!;
          if (seenUris.has(uri)) return false;
          seenUris.add(uri);
          return true;
        })
        .map((web) => ({
          uri: web.uri!,
          title: web.title || web.uri!,
        }));

      res.json({
        text: (response.text ?? '').trim(),
        sources,
        searchQueries: metadata?.webSearchQueries ?? [],
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Google Search request failed.';
      res.status(500).json({ error: message });
    }
  });

  // Google Maps Grounding (googleMaps tool, NEVER combined with googleSearch or JSON schema)
  app.post('/api/ai/maps', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use Google Maps grounding.',
        });
        return;
      }

      const { query, lat, lng, noteContext } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Place query is required.' });
        return;
      }

      const hasCoords =
        typeof lat === 'number' &&
        Number.isFinite(lat) &&
        typeof lng === 'number' &&
        Number.isFinite(lng);

      const prompt =
        typeof noteContext === 'string' && noteContext.trim()
          ? `${query.trim()}\n\nRelated note context:\n${stripHtmlForAi(noteContext)}`
          : query.trim();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }],
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: lat,
                      longitude: lng,
                    },
                  },
                },
              }
            : {}),
        },
      });

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seen = new Set<string>();
      const places = chunks
        .map((chunk) => chunk.maps)
        .filter((m): m is NonNullable<typeof m> => Boolean(m && (m.uri || m.title)))
        .filter((m) => {
          const key = m.uri || m.placeId || m.title || '';
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((m) => ({
          title: m.title || 'Google Maps Place',
          uri: m.uri || '',
          placeId: m.placeId || '',
          text: m.text || '',
          reviewSnippets: (m.placeAnswerSources?.reviewSnippets ?? [])
            .map((snippet) => ({
              reviewId: snippet.reviewId || '',
              googleMapsUri: snippet.googleMapsUri || '',
              title: snippet.title || '',
            }))
            .filter((s) => s.title || s.googleMapsUri),
        }));

      res.json({
        text: (response.text ?? '').trim(),
        places,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Google Maps grounding failed.';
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

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const parsedUrl = new URL(request.url || '/', 'http://localhost');
    if (
      parsedUrl.pathname === '/ws/transcribe-live' ||
      parsedUrl.pathname === '/ws/translate-live'
    ) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        void handleLiveWebSocket(ws, parsedUrl.pathname, parsedUrl.searchParams);
      });
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
