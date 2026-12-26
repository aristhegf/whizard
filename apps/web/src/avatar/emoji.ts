import { useEffect, useState } from "react";
import { AVATAR_IDS, isCreatureAvatar, type AvatarId, type Mood } from "@whizard/protocol";
import {
  creatureLayers,
  creatureOption,
  creatureSwatch,
  creatureTable,
  decodeCreature,
  type Creature,
} from "./creature";
import type { Layer } from "./layers";
import { NONE } from "./parts";
import { loadPart, tint } from "./render";
import { SAMPLES } from "./samples";

// The Whizard emojis: one set of emotions, each shown on the face of whoever sends it. The head
// comes from the player's own creature (its shape, colour, ears, markings and hat) and the
// emotion is a whole face made for that head shape (scripts/avatar-art/moods.js). There's no body
// or background, so the face stays big enough to read in a line of chat.

const PROPS = "/art/creature-parts/prop";
/** What's round the head, in front of it or behind, and how much bigger that makes the picture. */
const EXTRAS: Partial<Record<Mood, { over?: string; behind?: string; room?: number }>> = {
  party: { over: "confetti", room: 1.2 },
  finished: { behind: "fire" },
  sleep: { over: "zzz", room: 1.2 },
};

/**
 * Whose face someone's emojis have: their own avatar's, whether they made it or picked a
 * ready-made one. Without one, or with a human from before the creatures, it's the mascot's.
 */
export function emojiFace(avatar: string | null | undefined): string {
  if (isCreatureAvatar(avatar)) return avatar;
  return (AVATAR_IDS as readonly string[]).includes(avatar ?? "") ? avatar! : MASCOT;
}
const MASCOT: AvatarId = "a01";

const creatureOf = (face: string): Creature =>
  isCreatureAvatar(face) ? decodeCreature(face) : SAMPLES[face as AvatarId];

/** The pictures are square, this many pixels across: sharp for one alone in a message. */
const PIXELS = 192;
/** What the parts are drawn at. The head fills a little over half of the art's window. */
const WORK = 340;

const canvasOf = (px: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  return [canvas, canvas.getContext("2d", { willReadFrequently: true })!] as const;
};

/** Draws parts over what's on the canvas, and says whether all of them loaded. */
async function add(ctx: CanvasRenderingContext2D, layers: Layer[], how?: GlobalCompositeOperation) {
  const images = await Promise.all(layers.map((l) => loadPart(l.src)));
  layers.forEach((layer, i) => {
    const img = images[i];
    if (!img) return;
    const [scratch, sctx] = canvasOf(WORK);
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(img, 0, 0, WORK, WORK);
    if (layer.tint) tint(sctx, WORK, layer.tint, layer.table);
    ctx.globalCompositeOperation = how ?? "source-over";
    ctx.drawImage(scratch, 0, 0);
  });
  ctx.globalCompositeOperation = "source-over";
  return images.every((img) => img !== null);
}

/** What all of a creature's emojis share: the head under the face, and the hat over it. */
async function drawHead(creature: Creature) {
  // The emotion has its own eyes, eyebrows and mouth, and glasses would hide it.
  const own = creatureLayers({ ...creature, glasses: NONE, outfit: NONE })
    .filter((l) => !/\/(eyes|brows|mouth)\//.test(l.src))
    .map((l) => ({ ...l, src: l.src.replace("/kind/", "/head/") }));
  const isHat = (l: Layer) => l.src.includes("/hat/");
  const isHead = (l: Layer) => l.src.includes("/head/");
  const [head, ctx] = canvasOf(WORK);
  const [hat, hatCtx] = canvasOf(WORK);
  const loaded = [
    await add(ctx, own.filter(isHead)),
    // Markings go on the head only: some go on down the body.
    await add(
      ctx,
      own.filter((l) => !isHead(l) && !isHat(l)),
      "source-atop",
    ),
    await add(hatCtx, own.filter(isHat)),
  ];
  return { head, hat, whole: loaded.every(Boolean) };
}

const heads = new Map<string, ReturnType<typeof drawHead>>();

async function draw(face: string, mood: Mood): Promise<{ url: string; whole: boolean }> {
  const creature = creatureOf(face);
  let shared = heads.get(face);
  if (!shared) heads.set(face, (shared = drawHead(creature)));
  const { head, hat, whole } = await shared;
  if (!whole) heads.delete(face);

  const { over, behind, room = 1 } = EXTRAS[mood] ?? {};
  const at = `/art/creature-parts/${creatureOption("shape", creature.shape).id}/mood/${mood}`;
  const skin = creatureSwatch("skin", creature.colour).colour;
  const [canvas, ctx] = canvasOf(WORK);
  ctx.drawImage(head, 0, 0);
  const loaded = [
    whole,
    await add(ctx, [
      { src: `${at}/front.webp`, tint: skin, table: creatureTable },
      { src: `${at}/details.webp` },
    ]),
  ];
  ctx.drawImage(hat, 0, 0);
  if (behind)
    loaded.push(await add(ctx, [{ src: `${PROPS}/${behind}/details.webp` }], "destination-over"));

  // As close in as everything on the head allows.
  const { data } = ctx.getImageData(0, 0, WORK, WORK);
  let [left, right, top, bottom] = [WORK, 0, WORK, 0];
  for (let y = 0; y < WORK; y++)
    for (let x = 0; x < WORK; x++)
      if (data[(y * WORK + x) * 4 + 3]! > 40) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  const scale = PIXELS / (Math.max(right - left, bottom - top, 1) * 1.02 * room);
  const [out, octx] = canvasOf(PIXELS);
  octx.imageSmoothingQuality = "high";
  octx.drawImage(
    canvas,
    (PIXELS - (left + right) * scale) / 2,
    (PIXELS - (top + bottom) * scale) / 2,
    WORK * scale,
    WORK * scale,
  );
  if (over) {
    const img = await loadPart(`${PROPS}/${over}/details.webp`);
    if (img) octx.drawImage(img, 0, 0, PIXELS, PIXELS);
    loaded.push(img !== null);
  }
  return { url: out.toDataURL("image/png"), whole: loaded.every(Boolean) };
}

const MAX_KEPT = 300;
const pictures = new Map<string, Promise<string>>();

function emojiPicture(face: string, mood: Mood): Promise<string> {
  const key = `${face}|${mood}`;
  let picture = pictures.get(key);
  if (!picture) {
    picture = draw(face, mood).then(({ url, whole }) => {
      // One with a part missing isn't kept, so the next one tries for all of it.
      if (!whole && pictures.get(key) === picture) pictures.delete(key);
      return url;
    });
    pictures.set(key, picture);
    if (pictures.size > MAX_KEPT) pictures.delete(pictures.keys().next().value!);
    if (heads.size > MAX_KEPT / 10) heads.delete(heads.keys().next().value!);
  }
  return picture;
}

/** The picture of an emotion on this avatar's face, as an image URL, or null while it's drawn. */
export function useEmojiPicture(avatar: string | null | undefined, mood: Mood): string | null {
  const face = emojiFace(avatar);
  const [picture, setPicture] = useState<{ face: string; mood: Mood; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    void emojiPicture(face, mood).then((url) => live && setPicture({ face, mood, url }));
    return () => {
      live = false;
    };
  }, [face, mood]);
  return picture?.face === face && picture.mood === mood ? picture.url : null;
}
