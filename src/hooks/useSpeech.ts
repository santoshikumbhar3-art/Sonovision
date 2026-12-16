"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SpeechEngine, type SpeechSnapshot } from "@/lib/sonovision/speechEngine";

const SERVER_SNAPSHOT: SpeechSnapshot = {
  supported: false,
  status: "idle",
  rate: 1,
  error: null,
  voices: [],
  voiceURI: null,
};

/** Owns one SpeechEngine for the app's lifetime and exposes its state reactively. */
export function useSpeech() {
  const [engine] = useState(() => new SpeechEngine());
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot, () => SERVER_SNAPSHOT);

  useEffect(() => {
    const stopOnHide = () => engine.stop();
    window.addEventListener("pagehide", stopOnHide);
    return () => {
      window.removeEventListener("pagehide", stopOnHide);
      engine.stop();
    };
  }, [engine]);

  return { engine, state };
}
