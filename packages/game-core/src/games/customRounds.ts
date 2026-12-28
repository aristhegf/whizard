import { z } from "zod";

/** Pro hosts can set custom round counts between 1 and 500 on any round-based game. */
export const PRO_CUSTOM_ROUNDS_MIN = 1;
export const PRO_CUSTOM_ROUNDS_MAX = 500;

export const customRoundsSchema = z
  .number()
  .int()
  .min(PRO_CUSTOM_ROUNDS_MIN)
  .max(PRO_CUSTOM_ROUNDS_MAX);
