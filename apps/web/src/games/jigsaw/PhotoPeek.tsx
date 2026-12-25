import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../../ui/Icon";

/**
 * The small picture to copy, beside the pieces. Pressing it opens the whole picture as big as the
 * screen allows; pressing anywhere, the close button or Escape puts it away. The game carries on
 * behind it.
 */
export function PhotoPeek({
  src,
  aspect,
  className = "",
}: {
  src: string;
  /** The puzzle's width over its height, so the big picture is just what the pieces make. */
  aspect: number;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`photo-peek ${className}`}
        aria-label="See the full picture"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <img src={src} alt="" draggable={false} />
        <span className="photo-peek-hint" aria-hidden="true">
          <Icon name="expand" size={13} stroke={2.6} />
        </span>
      </button>
      {open && <FullPhoto src={src} aspect={aspect} onClose={() => setOpen(false)} />}
    </>
  );
}

function FullPhoto({ src, aspect, onClose }: { src: string; aspect: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  // Closing the dialog itself, rather than just removing it, puts the focus back on the button.
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      className="full-photo"
      aria-label="The full picture"
      style={{ "--aspect": aspect } as CSSProperties}
      onClose={onClose}
      onClick={close}
    >
      <img src={src} alt="The finished jigsaw" draggable={false} />
      <button type="button" className="full-photo-close" aria-label="Close">
        <Icon name="close" size={22} stroke={2.4} />
      </button>
    </dialog>
  );
}
