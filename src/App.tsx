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
  NavTab,
  NoteItem,
  ThemeSettings,
} from './types';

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

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceInsertToken, setVoiceInsertToken] = useState<{
    id: number;
    noteId: string;
    text: string;
  } | null>(null);

  const [isAnalyzingNotes, setIsAnalyzingNotes] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [liveToastAlert, setLiveToastAlert] = useState<AlertItem | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const analyzeDebounceRef = useRef<number | null>(null);
  const hasInteractedRef = useRef(false);
  const alertsRef = useRef<AlertItem[]>(INITIAL_ALERTS);

  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (analyzeDebounceRef.current !== null) {
        window.clearTimeout(analyzeDebounceRef.current);
      }
    };
  }, []);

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

  const transcribeRecordedAudio = useCallback(
    async (audioBlob: Blob, mimeType: string) => {
      setIsTranscribing(true);
      setVoiceError(null);
      try {
        const audioBase64 = await blobToBase64(audioBlob);
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64, mimeType }),
        });

        const payload = (await res.json()) as {
          text?: string;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(payload.error || 'Voice transcription failed.');
        }

        const transcript = (payload.text ?? '').trim();
        if (!transcript) {
          setVoiceError('No speech detected in the recording.');
          return;
        }

        hasInteractedRef.current = true;
        let targetNoteId = activeNote?.id ?? '';
        if (!targetNoteId) {
          targetNoteId = `note-${Date.now()}`;
          const newNote: NoteItem = {
            id: targetNoteId,
            title: '',
            content: transcript,
            updatedAt: 'Just now',
          };
          setNotes((prev) => [newNote, ...prev]);
          setActiveNoteId(targetNoteId);
        } else {
          setVoiceInsertToken({
            id: Date.now(),
            noteId: targetNoteId,
            text: transcript,
          });
        }
        setActiveTab('notes');
      } catch (err) {
        setVoiceError(
          err instanceof Error ? err.message : 'Unable to transcribe recording.',
        );
      } finally {
        setIsTranscribing(false);
      }
    },
    [activeNote],
  );

  const handleToggleRecord = useCallback(async () => {
    setVoiceError(null);

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setVoiceError('Audio recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const mimeType =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, {
          type: resolvedMime,
        });
        audioChunksRef.current = [];
        if (audioBlob.size > 0) {
          void transcribeRecordedAudio(audioBlob, resolvedMime);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      setVoiceError(
        'Microphone access was denied. Allow microphone access to record voice notes.',
      );
      setIsRecording(false);
    }
  }, [isRecording, transcribeRecordedAudio]);

  return (
    <div className="h-dvh flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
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
        activeNote={activeNote}
        alerts={alerts}
        preferences={preferences}
        theme={theme}
        voiceInsertToken={voiceInsertToken}
        voiceError={voiceError}
        isAnalyzingNotes={isAnalyzingNotes}
        aiError={aiError}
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
