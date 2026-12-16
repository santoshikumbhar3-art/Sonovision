/**
 * Thin, single-voice wrapper around window.speechSynthesis.
 *
 * Guarantees:
 *  - never two utterances at once (every speak() cancels first);
 *  - callbacks of a cancelled utterance are ignored (generation token);
 *  - long text is split into sentence chunks (Chrome silently stops ~15s utterances);
 *  - a rate change restarts the current chunk at the new rate.
 */
export type SpeechStatus = "idle" | "speaking" | "paused";

export interface SpeechSnapshot {
  supported: boolean;
  status: SpeechStatus;
  rate: number;
  error: string | null;
  voices: SpeechSynthesisVoice[];
  voiceURI: string | null;
}

export const MIN_RATE = 0.75;
export const MAX_RATE = 2;
export const RATE_STEP = 0.25;

export const clampRate = (r: number) =>
  Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(r * 100) / 100));

/** Split into chunks of whole sentences, each <= maxLen characters where possible. */
export function chunkText(text: string, maxLen = 200): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?;:]+[.!?;:]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && (cur + s).length > maxLen) {
      chunks.push(cur.trim());
      cur = "";
    }
    cur += s;
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

type Listener = () => void;

export class SpeechEngine {
  private synth: SpeechSynthesis | null;
  private listeners = new Set<Listener>();
  private generation = 0;
  private chunks: string[] = [];
  private index = 0;
  private onDone: (() => void) | null = null;
  private snapshot: SpeechSnapshot;

  constructor(synth?: SpeechSynthesis | null) {
    // `?? null`: some privacy tools leave `speechSynthesis` defined but undefined.
    this.synth = synth !== undefined ? synth : typeof window !== "undefined" ? (window.speechSynthesis ?? null) : null;
    this.snapshot = {
      supported: this.synth !== null,
      status: "idle",
      rate: 1,
      error: null,
      voices: [],
      voiceURI: null,
    };
    if (this.synth) {
      this.refreshVoices();
      this.synth.addEventListener?.("voiceschanged", this.refreshVoices);
    }
  }

  // --- external-store plumbing (useSyncExternalStore) ---
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snapshot;

  private set(patch: Partial<SpeechSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  private refreshVoices = () => {
    const all = this.synth?.getVoices() ?? [];
    const english = all.filter((v) => v.lang.toLowerCase().startsWith("en"));
    const voices = english.length ? english : all;
    let voiceURI = this.snapshot.voiceURI;
    if (!voiceURI || !voices.some((v) => v.voiceURI === voiceURI)) {
      voiceURI = (voices.find((v) => v.default) ?? voices[0])?.voiceURI ?? null;
    }
    this.set({ voices, voiceURI });
  };

  // --- controls ---
  setRate(rate: number) {
    const next = clampRate(rate);
    if (next === this.snapshot.rate) return;
    this.set({ rate: next });
    // Restart the current chunk so the change is audible immediately.
    if (this.snapshot.status === "speaking" && this.chunks.length) this.playFrom(this.index);
  }

  setVoice(voiceURI: string | null) {
    this.set({ voiceURI });
    if (this.snapshot.status === "speaking" && this.chunks.length) this.playFrom(this.index);
  }

  /** Cancels anything in progress, then speaks `text`. `onDone` fires only on natural completion. */
  speak(text: string, onDone?: () => void) {
    if (!this.synth) return;
    const chunks = chunkText(text);
    this.cancelInternal();
    if (!chunks.length) return;
    this.chunks = chunks;
    this.onDone = onDone ?? null;
    this.set({ error: null });
    this.playFrom(0);
  }

  pause() {
    if (!this.synth || this.snapshot.status !== "speaking") return;
    this.synth.pause();
    this.set({ status: "paused" });
  }

  resume() {
    if (!this.synth || this.snapshot.status !== "paused") return;
    this.synth.resume();
    this.set({ status: "speaking" });
  }

  stop() {
    this.cancelInternal();
    this.chunks = [];
    this.onDone = null;
    if (this.snapshot.status !== "idle") this.set({ status: "idle" });
  }

  dispose() {
    this.stop();
    this.synth?.removeEventListener?.("voiceschanged", this.refreshVoices);
    this.listeners.clear();
  }

  private cancelInternal() {
    this.generation++; // invalidates callbacks from the utterance being cancelled
    if (this.synth && (this.synth.speaking || this.synth.pending || this.synth.paused)) {
      this.synth.cancel();
    }
  }

  private playFrom(startIndex: number) {
    if (!this.synth) return;
    const gen = ++this.generation;
    if (this.synth.speaking || this.synth.pending || this.synth.paused) this.synth.cancel();
    this.index = startIndex;
    this.speakChunk(gen);
  }

  private speakChunk(gen: number) {
    if (!this.synth || gen !== this.generation) return;
    const text = this.chunks[this.index];
    if (text === undefined) {
      const done = this.onDone;
      this.onDone = null;
      this.set({ status: "idle" });
      done?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = this.snapshot.rate;
    u.lang = "en-US";
    const voice = this.snapshot.voices.find((v) => v.voiceURI === this.snapshot.voiceURI);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    let ended = false; // some engines deliver `start` late; never let it undo an `end`
    u.onstart = () => {
      if (!ended && gen === this.generation && this.snapshot.status !== "paused") this.set({ status: "speaking" });
    };
    u.onend = () => {
      ended = true;
      if (gen !== this.generation) return;
      this.index++;
      this.speakChunk(gen);
    };
    u.onerror = (e) => {
      if (gen !== this.generation) return;
      const code = (e as SpeechSynthesisErrorEvent).error;
      this.chunks = [];
      this.onDone = null;
      // Our own cancel() calls bump `generation`, so they were filtered out above. An
      // interrupted/canceled event that gets here came from outside (another tab or app took
      // the speech channel): go idle quietly so the controls don't stay stuck on "speaking".
      if (code === "interrupted" || code === "canceled") {
        this.set({ status: "idle" });
        return;
      }
      this.set({
        status: "idle",
        error:
          code === "not-allowed"
            ? "The browser blocked speech until you interact with the page. Press Play to start."
            : `Speech failed (${code ?? "unknown error"}). Try another voice or reload the page.`,
      });
    };
    this.set({ status: "speaking" });
    this.synth.speak(u);
  }
}
