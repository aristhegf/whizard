import { describe, expect, it } from "vitest";
import { gameModule, isGameId } from "@whizard/game-core";
import { CATALOG, fewestPlayers } from "./catalog";

describe("the player counts on the covers", () => {
  it.each(CATALOG.map((game) => [game.id, game] as const))("matches %s's rules", (id, game) => {
    if (!isGameId(id)) throw new Error(`${id} has no rules`);
    const { minPlayers, maxPlayers } = gameModule(id);
    expect(game.players).toBe(`${minPlayers}-${maxPlayers} players`);
    expect(fewestPlayers(game)).toBe(minPlayers);
  });
});
