"use client";

import { useCallback, useMemo, useRef } from "react";
import type { DiagramTree } from "@/types/diagram";
import type { Earcons } from "@/lib/sonovision/earcons";
import { MAX_RATE, MIN_RATE, clampRate, type SpeechEngine, type SpeechSnapshot } from "@/lib/sonovision/speechEngine";
import { countNodes, maxDepth, overviewText } from "@/lib/sonovision/treeNav";
import type { Preferences } from "@/hooks/usePreferences";
import { AudioControls } from "./AudioControls";
import { CheckIcon } from "./Icons";
import { NodeTree, type TreeAudio } from "./NodeTree";

interface Props {
  tree: DiagramTree;
  origin: "upload" | "sample";
  cacheHit: boolean;
  engine: SpeechEngine;
  speech: SpeechSnapshot;
  earcons: Earcons;
  prefs: Preferences;
  onPrefs: (patch: Partial<Preferences>) => void;
  announce: (text: string, priority?: "polite" | "assertive") => void;
}

export function AccessibleViewer({ tree, origin, cacheHit, engine, speech, earcons, prefs, onPrefs, announce }: Props) {
  const currentText = useRef("");
  const voiceOn = prefs.announceMode === "voice" && speech.supported;

  const audio = useMemo<TreeAudio>(
    () => ({
      voiceOn,
      autoSpeak: prefs.autoSpeak,
      speak: (t) => {
        if (voiceOn) engine.speak(t);
      },
      stop: () => engine.stop(),
      isSpeaking: () => engine.getSnapshot().status !== "idle",
      earcon: (kind, level) => earcons.play(kind, level),
      announce,
      adjustRate: (delta) => {
        const next = clampRate(engine.getSnapshot().rate + delta);
        onPrefs({ rate: next });
        const msg = next === MAX_RATE ? "Fastest speed, 2 times." : next === MIN_RATE ? "Slowest speed, 0.75 times." : `Speed ${next} times.`;
        if (voiceOn) engine.speak(msg);
        else announce(msg);
      },
      togglePause: () => {
        const s = engine.getSnapshot().status;
        if (s === "speaking") engine.pause();
        else if (s === "paused") engine.resume();
      },
    }),
    [voiceOn, prefs.autoSpeak, engine, earcons, announce, onPrefs],
  );

  const onActive = useCallback((t: string) => {
    currentText.current = t;
  }, []);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const parts = countNodes(tree);
  const depth = maxDepth(tree);

  // Explicit buttons always use the voice (the user pressed them), whatever the "who speaks" mode.
  const say = (t: string) => {
    if (speech.supported) engine.speak(t);
    else announce(t, "assertive");
  };

  return (
    <section className="sv-panel sv-viewer" aria-labelledby="sv-viewer-h">
      <div className="sv-panel-head">
        <h2 id="sv-viewer-h" ref={headingRef} tabIndex={-1} className="sv-panel-title">
          {tree.title}
        </h2>
      </div>

      <p className="sv-success">
        <CheckIcon />
        <span>
          Accessible version ready · {parts} part{parts === 1 ? "" : "s"} · {depth} level{depth === 1 ? "" : "s"} · {tree.diagramType}
          {origin === "sample" ? " · example" : cacheHit ? " · from cache" : ""}
        </span>
      </p>
      <p className="sv-summary" data-testid="summary">{tree.summary}</p>

      <div className="sv-tree-block">
        <h3 id="sv-tree-h" className="sv-eyebrow">
          Explore the structure
        </h3>
        <p className="sv-hint">
          Tab into the tree, then use the arrow keys. <kbd>→</kbd> opens, <kbd>Enter</kbd> explains, <kbd>Space</kbd> repeats, <kbd>Esc</kbd> goes back, <kbd>?</kbd> lists all shortcuts.
        </p>
        <NodeTree
          tree={tree}
          audio={audio}
          labelledBy="sv-tree-h"
          onActive={onActive}
          onExit={() => {
            announce("Left the diagram tree.");
            headingRef.current?.focus();
          }}
        />
      </div>

      <AudioControls
        speech={speech}
        prefs={prefs}
        onPrefs={onPrefs}
        onPlay={() => {
          if (speech.status === "paused") engine.resume();
          else say(currentText.current || overviewText(tree));
        }}
        onPause={() => engine.pause()}
        onResume={() => engine.resume()}
        onStop={() => engine.stop()}
        onRepeat={() => say(currentText.current || overviewText(tree))}
        onSummary={() => say(overviewText(tree))}
        onRate={(r) => onPrefs({ rate: clampRate(r) })}
        onVoice={(v) => engine.setVoice(v)}
      />
    </section>
  );
}
