import {
  CHAT_MAX_LENGTH,
  CHAT_QUICK_REACTIONS,
  plainChatText,
  WHIZARD_QUICK_REACTIONS,
  whizardEmoji,
  type ChatMessage as Message,
} from "@whizard/protocol";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { RoomClient, RoomSnapshot, SendingChat } from "../../roomClient";
import { Avatar } from "../Avatar";
import { cssZoom } from "../common";
import { Icon } from "../Icon";
import { EmojiPicker } from "./EmojiPicker";
import type { RoomChatState } from "./useRoomChat";
import { useMessageGestures } from "./useMessageGestures";
import { ChatText, WhizardEmoji } from "./WhizardEmoji";

/** Messages from one person this close together read as one, under a single name and face. */
const TOGETHER_MS = 3 * 60_000;
/** Closer to the end than this counts as at the end, where new messages scroll into view. */
const AT_END_PX = 60;

/**
 * Each person's name in their own colour, so a busy chat can be followed: by their place in the
 * room, so the first few are never alike. Someone who has left is plain.
 */
const NAME_COLORS = ["#ffd43f", "#6fe3b4", "#ff9fc4", "#7cc7ff", "#ffab6b", "#c9a8ff", "#b8e36a"];
const NameColors = createContext<ReadonlyMap<string, string>>(new Map());
const useNameColor = (playerId = "") => useContext(NameColors).get(playerId) ?? "#d5d0f5";

/** Everyone's avatar, by player: their Whizard emojis have its face. */
const Faces = createContext<ReadonlyMap<string, string | null>>(new Map());

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** One to three emoji and nothing else are shown big, on no bubble. */
const segmenter = new Intl.Segmenter();
function isJustEmoji(text: string): boolean {
  const parts = [...segmenter.segment(text.replace(/\s/g, ""))];
  return (
    parts.length > 0 &&
    parts.length <= 3 &&
    parts.every(
      ({ segment }) => whizardEmoji(segment) || /\p{Extended_Pictographic}/u.test(segment),
    )
  );
}

/** Reactions as they're counted under a message: each emoji once, most used first. */
function tally(reactions: Message["reactions"], me: string) {
  const counts = new Map<
    string,
    { emoji: string; players: string[]; names: string[]; mine: boolean }
  >();
  for (const r of reactions ?? []) {
    const row = counts.get(r.emoji) ?? { emoji: r.emoji, players: [], names: [], mine: false };
    row.players.push(r.playerId);
    row.names.push(r.playerId === me ? "You" : r.nickname);
    row.mine ||= r.playerId === me;
    counts.set(r.emoji, row);
  }
  return [...counts.values()].sort((a, b) => b.names.length - a.names.length);
}

/** A reaction and who it's from: a Whizard one is on each of their faces, up to three. */
const FACES_SHOWN = 3;
function Reaction({ emoji, players }: { emoji: string; players: string[] }) {
  const faces = useContext(Faces);
  const own = whizardEmoji(emoji);
  const shown = own ? FACES_SHOWN : 1;
  return (
    <>
      {own ? (
        <span className="chat-faces">
          {players.slice(0, shown).map((id) => (
            <WhizardEmoji key={id} emoji={own} avatar={faces.get(id)} />
          ))}
        </span>
      ) : (
        emoji
      )}
      {players.length > shown && <span className="chat-tally">{players.length}</span>}
    </>
  );
}

function Quote({ message, me }: { message: NonNullable<Message["replyTo"]>; me: string }) {
  const faces = useContext(Faces);
  return (
    <>
      <b>{message.playerId === me ? "You" : message.nickname}</b>
      <span>
        <ChatText text={message.text} avatar={faces.get(message.playerId)} />
      </span>
    </>
  );
}

/** What was said: the message it answers, the words and the time. */
function Bubble({
  text,
  playerId,
  replyTo,
  at,
  me,
  onQuote,
}: {
  text: string;
  /** Who said it. */
  playerId: string;
  replyTo?: Message["replyTo"];
  /** Null while it's on its way. */
  at: number | null;
  me: string;
  onQuote?: (id: string) => void;
}) {
  const big = !replyTo && isJustEmoji(text);
  const quoted = useNameColor(replyTo?.playerId);
  const avatar = useContext(Faces).get(playerId);
  return (
    <div className={`chat-bubble${big ? " big" : ""}`}>
      {replyTo && (
        <button
          type="button"
          className="chat-quote"
          style={{ "--who": quoted } as CSSProperties}
          onClick={() => onQuote?.(replyTo.id)}
        >
          <Quote message={replyTo} me={me} />
        </button>
      )}
      <p className="chat-text">
        <ChatText text={text} avatar={avatar} />
        <span className="chat-time">
          {at === null ? (
            <>
              <Icon name="clock" size={11} />
              <span className="sr-only">Sending</span>
            </>
          ) : (
            time.format(at)
          )}
        </span>
      </p>
    </div>
  );
}

function Row({
  message,
  first,
  last,
  me,
  face,
  onMenu,
  onReply,
  onReact,
  onQuote,
}: {
  message: Message;
  /** The first and last of a run of messages from one person. */
  first: boolean;
  last: boolean;
  me: string;
  face: { nickname: string; avatar: string | null };
  onMenu: (message: Message, row: HTMLElement) => void;
  onReply: (message: Message) => void;
  onReact: (message: Message, emoji: string) => void;
  onQuote: (id: string) => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  const mine = message.playerId === me;
  const color = useNameColor(message.playerId);
  const gestures = useMessageGestures({
    onHold: (element) => onMenu(message, element),
    onReply: () => onReply(message),
  });
  const reactions = tally(message.reactions, me);
  return (
    <li
      ref={row}
      id={`chat-${message.id}`}
      className={`chat-row${mine ? " mine" : ""}${first ? " first" : ""}${last ? " last" : ""}`}
      {...gestures}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(message, event.currentTarget);
      }}
    >
      <span className="chat-reply-mark" aria-hidden="true">
        <Icon name="reply" size={18} />
      </span>
      {!mine && (
        <span className="chat-face">
          {last && <Avatar id={face.avatar} name={face.nickname} size={28} />}
        </span>
      )}
      <div className="chat-said">
        {!mine && first && (
          <span className="chat-who" style={{ color }}>
            {face.nickname}
          </span>
        )}
        <Bubble
          text={message.text}
          playerId={message.playerId}
          replyTo={message.replyTo}
          at={message.at}
          me={me}
          onQuote={onQuote}
        />
        {reactions.length > 0 && (
          <div className="chat-reactions">
            {reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                aria-pressed={r.mine}
                aria-label={`${whizardEmoji(r.emoji)?.name ?? r.emoji} from ${r.names.join(", ")}`}
                title={r.names.join(", ")}
                onClick={() => onReact(message, r.emoji)}
              >
                <Reaction emoji={r.emoji} players={r.players} />
              </button>
            ))}
          </div>
        )}
      </div>
      {/* With a mouse or a keyboard, what holding does; it shows on the message under the pointer. */}
      <button
        type="button"
        className="chat-more"
        aria-label={`React or reply to ${mine ? "your message" : face.nickname}: ${plainChatText(message.text)}`}
        onClick={() => row.current && onMenu(message, row.current)}
      >
        <Icon name="smilePlus" size={18} />
      </button>
    </li>
  );
}

/** Reactions above the held message, and what else can be done with it below. */
function MessageMenu({
  message,
  top,
  me,
  onClose,
  onReact,
  onReply,
}: {
  message: Message;
  /** Where the message is, from the top of the chat. */
  top: number;
  me: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);
  // Lifting the finger that held the message can count as a tap on what has opened under it. Only
  // a press that started in here does anything.
  const pressed = useRef(false);
  const mine = message.playerId === me;
  const avatar = useContext(Faces).get(me);
  const chosen = message.reactions?.find((r) => r.playerId === me)?.emoji;

  // The message stays where it was held, unless what goes round it wouldn't fit there.
  useLayoutEffect(() => {
    const inner = stack.current;
    if (!inner || !box.current) return;
    const above = inner.querySelector<HTMLElement>(".chat-bubble")!.offsetTop;
    const room = box.current.clientHeight - inner.offsetHeight - 8;
    inner.style.top = `${Math.max(8, Math.min(top - above, room))}px`;
  }, [top, all]);

  useEffect(() => {
    stack.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={box}
      className="chat-menu"
      role="dialog"
      aria-label="React or reply"
      onPointerDownCapture={() => (pressed.current = true)}
      onClickCapture={(event) => {
        if (!pressed.current && event.detail > 0) event.stopPropagation();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget || event.target === stack.current) onClose();
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Only the menu closes, not the chat behind it.
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div ref={stack} className={`chat-menu-stack${mine ? " mine" : ""}`}>
        {all ? (
          <EmojiPicker label="Choose a reaction" avatar={avatar} onPick={onReact} />
        ) : (
          <div className="chat-menu-emojis" role="group" aria-label="React">
            <div>
              {WHIZARD_QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji.id}
                  type="button"
                  aria-label={`React with ${emoji.name}`}
                  aria-pressed={emoji.char === chosen}
                  onClick={() => onReact(emoji.char)}
                >
                  <WhizardEmoji emoji={emoji} avatar={avatar} />
                </button>
              ))}
            </div>
            <div>
              {CHAT_QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`React with ${emoji}`}
                  aria-pressed={emoji === chosen}
                  onClick={() => onReact(emoji)}
                >
                  {emoji}
                </button>
              ))}
              <button type="button" aria-label="More reactions" onClick={() => setAll(true)}>
                <Icon name="plus" size={20} />
              </button>
            </div>
          </div>
        )}
        <div className={`chat-menu-message${mine ? " mine" : ""}`} aria-hidden="true" inert>
          <Bubble
            text={message.text}
            playerId={message.playerId}
            replyTo={message.replyTo}
            at={message.at}
            me={me}
          />
        </div>
        {!all && (
          <div className="chat-menu-actions">
            <button type="button" onClick={onReply}>
              Reply
              <Icon name="reply" size={18} />
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(plainChatText(message.text)).catch(() => {});
                onClose();
              }}
            >
              Copy
              <Icon name="copy" size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Whether typing brings up a keyboard on the screen. */
const touchKeyboard = () => matchMedia("(pointer: coarse)").matches;

/**
 * The room chat: messages, and the box to write in. The same one in the lobby and in every game.
 * Hold a message (or use its button with a mouse) to react or answer; slide it right to answer.
 */
export function RoomChat({
  client,
  room,
  sending,
  playerId,
  chat,
}: {
  client: RoomClient;
  room: RoomSnapshot;
  sending: SendingChat[];
  playerId: string;
  chat: RoomChatState;
}) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [behind, setBehind] = useState(false);
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState<{ id: string; top: number } | null>(null);
  const { draft, setDraft, replyTo, setReplyTo } = chat;
  const messages = room.chat;
  const held = menu && messages.find((m) => m.id === menu.id);

  const toEnd = useCallback(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
    atEnd.current = true;
    setBehind(false);
  }, []);

  // New messages scroll into view, unless they're reading further up; their own always do.
  const newest = messages.at(-1);
  const [seen, setSeen] = useState(newest?.id);
  useLayoutEffect(() => {
    if (atEnd.current || sending.length > 0) toEnd();
  }, [messages, sending.length, toEnd]);
  const missed = behind && newest?.id !== seen && newest?.playerId !== playerId;

  // The keyboard, the emoji and a longer message all take height from the list.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTop = el.scrollHeight;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!touchKeyboard()) field.current?.focus();
  }, []);

  // The box grows with the message, up to the height its style allows.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const reply = (message: Message) => {
    setReplyTo(message);
    setMenu(null);
    setPicking(false);
    field.current?.focus();
  };

  const react = (message: Message, emoji: string) => {
    const mine = message.reactions?.find((r) => r.playerId === playerId)?.emoji;
    client.reactToChat(message.id, mine === emoji ? null : emoji);
    setMenu(null);
  };

  const openMenu = (message: Message, row: HTMLElement) => {
    const bubble = row.querySelector(".chat-bubble");
    if (!bubble || !root.current) return;
    const offset = bubble.getBoundingClientRect().top - root.current.getBoundingClientRect().top;
    setMenu({ id: message.id, top: offset / cssZoom(root.current) });
  };

  const goTo = (id: string) => {
    const row = document.getElementById(`chat-${id}`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.classList.remove("found");
    void row.offsetWidth; // Restarts the flash if it was still going.
    row.classList.add("found");
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!draft.trim()) return;
    chat.send(draft);
    toEnd();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const insert = (emoji: string) => {
    const el = field.current;
    const from = el?.selectionStart ?? draft.length;
    const to = el?.selectionEnd ?? draft.length;
    const next = draft.slice(0, from) + emoji + draft.slice(to);
    if (next.length > CHAT_MAX_LENGTH) return;
    setDraft(next);
    // After React has put the new text in, which moves the caret to the end.
    requestAnimationFrame(() => el?.setSelectionRange(from + emoji.length, from + emoji.length));
  };

  const togglePicker = () => {
    // On a phone the emoji take the keyboard's place, and the keyboard theirs.
    if (picking) field.current?.focus();
    else if (touchKeyboard()) field.current?.blur();
    setPicking(!picking);
  };

  const colors = new Map(
    room.players.map((p, i) => [p.id, NAME_COLORS[i % NAME_COLORS.length]!] as const),
  );

  // Someone who has left is still known by what they said.
  const faces = new Map([
    ...messages.map((m) => [m.playerId, m.avatar] as const),
    ...room.players.map((p) => [p.id, p.avatar] as const),
  ]);

  const faceOf = (message: Message) =>
    room.players.find((p) => p.id === message.playerId) ?? message;

  return (
    <NameColors.Provider value={colors}>
      <Faces.Provider value={faces}>
        <div ref={root} className="room-chat">
          <div
            ref={list}
            className="chat-scroll"
            onScroll={(event) => {
              const el = event.currentTarget;
              atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < AT_END_PX;
              if (atEnd.current) setSeen(newest?.id);
              setBehind(!atEnd.current);
            }}
          >
            {messages.length === 0 && sending.length === 0 ? (
              <p className="chat-none">No messages yet. Say hi 👋</p>
            ) : (
              <ol className="chat-list" aria-label="Room chat messages" aria-live="polite">
                {messages.map((message, i) => {
                  const joins = (a: Message | undefined, b: Message | undefined) =>
                    !!a && !!b && a.playerId === b.playerId && b.at - a.at < TOGETHER_MS;
                  return (
                    <Row
                      key={message.id}
                      message={message}
                      first={!joins(messages[i - 1], message)}
                      last={!joins(message, messages[i + 1])}
                      me={playerId}
                      face={faceOf(message)}
                      onMenu={openMenu}
                      onReply={reply}
                      onReact={react}
                      onQuote={goTo}
                    />
                  );
                })}
                {sending.map((message) => (
                  <li key={message.id} className="chat-row mine last sending">
                    <div className="chat-said">
                      <Bubble
                        text={message.text}
                        playerId={playerId}
                        replyTo={message.replyTo}
                        at={null}
                        me={playerId}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <form className="chat-compose" onSubmit={submit}>
            {behind && (
              <button
                type="button"
                className="chat-latest"
                aria-label={missed ? "New messages" : "Latest messages"}
                onClick={toEnd}
              >
                {missed && "New messages"}
                <Icon name="chevronDown" size={20} />
              </button>
            )}
            {chat.problem && (
              <p className="chat-problem" role="alert">
                {chat.problem}
              </p>
            )}
            {replyTo && (
              <div
                className="chat-replying"
                style={{ "--who": colors.get(replyTo.playerId) ?? "#d5d0f5" } as CSSProperties}
              >
                <div>
                  <Quote message={replyTo} me={playerId} />
                </div>
                <button type="button" aria-label="Don’t reply" onClick={() => setReplyTo(null)}>
                  <Icon name="close" size={18} />
                </button>
              </div>
            )}
            <div className="chat-line">
              <div className="chat-field">
                <div className="chat-write">
                  <textarea
                    ref={field}
                    rows={1}
                    value={draft}
                    maxLength={CHAT_MAX_LENGTH}
                    placeholder="Message"
                    aria-label="Room chat message"
                    autoComplete="off"
                    enterKeyHint="send"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={onKeyDown}
                    onScroll={(event) => {
                      if (shown.current) shown.current.scrollTop = event.currentTarget.scrollTop;
                    }}
                    onFocus={() => touchKeyboard() && setPicking(false)}
                  />
                  {/* A text box can't show pictures, so the Whizard emojis in it are drawn over it. */}
                  <div ref={shown} className="chat-draft" aria-hidden="true">
                    <ChatText text={draft} avatar={faces.get(playerId)} />
                  </div>
                </div>
                <button
                  type="button"
                  className="chat-emoji"
                  aria-label="Emoji"
                  aria-expanded={picking}
                  onClick={togglePicker}
                >
                  <Icon name="smile" size={24} />
                </button>
              </div>
              <button
                type="submit"
                className="chat-send"
                aria-label="Send message"
                disabled={!draft.trim()}
              >
                <Icon name="send" size={20} />
              </button>
            </div>
            {picking && (
              <EmojiPicker label="Add an emoji" avatar={faces.get(playerId)} onPick={insert} />
            )}
          </form>

          {held && (
            <MessageMenu
              message={held}
              top={menu.top}
              me={playerId}
              onClose={() => setMenu(null)}
              onReact={(emoji) => react(held, emoji)}
              onReply={() => reply(held)}
            />
          )}
        </div>
      </Faces.Provider>
    </NameColors.Provider>
  );
}
