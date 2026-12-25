import { useEffect, useState } from "react";
import { BottomSheet } from "../../ui/BottomSheet";
import { Icon } from "../../ui/Icon";
import { refreshCategories, useCategories } from "./categories";

/** The pop-up where the host ticks the categories to play; nothing changes until it's confirmed. */
export function CategoryPicker({
  picked,
  onPick,
  onClose,
}: {
  picked: readonly string[];
  onPick: (ids: string[]) => void;
  onClose: () => void;
}) {
  const categories = useCategories();
  const [chosen, setChosen] = useState<readonly string[]>(picked);
  useEffect(refreshCategories, []);
  // One deleted since it was picked isn't on the list, so it can't be left ticked unseen.
  const kept = categories.filter((c) => chosen.includes(c.id)).map((c) => c.id);
  const toggle = (id: string) =>
    setChosen(kept.includes(id) ? kept.filter((other) => other !== id) : [...kept, id]);
  return (
    <BottomSheet
      labelledBy="eyes-categories-title"
      className="eyes-categories-sheet"
      onClose={onClose}
      header={(close) => (
        <div className="eyes-categories-head">
          <h2 id="eyes-categories-title">Pick Categories</h2>
          <button type="button" className="btn icon-btn" aria-label="Close" onClick={close}>
            <Icon name="close" size={20} />
          </button>
        </div>
      )}
    >
      {(close) => (
        <>
          <ul className="eyes-categories">
            {categories.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={kept.includes(c.id)}
                  disabled={c.people === 0}
                  onClick={() => toggle(c.id)}
                >
                  <span className="eyes-category-tick" aria-hidden="true">
                    {kept.includes(c.id) && <Icon name="check" size={16} stroke={3} />}
                  </span>
                  <strong>{c.name}</strong>
                  {c.people !== null && (
                    <span className="eyes-category-count">
                      {c.people === 0
                        ? "No faces yet"
                        : `${c.people} ${c.people === 1 ? "face" : "faces"}`}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-primary eyes-categories-done"
            disabled={kept.length === 0}
            onClick={() => {
              onPick(kept);
              close();
            }}
          >
            {kept.length === 0
              ? "Pick at least one"
              : `Play ${kept.length === 1 ? "1 category" : `${kept.length} categories`}`}
          </button>
        </>
      )}
    </BottomSheet>
  );
}
