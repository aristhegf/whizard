import { afterEach, describe, expect, it, vi } from "vitest";
import { getFavouritesState, setFavouritesOwner, toggleFavourite } from "./favourites";

/** Lets the fetch mock and its handlers run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Serves `GET /api/favourites` with these games; saves answer as `ok`. */
function serves(games: string[], ok = true): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init?: { method?: string }) =>
    !init?.method || init.method === "GET"
      ? { ok: true, json: async () => ({ games }) }
      : { ok, status: ok ? 200 : 500, json: async () => ({ games: [] }) },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  setFavouritesOwner(null);
  vi.unstubAllGlobals();
});

describe("favourite games store", () => {
  it("is empty for a guest, and a guest can't toggle", async () => {
    setFavouritesOwner(null);
    expect(getFavouritesState().ids).toEqual([]);
    await expect(toggleFavourite("logic")).rejects.toMatchObject({ status: 401 });
  });

  it("loads the signed-in player's favourites", async () => {
    serves(["quiz:bible", "logic"]);
    setFavouritesOwner("ada");
    expect(getFavouritesState().loading).toBe(true);
    await flush();
    expect(getFavouritesState()).toEqual({ ids: ["quiz:bible", "logic"], loading: false });
  });

  it("toggles at once and tells the server", async () => {
    const fetchMock = serves(["logic"]);
    setFavouritesOwner("ada");
    await flush();
    const adding = toggleFavourite("quiz:bible");
    expect(getFavouritesState().ids).toEqual(["quiz:bible", "logic"]);
    await adding;
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/favourites/quiz%3Abible",
      expect.objectContaining({ method: "PUT" }),
    );
    await toggleFavourite("logic");
    expect(getFavouritesState().ids).toEqual(["quiz:bible"]);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/favourites/logic",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("puts a game back where it was when the server says no", async () => {
    serves(["jigsaw", "logic", "memory"], false);
    setFavouritesOwner("ada");
    await flush();
    await expect(toggleFavourite("logic")).rejects.toBeTruthy();
    expect(getFavouritesState().ids).toEqual(["jigsaw", "logic", "memory"]);
    await expect(toggleFavourite("reaction")).rejects.toBeTruthy();
    expect(getFavouritesState().ids).toEqual(["jigsaw", "logic", "memory"]);
  });

  it("drops the list when the player signs out", async () => {
    serves(["logic"]);
    setFavouritesOwner("ada");
    await flush();
    setFavouritesOwner(null);
    expect(getFavouritesState().ids).toEqual([]);
  });
});
