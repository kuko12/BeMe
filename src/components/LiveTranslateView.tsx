import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Languages,
  Mic,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { PcmAudioPlayer, float32PcmToBase64 } from '../utils/audioPcm';

interface LiveTranslateViewProps {
  onInsertIntoNote: (text: string) => void;
}

const TARGET_LANGUAGES = [
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh', label: 'Chinese (Mandarin)' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'it', label: 'Italian' },
  { code: 'et', label: 'Estonian' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
];

const VOICE_OPTIONS = [
  { id: '', label: 'Mirror speaker voice' },
  { id: 'Kore', label: 'Kore (Warm)' },
  { id: 'Puck', label: 'Puck (Bright)' },
  { id: 'Zephyr', label: 'Zephyr (Clear)' },
  { id: 'Charon', label: 'Charon (Deep)' },
  { id: 'Fenrir', label: 'Fenrir (Grounded)' },
];

export function LiveTranslateView({
  onInsertIntoNote,
}: LiveTranslateViewProps) {
  const [targetLanguageCode, setTargetLanguageCode] = useState('es');
  const [voiceName, setVoiceName] = useState('');
  const [isActive, setIsActive] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const activeRef = useRef(false);

  const stopTranslation = useCallback(() => {
    activeRef.current = false;
    setIsActive(false);
    setIsConnecting(false);

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      if (inputCtxRef.current.state !== 'closed') {
        void inputCtxRef.current.close();
      }
      inputCtxRef.current = null;
    }

    if (wsRef.current) {
      if (
        wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING
      ) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }

    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopTranslation();
    };
  }, [stopTranslation]);

  const startTranslation = async () => {
    setStatusError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setStatusError('Microphone capture is not supported in this browser.');
      return;
    }

    setIsConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }
      inputCtxRef.current = inputCtx;

      const player = new PcmAudioPlayer();
      playerRef.current = player;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        targetLanguageCode,
      });
      if (voiceName) {
        params.set('voiceName', voiceName);
      }
      const ws = new WebSocket(
        `${wsProtocol}//${window.location.host}/ws/translate-live?${params.toString()}`,
      );
      wsRef.current = ws;

      ws.onopen = () => {
        activeRef.current = true;
        setIsConnecting(false);
        setIsActive(true);

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (!activeRef.current) return;
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;
          const channelData = event.inputBuffer.getChannelData(0);
          const audioBase64 = float32PcmToBase64(channelData);
          socket.send(JSON.stringify({ audio: audioBase64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            inputTranscript?: string;
            outputTranscript?: string;
            audio?: string;
            interrupted?: boolean;
            error?: string;
          };

          if (msg.error) {
            setStatusError(msg.error);
            stopTranslation();
            return;
          }
          if (msg.inputTranscript) {
            setInputTranscript((prev) =>
              prev ? `${prev} ${msg.inputTranscript}`.trim() : msg.inputTranscript!,
            );
          }
          if (msg.outputTranscript) {
            setOutputTranscript((prev) =>
              prev
                ? `${prev} ${msg.outputTranscript}`.trim()
                : msg.outputTranscript!,
            );
          }
          if (msg.interrupted) {
            playerRef.current?.interrupt();
          }
          if (msg.audio) {
            playerRef.current?.playBase64Pcm24k(msg.audio);
          }
        } catch {
          // Ignore malformed server payload
        }
      };

      ws.onerror = () => {
        setStatusError('Live translation connection failed.');
        stopTranslation();
      };

      ws.onclose = () => {
        if (activeRef.current) {
          stopTranslation();
        }
      };
    } catch {
      setStatusError(
        'Microphone access was denied or unavailable for live translation.',
      );
      stopTranslation();
    }
  };

  const selectedLanguageLabel =
    TARGET_LANGUAGES.find((l) => l.code === targetLanguageCode)?.label ??
    targetLanguageCode;

  return (
    <section
      aria-label="Live Speech Translation"
      className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 overflow-y-auto"
    >
      <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          Live Speech Translation
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Real-time speech-to-speech interpretation with dual live transcripts.
        </p>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div>
          <label
            htmlFor="translate-target-lang"
            className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
          >
            Translate Into
          </label>
          <select
            id="translate-target-lang"
            disabled={isActive || isConnecting}
            value={targetLanguageCode}
            onChange={(e) => setTargetLanguageCode(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {TARGET_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="translate-voice-preset"
            className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
          >
            Output Voice
          </label>
          <select
            id="translate-voice-preset"
            disabled={isActive || isConnecting}
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id || 'mirror'} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isActive
                ? `Listening & translating live into ${selectedLanguageLabel}...`
                : isConnecting
                  ? 'Connecting to Gemini Live...'
                  : '16kHz mic input · 24kHz translated audio playback'}
            </span>
          </div>

          <button
            type="button"
            disabled={isConnecting}
            onClick={() => {
              if (isActive) {
                stopTranslation();
              } else {
                void startTranslation();
              }
            }}
            style={
              isActive
                ? undefined
                : {
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }
            }
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all ${
              isActive
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'hover:opacity-95 disabled:opacity-60'
            }`}
          >
            {isActive ? (
              <>
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Stop Live Translate</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Start Live Translate</span>
              </>
            )}
          </button>
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
        >
          <span>{statusError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setStatusError(null)}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Dual Transcripts */}
      <div className="mt-4 grid grid-cols-1 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
              Spoken Original
            </h2>
            {inputTranscript && (
              <button
                type="button"
                onClick={() => setInputTranscript('')}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>
          <p className="mt-2 min-h-[56px] text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
            {inputTranscript ||
              'Tap Start Live Translate and speak normally into your microphone.'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{selectedLanguageLabel} Translation</span>
            </h2>
            {outputTranscript && (
              <button
                type="button"
                onClick={() => setOutputTranscript('')}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>
          <p className="mt-2 min-h-[72px] text-base leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
            {outputTranscript || 'Translated speech & text will stream here.'}
          </p>

          {outputTranscript && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onInsertIntoNote(outputTranscript)}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium hover:opacity-95"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Insert Translation into Note</span>
              </button>
              {inputTranscript && (
                <button
                  type="button"
                  onClick={() =>
                    onInsertIntoNote(
                      `${inputTranscript}\n[${selectedLanguageLabel}]: ${outputTranscript}`,
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Insert Both Languages</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
