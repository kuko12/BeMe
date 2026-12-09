import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ChatMessage, ChatMode, NoteItem } from '../types';
import { stripHtmlToText } from '../utils/sanitizeHtml';

interface AiChatViewProps {
  activeNote: NoteItem | null;
  messages: ChatMessage[];
  mode: ChatMode;
  includeNoteContext: boolean;
  isSending: boolean;
  error: string | null;
  onChangeMode: (mode: ChatMode) => void;
  onToggleNoteContext: (next: boolean) => void;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onInsertIntoNote: (text: string) => void;
  onDismissError: () => void;
}

const CHAT_MODES: { id: ChatMode; label: string; hint: string }[] = [
  { id: 'general', label: 'General', hint: 'Balanced Gemini 4 Hydrogen' },
  { id: 'quick', label: 'Quick', hint: 'Fast Flash-Lite replies' },
  { id: 'deep', label: 'Deep Analysis', hint: 'High reasoning depth' },
  { id: 'plan', label: 'Complex Plan', hint: 'Maximum multi-step synthesis' },
];

const STARTER_PROMPTS = [
  'Summarize the active note into 3 crisp action items.',
  'Turn these rough thoughts into a structured checklist.',
  'Suggest follow-up questions I might have missed.',
];

export function AiChatView({
  activeNote,
  messages,
  mode,
  includeNoteContext,
  isSending,
  error,
  onChangeMode,
  onToggleNoteContext,
  onSendMessage,
  onClearChat,
  onInsertIntoNote,
  onDismissError,
}: AiChatViewProps) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;
    setDraft('');
    onSendMessage(trimmed);
  };

  const activeNoteTitle = activeNote?.title.trim() || 'Untitled note';
  const hasNoteText =
    Boolean(activeNote?.title.trim()) ||
    Boolean(activeNote && stripHtmlToText(activeNote.content));

  return (
    <section
      aria-label="AI Chat"
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col min-h-0 px-4 py-4 sm:px-6"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            AI Chat
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Multi-turn assistant ·{' '}
            {CHAT_MODES.find((m) => m.id === mode)?.hint ?? 'Gemini 4'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="chat-mode-select" className="sr-only">
            Response depth
          </label>
          <select
            id="chat-mode-select"
            value={mode}
            onChange={(e) => onChangeMode(e.target.value as ChatMode)}
            className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {CHAT_MODES.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              aria-label="Clear chat history"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Note Context Toggle */}
      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 px-3.5 py-2 shrink-0">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
            Context: {activeNote ? activeNoteTitle : 'No note selected'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {includeNoteContext && hasNoteText
              ? 'Active note text is shared with the assistant.'
              : 'Chatting without reading your active note.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={includeNoteContext}
          aria-label="Include active note context"
          onClick={() => onToggleNoteContext(!includeNoteContext)}
          style={
            includeNoteContext
              ? { backgroundColor: 'var(--accent)' }
              : undefined
          }
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
            includeNoteContext ? '' : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              includeNoteContext ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 shrink-0"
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

      {/* Scrollable Conversation Thread */}
      <div className="mt-3 flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
        {messages.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold">
                Ask about your note or brainstorm
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Replies can be inserted straight into the active note in one tap.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  style={
                    isUser
                      ? {
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-fg)',
                        }
                      : undefined
                  }
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? ''
                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.text}
                </div>
                {!isUser && (
                  <div className="mt-1.5 flex items-center gap-3 px-1">
                    {msg.modelUsed && (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        {msg.modelUsed}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onInsertIntoNote(msg.text)}
                      style={{ color: 'var(--accent-soft-text)' }}
                      className="inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Insert into Note</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400 w-fit">
            <Sparkles className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
            <span>Thinking...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="mt-3 flex items-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-3 shrink-0"
      >
        <label htmlFor="ai-chat-input" className="sr-only">
          Message Gemini assistant
        </label>
        <textarea
          id="ai-chat-input"
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          placeholder="Ask about your note, rewrite a section, or plan next steps..."
          className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isSending}
          aria-label="Send message"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
          }}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:opacity-95 disabled:opacity-50 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
