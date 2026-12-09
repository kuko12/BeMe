import { Loader2, Mic, Plus, Square } from 'lucide-react';

interface FooterProps {
  isRecording: boolean;
  isTranscribing: boolean;
  onToggleRecord: () => void;
  onCreateNote: () => void;
}

export function Footer({
  isRecording,
  isTranscribing,
  onToggleRecord,
  onCreateNote,
}: FooterProps) {
  return (
    <footer className="sticky bottom-0 z-30 h-[60px] w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shrink-0">
      <div className="mx-auto grid h-full max-w-5xl grid-cols-3 items-center px-4 sm:px-6">
        {/* Left spacer / transient voice feedback */}
        <div className="justify-self-start min-w-0">
          {isRecording && (
            <span className="text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
              Listening live...
            </span>
          )}
          {!isRecording && isTranscribing && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Transcribing...
            </span>
          )}
        </div>

        {/* Center: Red circle live voice-to-text button */}
        <div className="justify-self-center">
          <button
            type="button"
            onClick={onToggleRecord}
            disabled={isTranscribing}
            aria-label={
              isTranscribing
                ? 'Transcribing voice recording'
                : isRecording
                  ? 'Stop live dictation'
                  : 'Start live voice dictation'
            }
            aria-pressed={isRecording}
            className={`flex h-11 w-11 items-center justify-center rounded-full bg-red-600 text-white shadow-sm transition-all duration-150 hover:bg-red-700 active:scale-[0.95] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 ${
              isRecording ? 'ring-4 ring-red-500/25' : ''
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : isRecording ? (
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Right: Create new note button */}
        <div className="justify-self-end">
          <button
            type="button"
            onClick={onCreateNote}
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 hover:opacity-95 active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Note</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
