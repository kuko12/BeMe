import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bell,
  Bold,
  Check,
  FileAudio,
  Globe,
  Italic,
  Languages,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  MapPin,
  MessageSquare,
  Moon,
  Quote,
  Redo2,
  RefreshCw,
  RemoveFormatting,
  Strikethrough,
  Sun,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { UI_COLOR_OPTIONS } from '../theme';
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
  UiColorId,
} from '../types';
import { sanitizeNoteHtml } from '../utils/sanitizeHtml';
import { AiChatView } from './AiChatView';
import { LiveTranslateView } from './LiveTranslateView';
import { ResearchMapView } from './ResearchMapView';
import { TriageView } from './TriageView';

interface BodyProps {
  activeTab: NavTab;
  notes: NoteItem[];
  activeNote: NoteItem | null;
  alerts: AlertItem[];
  preferences: AssistantPreferences;
  theme: ThemeSettings;
  voiceInsertToken: { id: number; noteId: string; text: string } | null;
  liveInterimTranscript: string;
  voiceError: string | null;
  isAnalyzingNotes: boolean;
  aiError: string | null;
  chatMessages: ChatMessage[];
  chatMode: ChatMode;
  chatIncludeNote: boolean;
  isChatSending: boolean;
  chatError: string | null;
  researchMode: ResearchMode;
  researchQuery: string;
  triageByNoteId: Record<string, NoteTriageResult>;
  isScoringNotes: boolean;
  triageError: string | null;
  onDismissVoiceError: () => void;
  onDismissAiError: () => void;
  onAnalyzeNotes: () => void;
  onUpdateNote: (
    noteId: string,
    fields: Partial<Pick<NoteItem, 'title' | 'content'>>,
  ) => void;
  onCreateNote: () => void;
  onDismissAlert: (alertId: string) => void;
  onOpenNoteFromAlert: (noteId: string) => void;
  onUpdatePreferences: (patch: Partial<AssistantPreferences>) => void;
  onUpdateTheme: (patch: Partial<ThemeSettings>) => void;
  onSelectTab: (tab: NavTab) => void;
  onTranscribeAudioFile: (file: File) => void;
  onChangeChatMode: (mode: ChatMode) => void;
  onToggleChatNoteContext: (next: boolean) => void;
  onSendChatMessage: (text: string) => void;
  onClearChat: () => void;
  onDismissChatError: () => void;
  onInsertIntoActiveNote: (text: string) => void;
  onOpenResearch: (mode: ResearchMode, initialQuery?: string) => void;
  onChangeResearchMode: (mode: ResearchMode) => void;
  onScoreNotes: (singleNoteId?: string) => void;
  onSortNotesByPriority: () => void;
  onDismissTriageError: () => void;
}

interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  alignLeft: boolean;
  alignCenter: boolean;
  alignRight: boolean;
  textSize: string;
}

const DEFAULT_FORMATS: ActiveFormats = {
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  unorderedList: false,
  orderedList: false,
  alignLeft: true,
  alignCenter: false,
  alignRight: false,
  textSize: '3',
};

const TEXT_SIZE_OPTIONS = [
  { value: '2', label: 'Small' },
  { value: '3', label: 'Normal' },
  { value: '5', label: 'Large' },
  { value: '6', label: 'Heading' },
];

export function Body({
  activeTab,
  notes,
  activeNote,
  alerts,
  preferences,
  theme,
  voiceInsertToken,
  liveInterimTranscript,
  voiceError,
  isAnalyzingNotes,
  aiError,
  chatMessages,
  chatMode,
  chatIncludeNote,
  isChatSending,
  chatError,
  researchMode,
  researchQuery,
  triageByNoteId,
  isScoringNotes,
  triageError,
  onDismissVoiceError,
  onDismissAiError,
  onAnalyzeNotes,
  onUpdateNote,
  onCreateNote,
  onDismissAlert,
  onOpenNoteFromAlert,
  onUpdatePreferences,
  onUpdateTheme,
  onSelectTab,
  onTranscribeAudioFile,
  onChangeChatMode,
  onToggleChatNoteContext,
  onSendChatMessage,
  onClearChat,
  onDismissChatError,
  onInsertIntoActiveNote,
  onOpenResearch,
  onChangeResearchMode,
  onScoreNotes,
  onSortNotesByPriority,
  onDismissTriageError,
}: BodyProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastLoadedNoteIdRef = useRef<string | null>(null);
  const lastAppliedVoiceIdRef = useRef<number>(0);
  const [formats, setFormats] = useState<ActiveFormats>(DEFAULT_FORMATS);

  const syncFormatState = useCallback(() => {
    if (typeof document === 'undefined') return;
    try {
      const fontSizeVal = document.queryCommandValue('fontSize');
      setFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikethrough: document.queryCommandState('strikeThrough'),
        unorderedList: document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
        alignLeft: document.queryCommandState('justifyLeft'),
        alignCenter: document.queryCommandState('justifyCenter'),
        alignRight: document.queryCommandState('justifyRight'),
        textSize: ['2', '3', '5', '6'].includes(fontSizeVal)
          ? fontSizeVal
          : '3',
      });
    } catch {
      // Ignore queryCommandState errors when editor is unfocused
    }
  }, []);

  const saveSelectionRange = useCallback(() => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || !editor || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
    syncFormatState();
  }, [syncFormatState]);

  const restoreSelectionRange = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return;
    if (
      savedRangeRef.current &&
      editor.contains(savedRangeRef.current.commonAncestorContainer)
    ) {
      selection.removeAllRanges();
      selection.addRange(savedRangeRef.current);
    }
  }, []);

  // Load sanitized note HTML when switching notes or entering notes tab
  useEffect(() => {
    if (activeTab !== 'notes') {
      lastLoadedNoteIdRef.current = null;
      return;
    }
    const editor = editorRef.current;
    if (!editor || !activeNote) return;

    if (lastLoadedNoteIdRef.current !== activeNote.id) {
      editor.innerHTML = sanitizeNoteHtml(activeNote.content);
      lastLoadedNoteIdRef.current = activeNote.id;
      savedRangeRef.current = null;
    }
  }, [activeTab, activeNote]);

  // Append newly transcribed or inserted AI text into the active note editor
  useEffect(() => {
    if (
      !voiceInsertToken ||
      voiceInsertToken.id === lastAppliedVoiceIdRef.current ||
      !activeNote ||
      activeNote.id !== voiceInsertToken.noteId ||
      activeTab !== 'notes'
    ) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) return;

    lastAppliedVoiceIdRef.current = voiceInsertToken.id;
    const spokenText = voiceInsertToken.text.trim();
    if (!spokenText) return;

    const currentText = (editor.textContent ?? '').trim();
    if (spokenText.includes('\n')) {
      if (currentText.length > 0) {
        editor.appendChild(document.createElement('br'));
        editor.appendChild(document.createElement('br'));
      }
      const lines = spokenText.split('\n');
      lines.forEach((line, idx) => {
        if (idx > 0) editor.appendChild(document.createElement('br'));
        editor.appendChild(document.createTextNode(line));
      });
    } else {
      const spacer = currentText.length > 0 ? ' ' : '';
      editor.appendChild(document.createTextNode(`${spacer}${spokenText}`));
    }

    const sanitized = sanitizeNoteHtml(editor.innerHTML);
    onUpdateNote(activeNote.id, { content: sanitized });
  }, [voiceInsertToken, activeNote, activeTab, onUpdateNote]);

  const handleEditorInput = () => {
    const editor = editorRef.current;
    if (!editor || !activeNote) return;
    const sanitized = sanitizeNoteHtml(editor.innerHTML);
    onUpdateNote(activeNote.id, { content: sanitized });
    saveSelectionRange();
  };

  const applyFormatCommand = (command: string, value?: string) => {
    restoreSelectionRange();
    document.execCommand(command, false, value);
    handleEditorInput();
    saveSelectionRange();
  };

  const handleClearFormatting = () => {
    restoreSelectionRange();
    document.execCommand('removeFormat', false);
    document.execCommand('formatBlock', false, 'div');
    handleEditorInput();
    saveSelectionRange();
  };

  const activeTriage = activeNote ? triageByNoteId[activeNote.id] : undefined;

  return (
    <main className="flex-1 flex flex-col w-full bg-white dark:bg-slate-950 min-h-0">
      {activeTab === 'notes' && (
        <div className="flex flex-1 flex-col min-h-0">
          {activeNote ? (
            <>
              {/* Title + Scrollable Body Canvas */}
              <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col min-h-0 px-4 pt-4 sm:px-8 sm:pt-6">
                {/* Top of body: Title */}
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3 shrink-0">
                  <label htmlFor="note-title" className="sr-only">
                    Title
                  </label>
                  <input
                    id="note-title"
                    type="text"
                    value={activeNote.title}
                    onChange={(e) =>
                      onUpdateNote(activeNote.id, { title: e.target.value })
                    }
                    placeholder="Title"
                    className="w-full font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 bg-transparent focus:outline-none"
                  />
                  {activeTriage && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 capitalize tabular-nums">
                      {activeTriage.category} · Priority: {activeTriage.urgencyLabel} ({activeTriage.urgencyScore.toFixed(1)}/{activeTriage.urgencyMax}) ·{' '}
                      {activeTriage.isActionable ? 'Actionable' : 'Reference'}
                    </p>
                  )}
                </div>

                {/* Live Interim Dictation Strip */}
                {liveInterimTranscript && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 shrink-0"
                  >
                    <span className="font-medium text-red-600 dark:text-red-400 mr-1.5">
                      Live:
                    </span>
                    <span>{liveInterimTranscript}</span>
                  </div>
                )}

                {/* Rest of body: Rich-text writing canvas */}
                <div className="flex-1 min-h-0 overflow-y-auto py-4">
                  <div
                    ref={editorRef}
                    role="textbox"
                    aria-multiline="true"
                    aria-label="Note text"
                    contentEditable
                    suppressContentEditableWarning
                    data-placeholder="Start writing..."
                    onInput={handleEditorInput}
                    onKeyUp={saveSelectionRange}
                    onMouseUp={saveSelectionRange}
                    onBlur={saveSelectionRange}
                    className="note-editor min-h-full w-full text-base leading-relaxed text-slate-800 dark:text-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              {/* Voice Error Notice (if any) */}
              {voiceError && (
                <div
                  role="alert"
                  className="mx-auto mb-2 flex w-full max-w-4xl items-center justify-between gap-3 px-4 sm:px-8"
                >
                  <p className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex-1">
                    {voiceError}
                  </p>
                  <button
                    type="button"
                    aria-label="Dismiss error"
                    onClick={onDismissVoiceError}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Quick Editor AI Actions */}
              <div className="w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
                <div className="mx-auto flex max-w-4xl items-center gap-1.5 overflow-x-auto px-3 py-1.5 sm:px-8">
                  <QuickAiButton
                    icon={<MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />}
                    label="Ask Chat"
                    onClick={() => onSelectTab('chat')}
                  />
                  <QuickAiButton
                    icon={<ListChecks className="h-3.5 w-3.5" aria-hidden="true" />}
                    label={isScoringNotes ? 'Scoring...' : 'Score Note'}
                    disabled={isScoringNotes}
                    onClick={() => onScoreNotes(activeNote.id)}
                  />
                  <QuickAiButton
                    icon={<Globe className="h-3.5 w-3.5" aria-hidden="true" />}
                    label="Web Search"
                    onClick={() =>
                      onOpenResearch(
                        'search',
                        activeNote.title.trim() || '',
                      )
                    }
                  />
                  <QuickAiButton
                    icon={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                    label="Nearby Map"
                    onClick={() =>
                      onOpenResearch(
                        'maps',
                        activeNote.title.trim() || '',
                      )
                    }
                  />
                  <QuickAiButton
                    icon={<Languages className="h-3.5 w-3.5" aria-hidden="true" />}
                    label="Translate"
                    onClick={() => onSelectTab('translate')}
                  />
                  <QuickAiButton
                    icon={<FileAudio className="h-3.5 w-3.5" aria-hidden="true" />}
                    label="Audio File"
                    onClick={() => audioInputRef.current?.click()}
                  />
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        onTranscribeAudioFile(file);
                      }
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* Bottom of Body: Text Writing Features Toolbar */}
              <div
                role="toolbar"
                aria-label="Text formatting tools"
                className="w-full border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 shrink-0"
              >
                <div className="mx-auto flex max-w-4xl items-center gap-1 overflow-x-auto px-3 py-1.5 sm:px-8">
                  {/* Text Size */}
                  <label htmlFor="text-size-select" className="sr-only">
                    Text size
                  </label>
                  <select
                    id="text-size-select"
                    value={formats.textSize}
                    onChange={(e) =>
                      applyFormatCommand('fontSize', e.target.value)
                    }
                    className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] shrink-0"
                  >
                    {TEXT_SIZE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <div
                    aria-hidden="true"
                    className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0"
                  />

                  <ToolbarButton
                    label="Bold"
                    active={formats.bold}
                    onAction={() => applyFormatCommand('bold')}
                  >
                    <Bold className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Italic"
                    active={formats.italic}
                    onAction={() => applyFormatCommand('italic')}
                  >
                    <Italic className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Underline"
                    active={formats.underline}
                    onAction={() => applyFormatCommand('underline')}
                  >
                    <Underline className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Strikethrough"
                    active={formats.strikethrough}
                    onAction={() => applyFormatCommand('strikeThrough')}
                  >
                    <Strikethrough className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <div
                    aria-hidden="true"
                    className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0"
                  />

                  <ToolbarButton
                    label="Bulleted list"
                    active={formats.unorderedList}
                    onAction={() => applyFormatCommand('insertUnorderedList')}
                  >
                    <List className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Numbered list"
                    active={formats.orderedList}
                    onAction={() => applyFormatCommand('insertOrderedList')}
                  >
                    <ListOrdered className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Quote"
                    active={false}
                    onAction={() =>
                      applyFormatCommand('formatBlock', 'blockquote')
                    }
                  >
                    <Quote className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <div
                    aria-hidden="true"
                    className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0"
                  />

                  <ToolbarButton
                    label="Align left"
                    active={formats.alignLeft}
                    onAction={() => applyFormatCommand('justifyLeft')}
                  >
                    <AlignLeft className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Align center"
                    active={formats.alignCenter}
                    onAction={() => applyFormatCommand('justifyCenter')}
                  >
                    <AlignCenter className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Align right"
                    active={formats.alignRight}
                    onAction={() => applyFormatCommand('justifyRight')}
                  >
                    <AlignRight className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <div
                    aria-hidden="true"
                    className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0"
                  />

                  <ToolbarButton
                    label="Undo"
                    active={false}
                    onAction={() => applyFormatCommand('undo')}
                  >
                    <Undo2 className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Redo"
                    active={false}
                    onAction={() => applyFormatCommand('redo')}
                  >
                    <Redo2 className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>

                  <ToolbarButton
                    label="Clear formatting"
                    active={false}
                    onAction={handleClearFormatting}
                  >
                    <RemoveFormatting className="h-4 w-4" aria-hidden="true" />
                  </ToolbarButton>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No note selected.
              </p>
              <button
                type="button"
                onClick={onCreateNote}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
                className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2 text-sm font-medium hover:opacity-95 transition-opacity"
              >
                Create new note
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'chat' && (
        <AiChatView
          activeNote={activeNote}
          messages={chatMessages}
          mode={chatMode}
          includeNoteContext={chatIncludeNote}
          isSending={isChatSending}
          error={chatError}
          onChangeMode={onChangeChatMode}
          onToggleNoteContext={onToggleChatNoteContext}
          onSendMessage={onSendChatMessage}
          onClearChat={onClearChat}
          onInsertIntoNote={onInsertIntoActiveNote}
          onDismissError={onDismissChatError}
        />
      )}

      {activeTab === 'translate' && (
        <LiveTranslateView onInsertIntoNote={onInsertIntoActiveNote} />
      )}

      {activeTab === 'research' && (
        <ResearchMapView
          mode={researchMode}
          initialQuery={researchQuery}
          activeNote={activeNote}
          onChangeMode={onChangeResearchMode}
          onInsertIntoNote={onInsertIntoActiveNote}
        />
      )}

      {activeTab === 'triage' && (
        <TriageView
          notes={notes}
          triageByNoteId={triageByNoteId}
          isScoring={isScoringNotes}
          error={triageError}
          onScoreAllNotes={() => onScoreNotes()}
          onSortNotesByPriority={onSortNotesByPriority}
          onOpenNote={onOpenNoteFromAlert}
          onDismissError={onDismissTriageError}
        />
      )}

      {activeTab === 'alerts' && (
        <section
          aria-label="AI Assistant Alerts"
          className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 overflow-y-auto"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                AI Assistant Alerts
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                Timely reminders surfaced from your notes ·{' '}
                <span className="tabular-nums">{alerts.length} active</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onAnalyzeNotes}
              disabled={isAnalyzingNotes}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium hover:opacity-95 disabled:opacity-60 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isAnalyzingNotes ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isAnalyzingNotes ? 'Scanning...' : 'Analyze Notes'}</span>
            </button>
          </div>

          {aiError && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              <span>{aiError}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={onDismissAiError}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {alerts.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-8 text-center">
              <Bell
                className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                No active notifications
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                You have cleared every reminder.
              </p>
              <button
                type="button"
                onClick={() => onSelectTab('notes')}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2 text-sm font-medium hover:opacity-95 transition-opacity"
              >
                Back to Notes
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              {alerts.map((alert) => (
                <article
                  key={alert.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {alert.category} · {alert.dueLabel}
                      </p>
                      <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {alert.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      aria-label={`Dismiss ${alert.title}`}
                      onClick={() => onDismissAlert(alert.id)}
                      className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {alert.summary}
                  </p>
                  <div className="mt-4 flex items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenNoteFromAlert(alert.noteId)}
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium hover:opacity-95 transition-opacity"
                    >
                      Open Note
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismissAlert(alert.id)}
                      className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'assistant' && (
        <section
          aria-label="Notification Assistant"
          className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 overflow-y-auto"
        >
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Notification Assistant
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Configure how the assistant monitors your notes and notifies you.
            </p>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="flex items-center justify-between gap-4 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Proactive Reminders
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Notify when a note mentions an upcoming time or task.
                  </p>
                </div>
              </div>
              <SwitchControl
                checked={preferences.proactiveReminders}
                label="Toggle proactive reminders"
                onToggle={() =>
                  onUpdatePreferences({
                    proactiveReminders: !preferences.proactiveReminders,
                  })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-4 sm:p-5">
              <div className="pl-12">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Morning Summary
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Deliver a single daily briefing of open items from notes.
                </p>
              </div>
              <SwitchControl
                checked={preferences.morningDigest}
                label="Toggle morning summary"
                onToggle={() =>
                  onUpdatePreferences({
                    morningDigest: !preferences.morningDigest,
                  })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-4 sm:p-5">
              <div className="pl-12">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Deadline Detection
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Watch for due dates inside newly edited notepad entries.
                </p>
              </div>
              <SwitchControl
                checked={preferences.deadlineDetection}
                label="Toggle deadline detection"
                onToggle={() =>
                  onUpdatePreferences({
                    deadlineDetection: !preferences.deadlineDetection,
                  })
                }
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Scan Notes Now
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Check all saved notes right now for reminders, deadlines, and summaries.
              </p>
            </div>
            <button
              type="button"
              onClick={onAnalyzeNotes}
              disabled={isAnalyzingNotes}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium hover:opacity-95 disabled:opacity-60 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <RefreshCw
                className={`h-4 w-4 ${isAnalyzingNotes ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isAnalyzingNotes ? 'Scanning...' : 'Scan Notes'}</span>
            </button>
          </div>

          {aiError && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              <span>{aiError}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={onDismissAiError}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      )}

      {activeTab === 'settings' && (
        <section
          aria-label="Settings"
          className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 overflow-y-auto"
        >
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Settings
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Customize appearance, UI color, and notification cadence.
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-4">
            {/* Dark Mode Setting */}
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  {theme.darkMode ? (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Dark Mode
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Switch between bright paper and low-glare dark surfaces.
                  </p>
                </div>
              </div>
              <SwitchControl
                checked={theme.darkMode}
                label="Toggle dark mode"
                onToggle={() => onUpdateTheme({ darkMode: !theme.darkMode })}
              />
            </div>

            {/* UI Color Picker */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                UI Color
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Choose the accent color used for primary buttons, switches, and active highlights.
              </p>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {UI_COLOR_OPTIONS.map((option) => {
                  const isSelected = theme.uiColor === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() =>
                        onUpdateTheme({ uiColor: option.id as UiColorId })
                      }
                      aria-pressed={isSelected}
                      className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        isSelected
                          ? 'border-slate-900 dark:border-slate-100 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="h-4 w-4 rounded-full shrink-0 border border-black/10 dark:border-white/20"
                          style={{ backgroundColor: option.accent }}
                        />
                        <span>{option.label}</span>
                      </span>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-slate-900 dark:text-slate-100"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Alert Cadence */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Notification Frequency
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Controls when the assistant notifies you about note updates.
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                {(['immediate', 'hourly', 'daily'] as const).map((mode) => {
                  const active = preferences.cadence === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdatePreferences({ cadence: mode })}
                      className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium capitalize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        active
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

function QuickAiButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function ToolbarButton({
  label,
  active,
  onAction,
  children,
}: {
  label: string;
  active: boolean;
  onAction: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onAction}
      style={
        active
          ? {
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-soft-text)',
            }
          : undefined
      }
      className={`inline-flex h-9 min-w-[36px] shrink-0 items-center justify-center rounded-lg px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        active
          ? ''
          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
      }`}
    >
      {children}
    </button>
  );
}

function SwitchControl({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={onToggle}
      style={checked ? { backgroundColor: 'var(--accent)' } : undefined}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        checked ? '' : 'bg-slate-200 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}
