import { z } from "zod";
import { customRoundsSchema } from "../customRounds";
import { IMPOSTOR_PACKS, type ImpostorPack } from "../impostor/settings";

/** Full rotations where every player draws once (capped at 18 total turns in big rooms). */
export const DRAW_ROUNDS = [1, 2, 3] as const;

/** Seconds each drawer gets to draw their word. */
export const DRAW_SECONDS = [45, 60, 80] as const;

export const DRAW_CANVAS_W = 600;
export const DRAW_CANVAS_H = 400;

/** 10-colour palette (index 1 is white, doubling as an eraser on the white canvas). */
export const DRAW_COLORS = [
  "#141024",
  "#ffffff",
  "#ef4444",
  "#f97316",
  "#facc15",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
  "#92400e",
] as const;

export const DRAW_SIZES = [4, 10, 22] as const;

const PACK_IDS = IMPOSTOR_PACKS.map((p) => p.id) as [ImpostorPack, ...ImpostorPack[]];

export const drawAndGuessSettingsSchema = z.object({
  rounds: customRoundsSchema,
  drawSeconds: z.literal(DRAW_SECONDS),
  wordPack: z.enum(PACK_IDS),
});

export type DrawAndGuessSettings = z.infer<typeof drawAndGuessSettingsSchema>;

export const DEFAULT_DRAW_AND_GUESS_SETTINGS: DrawAndGuessSettings = {
  rounds: 1,
  drawSeconds: 60,
  wordPack: "mixed",
};

/** One stroke on the 600x400 virtual canvas: flat [x0, y0, x1, y1, ...] integer coords. */
export interface DrawStroke {
  color: number;
  size: number;
  points: number[];
}
