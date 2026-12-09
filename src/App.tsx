import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { Body } from './components/Body';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { applyThemeToDocument } from './theme';
import {
  AlertItem,
  AssistantPreferences,
  ChatMessage,
  ChatMode,
  NavTab,
  NoteItem,
  NoteTriageResult,
  ResearchMode,
  ThemeSettings,
} from './types';
import { float32PcmToBase64 } from './utils/audioPcm';

const THEME_STORAGE_KEY = 'notefy_theme_settings';

const INITIAL_NOTES: NoteItem[] = [
  {
    id: 'note-1',
    title: 'Project Kickoff Checklist',
    content:
      'Review design tokens before 3:00 PM.<br>Confirm milestone dates with the mobile team and prepare the layout walkthrough.',
    updatedAt: 'Today · 09:30 AM',
  },
  {
    id: 'note-2',
    title: 'Groceries & Errands',
    content:
      'Pick up espresso beans, oat milk, and notebook refills on the way home at 6:00 PM.',
    updatedAt: 'Yesterday · 05:15 PM',
  },
  {
    id: 'note-3',
    title: 'Reading & Ideas',
    content:
      'Capture quick voice-to-text thoughts for next week’s product sprint and reminder cadence.',
    updatedAt: 'Dec 7 · 11:20 AM',
  },
];

const INITIAL_ALERTS: AlertItem[] = [
  {
    id: 'alert-1',
    noteId: 'note-1',
    category: 'Reminder',
    dueLabel: 'Today 3:00 PM',
    title: 'Design token review upcoming',
    summary:
      'Detected in "Project Kickoff Checklist". Want to open your note before the meeting?',
  },
  {
    id: 'alert-2',
    noteId: 'note-2',
    category: 'Errand',
    dueLabel: 'Today 6:00 PM',
    title: 'Evening pickup list ready',
    summary:
      '3 items noted in "Groceries & Errands" scheduled for your commute home.',
  },
];

function loadInitialTheme(): ThemeSettings {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
      return {
        darkMode: Boolean(parsed.darkMode),
        uiColor: parsed.uiColor ?? 'blue',
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { darkMode: false, uiColor: 'blue' };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode audio recording.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('notes');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [notes, setNotes] = useState<NoteItem[]>(INITIAL_NOTES);
  const [activeNoteId, setActiveNoteId] = useState<string>(INITIAL_NOTES[0].id);
  const [alerts, setAlerts] = useState<AlertItem[]>(INITIAL_ALERTS);
  const [preferences, setPreferences] = useState<AssistantPreferences>({
    proactiveReminders: true,
    morningDigest: true,
    deadlineDetection: true,
    cadence: 'immediate',
  });
  const [theme, setTheme] = useState<ThemeSettings>(loadInitialTheme);

  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveInterimTranscript, setLiveInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceInsertToken, setVoiceInsertToken] = useState<{
    id: number;
    noteId: string;
    text: string;
  } | null>(null);

  const [isAnalyzingNotes, setIsAnalyzingNotes] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [liveToastAlert, setLiveToastAlert] = useState<AlertItem | null>(null);

  // AI Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatMode, setChatMode] = useState<ChatMode>('general');
  const [chatIncludeNote, setChatIncludeNote] = useState(true);
  const [isChatSending, setIsChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Search & Maps state
  const [researchMode, setResearchMode] = useState<ResearchMode>('search');
  const [researchQuery, setResearchQuery] = useState('');

  // Decisions API triage state
  const [triageByNoteId, setTriageByNoteId] = useState<
    Record<string, NoteTriageResult>
  >({});
  const [isScoringNotes, setIsScoringNotes] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [sortByPriority, setSortByPriority] = useState(false);

  const liveWsRef = useRef<WebSocket | null>(null);
  const liveCtxRef = useRef<AudioContext | null>(null);
  const liveProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const isLiveRecordingRef = useRef(false);
  const activeNoteIdRef = useRef(activeNoteId);
  const insertCounterRef = useRef(1);

  const analyzeDebounceRef = useRef<number | null>(null);
  const hasInteractedRef = useRef(false);
  const alertsRef = useRef<AlertItem[]>(INITIAL_ALERTS);

  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);

  useEffect(() => {
    activeNoteIdRef.current = activeNoteId;
  }, [activeNoteId]);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () =>
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  const stopLiveDictation = useCallback(() => {
    isLiveRecordingRef.current = false;
    setIsRecording(false);
    setLiveInterimTranscript('');

    if (liveProcessorRef.current) {
      try {
        liveProcessorRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      liveProcessorRef.current.onaudioprocess = null;
      liveProcessorRef.current = null;
    }

    if (liveStreamRef.current) {
      liveStreamRef.current.getTracks().forEach((track) => track.stop());
      liveStreamRef.current = null;
    }

    if (liveCtxRef.current) {
      if (liveCtxRef.current.state !== 'closed') {
        void liveCtxRef.current.close();
      }
      liveCtxRef.current = null;
    }

    if (liveWsRef.current) {
      if (
        liveWsRef.current.readyState === WebSocket.OPEN ||
        liveWsRef.current.readyState === WebSocket.CONNECTING
      ) {
        liveWsRef.current.close();
      }
      liveWsRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopLiveDictation();
      if (analyzeDebounceRef.current !== null) {
        window.clearTimeout(analyzeDebounceRef.current);
      }
    };
  }, [stopLiveDictation]);

  useEffect(() => {
    if (!liveToastAlert) return;
    const timer = window.setTimeout(() => {
      setLiveToastAlert(null);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [liveToastAlert]);

  const activeNote = useMemo(
    () => notes.find((note) => note.id === activeNoteId) ?? notes[0] ?? null,
    [notes, activeNoteId],
  );

  const insertTextIntoActiveNote = useCallback(
    (textToInsert: string) => {
      const cleaned = textToInsert.trim();
      if (!cleaned) return;
      hasInteractedRef.current = true;
      let targetId = activeNoteIdRef.current;

      if (!targetId || !notes.some((n) => n.id === targetId)) {
        targetId = `note-${Date.now()}`;
        const newNote: NoteItem = {
          id: targetId,
          title: '',
          content: cleaned.replace(/\n/g, '<br>'),
          updatedAt: 'Just now',
        };
        setNotes((prev) => [newNote, ...prev]);
        setActiveNoteId(targetId);
        activeNoteIdRef.current = targetId;
      } else {
        setVoiceInsertToken({
          id: ++insertCounterRef.current,
          noteId: targetId,
          text: cleaned,
        });
      }
      setActiveTab('notes');
    },
    [notes],
  );

  const runAiAnalysis = useCallback(
    async (
      notesToScan: NoteItem[],
      prefsToUse: AssistantPreferences,
      showToastForNew: boolean,
    ) => {
      setIsAnalyzingNotes(true);
      setAiError(null);
      try {
        const res = await fetch('/api/analyze-notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            notes: notesToScan,
            preferences: prefsToUse,
          }),
        });
        const payload = (await res.json()) as {
          alerts?: AlertItem[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(payload.error || 'AI note analysis failed.');
        }

        const nextAlerts = Array.isArray(payload.alerts) ? payload.alerts : [];
        const previousTitles = new Set(
          alertsRef.current.map((a) => `${a.noteId}:${a.title.toLowerCase()}`),
        );
        setAlerts(nextAlerts);

        if (showToastForNew) {
          const newlyFound = nextAlerts.find(
            (item) =>
              !previousTitles.has(`${item.noteId}:${item.title.toLowerCase()}`),
          );
          if (newlyFound) {
            setLiveToastAlert(newlyFound);
          }
        }
      } catch (err) {
        setAiError(
          err instanceof Error
            ? err.message
            : 'Unable to check notes for AI reminders.',
        );
      } finally {
        setIsAnalyzingNotes(false);
      }
    },
    [],
  );

  // Debounced background AI check after the user edits notes or preferences
  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (
      !preferences.proactiveReminders &&
      !preferences.morningDigest &&
      !preferences.deadlineDetection
    ) {
      setAlerts([]);
      return;
    }

    if (analyzeDebounceRef.current !== null) {
      window.clearTimeout(analyzeDebounceRef.current);
    }
    analyzeDebounceRef.current = window.setTimeout(() => {
      void runAiAnalysis(notes, preferences, true);
    }, 1800);

    return () => {
      if (analyzeDebounceRef.current !== null) {
        window.clearTimeout(analyzeDebounceRef.current);
      }
    };
  }, [notes, preferences, runAiAnalysis]);

  const handleCreateNote = useCallback(() => {
    const newId = `note-${Date.now()}`;
    const created: NoteItem = {
      id: newId,
      title: '',
      content: '',
      updatedAt: 'Just now',
    };
    setNotes((prev) => [created, ...prev]);
    setActiveNoteId(newId);
    setActiveTab('notes');
    setIsMenuOpen(false);
  }, []);

  const handleUpdateNote = useCallback(
    (noteId: string, fields: Partial<Pick<NoteItem, 'title' | 'content'>>) => {
      hasInteractedRef.current = true;
      setNotes((prev) =>
        prev.map((note) =>
          note.id === noteId
            ? { ...note, ...fields, updatedAt: 'Edited just now' }
            : note,
        ),
      );
    },
    [],
  );

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      hasInteractedRef.current = true;
      setNotes((prev) => {
        const remaining = prev.filter((n) => n.id !== noteId);
        if (activeNoteId === noteId) {
          setActiveNoteId(remaining[0]?.id ?? '');
        }
        return remaining;
      });
    },
    [activeNoteId],
  );

  const handleDismissAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    setLiveToastAlert((prev) => (prev?.id === alertId ? null : prev));
  }, []);

  const handleOpenNoteFromAlert = useCallback(
    (noteId: string) => {
      if (notes.some((n) => n.id === noteId)) {
        setActiveNoteId(noteId);
      }
      setActiveTab('notes');
      setLiveToastAlert(null);
    },
    [notes],
  );

  const handleUpdatePreferences = useCallback(
    (patch: Partial<AssistantPreferences>) => {
      hasInteractedRef.current = true;
      setPreferences((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const handleUpdateTheme = useCallback((patch: Partial<ThemeSettings>) => {
    setTheme((prev) => ({ ...prev, ...patch }));
  }, []);

  // Pre-recorded audio file upload -> batch transcription (gemini-3.5-transcribe)
  const handleTranscribeAudioFile = useCallback(
    async (file: File) => {
      setIsTranscribing(true);
      setVoiceError(null);
      try {
        const audioBase64 = await blobToBase64(file);
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType: file.type || 'audio/mp3',
          }),
        });
        const payload = (await res.json()) as {
          text?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(payload.error || 'Audio file transcription failed.');
        }
        const transcript = (payload.text ?? '').trim();
        if (!transcript) {
          setVoiceError('No speech detected in the audio file.');
          return;
        }
        insertTextIntoActiveNote(transcript);
      } catch (err) {
        setVoiceError(
          err instanceof Error
            ? err.message
            : 'Unable to transcribe uploaded audio file.',
        );
      } finally {
        setIsTranscribing(false);
      }
    },
    [insertTextIntoActiveNote],
  );

  // Live streaming voice dictation via Footer mic button (gemini-3.5-transcribe-live)
  const handleToggleRecord = useCallback(async () => {
    setVoiceError(null);

    if (isLiveRecordingRef.current) {
      stopLiveDictation();
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setVoiceError('Live microphone capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveStreamRef.current = stream;

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      liveCtxRef.current = audioCtx;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${wsProtocol}//${window.location.host}/ws/transcribe-live`,
      );
      liveWsRef.current = ws;

      ws.onopen = () => {
        isLiveRecordingRef.current = true;
        setIsRecording(true);
        setActiveTab('notes');

        const source = audioCtx.createMediaStreamSource(stream);
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        liveProcessorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (!isLiveRecordingRef.current) return;
          const socket = liveWsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;
          const base64 = float32PcmToBase64(event.inputBuffer.getChannelData(0));
          socket.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(audioCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            interimTranscript?: string;
            transcript?: string;
            error?: string;
          };
          if (msg.error) {
            setVoiceError(msg.error);
            stopLiveDictation();
            return;
          }
          if (typeof msg.interimTranscript === 'string') {
            setLiveInterimTranscript(msg.interimTranscript.trim());
          }
          if (typeof msg.transcript === 'string' && msg.transcript.trim()) {
            setLiveInterimTranscript('');
            insertTextIntoActiveNote(msg.transcript.trim());
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onerror = () => {
        setVoiceError('Live dictation WebSocket failed to connect.');
        stopLiveDictation();
      };

      ws.onclose = () => {
        if (isLiveRecordingRef.current) {
          stopLiveDictation();
        }
      };
    } catch {
      setVoiceError(
        'Microphone access was denied. Allow microphone access to stream voice dictation.',
      );
      stopLiveDictation();
    }
  }, [insertTextIntoActiveNote, stopLiveDictation]);

  const handleSendChatMessage = useCallback(
    async (text: string) => {
      const userMessage: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        text,
      };
      const nextHistory = [...chatMessages, userMessage];
      setChatMessages(nextHistory);
      setIsChatSending(true);
      setChatError(null);

      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: nextHistory.map((m) => ({
              role: m.role,
              text: m.text,
            })),
            activeNote: activeNote
              ? { title: activeNote.title, content: activeNote.content }
              : null,
            includeNoteContext: chatIncludeNote,
            mode: chatMode,
          }),
        });
        const data = (await res.json()) as {
          reply?: string;
          modelUsed?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Chat request failed.');
        }

        const assistantMsg: ChatMessage = {
          id: `msg-${Date.now()}-m`,
          role: 'model',
          text: data.reply || 'No response generated.',
          modelUsed: data.modelUsed,
        };
        setChatMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        setChatError(
          err instanceof Error ? err.message : 'Unable to send chat message.',
        );
      } finally {
        setIsChatSending(false);
      }
    },
    [chatMessages, activeNote, chatIncludeNote, chatMode],
  );

  const handleScoreNotes = useCallback(
    async (singleNoteId?: string) => {
      const targetNotes = singleNoteId
        ? notes.filter((n) => n.id === singleNoteId)
        : notes;
      if (targetNotes.length === 0) return;

      setIsScoringNotes(true);
      setTriageError(null);
      try {
        const res = await fetch('/api/ai/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notes: targetNotes }),
        });
        const data = (await res.json()) as {
          results?: NoteTriageResult[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Failed to score notes.');
        }

        const items = Array.isArray(data.results) ? data.results : [];
        setTriageByNoteId((prev) => {
          const next = { ...prev };
          for (const item of items) {
            next[item.noteId] = item;
          }
          return next;
        });

        if (!singleNoteId) {
          setActiveTab('triage');
        }
      } catch (err) {
        setTriageError(
          err instanceof Error ? err.message : 'Failed to score notes.',
        );
      } finally {
        setIsScoringNotes(false);
      }
    },
    [notes],
  );

  const handleSortNotesByPriority = useCallback(() => {
    setSortByPriority(true);
    setNotes((prev) =>
      [...prev].sort((a, b) => {
        const scoreA = triageByNoteId[a.id]?.urgencyScore ?? -1;
        const scoreB = triageByNoteId[b.id]?.urgencyScore ?? -1;
        return scoreB - scoreA;
      }),
    );
  }, [triageByNoteId]);

  const handleOpenResearch = useCallback(
    (mode: ResearchMode, initialQuery?: string) => {
      setResearchMode(mode);
      if (typeof initialQuery === 'string' && initialQuery.trim()) {
        setResearchQuery(initialQuery.trim());
      }
      setActiveTab('research');
    },
    [],
  );

  return (
    <div className="h-dvh flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Case A Mandatory Google Maps Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Header
        onOpenMenu={() => setIsMenuOpen(true)}
        alertCount={alerts.length}
      />

      <Sidebar
        isOpen={isMenuOpen}
        activeTab={activeTab}
        notes={notes}
        activeNoteId={activeNote?.id ?? ''}
        alertCount={alerts.length}
        triageByNoteId={triageByNoteId}
        sortByPriority={sortByPriority}
        onToggleSortByPriority={() => setSortByPriority((prev) => !prev)}
        onClose={() => setIsMenuOpen(false)}
        onSelectTab={setActiveTab}
        onSelectNote={setActiveNoteId}
        onDeleteNote={handleDeleteNote}
      />

      {/* Live AI Notification Toast when new reminder is detected */}
      {liveToastAlert && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-3 top-[60px] z-40 w-[calc(100vw-24px)] max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-soft-text)',
                }}
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {liveToastAlert.category} · {liveToastAlert.dueLabel}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {liveToastAlert.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                  {liveToastAlert.summary}
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleOpenNoteFromAlert(liveToastAlert.noteId)}
                    style={{ color: 'var(--accent-soft-text)' }}
                    className="text-xs font-semibold hover:underline"
                  >
                    Open note
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('alerts');
                      setLiveToastAlert(null);
                    }}
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    All alerts
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setLiveToastAlert(null)}
              className="min-h-[32px] min-w-[32px] -mr-1 -mt-1 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <Body
        activeTab={activeTab}
        notes={notes}
        activeNote={activeNote}
        alerts={alerts}
        preferences={preferences}
        theme={theme}
        voiceInsertToken={voiceInsertToken}
        liveInterimTranscript={liveInterimTranscript}
        voiceError={voiceError}
        isAnalyzingNotes={isAnalyzingNotes}
        aiError={aiError}
        chatMessages={chatMessages}
        chatMode={chatMode}
        chatIncludeNote={chatIncludeNote}
        isChatSending={isChatSending}
        chatError={chatError}
        researchMode={researchMode}
        researchQuery={researchQuery}
        triageByNoteId={triageByNoteId}
        isScoringNotes={isScoringNotes}
        triageError={triageError}
        onDismissVoiceError={() => setVoiceError(null)}
        onDismissAiError={() => setAiError(null)}
        onAnalyzeNotes={() => {
          void runAiAnalysis(notes, preferences, true);
        }}
        onUpdateNote={handleUpdateNote}
        onCreateNote={handleCreateNote}
        onDismissAlert={handleDismissAlert}
        onOpenNoteFromAlert={handleOpenNoteFromAlert}
        onUpdatePreferences={handleUpdatePreferences}
        onUpdateTheme={handleUpdateTheme}
        onSelectTab={setActiveTab}
        onTranscribeAudioFile={(file) => {
          void handleTranscribeAudioFile(file);
        }}
        onChangeChatMode={setChatMode}
        onToggleChatNoteContext={setChatIncludeNote}
        onSendChatMessage={(msg) => {
          void handleSendChatMessage(msg);
        }}
        onClearChat={() => setChatMessages([])}
        onDismissChatError={() => setChatError(null)}
        onInsertIntoActiveNote={insertTextIntoActiveNote}
        onOpenResearch={handleOpenResearch}
        onChangeResearchMode={setResearchMode}
        onScoreNotes={(singleId) => {
          void handleScoreNotes(singleId);
        }}
        onSortNotesByPriority={handleSortNotesByPriority}
        onDismissTriageError={() => setTriageError(null)}
      />

      <Footer
        isRecording={isRecording}
        isTranscribing={isTranscribing}
        onToggleRecord={() => {
          void handleToggleRecord();
        }}
        onCreateNote={handleCreateNote}
      />
    </div>
  );
}
