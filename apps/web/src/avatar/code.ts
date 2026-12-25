import {
  AVATAR_FIELDS,
  isCustomAvatar,
  type AvatarField,
  type HumanAvatar,
} from "@whizard/protocol";
import { FIELD_SOURCES, NONE, PALETTES, PARTS } from "./parts";

// The codes of human avatars, from before the creatures (creature.ts). They're still drawn for
// people who made one, but the creator doesn't make them any more.

/** A made-up avatar: one option or colour id for each of its parts. */
export type AvatarParts = Record<AvatarField, string>;

export const DEFAULT_PARTS: AvatarParts = {
  face: "classic",
  skin: "4",
  hair: NONE,
  hairColour: "0",
  eyes: "e2",
  brows: "b5",
  mouth: "m30",
  facialHair: NONE,
  glasses: NONE,
  earrings: NONE,
  headwear: NONE,
  headwearColour: "5",
  top: "tee",
  topColour: "0",
  jacket: NONE,
  jacketColour: "8",
  headAccessory: NONE,
  faceAccessory: NONE,
  neckAccessory: NONE,
  background: "4",
  pose: "front",
  expression: "happy",
  eyeColour: "0",
  lashes: "l1",
  eyeGap: "0",
};

function choicesOf(field: AvatarField): readonly { id: string }[] {
  const source = FIELD_SOURCES[field];
  if ("category" in source) return PARTS[source.category];
  if ("palette" in source) return PALETTES[source.palette];
  return source.choices;
}

function known(field: AvatarField, id: string): boolean {
  return choicesOf(field).some((item) => item.id === id);
}

export function encodeAvatar(parts: AvatarParts): HumanAvatar {
  return `w1.${AVATAR_FIELDS.map((field) => parts[field]).join(".")}`;
}

/** The parts of an avatar code. Anything this version of the site doesn't know is the default. */
export function decodeAvatar(code: string): AvatarParts {
  const parts = { ...DEFAULT_PARTS };
  if (!isCustomAvatar(code)) return parts;
  const ids = code.split(".").slice(1);
  AVATAR_FIELDS.forEach((field, i) => {
    const id = ids[i];
    if (id !== undefined && known(field, id)) parts[field] = id;
  });
  return parts;
}
