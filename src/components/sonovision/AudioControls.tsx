"use client";

import type { SpeechSnapshot } from "@/lib/sonovision/speechEngine";
import { MAX_RATE, MIN_RATE, RATE_STEP } from "@/lib/sonovision/speechEngine";
import type { AnnounceMode, Preferences } from "@/hooks/usePreferences";
import { PauseIcon, PlayIcon, RepeatIcon, ResumeIcon, StopIcon } from "./Icons";

interface Props {
  speech: SpeechSnapshot;
  prefs: Preferences;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRepeat: () => void;
  onSummary: () => void;
  onRate: (rate: number) => void;
  onVoice: (voiceURI: string) => void;
  onPrefs: (patch: Partial<Preferences>) => void;
}

export function AudioControls({
  speech,
  prefs,
  onPlay,
  onPause,
  onResume,
  onStop,
  onRepeat,
  onSummary,
  onRate,
  onVoice,
  onPrefs,
}: Props) {
  const { supported, status } = speech;
  const speaking = status === "speaking";
  const paused = status === "paused";
  const rateLabel = `${prefs.rate.toFixed(2).replace(/\.?0+$/, "")}×`;

  return (
    <section className="sv-audio" aria-labelledby="sv-audio-h">
      <h3 id="sv-audio-h" className="sv-eyebrow">
        Audio
      </h3>

      {!supported && (
        <p className="sv-notice" data-testid="speech-unsupported">
          This browser can’t speak text aloud. SonoVision will send descriptions to your screen reader instead.
          Chrome, Edge, Safari and Firefox all support speech.
        </p>
      )}
      {speech.error && (
        <p className="sv-notice sv-notice-error" data-testid="speech-error">
          {speech.error}
        </p>
      )}

      <div role="group" aria-label="Playback" className="sv-btn-row">
        <button type="button" className="sv-btn sv-btn-primary" onClick={onPlay} disabled={!supported}>
          <PlayIcon /> Play
        </button>
        <button type="button" className="sv-btn" onClick={onPause} disabled={!supported || !speaking}>
          <PauseIcon /> Pause
        </button>
        <button type="button" className="sv-btn" onClick={onResume} disabled={!supported || !paused}>
          <ResumeIcon /> Resume
        </button>
        <button type="button" className="sv-btn" onClick={onStop} disabled={!supported || status === "idle"}>
          <StopIcon /> Stop
        </button>
        <button type="button" className="sv-btn" onClick={onRepeat} disabled={!supported}>
          <RepeatIcon /> Repeat
        </button>
        <button type="button" className="sv-btn" onClick={onSummary} disabled={!supported}>
          Read summary
        </button>
      </div>

      <div className="sv-field">
        <label htmlFor="sv-rate" className="sv-label">
          Speech speed <output htmlFor="sv-rate" className="sv-output">{rateLabel}</output>
        </label>
        <input
          id="sv-rate"
          type="range"
          min={MIN_RATE}
          max={MAX_RATE}
          step={RATE_STEP}
          value={prefs.rate}
          aria-valuetext={`${rateLabel} speed`}
          onChange={(e) => onRate(Number(e.target.value))}
        />
        <div className="sv-range-ends" aria-hidden="true">
          <span>0.75×</span>
          <span>2×</span>
        </div>
      </div>

      <fieldset className="sv-fieldset">
        <legend className="sv-label">Who reads descriptions aloud?</legend>
        {(
          [
            ["voice", "SonoVision’s voice", "Speaks as you move through the tree."],
            ["screenreader", "My screen reader", "Stays quiet; sends text to NVDA, JAWS or VoiceOver."],
          ] as [AnnounceMode, string, string][]
        ).map(([value, label, hint]) => (
          <label key={value} className="sv-radio">
            <input
              type="radio"
              name="announce-mode"
              value={value}
              checked={prefs.announceMode === value}
              onChange={() => onPrefs({ announceMode: value })}
            />
            <span>
              <span className="sv-radio-label">{label}</span>
              <span className="sv-hint">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="sv-toggles">
        <label className="sv-check">
          <input type="checkbox" checked={prefs.autoSpeak} onChange={(e) => onPrefs({ autoSpeak: e.target.checked })} />
          <span>Speak automatically when I move</span>
        </label>
        <label className="sv-check">
          <input type="checkbox" checked={prefs.earcons} onChange={(e) => onPrefs({ earcons: e.target.checked })} />
          <span>Play depth sounds (higher pitch = closer to the top)</span>
        </label>
      </div>

      {supported && speech.voices.length > 1 && (
        <div className="sv-field">
          <label htmlFor="sv-voice" className="sv-label">
            Voice
          </label>
          <select id="sv-voice" className="sv-select" value={speech.voiceURI ?? ""} onChange={(e) => onVoice(e.target.value)}>
            {speech.voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>
      )}
    </section>
  );
}
