import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bell,
  Compass,
  FileText,
  Languages,
  Lightbulb,
  ListChecks,
  MessageSquare,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { NavTab, NoteItem, NoteTriageResult } from '../types';
import { stripHtmlToText } from '../utils/sanitizeHtml';

interface SidebarProps {
  isOpen: boolean;
  activeTab: NavTab;
  notes: NoteItem[];
  activeNoteId: string;
  alertCount: number;
  triageByNoteId: Record<string, NoteTriageResult>;
  sortByPriority: boolean;
  onToggleSortByPriority: () => void;
  onClose: () => void;
  onSelectTab: (tab: NavTab) => void;
  onSelectNote: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
}

const WORKSPACE_ITEMS: {
  id: NavTab;
  label: string;
  icon: typeof FileText;
}[] = [
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'assistant', label: 'Assistant', icon: Lightbulb },
];

const AI_TOOL_ITEMS: {
  id: NavTab;
  label: string;
  icon: typeof FileText;
}[] = [
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'translate', label: 'Live Translate', icon: Languages },
  { id: 'research', label: 'Search & Map', icon: Compass },
  { id: 'triage', label: 'Sort & Score', icon: ListChecks },
];

export function Sidebar({
  isOpen,
  activeTab,
  notes,
  activeNoteId,
  alertCount,
  triageByNoteId,
  sortByPriority,
  onToggleSortByPriority,
  onClose,
  onSelectTab,
  onSelectNote,
  onDeleteNote,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const hasScores = Object.keys(triageByNoteId).length > 0;

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const matched = !query
      ? notes
      : notes.filter((note) => {
          const titleMatch = note.title.toLowerCase().includes(query);
          const bodyMatch = stripHtmlToText(note.content)
            .toLowerCase()
            .includes(query);
          return titleMatch || bodyMatch;
        });

    if (!sortByPriority) return matched;
    return [...matched].sort((a, b) => {
      const scoreA = triageByNoteId[a.id]?.urgencyScore ?? -1;
      const scoreB = triageByNoteId[b.id]?.urgencyScore ?? -1;
      return scoreB - scoreA;
    });
  }, [notes, searchQuery, sortByPriority, triageByNoteId]);

  if (!isOpen) return null;

  const renderNavButton = (item: {
    id: NavTab;
    label: string;
    icon: typeof FileText;
  }) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <li key={item.id}>
        <button
          type="button"
          onClick={() => {
            onSelectTab(item.id);
            onClose();
          }}
          style={
            isActive
              ? {
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-soft-text)',
                }
              : undefined
          }
          className={`flex w-full min-h-[44px] items-center justify-between rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            isActive
              ? ''
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <span className="flex items-center gap-3">
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </span>
          {item.id === 'alerts' && alertCount > 0 && (
            <span
              className="text-xs font-semibold tabular-nums"
              style={{ color: 'var(--accent-soft-text)' }}
            >
              {alertCount}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
    >
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-[2px] transition-opacity"
      />

      <aside className="relative z-10 flex h-full w-[290px] max-w-[82vw] flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-xl">
        <div className="flex h-[52px] items-center justify-end border-b border-slate-200 dark:border-slate-800 px-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Menu sections"
          className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-3 overflow-y-auto max-h-[55%] shrink-0"
        >
          <ul className="flex flex-col gap-0.5">
            {WORKSPACE_ITEMS.map(renderNavButton)}
          </ul>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="px-3 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              AI Tools
            </p>
            <ul className="flex flex-col gap-0.5">
              {AI_TOOL_ITEMS.map(renderNavButton)}
            </ul>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <ul className="flex flex-col gap-0.5">
              {renderNavButton({
                id: 'settings',
                label: 'Settings',
                icon: Settings,
              })}
            </ul>
          </div>
        </nav>

        <div className="flex-1 overflow-y-auto p-3">
          <div className="flex items-center justify-between px-2 pb-2">
            <h2 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
              Saved Notes
            </h2>
            <div className="flex items-center gap-2">
              {hasScores && (
                <button
                  type="button"
                  onClick={onToggleSortByPriority}
                  title="Toggle priority sort"
                  style={
                    sortByPriority
                      ? { color: 'var(--accent-soft-text)' }
                      : undefined
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  <span>{sortByPriority ? 'Priority' : 'Recent'}</span>
                </button>
              )}
              <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                {searchQuery.trim()
                  ? `${filteredNotes.length} / ${notes.length}`
                  : notes.length}
              </span>
            </div>
          </div>

          <div className="relative mb-2.5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <label htmlFor="sidebar-note-search" className="sr-only">
              Search notes
            </label>
            <input
              id="sidebar-note-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes..."
              className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 pl-8 pr-8 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {notes.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-400 dark:text-slate-500">
              No saved notes.
            </p>
          ) : filteredNotes.length === 0 ? (
            <div className="px-2 py-4">
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No matching notes.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-1.5 text-xs font-medium hover:underline"
                style={{ color: 'var(--accent-soft-text)' }}
              >
                Clear search
              </button>
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {filteredNotes.map((note) => {
                const isSelected =
                  activeTab === 'notes' && activeNoteId === note.id;
                const previewText = stripHtmlToText(note.content);
                const triage = triageByNoteId[note.id];
                return (
                  <li
                    key={note.id}
                    className={`group flex items-center gap-1 rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectNote(note.id);
                        onSelectTab('notes');
                        onClose();
                      }}
                      className="min-h-[44px] flex-1 min-w-0 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-lg"
                    >
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {note.title.trim() || 'Untitled note'}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {triage
                          ? `${triage.category} · ${triage.urgencyLabel} · ${previewText || note.updatedAt}`
                          : previewText || note.updatedAt}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${note.title.trim() || 'Untitled note'}`}
                      onClick={() => onDeleteNote(note.id)}
                      className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
