/**
 * Small UI translation layer. The German text is the key: t() returns the
 * English entry from i18n.en.ts when English is active, else the German text.
 * Stored values and identifiers must never pass through t() before being saved.
 */
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { EN } from './i18n.en';

export type Lang = 'de' | 'en';
export const LANG_STORAGE_KEY = 'rpx-lang';

type Params = Record<string, string | number>;

const isLang = (value: unknown): value is Lang => value === 'de' || value === 'en';

/** Stored choice first, otherwise the browser language. Never throws. */
export function resolveInitialLang(
  readStored: () => string | null | undefined,
  browserLanguage: string | undefined
): Lang {
  try {
    const stored = readStored();
    if (isLang(stored)) return stored;
  } catch {
    // localStorage is unavailable or blocked
  }
  return browserLanguage?.toLowerCase().startsWith('de') ? 'de' : 'en';
}

const inBrowser = typeof window !== 'undefined';

// Outside a browser (tests under Node) the source language is used.
let current: Lang = inBrowser
  ? resolveInitialLang(() => window.localStorage.getItem(LANG_STORAGE_KEY), window.navigator?.language)
  : 'de';

const listeners = new Set<() => void>();

function apply(lang: Lang) {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((listener) => listener());
}

apply(current);

// Follow a change made in another tab of the same device (console -> stage).
if (inBrowser) {
  window.addEventListener?.('storage', (event) => {
    if (event.key === LANG_STORAGE_KEY && isLang(event.newValue)) apply(event.newValue);
  });
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // keep the choice for this page only
  }
  apply(lang);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-renders the calling component when the language changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

function lookup(key: string): string {
  return current === 'en' && Object.hasOwn(EN, key) ? EN[key] : key;
}

export function t(key: string, params?: Params): string {
  const text = lookup(key);
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match
  );
}

/** Like t(), but named placeholders are filled with React nodes (inline markup). */
export function tx(key: string, nodes: Record<string, ReactNode>): ReactNode {
  const parts = lookup(key)
    .split(/\{(\w+)\}/)
    .map((part, index) => (index % 2 === 1 ? nodes[part] : part));
  return createElement(Fragment, null, ...parts);
}

/** Marks a key that is stored in a constant and translated later with t(). */
export function msg(key: string): string {
  return key;
}

/** Display form of a duration; the engine's German label stays unchanged. */
export function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? t('{h} Std {m} Min', { h, m }) : t('{m} Min', { m });
}

export function locale(): string {
  return current === 'en' ? 'en-GB' : 'de-DE';
}
