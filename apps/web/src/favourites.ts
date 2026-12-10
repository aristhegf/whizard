import type { FavouritesList } from "@whizard/protocol";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { api, ApiError, useAccount } from "./account";

/**
 * The signed-in player's favourite games, shared by every screen: catalogue game ids (`logic`)
 * and quiz topics as `quiz:<topicId>`, newest first. One store for the whole app, fetched once per
 * account; a guest's list is always empty.
 */
export interface FavouritesView {
  ids: string[];
  loading: boolean;
  isFavourite(id: string): boolean;
  toggle(id: string): Promise<void>;
}

interface FavouritesState {
  ids: string[];
  loading: boolean;
}

const EMPTY: FavouritesState = { ids: [], loading: false };

/** Whose favourites are held: a user id, or null for a guest (or before the account loads). */
let owner: string | null = null;
/** Bumped whenever the owner changes, so a fetch or toggle for the last one can't land here. */
let generation = 0;
let state: FavouritesState = EMPTY;
const listeners = new Set<() => void>();

function publish(next: FavouritesState): void {
  state = next;
  for (const listener of [...listeners]) listener();
}

/** Points the store at an account (or none) and loads that account's favourites. */
export function setFavouritesOwner(userId: string | null): void {
  if (userId === owner) return;
  owner = userId;
  const mine = ++generation;
  if (!userId) {
    publish(EMPTY);
    return;
  }
  publish({ ids: [], loading: true });
  api<FavouritesList>("/api/favourites").then(
    ({ games }) => {
      if (mine === generation) publish({ ids: games, loading: false });
    },
    () => {
      // Offline or the API is down: no favourites shown, nothing lost on the server.
      if (mine === generation) publish({ ids: [], loading: false });
    },
  );
}

export const getFavouritesState = (): FavouritesState => state;

export function subscribeFavourites(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Adds or removes a favourite at once, then tells the server; if the server says no, just that
 * game goes back to how it was. Rejects (with an ApiError) for a guest or a failed save.
 */
export async function toggleFavourite(id: string): Promise<void> {
  if (!owner) throw new ApiError(401, "signed_out", "Sign in to save favourites.");
  const mine = generation;
  const adding = !state.ids.includes(id);
  const before = state.ids;
  publish({ ...state, ids: adding ? [id, ...before] : before.filter((other) => other !== id) });
  try {
    await api<FavouritesList>(`/api/favourites/${encodeURIComponent(id)}`, {
      method: adding ? "PUT" : "DELETE",
    });
  } catch (error) {
    if (mine === generation) {
      const others = state.ids.filter((other) => other !== id);
      // Put it back where it was among the others, if it was there.
      const at = before.indexOf(id);
      const ids = adding ? others : [...others.slice(0, at), id, ...others.slice(at)];
      publish({ ...state, ids });
    }
    throw error;
  }
}

/** The player's favourite games, and the way to mark or unmark one. Empty for a guest. */
export function useFavourites(): FavouritesView {
  const account = useAccount();
  const userId = account.status === "ready" ? (account.user?.id ?? null) : null;
  useEffect(() => {
    setFavouritesOwner(userId);
  }, [userId]);
  const current = useSyncExternalStore(subscribeFavourites, getFavouritesState, getFavouritesState);
  // Until the store follows this account, show nothing rather than another account's list.
  const shown = userId === owner ? current : EMPTY;
  const isFavourite = useCallback((id: string) => shown.ids.includes(id), [shown]);
  return {
    ids: shown.ids,
    loading: account.status === "loading" || shown.loading,
    isFavourite,
    toggle: toggleFavourite,
  };
}
