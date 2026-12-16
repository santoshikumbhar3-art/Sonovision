"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DiagramTree } from "@/types/diagram";
import {
  buildRows,
  findBackLinkTarget,
  fullText,
  moveText,
  type TreeRow,
} from "@/lib/sonovision/treeNav";

/** Everything the tree needs from the audio layer, so the tree stays UI-only and testable. */
export interface TreeAudio {
  /** Cancels anything playing and speaks. No-op in screen-reader mode. */
  speak: (text: string) => void;
  stop: () => void;
  isSpeaking: () => boolean;
  earcon: (
    kind: "move" | "expand" | "collapse" | "loop" | "error",
    level: number,
  ) => void;
  /** ARIA live-region announcement (used in screen-reader mode and for status). */
  announce: (text: string, priority?: "polite" | "assertive") => void;
  adjustRate: (delta: number) => void;
  togglePause: () => void;
  /** "voice" = built-in speech on; "screenreader" = leave speaking to the AT. */
  voiceOn: boolean;
  autoSpeak: boolean;
}

interface Props {
  tree: DiagramTree;
  audio: TreeAudio;
  /** Escape pressed at the top level with nothing speaking. */
  onExit: () => void;
  labelledBy: string;
  /** Reports the full spoken text of the selected item so Play/Repeat buttons can re-read it. */
  onActive?: (spokenText: string) => void;
}

const domId = (key: string) => `sv-${key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

export function NodeTree({ tree, audio, onExit, labelledBy, onActive }: Props) {
  const detailId = useId();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [activeKey, setActiveKey] = useState<string>(tree.rootId);
  const rows = useMemo(() => buildRows(tree, expanded), [tree, expanded]);
  const itemRefs = useRef(new Map<string, HTMLLIElement>());
  const wantFocus = useRef(false);

  // A new tree starts collapsed at the root.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset local view state when the document changes
    setExpanded(new Set());
    setActiveKey(tree.rootId);
  }, [tree]);

  // Move real DOM focus after the render that follows a keyboard action.
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    itemRefs.current.get(activeKey)?.focus();
  }, [activeKey, rows]);

  const indexOf = useCallback(
    (key: string) => rows.findIndex((r) => r.key === key),
    [rows],
  );
  const activeRow: TreeRow | undefined = rows[indexOf(activeKey)] ?? rows[0];
  const activeText = activeRow ? fullText(tree, activeRow) : "";
  useEffect(() => {
    onActive?.(activeText);
  }, [activeText, onActive]);

  const goTo = useCallback(
    (row: TreeRow, opts: { speak?: boolean; focus?: boolean } = {}) => {
      const { speak = true, focus = true } = opts;
      wantFocus.current = focus;
      setActiveKey(row.key);
      audio.earcon(row.backLinkTo ? "loop" : "move", row.level);
      if (speak && audio.autoSpeak) audio.speak(moveText(row));
    },
    [audio],
  );

  const setOpen = useCallback((row: TreeRow, open: boolean) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open) next.add(row.key);
      else next.delete(row.key);
      return next;
    });
  }, []);

  const explain = useCallback(
    (row: TreeRow) => {
      const text = fullText(tree, row);
      if (audio.voiceOn) audio.speak(text);
      else audio.announce(text, "assertive");
    },
    [audio, tree],
  );

  const expandRow = useCallback(
    (row: TreeRow) => {
      setOpen(row, true);
      audio.earcon("expand", row.level);
      const n = row.node.children.length;
      if (audio.voiceOn && audio.autoSpeak) {
        audio.speak(
          `Opened. ${n} part${n === 1 ? "" : "s"}: ${row.node.children
            .map((c) => tree.nodes[c]?.label)
            .filter(Boolean)
            .join(", ")}.`,
        );
      }
    },
    [audio, setOpen, tree],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !activeRow) return;
    const i = indexOf(activeRow.key);
    let handled = true;

    switch (e.key) {
      case "ArrowDown":
        if (i < rows.length - 1) goTo(rows[i + 1]);
        else audio.earcon("error", activeRow.level);
        break;
      case "ArrowUp":
        if (i > 0) goTo(rows[i - 1]);
        else audio.earcon("error", activeRow.level);
        break;
      case "Home":
        goTo(rows[0]);
        break;
      case "End":
        goTo(rows[rows.length - 1]);
        break;
      case "ArrowRight":
        if (activeRow.hasChildren && !activeRow.expanded) {
          expandRow(activeRow);
        } else if (activeRow.hasChildren && activeRow.expanded) {
          goTo(rows[i + 1]); // first child
        } else if (activeRow.backLinkTo) {
          audio.earcon("loop", activeRow.level);
          if (audio.autoSpeak && audio.voiceOn)
            audio.speak("This step loops back. Press Enter to jump to it.");
        } else {
          audio.earcon("error", activeRow.level);
          if (audio.autoSpeak && audio.voiceOn)
            audio.speak("No further parts.");
          else if (!audio.voiceOn) audio.announce("No further parts.");
        }
        break;
      case "ArrowLeft":
        if (activeRow.hasChildren && activeRow.expanded) {
          setOpen(activeRow, false);
          audio.earcon("collapse", activeRow.level);
          if (audio.voiceOn && audio.autoSpeak) audio.speak("Closed.");
        } else if (activeRow.parentKey) {
          const parent = rows.find((r) => r.key === activeRow.parentKey);
          if (parent) goTo(parent);
        } else {
          audio.earcon("error", activeRow.level);
        }
        break;
      case "Enter": {
        const target = findBackLinkTarget(rows, activeRow);
        if (activeRow.backLinkTo && target) {
          const row = rows.find((r) => r.key === target);
          if (row) {
            goTo(row, { speak: false });
            explain(row);
          }
        } else {
          if (activeRow.hasChildren && !activeRow.expanded) {
            setOpen(activeRow, true);
            audio.earcon("expand", activeRow.level);
          }
          explain(activeRow);
        }
        break;
      }
      case " ":
        explain(activeRow);
        break;
      case "Escape":
        if (audio.isSpeaking()) {
          audio.stop();
          audio.announce("Speech stopped.");
        } else if (activeRow.parentKey) {
          const parent = rows.find((r) => r.key === activeRow.parentKey);
          if (parent) goTo(parent);
        } else {
          onExit();
        }
        break;
      case "p":
      case "P":
        audio.togglePause();
        break;
      case "[":
        audio.adjustRate(-0.25);
        break;
      case "]":
        audio.adjustRate(0.25);
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  if (!activeRow) return null;

  return (
    <>
      <ul
        role="tree"
        aria-labelledby={labelledBy}
        aria-orientation="vertical"
        className="sv-tree"
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          // Focus arriving from outside the tree (Tab / Shift+Tab): speak where we are.
          const from = e.relatedTarget as Node | null;
          if (!from || !e.currentTarget.contains(from)) {
            if (audio.autoSpeak) audio.speak(moveText(activeRow));
            audio.earcon("move", activeRow.level);
          }
        }}
      >
        {rows.map((row) => {
          const isActive = row.key === activeRow.key;
          return (
            <li
              key={row.key}
              id={domId(row.key)}
              ref={(el) => {
                if (el) itemRefs.current.set(row.key, el);
                else itemRefs.current.delete(row.key);
              }}
              role="treeitem"
              tabIndex={isActive ? 0 : -1}
              aria-level={row.level}
              aria-posinset={row.posInSet}
              aria-setsize={row.setSize}
              aria-expanded={row.hasChildren ? row.expanded : undefined}
              aria-selected={isActive}
              // Name = the label only. Without this the name would be computed from all the
              // content (description, location...) and a screen reader would read it twice.
              aria-labelledby={`${domId(row.key)}-label`}
              aria-describedby={isActive ? detailId : undefined}
              className="sv-node"
              data-active={isActive || undefined}
              data-loop={row.backLinkTo ? "" : undefined}
              style={{ ["--depth" as string]: row.level - 1 }}
              onFocus={(e) => {
                if (e.target !== e.currentTarget || isActive) return;
                goTo(row, { focus: false });
              }}
            >
              <span className="sv-node-head">
                <span
                  className="sv-chevron"
                  aria-hidden="true"
                  data-open={row.expanded || undefined}
                  data-leaf={!row.hasChildren || undefined}
                  onClick={(e) => {
                    if (!row.hasChildren) return;
                    e.stopPropagation();
                    if (row.expanded) {
                      setOpen(row, false);
                      audio.earcon("collapse", row.level);
                    } else expandRow(row);
                    setActiveKey(row.key);
                  }}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    {row.backLinkTo ? (
                      <>
                        <path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8" />
                        <path d="M3 3v5h5" />
                      </>
                    ) : row.hasChildren ? (
                      <path d="M9 5l7 7-7 7" />
                    ) : (
                      <circle cx="12" cy="12" r="3" fill="currentColor" />
                    )}
                  </svg>
                </span>
                <span className="sv-node-label" id={`${domId(row.key)}-label`}>
                  {row.node.label}
                </span>
                {row.hasChildren && (
                  // The number is drawn by CSS (::after) so it is not text inside the item's content.
                  <span
                    className="sv-node-count"
                    aria-hidden="true"
                    data-count={row.node.children.length}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="sv-detail" id={detailId} data-testid="node-detail">
        <p className="sv-detail-label">Selected: {activeRow.node.label}</p>
        {activeRow.node.spatialHint && (
          <span className="sv-chip">
            <span className="sv-visually-hidden">Location: </span>
            {activeRow.node.spatialHint}
          </span>
        )}
        <p className="sv-node-desc">{activeRow.node.description}</p>
        {activeRow.backLinkTo && (
          <p className="sv-node-desc">
            <em>Loops back. Press Enter to jump to the earlier step.</em>
          </p>
        )}
      </div>
    </>
  );
}
