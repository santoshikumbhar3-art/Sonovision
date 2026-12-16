"use client";

import { useCallback, useEffect, useState } from "react";
import { STORAGE_KEY } from "@/lib/sonovision/prefsStorage";
import { clampRate } from "@/lib/sonovision/speechEngine";

export type ThemeChoice = "system" | "light" | "dark";
/** "voice": SonoVision speaks. "screenreader": SonoVision stays quiet and uses ARIA live regions instead. */
export type AnnounceMode = "voice" | "screenreader";

export interface Preferences {
  theme: ThemeChoice;
  highContrast: boolean;
  announceMode: AnnounceMode;
  earcons: boolean;
  autoSpeak: boolean;
  rate: number;
}

export const DEFAULT_PREFS: Preferences = {
  theme: "system",
  highContrast: false,
  announceMode: "voice",
  earcons: true,
  autoSpeak: true,
  rate: 1,
};

function parse(raw: string | null): Partial<Preferences> {
  if (!raw) return {};
  try {
    const p = JSON.parse(raw) as Partial<Preferences>;
    const out: Partial<Preferences> = {};
    if (p.theme === "system" || p.theme === "light" || p.theme === "dark") out.theme = p.theme;
    if (typeof p.highContrast === "boolean") out.highContrast = p.highContrast;
    if (p.announceMode === "voice" || p.announceMode === "screenreader") out.announceMode = p.announceMode;
    if (typeof p.earcons === "boolean") out.earcons = p.earcons;
    if (typeof p.autoSpeak === "boolean") out.autoSpeak = p.autoSpeak;
    if (typeof p.rate === "number" && Number.isFinite(p.rate)) out.rate = clampRate(p.rate);
    return out;
  } catch {
    return {};
  }
}

export function applyToDocument(p: Pick<Preferences, "theme" | "highContrast">) {
  const root = document.documentElement;
  if (p.theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", p.theme);
  if (p.highContrast) root.setAttribute("data-contrast", "more");
  else root.setAttribute("data-contrast", "off");
}

/** Preferences persisted in localStorage (all access guarded: it can throw or be empty). */
export function usePreferences() {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      /* storage unavailable: fall back to defaults */
    }
    const stored = parse(raw);
    const osContrast = window.matchMedia?.("(prefers-contrast: more)").matches ?? false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from storage after mount
    setPrefs({ ...DEFAULT_PREFS, highContrast: osContrast, ...stored });
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    applyToDocument(prefs);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs, loaded]);

  const update = useCallback(
    (patch: Partial<Preferences>) => setPrefs((p) => ({ ...p, ...patch })),
    [],
  );

  return { prefs, update, loaded };
}
