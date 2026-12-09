export type NavTab =
  | 'notes'
  | 'alerts'
  | 'assistant'
  | 'chat'
  | 'translate'
  | 'research'
  | 'triage'
  | 'settings';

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

export interface NoteTriageResult {
  noteId: string;
  isActionable: boolean;
  actionableProb: number;
  actionableConfidence: number;
  category: string;
  categoryConfidence: number;
  urgencyScore: number;
  urgencyMax: number;
  urgencyLabel: string;
  urgencyConfidence: number;
}

export type ChatMode = 'general' | 'quick' | 'deep' | 'plan';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
}

export interface SearchSource {
  title: string;
  uri: string;
}

export interface MapsReviewSnippet {
  reviewId: string;
  googleMapsUri: string;
  title: string;
}

export interface MapsGroundedPlace {
  title: string;
  uri: string;
  placeId: string;
  text: string;
  reviewSnippets: MapsReviewSnippet[];
}

export type ResearchMode = 'search' | 'maps';
