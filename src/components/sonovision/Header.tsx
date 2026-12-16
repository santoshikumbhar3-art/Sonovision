"use client";

import type { Preferences, ThemeChoice } from "@/hooks/usePreferences";
import { KeyboardIcon, Wave } from "./Icons";

interface Props {
  prefs: Preferences;
  onPrefs: (patch: Partial<Preferences>) => void;
  onShortcuts: () => void;
}

export function Header({ prefs, onPrefs, onShortcuts }: Props) {
  return (
    <header className="sv-header">
      <p className="sv-brand">
        <span className="sv-brand-mark">
          <Wave />
        </span>
        <span className="sv-brand-name">SonoVision</span>
      </p>

      <nav aria-label="Display and help" className="sv-header-tools">
        <div className="sv-inline-field">
          <label htmlFor="sv-theme">Theme</label>
          <select
            id="sv-theme"
            className="sv-select"
            value={prefs.theme}
            onChange={(e) => onPrefs({ theme: e.target.value as ThemeChoice })}
          >
            <option value="system">Match system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={prefs.highContrast}
          className="sv-btn sv-switch"
          onClick={() => onPrefs({ highContrast: !prefs.highContrast })}
        >
          <span className="sv-switch-track" aria-hidden="true">
            <span className="sv-switch-thumb" />
          </span>
          High contrast
        </button>

        <button type="button" className="sv-btn" onClick={onShortcuts} aria-haspopup="dialog">
          <KeyboardIcon /> Shortcuts <kbd aria-hidden="true">?</kbd>
        </button>
      </nav>
    </header>
  );
}
