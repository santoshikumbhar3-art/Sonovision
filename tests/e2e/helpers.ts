import { expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

export const fixture = (name: string) => path.resolve(__dirname, "../fixtures", name);

/**
 * A headless browser has no audible speech engine. This replaces speechSynthesis and WebAudio
 * with recorders so tests can assert exactly WHAT would be spoken/played and in what order,
 * and drive utterance events (finish / fail) by hand. It verifies our logic, not real audio.
 */
export const FAKE_AUDIO = `
(() => {
  const state = { log: [], speaking: false, paused: false, current: null, overlap: 0, tones: [] };
  window.__speech = state;
  class U { constructor(t) { this.text = t; this.rate = 1; this.lang = ""; this.voice = null; } }
  window.SpeechSynthesisUtterance = U;
  const voices = [
    { voiceURI: "v1", name: "Test Voice 1", lang: "en-US", default: true },
    { voiceURI: "v2", name: "Test Voice 2", lang: "en-GB", default: false },
  ];
  const synth = {
    get speaking() { return state.speaking; }, get pending() { return false; }, get paused() { return state.paused; },
    getVoices() { return voices; }, addEventListener() {}, removeEventListener() {},
    speak(u) {
      if (state.speaking) state.overlap++;
      state.log.push({ t: "speak", text: u.text, rate: u.rate });
      state.current = u; state.speaking = true;
      setTimeout(() => u.onstart && u.onstart(), 0);
    },
    cancel() {
      state.log.push({ t: "cancel" });
      const u = state.current; state.current = null; state.speaking = false; state.paused = false;
      if (u) setTimeout(() => u.onerror && u.onerror({ error: "interrupted" }), 0);
    },
    pause() { state.log.push({ t: "pause" }); state.paused = true; },
    resume() { state.log.push({ t: "resume" }); state.paused = false; },
  };
  state.finish = () => { const u = state.current; state.current = null; state.speaking = false; if (u && u.onend) u.onend(); };
  state.fail = (e) => { const u = state.current; state.current = null; state.speaking = false; if (u && u.onerror) u.onerror({ error: e }); };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });

  class AC {
    constructor() { this.currentTime = 0; this.state = "running"; this.destination = {}; }
    resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(n) { return n; } }; }
    createOscillator() { return { type: "", frequency: { setValueAtTime(f) { state.tones.push(Math.round(f * 100) / 100); } }, connect(n) { return n; }, start() {}, stop() {} }; }
  }
  window.AudioContext = AC;
})();
`;

export interface FakeSpeech {
  log: SpeechEntry[];
  speaking: boolean;
  paused: boolean;
  overlap: number;
  tones: number[];
  finish: () => void;
  fail: (code: string) => void;
}
declare global {
  interface Window {
    __speech: FakeSpeech;
  }
}

export const NO_SPEECH = `Object.defineProperty(window, "speechSynthesis", { value: undefined, configurable: true });`;

export interface SpeechEntry {
  t: "speak" | "cancel" | "pause" | "resume";
  text?: string;
  rate?: number;
}

export const speechLog = (page: Page) => page.evaluate(() => window.__speech.log as SpeechEntry[]);
export const spoken = async (page: Page) => (await speechLog(page)).filter((e) => e.t === "speak").map((e) => e.text!);
export const lastSpoken = async (page: Page) => (await spoken(page)).at(-1) ?? "";
export const clearSpeech = (page: Page) =>
  page.evaluate(() => {
    const s = window.__speech;
    s.log.length = 0;
    s.tones.length = 0;
  });
export const overlaps = (page: Page) => page.evaluate(() => window.__speech.overlap as number);
export const tones = (page: Page) => page.evaluate(() => window.__speech.tones as number[]);

export async function openSample(page: Page, name: RegExp) {
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("tree")).toBeVisible();
}

export async function sampleTrees(page: Page) {
  const res = await page.request.get("/api/samples");
  return (await res.json()) as { id: string; name: string; tree: { title: string; summary: string } }[];
}

export const pngBytes = () => fs.readFileSync(fixture("diagram.png"));

/** Finish every queued chunk so the engine returns to idle (like a real utterance ending). */
export const drainSpeech = (page: Page) =>
  page.evaluate(() => {
    for (let i = 0; i < 20 && window.__speech.speaking; i++) window.__speech.finish();
  });

/** The page is server-rendered; wait until React has attached handlers (main[data-ready]). */
export const ready = (page: Page) => page.locator("main[data-ready]").waitFor();
export async function gotoReady(page: Page, url = "/") {
  await page.goto(url);
  await ready(page);
}
