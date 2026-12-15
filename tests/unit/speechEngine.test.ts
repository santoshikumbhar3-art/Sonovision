import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RATE, MIN_RATE, SpeechEngine, chunkText, clampRate } from "@/lib/sonovision/speechEngine";

/** Minimal stand-in for window.speechSynthesis that records everything and lets tests drive events. */
class FakeUtterance {
  text: string;
  rate = 1;
  lang = "";
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

class FakeSynth {
  speaking = false;
  pending = false;
  paused = false;
  queue: FakeUtterance[] = [];
  current: FakeUtterance | null = null;
  log: string[] = [];
  maxConcurrent = 0;
  voices = [
    { voiceURI: "a", name: "A", lang: "en-US", default: false },
    { voiceURI: "b", name: "B", lang: "en-GB", default: true },
    { voiceURI: "c", name: "C", lang: "fr-FR", default: false },
  ];
  addEventListener() {}
  removeEventListener() {}
  getVoices() {
    return this.voices;
  }
  speak(u: FakeUtterance) {
    this.log.push(`speak:${u.text}`);
    this.current = u;
    this.speaking = true;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.speaking ? 1 : 0);
    u.onstart?.();
  }
  cancel() {
    this.log.push("cancel");
    const u = this.current;
    this.current = null;
    this.speaking = false;
    this.paused = false;
    // Real browsers fire an error event for the cancelled utterance (asynchronously).
    queueMicrotask(() => u?.onerror?.({ error: "interrupted" }));
  }
  pause() {
    this.log.push("pause");
    this.paused = true;
  }
  resume() {
    this.log.push("resume");
    this.paused = false;
  }
  /** Finish the current utterance naturally. */
  finish() {
    const u = this.current;
    this.current = null;
    this.speaking = false;
    u?.onend?.();
  }
  fail(error: string) {
    const u = this.current;
    this.current = null;
    this.speaking = false;
    u?.onerror?.({ error });
  }
}

let synth: FakeSynth;
let engine: SpeechEngine;

beforeEach(() => {
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  synth = new FakeSynth();
  engine = new SpeechEngine(synth as unknown as SpeechSynthesis);
});

describe("chunkText", () => {
  it("splits on sentences and keeps chunks under the limit", () => {
    const text = "One short sentence. " + "Another sentence that is a bit longer than the first one. ".repeat(10);
    const chunks = chunkText(text, 120);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 120)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text.replace(/\s+/g, " ").trim());
  });
  it("returns nothing for blank input", () => {
    expect(chunkText("   \n ")).toEqual([]);
  });
  it("keeps one over-long sentence whole rather than dropping words", () => {
    const long = "word ".repeat(100).trim() + ".";
    expect(chunkText(long, 50).join(" ")).toBe(long);
  });
});

describe("rate", () => {
  it("clamps to 0.75–2", () => {
    expect(clampRate(0.1)).toBe(MIN_RATE);
    expect(clampRate(9)).toBe(MAX_RATE);
    expect(clampRate(1.26)).toBe(1.26);
  });
  it("applies to the next utterance", () => {
    engine.setRate(1.5);
    engine.speak("Hello there.");
    expect((synth.current as FakeUtterance).rate).toBe(1.5);
  });
  it("restarts the current chunk at the new rate while speaking", () => {
    engine.speak("Hello there.");
    engine.setRate(2);
    expect(synth.log).toEqual(["speak:Hello there.", "cancel", "speak:Hello there."]);
    expect((synth.current as FakeUtterance).rate).toBe(2);
  });
});

describe("speak / cancel / overlap", () => {
  it("cancels what is playing before speaking something new", () => {
    engine.speak("First.");
    engine.speak("Second.");
    expect(synth.log).toEqual(["speak:First.", "cancel", "speak:Second."]);
  });

  it("ignores the interrupted-error of a cancelled utterance (no stale state, no error shown)", async () => {
    engine.speak("First.");
    engine.speak("Second.");
    await Promise.resolve(); // let the queued 'interrupted' error fire
    expect(engine.getSnapshot().error).toBeNull();
    expect(engine.getSnapshot().status).toBe("speaking");
  });

  it("does not run the previous utterance's onDone after it was replaced", () => {
    const first = vi.fn();
    engine.speak("First.", first);
    const stale = synth.current!;
    engine.speak("Second.");
    stale.onend?.(); // late event from the cancelled utterance
    expect(first).not.toHaveBeenCalled();
    expect(synth.log.filter((l) => l.startsWith("speak:"))).toEqual(["speak:First.", "speak:Second."]);
  });

  it("speaks long text sentence-by-sentence in order and then goes idle, calling onDone once", () => {
    const done = vi.fn();
    engine.speak("Alpha one. Beta two. Gamma three.".repeat(1), done);
    expect(engine.getSnapshot().status).toBe("speaking");
    while (synth.current) synth.finish();
    expect(done).toHaveBeenCalledTimes(1);
    expect(engine.getSnapshot().status).toBe("idle");
  });

  it("stop() cancels and goes idle", () => {
    engine.speak("Hello.");
    engine.stop();
    expect(engine.getSnapshot().status).toBe("idle");
    expect(synth.log.at(-1)).toBe("cancel");
  });

  it("stop() when idle is harmless", () => {
    engine.stop();
    expect(synth.log).toEqual([]);
  });
});

describe("pause / resume", () => {
  it("pauses only while speaking and resumes only while paused", () => {
    engine.pause();
    engine.resume();
    expect(synth.log).toEqual([]);
    engine.speak("Hello.");
    engine.pause();
    expect(engine.getSnapshot().status).toBe("paused");
    engine.resume();
    expect(engine.getSnapshot().status).toBe("speaking");
    expect(synth.log.slice(1)).toEqual(["pause", "resume"]);
  });

  it("speaking a new thing while paused replaces it and is audible (no stuck paused state)", () => {
    engine.speak("One.");
    engine.pause();
    synth.paused = true;
    engine.speak("Two.");
    expect(engine.getSnapshot().status).toBe("speaking");
    expect(synth.log).toContain("cancel");
  });
});

describe("errors", () => {
  it("reports not-allowed with guidance", () => {
    engine.speak("Hello.");
    synth.fail("not-allowed");
    const s = engine.getSnapshot();
    expect(s.status).toBe("idle");
    expect(s.error).toMatch(/blocked speech/);
  });
  it("reports other failures with the code", () => {
    engine.speak("Hello.");
    synth.fail("synthesis-failed");
    expect(engine.getSnapshot().error).toMatch(/synthesis-failed/);
  });
  it("clears the error on the next speak", () => {
    engine.speak("Hello.");
    synth.fail("synthesis-failed");
    engine.speak("Again.");
    expect(engine.getSnapshot().error).toBeNull();
  });
});

describe("voices", () => {
  it("prefers English voices and the default one", () => {
    const s = engine.getSnapshot();
    expect(s.voices.map((v) => v.voiceURI)).toEqual(["a", "b"]);
    expect(s.voiceURI).toBe("b");
  });
  it("uses the chosen voice", () => {
    engine.setVoice("a");
    engine.speak("Hello.");
    expect((synth.current as FakeUtterance).voice).toMatchObject({ voiceURI: "a" });
  });
});

describe("unsupported browsers", () => {
  it("never throws and reports supported:false", () => {
    const e = new SpeechEngine(null);
    expect(e.getSnapshot().supported).toBe(false);
    expect(() => {
      e.speak("hi");
      e.pause();
      e.resume();
      e.stop();
      e.setRate(2);
    }).not.toThrow();
    expect(e.getSnapshot().status).toBe("idle");
  });
});

describe("subscription", () => {
  it("notifies listeners on change", () => {
    const l = vi.fn();
    const off = engine.subscribe(l);
    engine.speak("Hello.");
    expect(l).toHaveBeenCalled();
    off();
    l.mockClear();
    engine.stop();
    expect(l).not.toHaveBeenCalled();
  });
});

describe("external interruption", () => {
  it("goes idle (not stuck on 'speaking') when another app/tab interrupts our current utterance", () => {
    engine.speak("Hello there.");
    synth.fail("interrupted"); // not caused by us: no cancel() preceded it
    const s = engine.getSnapshot();
    expect(s.status).toBe("idle");
    expect(s.error).toBeNull();
  });
});
