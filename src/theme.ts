import { ThemeSettings, UiColorId, UiColorOption } from './types';

export const UI_COLOR_OPTIONS: UiColorOption[] = [
  {
    id: 'blue',
    label: 'Blue',
    accent: '#2563eb',
    hover: '#1d4ed8',
    lightSoft: '#eff6ff',
    lightSoftText: '#1d4ed8',
    darkSoft: 'rgba(37, 99, 235, 0.22)',
    darkSoftText: '#93c5fd',
    fg: '#ffffff',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    accent: '#059669',
    hover: '#047857',
    lightSoft: '#ecfdf5',
    lightSoftText: '#047857',
    darkSoft: 'rgba(5, 150, 105, 0.22)',
    darkSoftText: '#6ee7b7',
    fg: '#ffffff',
  },
  {
    id: 'rose',
    label: 'Rose',
    accent: '#e11d48',
    hover: '#be123c',
    lightSoft: '#fff1f2',
    lightSoftText: '#be123c',
    darkSoft: 'rgba(225, 29, 72, 0.22)',
    darkSoftText: '#fda4af',
    fg: '#ffffff',
  },
  {
    id: 'amber',
    label: 'Amber',
    accent: '#d97706',
    hover: '#b45309',
    lightSoft: '#fffbeb',
    lightSoftText: '#b45309',
    darkSoft: 'rgba(217, 119, 6, 0.22)',
    darkSoftText: '#fcd34d',
    fg: '#ffffff',
  },
  {
    id: 'teal',
    label: 'Teal',
    accent: '#0d9488',
    hover: '#0f766e',
    lightSoft: '#f0fdfa',
    lightSoftText: '#0f766e',
    darkSoft: 'rgba(13, 148, 136, 0.22)',
    darkSoftText: '#5eead4',
    fg: '#ffffff',
  },
  {
    id: 'slate',
    label: 'Graphite',
    accent: '#334155',
    hover: '#1e293b',
    lightSoft: '#f1f5f9',
    lightSoftText: '#1e293b',
    darkSoft: 'rgba(148, 163, 184, 0.22)',
    darkSoftText: '#e2e8f0',
    fg: '#ffffff',
  },
];

export function getUiColorOption(id: UiColorId): UiColorOption {
  return (
    UI_COLOR_OPTIONS.find((option) => option.id === id) ?? UI_COLOR_OPTIONS[0]
  );
}

export function applyThemeToDocument(theme: ThemeSettings): void {
  const root = document.documentElement;
  const color = getUiColorOption(theme.uiColor);

  if (theme.darkMode) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  root.style.setProperty('--accent', color.accent);
  root.style.setProperty('--accent-hover', color.hover);
  root.style.setProperty(
    '--accent-soft',
    theme.darkMode ? color.darkSoft : color.lightSoft,
  );
  root.style.setProperty(
    '--accent-soft-text',
    theme.darkMode ? color.darkSoftText : color.lightSoftText,
  );
  root.style.setProperty('--accent-fg', color.fg);
}
