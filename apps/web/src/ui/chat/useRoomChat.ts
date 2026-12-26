import type { ChatMessage } from "@whizard/protocol";
import { createContext, useContext, useEffect, useState } from "react";
import type { RoomClient, RoomSnapshot } from "../../roomClient";

/** The room chat as the page has it: one for the room and every game played in it. */
export interface RoomChatState {
  open: boolean;
  /** Messages from others since the chat was last open. */
  unread: number;
  show: () => void;
  hide: () => void;
  /** What's typed and not sent yet, kept while the chat is closed. */
  draft: string;
  setDraft: (text: string) => void;
  /** The message being answered. */
  replyTo: ChatMessage | null;
  setReplyTo: (message: ChatMessage | null) => void;
  /** Why the last message wasn't posted. */
  problem: string | null;
  send: (text: string) => void;
}

/** For the chat button in a game's top line, which every game screen shares. */
export const RoomChatContext = createContext<RoomChatState | null>(null);

export const useRoomChatState = () => useContext(RoomChatContext);

/**
 * `closeFor` names the moment that matters more than the chat: when it changes to something new
 * (a game starting under the phone's sheet), the chat closes.
 */
export function useRoomChat(
  client: RoomClient,
  room: RoomSnapshot | null,
  playerId: string | null,
  closeFor: string | null,
): RoomChatState {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // When the newest message seen was sent. What was said before you came in isn't news.
  const [seenAt, setSeenAt] = useState<number | null>(null);
  const newestAt = room?.chat.at(-1)?.at ?? 0;
  if (seenAt === null && room && playerId) setSeenAt(newestAt);

  const [closedFor, setClosedFor] = useState(closeFor);
  if (closeFor !== closedFor) {
    setClosedFor(closeFor);
    if (closeFor !== null && open) {
      setOpen(false);
      setSeenAt(newestAt);
    }
  }

  useEffect(
    () =>
      client.onChatRefused((why, text) => {
        setProblem(why);
        // Back in the box to change or send again, unless they've started on another.
        setDraft((now) => now || text);
      }),
    [client],
  );

  return {
    open,
    unread: open
      ? 0
      : (room?.chat.filter((m) => m.at > (seenAt ?? newestAt) && m.playerId !== playerId).length ??
        0),
    show: () => setOpen(true),
    hide: () => {
      setOpen(false);
      setSeenAt(newestAt);
      setProblem(null);
    },
    draft,
    setDraft: (text) => {
      setDraft(text);
      setProblem(null);
    },
    replyTo,
    setReplyTo,
    problem,
    send: (text) => {
      client.sendChat(text, replyTo?.id);
      setDraft("");
      setReplyTo(null);
      setProblem(null);
    },
  };
}
