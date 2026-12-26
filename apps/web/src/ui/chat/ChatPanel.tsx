import { useEffect, useRef, type ComponentProps, type MouseEvent } from "react";
import { BottomSheet } from "../BottomSheet";
import { Icon } from "../Icon";
import { RoomChat } from "./RoomChat";

/**
 * While something is being typed on a phone, fits the element to the part of the screen the
 * keyboard leaves (`--seen-top` and `--seen-height`, with the class `typing`). The page itself
 * doesn't shrink for a keyboard, so anything at its foot would be underneath.
 */
function useAboveKeyboard(find: () => HTMLElement | null) {
  const finder = useRef(find);
  useEffect(() => {
    const seen = window.visualViewport;
    const element = finder.current();
    if (!seen || !element || !matchMedia("(pointer: coarse)").matches) return;
    const fit = () => {
      const typing = element.querySelector("textarea") === document.activeElement;
      element.classList.toggle("typing", typing);
      element.style.setProperty("--seen-top", `${seen.offsetTop}px`);
      element.style.setProperty("--seen-height", `${seen.height}px`);
    };
    // As focus goes from one thing to the next, nothing has it for a moment.
    const later = () => requestAnimationFrame(fit);
    seen.addEventListener("resize", fit);
    seen.addEventListener("scroll", fit);
    element.addEventListener("focusin", fit);
    element.addEventListener("focusout", later);
    return () => {
      seen.removeEventListener("resize", fit);
      seen.removeEventListener("scroll", fit);
      element.removeEventListener("focusin", fit);
      element.removeEventListener("focusout", later);
    };
  }, []);
}

/**
 * Pressing a button leaves the writing box as it is: the caret stays, and so does the keyboard,
 * which would move the button from under the finger as it went, losing the tap.
 */
const keepTyping = (event: MouseEvent) => {
  if ((event.target as Element).closest("button")) event.preventDefault();
};

/** The room chat, open: a sheet from the bottom on phones, a panel in the corner on wider screens. */
export function ChatPanel({
  floating,
  side,
  ...props
}: ComponentProps<typeof RoomChat> & {
  floating: boolean;
  /** Which corner the panel sits in. */
  side: "left" | "right";
}) {
  return floating ? <FloatingChat side={side} {...props} /> : <ChatSheet {...props} />;
}

const here = (room: ComponentProps<typeof RoomChat>["room"]) => {
  const count = room.players.filter((p) => p.connected).length;
  return count === 1 ? "Just you here" : `${count} people here`;
};

function ChatSheet(props: ComponentProps<typeof RoomChat>) {
  const inside = useRef<HTMLDivElement>(null);
  useAboveKeyboard(() => inside.current?.closest("dialog") ?? null);
  return (
    <BottomSheet
      labelledBy="chat-title"
      className="chat-sheet"
      onClose={props.chat.hide}
      header={(close) => (
        <div className="chat-head" onMouseDown={keepTyping}>
          <h2 id="chat-title">Room Chat</h2>
          <span>{here(props.room)}</span>
          <button type="button" aria-label="Close chat" onClick={close}>
            <Icon name="close" size={22} />
          </button>
        </div>
      )}
    >
      {/* Keys typed here aren't the game's. */}
      <div
        ref={inside}
        className="chat-inside"
        onMouseDown={keepTyping}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <RoomChat {...props} />
      </div>
    </BottomSheet>
  );
}

function FloatingChat({
  side,
  ...props
}: ComponentProps<typeof RoomChat> & { side: "left" | "right" }) {
  const panel = useRef<HTMLElement>(null);
  useAboveKeyboard(() => panel.current);
  return (
    <section
      ref={panel}
      className={`chat-floating ${side}`}
      aria-labelledby="chat-title"
      onMouseDown={keepTyping}
      onKeyDown={(event) => {
        // Keys typed here aren't the game's.
        event.stopPropagation();
        if (event.key === "Escape") props.chat.hide();
      }}
    >
      <div className="chat-head">
        <h2 id="chat-title">Room Chat</h2>
        <span>{here(props.room)}</span>
        <button type="button" aria-label="Close chat" onClick={props.chat.hide}>
          <Icon name="close" size={22} />
        </button>
      </div>
      <RoomChat {...props} />
    </section>
  );
}
