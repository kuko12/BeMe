export type NavTab = 'notes' | 'alerts' | 'assistant' | 'settings';

export type UiColorId = 'blue' | 'emerald' | 'rose' | 'amber' | 'teal' | 'slate';

export interface UiColorOption {
  id: UiColorId;
  label: string;
  accent: string;
  hover: string;
  lightSoft: string;
  lightSoftText: string;
  darkSoft: string;
  darkSoftText: string;
  fg: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

export interface AlertItem {
  id: string;
  noteId: string;
  category: string;
  dueLabel: string;
  title: string;
  summary: string;
}

export interface AssistantPreferences {
  proactiveReminders: boolean;
  morningDigest: boolean;
  deadlineDetection: boolean;
  cadence: 'immediate' | 'hourly' | 'daily';
}

export interface ThemeSettings {
  darkMode: boolean;
  uiColor: UiColorId;
}
