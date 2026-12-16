"use client";

import { useEffect, useRef } from "react";

const GROUPS: { title: string; rows: [string[], string][] }[] = [
  {
    title: "Moving through the diagram tree",
    rows: [
      [["↓"], "Next item"],
      [["↑"], "Previous item"],
      [["→"], "Open the item; press again to step into its first part"],
      [["←"], "Close the item; press again to go to its parent"],
      [["Home"], "First item"],
      [["End"], "Last visible item"],
    ],
  },
  {
    title: "Listening",
    rows: [
      [["Enter"], "Explore: open the item and hear its full description, location and parts (on a loop, jumps back)"],
      [["Space"], "Repeat the full description"],
      [["Esc"], "Stop speaking. If silent: go to the parent, then leave the tree"],
      [["P"], "Pause or resume speech"],
      [["["], "Slower speech"],
      [["]"], "Faster speech"],
    ],
  },
  {
    title: "Anywhere",
    rows: [
      [["?"], "Open or close this help"],
      [["Tab"], "Move between sections and controls"],
    ],
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Native <dialog>: the browser provides the focus trap, Esc to close, inert background and focus restore. */
export function ShortcutsModal({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sv-dialog"
      aria-labelledby="sv-shortcuts-title"
      onClose={onClose}
      onKeyDown={(e) => {
        // <dialog> keeps the page inert but lets Tab escape to the browser UI; keep it inside.
        if (e.key !== "Tab") return;
        const d = ref.current;
        if (!d) return;
        const f = Array.from(d.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'));
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        const cur = document.activeElement;
        if (e.shiftKey && cur === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && cur === last) {
          e.preventDefault();
          first.focus();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // backdrop click
      }}
    >
      <div className="sv-dialog-inner" tabIndex={0} role="group" aria-label="Shortcut list">
        <div className="sv-dialog-head">
          <h2 id="sv-shortcuts-title">Keyboard shortcuts</h2>
          <button type="button" className="sv-btn" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        {GROUPS.map((g) => (
          <section key={g.title} aria-labelledby={`sv-sc-${g.title.replace(/\W+/g, "-")}`}>
            <h3 id={`sv-sc-${g.title.replace(/\W+/g, "-")}`} className="sv-eyebrow">
              {g.title}
            </h3>
            <table className="sv-keys">
              <thead className="sv-visually-hidden">
                <tr>
                  <th scope="col">Keys</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map(([keys, what]) => (
                  <tr key={keys.join("+")}>
                    <th scope="row">
                      {keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </th>
                    <td>{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </dialog>
  );
}
