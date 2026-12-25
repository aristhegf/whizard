import { isCreatureAvatar, isCustomAvatar } from "@whizard/protocol";
import { useEffect } from "react";
import { useAccount } from "../account";
import { CREATOR_OPEN } from "../avatar/parts";
import { SAMPLE_ORDER } from "../avatar/samples";
import { navigate } from "../router";
import { loadMyAvatar, saveMyAvatar } from "../storage";
import { Avatar, avatarUrl, isAvatar } from "./Avatar";
import { Icon } from "./Icon";

/**
 * Opens the avatar creator, coming back here after Save or Cancel. `from` is the avatar picked
 * here: a ready-made one is where someone making their first starts from.
 */
export function openAvatarCreator(from?: string | null): void {
  const start = isAvatar(from) ? `&from=${from}` : "";
  navigate(`/avatar?back=${encodeURIComponent(location.pathname)}${start}`);
}

/**
 * The ready-made avatars, plus the player's own from the avatar creator (if they've made one) and a
 * tile to make or edit it.
 */
export function AvatarPicker({
  value,
  onPick,
  onMake = () => openAvatarCreator(value),
  labelledBy,
  size,
  disabled = false,
}: {
  value: string | null;
  onPick: (avatar: string) => void;
  onMake?: () => void;
  labelledBy: string;
  size: number;
  disabled?: boolean;
}) {
  // Remember an account's own avatar here too, so it's still offered after picking another.
  useEffect(() => {
    if (isCustomAvatar(value)) saveMyAvatar(value);
  }, [value]);
  const account = useAccount();
  const canMake = CREATOR_OPEN || (account.status === "ready" && account.user?.admin === true);
  const saved = loadMyAvatar();
  const mine = isCustomAvatar(value) ? value : isCustomAvatar(saved) ? saved : null;
  // A human avatar from before the creatures can be kept, but not changed.
  const makeLabel = isCreatureAvatar(mine) ? "Edit your avatar" : "Make your own avatar";
  return (
    <div className="avatar-picker" role="radiogroup" aria-labelledby={labelledBy}>
      {canMake && (
        <button
          type="button"
          className="avatar-make"
          aria-label={makeLabel}
          title={makeLabel}
          disabled={disabled}
          onClick={onMake}
        >
          <Icon name={isCreatureAvatar(mine) ? "pencil" : "plus"} size={Math.round(size * 0.45)} />
        </button>
      )}
      {mine && (
        <button
          type="button"
          role="radio"
          aria-checked={value === mine}
          aria-label="Your avatar"
          disabled={disabled}
          onClick={() => onPick(mine)}
        >
          <Avatar id={mine} name="" size={size} />
        </button>
      )}
      {SAMPLE_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          aria-label={`Avatar ${Number(id.slice(1))}`}
          disabled={disabled}
          onClick={() => onPick(id)}
        >
          <img src={avatarUrl(id)} alt="" width={size} height={size} />
        </button>
      ))}
    </div>
  );
}
