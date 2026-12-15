"use client";

import { useCallback, useRef, useState } from "react";

export interface Announcement {
  text: string;
  /** Bumped on every call so an identical message is announced again. */
  id: number;
}

/**
 * Drives two ARIA live regions. Setting the same string twice would not be
 * re-announced, so the region is cleared first and the id forces a fresh node.
 */
export function useAnnouncer() {
  const [polite, setPolite] = useState<Announcement>({ text: "", id: 0 });
  const [assertive, setAssertive] = useState<Announcement>({ text: "", id: 0 });
  const counter = useRef(0);
  const timers = useRef<{ p?: number; a?: number }>({});

  const announce = useCallback((text: string, priority: "polite" | "assertive" = "polite") => {
    const set = priority === "assertive" ? setAssertive : setPolite;
    const slot = priority === "assertive" ? "a" : "p";
    window.clearTimeout(timers.current[slot]);
    set((prev) => ({ text: "", id: prev.id }));
    timers.current[slot] = window.setTimeout(() => {
      counter.current += 1;
      set({ text, id: counter.current });
    }, 60);
  }, []);

  return { polite, assertive, announce };
}
