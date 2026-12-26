import { creatureLayers, creatureOption, creatureSwatch, creatureTable } from "./creature";
import type { Creature } from "./creature";
import type { Layer } from "./layers";
import { NONE } from "./parts";
import { loadPart, tint } from "./render";
import { SAMPLES } from "./samples";

// The Whizard emojis: one set of emotions, each shown on the face of whoever sends it. The head
// comes from the player's own creature (its shape, colour, ears, markings and hat) and the
// emotion is a whole face made for that head shape (scripts/avatar-art/moods.js). There's no body
// or background, so the face stays big enough to read in a line of chat.

export const MOODS = [
  { id: "laugh", name: "Laughing" },
  { id: "cry", name: "Crying" },
  { id: "shock", name: "Shocked" },
  { id: "angry", name: "Angry" },
  { id: "party", name: "Celebrating", over: "confetti", room: 1.2 },
  { id: "sideeye", name: "Side-eye" },
  { id: "finished", name: "You’re finished", behind: "fire" },
  { id: "love", name: "Love it" },
  { id: "think", name: "Thinking" },
  { id: "sleep", name: "Sleeping", over: "zzz", room: 1.2 },
  { id: "cool", name: "Too easy" },
  { id: "dead", name: "I’m dead" },
] as const satisfies readonly {
  id: string;
  name: string;
  /** What's round the head, in front of it or behind, and how much bigger that makes the picture. */
  over?: string;
  behind?: string;
  room?: number;
}[];
export type Mood = (typeof MOODS)[number];

/** Whose face the emojis have until someone builds their own: the Whizard mascot. */
export const MASCOT: Creature = SAMPLES.a01;

function emojiLayers(creature: Creature, mood: Mood) {
  const shape = creatureOption("shape", creature.shape).id;
  const skin = creatureSwatch("skin", creature.colour).colour;
  // The emotion has its own eyes, eyebrows and mouth, and glasses would hide it.
  const own = creatureLayers({ ...creature, glasses: NONE, outfit: NONE }).filter(
    (l) => !/\/(eyes|brows|mouth)\//.test(l.src),
  );
  const at = `/art/creature-parts/${shape}/mood/${mood.id}`;
  const face: Layer[] = [
    { src: `${at}/front.webp`, tint: skin, table: creatureTable },
    { src: `${at}/details.webp` },
  ];
  const head = own
    .filter((l) => !l.src.includes("/hat/"))
    .map((l) => ({ ...l, src: l.src.replace("/kind/", "/head/") }));
  const isHat = (l: Layer) => l.src.includes("/hat/");
  return { head, face, hat: own.filter(isHat) };
}

const canvasOf = (px: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  return [canvas, canvas.getContext("2d", { willReadFrequently: true })!] as const;
};

/** Draws an emotion on a creature's head, `px` pixels square, with nothing behind it. */
export async function drawEmoji(
  creature: Creature,
  mood: Mood,
  px: number,
): Promise<HTMLCanvasElement> {
  const { head, face, hat } = emojiLayers(creature, mood);
  // Markings go on the head only: some go on down the body.
  // The art is 768 pixels across; the head fills most of it.
  const work = Math.min(768, Math.ceil(px * 1.7));
  const [canvas, ctx] = canvasOf(work);
  const [scratch, sctx] = canvasOf(work);
  const add = async (layers: Layer[]) => {
    const images = await Promise.all(layers.map((l) => loadPart(l.src)));
    layers.forEach((layer, i) => {
      const img = images[i];
      if (!img) return;
      sctx.clearRect(0, 0, work, work);
      sctx.drawImage(img, 0, 0, work, work);
      if (layer.tint) tint(sctx, work, layer.tint, layer.table);
      ctx.drawImage(scratch, 0, 0);
    });
  };
  await add(head.slice(0, 2));
  ctx.globalCompositeOperation = "source-atop";
  await add(head.slice(2));
  ctx.globalCompositeOperation = "source-over";
  await add(face);
  await add(hat);
  if ("behind" in mood) {
    ctx.globalCompositeOperation = "destination-over";
    await add([{ src: `/art/creature-parts/prop/${mood.behind}/details.webp` }]);
  }

  // As close in as everything on the head allows.
  const { data } = ctx.getImageData(0, 0, work, work);
  let [left, right, top, bottom] = [work, 0, work, 0];
  for (let y = 0; y < work; y++)
    for (let x = 0; x < work; x++)
      if (data[(y * work + x) * 4 + 3]! > 40) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  const room = "room" in mood ? mood.room : 1;
  const size = Math.max(right - left, bottom - top) * 1.02 * room;
  const [out, octx] = canvasOf(px);
  octx.imageSmoothingQuality = "high";
  const scale = px / size;
  const x = (px - (right - left) * scale) / 2 - left * scale;
  const y = (px - (bottom - top) * scale) / 2 - top * scale;
  octx.drawImage(canvas, x, y, work * scale, work * scale);
  if ("over" in mood) {
    const img = await loadPart(`/art/creature-parts/prop/${mood.over}/details.webp`);
    if (img) octx.drawImage(img, 0, 0, px, px);
  }
  return out;
}
