import { useEffect, useState } from "react";
import { fetchWhoseEyesCredits, type WhoseEyesPhotoCredit } from "../api";
import { TopLayout } from "../ui/Chrome";

/**
 * Who took the Whose Eyes? photos that are free to use as long as it's said. They're all here
 * rather than in the game, where nothing shows but the face and the name.
 */
export function PhotoCreditsPage() {
  const [credits, setCredits] = useState<WhoseEyesPhotoCredit[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchWhoseEyesCredits().then(setCredits, () => setFailed(true));
  }, []);

  return (
    <TopLayout active="photo-credits" className="account-page" column>
      <div className="screen">
        <header>
          <h1 className="page-title">Photo credits</h1>
          <p className="muted">
            Thank you to the photographers whose photos are in Whose Eyes?. Each photo is cropped.
          </p>
        </header>
        <article className="panel prose">
          {failed ? (
            <p role="alert">The credits didn’t load. Reload the page to try again.</p>
          ) : credits ? (
            <ul className="photo-credits">
              {credits.map((c) => (
                <li key={c.source}>
                  <a href={c.source} target="_blank" rel="noopener noreferrer">
                    {c.name}
                  </a>
                  , by {c.author},{" "}
                  {c.licenseUrl ? (
                    <a href={c.licenseUrl} target="_blank" rel="noopener noreferrer license">
                      {c.license}
                    </a>
                  ) : (
                    c.license
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Loading…</p>
          )}
        </article>
      </div>
    </TopLayout>
  );
}
