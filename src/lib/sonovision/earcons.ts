/**
 * Short WebAudio tones that tell a listener where they are without words.
 * Depth maps to pitch (deeper = lower note on a pentatonic scale), so a blind
 * user hears "root / one level down / two levels down" before the speech starts.
 */
const PENTATONIC_HZ = [880, 784, 659.25, 587.33, 523.25, 440]; // A5 G5 E5 D5 C5 A4

type Kind = "move" | "expand" | "collapse" | "loop" | "error" | "ready";

export class Earcons {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(on: boolean) {
    this.enabled = on;
  }

  /** Must be called from a user gesture the first time (autoplay policy). */
  private context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.07) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
    g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(ctx.currentTime + start);
    osc.stop(ctx.currentTime + start + dur + 0.02);
  }

  play(kind: Kind, level = 1) {
    if (!this.enabled) return;
    const ctx = this.context();
    if (!ctx) return;
    const base = PENTATONIC_HZ[Math.min(level, PENTATONIC_HZ.length) - 1] ?? PENTATONIC_HZ[0];
    switch (kind) {
      case "move":
        this.tone(base, 0, 0.09);
        break;
      case "expand":
        this.tone(base, 0, 0.08);
        this.tone(base * 1.5, 0.08, 0.1);
        break;
      case "collapse":
        this.tone(base * 1.5, 0, 0.08);
        this.tone(base, 0.08, 0.1);
        break;
      case "loop":
        this.tone(base, 0, 0.07, "triangle");
        this.tone(base * 0.75, 0.08, 0.07, "triangle");
        this.tone(base, 0.16, 0.09, "triangle");
        break;
      case "error":
        this.tone(220, 0, 0.14, "square", 0.04);
        this.tone(165, 0.14, 0.2, "square", 0.04);
        break;
      case "ready":
        this.tone(523.25, 0, 0.09);
        this.tone(659.25, 0.09, 0.09);
        this.tone(783.99, 0.18, 0.16);
        break;
    }
  }

  dispose() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
