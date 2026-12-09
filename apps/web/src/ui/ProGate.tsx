import { useEffect, useRef, type ReactNode } from "react";
import { linkTo } from "../router";
import { Icon } from "./Icon";

/**
 * The prompt a free player sees on pressing something that's for Pro: what it is, that it comes
 * with a subscription, and the way to the plans.
 */
export function ProDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="s-dialog pro-dialog"
      aria-labelledby="pro-gate-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <span className="pro-dialog-crown" aria-hidden="true">
        <Icon name="crown" size={26} fill />
      </span>
      <h2 id="pro-gate-title">{title}</h2>
      <p>{children}</p>
      <div className="s-actions">
        <a className="s-btn gold big" {...linkTo("/pricing")}>
          Subscribe to Pro
        </a>
        <button type="button" className="s-btn" onClick={onClose}>
          Not now
        </button>
      </div>
    </dialog>
  );
}
