import type { Announcement } from "@/hooks/useAnnouncer";

/** Two visually hidden live regions. Mount once, near the top of the page, and never unmount. */
export function LiveRegions({ polite, assertive }: { polite: Announcement; assertive: Announcement }) {
  return (
    <>
      <div className="sv-visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="live-polite">
        {polite.text && <span key={polite.id}>{polite.text}</span>}
      </div>
      <div className="sv-visually-hidden" role="alert" aria-live="assertive" aria-atomic="true" data-testid="live-assertive">
        {assertive.text && <span key={assertive.id}>{assertive.text}</span>}
      </div>
    </>
  );
}
