/** Decorative inline icons. Always aria-hidden: the adjacent text carries the meaning. */
const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  focusable: false as const,
};

export const PlayIcon = () => (<svg {...base}><path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" /></svg>);
export const PauseIcon = () => (<svg {...base}><path d="M8 5v14M16 5v14" strokeWidth={3} /></svg>);
export const StopIcon = () => (<svg {...base}><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" /></svg>);
export const RepeatIcon = () => (<svg {...base}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 013-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 01-3 3H3" /></svg>);
export const ResumeIcon = PlayIcon;
export const KeyboardIcon = () => (<svg {...base}><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></svg>);
export const UploadIcon = () => (<svg {...base} width={40} height={40} strokeWidth={1.6}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>);
export const FileIcon = () => (<svg {...base}><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /></svg>);
export const ZoomInIcon = () => (<svg {...base}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3M11 8v6M8 11h6" /></svg>);
export const ZoomOutIcon = () => (<svg {...base}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3M8 11h6" /></svg>);
export const FitIcon = () => (<svg {...base}><path d="M4 9V5a1 1 0 011-1h4M20 9V5a1 1 0 00-1-1h-4M4 15v4a1 1 0 001 1h4M20 15v4a1 1 0 01-1 1h-4" /></svg>);
export const AlertIcon = () => (<svg {...base} width={32} height={32}><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></svg>);
export const CheckIcon = () => (<svg {...base}><path d="M5 12.5l4.5 4.5L19 7" strokeWidth={3} /></svg>);

export function Wave({ size = 28 }: { size?: number }) {
  const bars = [8, 16, 24, 14, 20, 10, 6];
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      {bars.map((h, i) => (
        <rect key={i} x={1 + i * 4} y={14 - h / 2} width="2.4" height={h} rx="1.2" fill="currentColor" />
      ))}
    </svg>
  );
}
