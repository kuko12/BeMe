import { ArrowUpDown, RefreshCw, Sparkles, X } from 'lucide-react';
import { NoteItem, NoteTriageResult } from '../types';
import { stripHtmlToText } from '../utils/sanitizeHtml';

interface TriageViewProps {
  notes: NoteItem[];
  triageByNoteId: Record<string, NoteTriageResult>;
  isScoring: boolean;
  error: string | null;
  onScoreAllNotes: () => void;
  onSortNotesByPriority: () => void;
  onOpenNote: (noteId: string) => void;
  onDismissError: () => void;
}

export function TriageView({
  notes,
  triageByNoteId,
  isScoring,
  error,
  onScoreAllNotes,
  onSortNotesByPriority,
  onOpenNote,
  onDismissError,
}: TriageViewProps) {
  const scoredEntries = notes
    .map((note) => ({
      note,
      triage: triageByNoteId[note.id] ?? null,
    }))
    .sort((a, b) => {
      const scoreA = a.triage?.urgencyScore ?? -1;
      const scoreB = b.triage?.urgencyScore ?? -1;
      return scoreB - scoreA;
    });

  const scoredCount = scoredEntries.filter((e) => e.triage !== null).length;
  const actionableCount = scoredEntries.filter(
    (e) => e.triage?.isActionable,
  ).length;

  return (
    <section
      aria-label="Sort Score and Decide"
      className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Sort, Score &amp; Decide
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Calibrated priority scoring &amp; categorization ·{' '}
            <span className="tabular-nums">
              {actionableCount} actionable / {notes.length} notes
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scoredCount > 0 && (
            <button
              type="button"
              onClick={onSortNotesByPriority}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sort Saved Notes</span>
            </button>
          )}
          <button
            type="button"
            onClick={onScoreAllNotes}
            disabled={isScoring || notes.length === 0}
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium hover:opacity-95 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isScoring ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isScoring ? 'Scoring...' : 'Score All Notes'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={onDismissError}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {scoredCount === 0 && !isScoring && (
        <div className="mt-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-6 text-center">
          <Sparkles
            className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ready to score your notes
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Run calibrated Decisions scoring to rank urgency, detect actionable tasks, and categorize notes.
          </p>
          <button
            type="button"
            onClick={onScoreAllNotes}
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2 text-sm font-medium hover:opacity-95"
          >
            Score All Notes
          </button>
        </div>
      )}

      <div className="mt-4 space-y-3">
        {scoredEntries.map(({ note, triage }) => {
          const preview = stripHtmlToText(note.content);
          return (
            <article
              key={note.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {note.title.trim() || 'Untitled note'}
                  </h2>
                  {preview && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {preview}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  style={{ color: 'var(--accent-soft-text)' }}
                  className="min-h-[36px] shrink-0 text-xs font-semibold hover:underline"
                >
                  Open Note
                </button>
              </div>

              {triage ? (
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Actionable
                    </p>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                      {triage.isActionable ? 'Yes' : 'Reference'} ·{' '}
                      {Math.round(triage.actionableProb * 100)}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Category
                    </p>
                    <p className="font-semibold capitalize text-slate-800 dark:text-slate-100">
                      {triage.category}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Priority Score
                    </p>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                      {triage.urgencyLabel} ({triage.urgencyScore.toFixed(1)}/
                      {triage.urgencyMax})
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                  Not scored yet
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
