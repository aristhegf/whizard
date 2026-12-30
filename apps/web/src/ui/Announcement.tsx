import { useState } from "react";
import { useSite } from "../site";
import { dismissAnnouncement, dismissedAnnouncement } from "../storage";
import { Icon } from "./Icon";

/** The admins' announcement across the top of the page, until this browser closes it. */
export function Announcement() {
  const site = useSite();
  const [closedText, setClosedText] = useState<string | null>(() => dismissedAnnouncement());
  const text = site.announcement && site.announcement !== closedText ? site.announcement : null;
  if (!text) return null;
  return (
    <div className="announcement" role="status">
      <Icon name="bell" size={18} />
      <p>{text}</p>
      <button
        className="announcement-close"
        aria-label="Close the announcement"
        onClick={() => {
          dismissAnnouncement(text);
          setClosedText(text);
        }}
      >
        ×
      </button>
    </div>
  );
}
