import { Tooltip } from "@/components/motion/tooltip";
import { useEffect, useState } from "react";
import { useAccount } from "../account";
import { fetchMyRoom, fetchRoomStatus, type RoomStatus } from "../api";
import { openInAnotherTab } from "../openRoom";
import { linkTo, navigate, roomPath } from "../router";
import { clearSession, hiddenRoom, hideRoom, latestSession } from "../storage";
import { Icon } from "./Icon";

/** The site was opened at its front door, not from a link to something in particular. */
let arriving = /^\/(games\/?)?$/.test(location.pathname);
// Moving to another page is choosing where to be, even before the room has been found.
window.addEventListener("popstate", () => (arriving = false), { once: true });

interface OpenRoom extends RoomStatus {
  /** They're in it right now, in another tab or on another device. */
  here: boolean;
}

/**
 * The open room this player is in: the last one in this browser, or for someone signed in, on
 * any device.
 */
async function findRoom(signedIn: boolean): Promise<OpenRoom | null> {
  const session = latestSession();
  if (session) {
    const status = await fetchRoomStatus(session.code);
    if (status) return { ...status, here: await openInAnotherTab(session.code) };
    clearSession(session.code);
  }
  return signedIn ? fetchMyRoom() : null;
}

/**
 * The way back into a room that's still open. Someone who opens the site goes straight back in;
 * someone who went to another page from the room, has it open elsewhere, or is alone in it with no
 * game running, gets a bar with Return instead.
 */
export function ReturnToRoom({ page }: { page: string }) {
  const account = useAccount();
  const loading = account.status === "loading";
  const signedIn = account.status === "ready" && account.user !== null;
  const [room, setRoom] = useState<OpenRoom | null>(null);
  const [hidden, setHidden] = useState(hiddenRoom);

  useEffect(() => {
    // This browser's own room doesn't need to wait for the account.
    if (loading && !latestSession()) return;
    let live = true;
    findRoom(signedIn).then(
      (found) => {
        if (!live) return;
        const arrived = arriving;
        if (!loading || found) arriving = false;
        const away = hiddenRoom();
        setHidden(away);
        setRoom(found);
        // A room of their own with nothing going on in it is offered rather than opened.
        const waiting = !!found && (found.players > 1 || found.phase === "playing");
        if (arrived && waiting && !found.here && found.code !== away) {
          navigate(roomPath(found.code));
        }
      },
      () => live && setRoom(null),
    );
    return () => {
      live = false;
    };
  }, [page, loading, signedIn]);

  if (!room || hidden === room.code) return null;
  const text =
    room.phase === "playing"
      ? `Your game in room ${room.code} is still going`
      : `Your room ${room.code} is still open`;

  return (
    <div className="return-bar" role="region" aria-label="Your room">
      <span className="return-text">{text}</span>
      <a className="btn btn-small btn-gold" {...linkTo(roomPath(room.code))}>
        Return
      </a>
      <Tooltip content="Hide until you go back in">
        <button
          className="icon-btn"
          aria-label="Hide"
          onClick={() => {
            hideRoom(room.code);
            setHidden(room.code);
          }}
        >
          <Icon name="close" size={20} />
        </button>
      </Tooltip>
    </div>
  );
}
