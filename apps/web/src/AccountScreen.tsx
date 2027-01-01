import { NICKNAME_INPUT_MAX_LENGTH, normalizeNickname } from "@whizard/game-core";
import {
  USERNAME_MAX_LENGTH,
  type AccountUser,
  type MatchRecord,
  type PlayerStats,
} from "@whizard/protocol";
import { useState, type FormEvent } from "react";
import {
  continueWithGoogle,
  createFromGoogle,
  fetchMatches,
  fetchNewGoogle,
  fetchStats,
  googleNudgeDue,
  linkNewGoogle,
  passkeysSupported,
  quickSignUp,
  setGoogleNudge,
  signIn,
  signUp,
  useAccount,
} from "./account";
import {
  DISPLAY_NAME_ABOUT,
  DisplayNameHint,
  USERNAME_ABOUT,
  UsernameHint,
  displayNameProblem,
  useUsernameCheck,
  useGoogleEnabled,
} from "./accountFields";
import {
  bestOf,
  dayLabel,
  formatMs,
  formatPoints,
  gameInfo,
  matchTitle,
  ordinal,
  solveTime,
  clock,
  withWhom,
} from "./matchInfo";
import { moveOver, oldPasskeyLink, onOldPasskeyPage } from "./moving";
import { signOutHere } from "./pings";
import { linkTo, navigate, playerPath } from "./router";
import { fetchFriends, inviteLink, shareLink } from "./social";
import { loadNickname } from "./storage";
import { Avatar } from "./ui/Avatar";
import { GoogleButton } from "./ui/GoogleButton";
import { TopLayout } from "./ui/Chrome";
import { useAction, useLoaded } from "./ui/common";
import { LastSignIn } from "./ui/LastSignIn";
import { useShakeOnError } from "./ui/errorShake";
import { Icon } from "./ui/Icon";
import { Loading } from "./ui/Loading";
import { useToast, useToastAction } from "./ui/toast";

export function AccountScreen() {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  return (
    <TopLayout
      active="profile"
      className={user ? "account-page profile-page" : "account-page"}
      column
    >
      {onOldPasskeyPage() ? (
        <OldPasskey />
      ) : account.status === "loading" ? (
        <Loading />
      ) : user ? (
        <Profile user={user} />
      ) : new URLSearchParams(location.search).has("google_new") ? (
        <NewGoogle />
      ) : (
        <SignedOut />
      )}
    </TopLayout>
  );
}

// Signed out ------------------------------------------------------------------------------------

/** Where to go after signing in, from `?next=`. Only paths on this site. */
function nextPath(): string | null {
  const next = new URLSearchParams(location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

function afterSignIn() {
  const next = nextPath();
  if (next) navigate(next);
  else history.replaceState(null, "", "/account");
}

/** Google, for an account it's linked to. Without passkeys, it's also the way to join. */
function GoogleSignIn({ canJoin }: { canJoin: boolean }) {
  return (
    <>
      <GoogleButton onClick={() => continueWithGoogle("signin", nextPath() ?? undefined)}>
        Sign in with Google
      </GoogleButton>
      <p className="muted small">
        {canJoin
          ? "New here? Use this too. We’ll ask before making an account."
          : "Use Google if it’s linked to your account."}
      </p>
    </>
  );
}

/**
 * Back from Google with an account nobody here uses yet. It's either someone new, or someone who
 * usually signs in another way, so this asks before making an account.
 */
function NewGoogle() {
  const { data, error } = useLoaded(fetchNewGoogle);
  const toast = useToast();
  const working = useToastAction();
  // Saving a passkey didn't work here, so Google alone will do.
  const [withoutPasskey, setWithoutPasskey] = useState(!passkeysSupported());
  const next = nextPath() ?? undefined;
  const email = data?.google?.email ?? "This Google account";

  if (error || (data && !data.google)) return <SignedOut />;
  if (!data) return <Loading />;
  return (
    <div className="screen new-google">
      <header className="stack">
        <h1 className="page-title">Have you used Whizard before?</h1>
        <p>
          <strong>{email}</strong> isn’t connected to a Whizard account yet.
        </p>
      </header>
      <LastSignIn />
      <section className="stack" aria-labelledby="had-account">
        <h2 id="had-account" className="form-title">
          Yes, I have an account
        </h2>
        {passkeysSupported() && (
          <>
            <button
              className="btn btn-gold btn-block"
              disabled={working.busy}
              onClick={() =>
                void working.run(async () => {
                  await signIn();
                  afterSignIn();
                  const { linked } = await linkNewGoogle();
                  toast.show({
                    title: linked
                      ? "You’re in. Next time, this Google account works too."
                      : "You’re in. Your account already has a different Google account.",
                    status: "success",
                  });
                })
              }
            >
              Sign in with my passkey
            </button>
            <p className="muted small">We’ll connect this Google account to it, so both work.</p>
          </>
        )}
        <GoogleButton disabled={working.busy} onClick={() => continueWithGoogle("signin", next)}>
          Another Google account
        </GoogleButton>
      </section>
      <section className="stack" aria-labelledby="no-account">
        <h2 id="no-account" className="form-title">
          No, I’m new
        </h2>
        <button
          className="btn btn-block"
          disabled={working.busy}
          onClick={() =>
            void working.run(async () => {
              if (withoutPasskey) await createFromGoogle();
              else {
                // A passkey and this Google account both, so either gets them back in.
                try {
                  await quickSignUp(data.google!.name);
                } catch (error) {
                  setWithoutPasskey(true);
                  throw error;
                }
                await linkNewGoogle();
              }
              afterSignIn();
              toast.show({
                title: "Welcome to Whizard! Your account is ready.",
                status: "success",
              });
            })
          }
        >
          {withoutPasskey ? "Create my account with Google only" : "Create my account"}
        </button>
        <p className="muted small">
          {!withoutPasskey &&
            "You’ll save a passkey with your face, fingerprint or PIN. Then that or Google gets you back in. "}
          This confirms you’re 13 or older and agree to the{" "}
          <a {...linkTo("/privacy")} target="_blank" rel="noreferrer">
            privacy policy
          </a>
          .
        </p>
      </section>
    </div>
  );
}

/** At the old address: signs in with a passkey made there, then carries on at the new one. */
function OldPasskey() {
  const signingIn = useToastAction();
  return (
    <div className="screen">
      <header className="stack">
        <h1 className="page-title">Use your old passkey</h1>
        <p className="muted">
          Passkeys only work at the address they were made at, so this page is at Whizard’s old one.
          Once you’re in, you’ll go back to whizard.xyz, where you can add a new passkey for next
          time.
        </p>
      </header>
      <button
        className="btn btn-primary"
        disabled={signingIn.busy}
        onClick={() =>
          void signingIn.run(async () => {
            await signIn();
            await moveOver(nextPath() ?? "/account/settings#sign-in", true);
          })
        }
      >
        {signingIn.busy ? "Waiting for your passkey…" : "Sign in with a passkey"}
      </button>
    </div>
  );
}

function SignedOut() {
  const signingIn = useToastAction();
  const creating = useAction();
  const [username, setUsername] = useState("");
  const [name, setName] = useState(loadNickname);
  const [agreed, setAgreed] = useState(false);
  const check = useUsernameCheck(username);
  const { ref: usernameRef, isError: usernameInvalid } = useShakeOnError<HTMLInputElement>(
    check.problem,
  );
  const nameError = displayNameProblem(name);
  const { ref: nameRef, isError: nameInvalid } = useShakeOnError<HTMLInputElement>(nameError);
  const google = useGoogleEnabled();
  const oldLink = oldPasskeyLink(nextPath());

  if (!passkeysSupported()) {
    return (
      <div className="screen">
        <h1 className="page-title">Your account</h1>
        <p>
          {google
            ? "This browser can’t use passkeys, but you can sign in with your Google account."
            : "This browser can’t use passkeys, which Whizard uses instead of passwords. Sign up from a recent phone or computer."}
        </p>
        {google && (
          <div className="stack">
            <GoogleSignIn canJoin />
          </div>
        )}
      </div>
    );
  }

  const normalized = check.username;
  const canCreate = !!normalized && !check.blocked && !!normalizeNickname(name) && agreed;

  const handleCreate = (event: FormEvent) => {
    event.preventDefault();
    if (canCreate) {
      void creating.run(async () => {
        // The profile then suggests linking Google too, as a second way in. Set first: the
        // profile appears the moment the account does.
        if (google) setGoogleNudge(true);
        try {
          await signUp(normalized, name);
        } catch (error) {
          setGoogleNudge(false);
          throw error;
        }
        afterSignIn();
      });
    }
  };

  return (
    <div className="screen">
      <section className="tray signin-tray" aria-label="Sign in">
        <div className="tray-words">
          <h1>Sign in</h1>
          <p>It’s free. Play as many games as you like, keep your scores and add friends.</p>
        </div>
        <img className="tray-art" src="/art/mascot/wave.webp" alt="" width={120} height={120} />
        <div className="tray-wide">
          <LastSignIn />
          <button
            className="btn btn-gold"
            disabled={signingIn.busy}
            onClick={() =>
              void signingIn.run(async () => {
                await signIn();
                afterSignIn();
              })
            }
          >
            {signingIn.busy ? "Waiting for your passkey…" : "Sign in with a passkey"}
          </button>
          {oldLink && (
            <p className="muted small">
              Made your passkey before Whizard moved to whizard.xyz?{" "}
              <a href={oldLink}>Use your old passkey</a>
            </p>
          )}
          {google && <GoogleSignIn canJoin={false} />}
        </div>
      </section>

      <form className="stack" onSubmit={handleCreate}>
        <h2 className="form-title">New here?</h2>
        <label className="label" htmlFor="username">
          Username
        </label>
        <input
          ref={usernameRef}
          className={`t-input${usernameInvalid ? " is-error" : ""}`}
          id="username"
          name="username"
          aria-invalid={usernameInvalid}
          value={username}
          maxLength={USERNAME_MAX_LENGTH + 1}
          autoCapitalize="none"
          autoComplete="username webauthn"
          spellCheck={false}
          placeholder="e.g. tolu_a"
          aria-describedby="username-hint"
          onChange={(event) => setUsername(event.target.value)}
        />
        <UsernameHint id="username-hint" check={check} about={USERNAME_ABOUT} />

        <label className="label" htmlFor="display-name">
          Display name
        </label>
        <input
          ref={nameRef}
          className={`t-input${nameInvalid ? " is-error" : ""}`}
          id="display-name"
          name="display-name"
          aria-invalid={nameInvalid}
          value={name}
          maxLength={NICKNAME_INPUT_MAX_LENGTH}
          autoComplete="nickname"
          aria-describedby="display-name-hint"
          onChange={(event) => setName(event.target.value)}
        />
        <DisplayNameHint id="display-name-hint" error={nameError} about={DISPLAY_NAME_ABOUT} />

        <label className="check">
          <input
            type="checkbox"
            name="agreed"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          <span>
            I’m 13 or older and I agree to the{" "}
            <a {...linkTo("/privacy")} target="_blank" rel="noreferrer">
              privacy policy
            </a>
            .
          </span>
        </label>

        <button className="btn" type="submit" disabled={!canCreate || creating.busy}>
          {creating.busy ? "Waiting for your passkey…" : "Create account"}
        </button>
        {creating.error && (
          <p className="error small" role="alert">
            {creating.error}
          </p>
        )}
      </form>

      <p className="muted small">
        No password to remember. A passkey uses your phone or computer’s screen lock (your face,
        fingerprint or PIN), and syncs to your other devices.
      </p>
    </div>
  );
}

// Signed in: the profile -----------------------------------------------------------------------

const joined = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

/** How many games a phone lists before "All N games". */
const GAMES_ON_A_PHONE = 4;

/**
 * On a phone, one column: who you are, your numbers, your games, recent games and friends. On a
 * computer, who you are, your numbers and friends are a column on the left, level with the games
 * on the right from the first game to the last recent one.
 */
function Profile({ user }: { user: AccountUser }) {
  const stats = useLoaded(fetchStats);
  return (
    <>
      <GoogleNudge />
      <div className="profile">
        <aside className="profile-side">
          <section className="profile-card" aria-label="You">
            <div className="profile-tools">
              <SignOutButton />
              <a
                className="icon-btn"
                aria-label="Settings"
                title="Settings"
                {...linkTo("/settings")}
              >
                <Icon name="settings" size={22} />
              </a>
            </div>
            <span className="profile-avatar">
              <Avatar id={user.avatar} name={user.username} size={120} />
            </span>
            <h1 className="profile-name">{user.displayName}</h1>
            <p className="profile-handle">
              @{user.username} · Joined {joined.format(user.createdAt)}
            </p>
            <div className="profile-actions">
              <a className="soft-pill" {...linkTo("/settings#profile")}>
                Edit profile
              </a>
              <ShareProfile username={user.username} />
            </div>
            <StatTiles stats={stats.data?.stats ?? null} error={stats.error} />
          </section>
          <FriendsStrip />
        </aside>
        <YourGames stats={stats.data?.stats ?? null} />
        <History />
      </div>
    </>
  );
}

/** Right after a passkey sign-up: link Google too, as a second way in. Shown once. */
function GoogleNudge() {
  const [due, setDue] = useState(googleNudgeDue);
  if (!due) return null;
  const close = () => {
    setGoogleNudge(false);
    setDue(false);
  };
  return (
    <section className="google-nudge" aria-labelledby="google-nudge-title">
      <h2 id="google-nudge-title">Add a second way in</h2>
      <p className="muted small">
        Link your Google account, so you can still sign in from a device without your passkey.
      </p>
      <div className="google-nudge-actions">
        <GoogleButton
          small
          onClick={() => {
            setGoogleNudge(false);
            continueWithGoogle("link", "/account");
          }}
        >
          Link Google
        </GoogleButton>
        <button className="btn-link" onClick={close}>
          Not now
        </button>
      </div>
    </section>
  );
}

function SignOutButton() {
  const action = useToastAction();
  return (
    <button
      className="icon-btn"
      aria-label="Sign out"
      title="Sign out"
      disabled={action.busy}
      onClick={() =>
        void action.run(async () => {
          await signOutHere();
          navigate("/");
        })
      }
    >
      <Icon name="logout" size={22} />
    </button>
  );
}

/** Sends your invite link: the share sheet on a phone, or copied to paste. */
function ShareProfile({ username }: { username: string }) {
  const toast = useToast();
  return (
    <button
      className="round-btn"
      aria-label="Share my profile"
      title="Share my profile"
      onClick={() =>
        void shareLink(inviteLink(username)).then((result) => {
          if (result === "copied") toast.show({ title: "Link copied", status: "success" });
        })
      }
    >
      <Icon name="shareOut" size={20} />
    </button>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function StatTiles({ stats, error }: { stats: PlayerStats | null; error: string | null }) {
  if (error) return <p className="error small">{error}</p>;
  if (!stats) return <div className="stat-tiles" aria-busy="true" />;
  const { played, wins, groupGames, streak } = stats;
  return (
    <dl className="stat-tiles">
      <div>
        <dt>Games</dt>
        <dd>{played}</dd>
      </div>
      <div>
        <dt>Wins</dt>
        <dd>
          {wins}
          {groupGames > 0 && <small>of {groupGames}</small>}
        </dd>
      </div>
      <div>
        <dt>Win rate</dt>
        <dd>{groupGames > 0 ? `${Math.round((wins / groupGames) * 100)}%` : "–"}</dd>
      </div>
      <div>
        <dt>Streak</dt>
        <dd>
          <span className="streak">
            {streak.current}
            {streak.current > 0 && <Icon name="flame" size={22} fill className="flame" />}
          </span>
          <small>best {streak.best}</small>
        </dd>
      </div>
    </dl>
  );
}

/** Faces of a few friends, each opening their profile, and the count, opening the friends page. */
function FriendsStrip() {
  const { data } = useLoaded(fetchFriends);
  const friends = data?.friends ?? [];
  return (
    <section className="profile-friends" aria-labelledby="friends-title">
      <h2 id="friends-title" className="profile-heading">
        Friends
      </h2>
      <div className="friends-strip" aria-busy={!data}>
        {friends.length > 0 && (
          <span className="face-stack">
            {friends.slice(0, 4).map((f) => (
              <a key={f.username} aria-label={f.displayName} {...linkTo(playerPath(f.username))}>
                <Avatar id={f.avatar} name={f.username} size={40} />
              </a>
            ))}
          </span>
        )}
        {data && (
          <a className="friends-strip-link" {...linkTo("/friends")}>
            {friends.length === 0 ? "Add friends" : plural(friends.length, "friend")}
            <Icon name="chevronRight" size={18} stroke={2.4} />
          </a>
        )}
      </div>
    </section>
  );
}

function YourGames({ stats }: { stats: PlayerStats | null }) {
  const [all, setAll] = useState(false);
  const games = stats?.games ?? [];
  return (
    <section className={all ? "profile-games all" : "profile-games"} aria-labelledby="games-title">
      <h2 id="games-title" className="profile-heading">
        Your games
      </h2>
      {!stats ? (
        <div aria-busy="true" />
      ) : games.length === 0 ? (
        <p className="muted">
          Nothing yet. <a {...linkTo("/")}>Play a game</a>
        </p>
      ) : (
        <ul className="game-stats">
          {games.map((g, i) => {
            const info = gameInfo(g.game);
            const best = g.best && bestOf(g.game, g.best);
            return (
              <li key={g.game} className={i >= GAMES_ON_A_PHONE ? "extra" : undefined}>
                <img src={info.art} alt="" width={56} height={56} loading="lazy" />
                <span className="game-stat-text">
                  <span className="game-stat-name">{info.name}</span>
                  <span className="game-stat-count">
                    {plural(g.played, "game")} · {plural(g.wins, "win")}
                  </span>
                </span>
                {best && (
                  <span className="game-best">
                    <span className="game-best-label">{best.label}</span> <b>{best.value}</b>
                    {best.on && <span className="game-best-on"> on {best.on}</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {games.length > GAMES_ON_A_PHONE && !all && (
        <button className="more-link" onClick={() => setAll(true)}>
          All {games.length} games
          <Icon name="chevronRight" size={16} stroke={2.4} />
        </button>
      )}
    </section>
  );
}

/** One finished game: what and when, then where you placed and your points or time. */
function MatchRow({ match }: { match: MatchRecord }) {
  const me = match.players.find((p) => p.isMe);
  const solo = match.players.length === 1;
  const time = solveTime(match);
  const result =
    time !== null
      ? clock(time)
      : match.myBestMs != null
        ? formatMs(match.myBestMs)
        : match.game === "connections" && match.myCorrect !== null
          ? `${match.myCorrect}/${match.rounds}`
          : formatPoints(me?.score ?? 0);
  return (
    <li>
      <img src={gameInfo(match.game).art} alt="" width={44} height={44} loading="lazy" />
      <span className="match-text">
        <span className="match-title">{matchTitle(match)}</span>
        <span className="match-detail">
          {withWhom(match)} · {dayLabel(match.finishedAt)}
        </span>
      </span>
      <span className="match-result">
        <span className="match-place">
          {!solo && me ? (
            <span className={me.placing === 1 ? "place first" : "place"}>
              {ordinal(me.placing)}
            </span>
          ) : time !== null ? (
            "Solved"
          ) : null}
        </span>
        <span className="match-score">{result}</span>
      </span>
    </li>
  );
}

/** Games shown at first, so the profile beside them stays a sensible height. */
const FIRST_GAMES = 5;

function History() {
  const { data, error } = useLoaded(fetchMatches);
  const [older, setOlder] = useState<MatchRecord[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [all, setAll] = useState(false);
  const loading = useToastAction();

  if (!data && !error) return null;
  const loaded = [...(data?.matches ?? []), ...older];
  const matches = all ? loaded : loaded.slice(0, FIRST_GAMES);
  const hasMore = !all
    ? loaded.length > FIRST_GAMES || (data?.more ?? false)
    : (more ?? data?.more ?? false);

  // The rest of the first page shows straight away; after that, older pages load.
  const loadMore = () =>
    !all
      ? setAll(true)
      : loading.run(async () => {
          const last = loaded[loaded.length - 1];
          const page = await fetchMatches(last?.finishedAt);
          setOlder((current) => [...current, ...page.matches]);
          setMore(page.more);
        });

  return (
    <section className="profile-history" aria-labelledby="history-title">
      <h2 id="history-title" className="profile-heading">
        Recent games
      </h2>
      {error ? (
        <p className="error small">{error}</p>
      ) : matches.length === 0 ? (
        <p className="muted">
          Nothing yet. Games you finish while signed in show up here.{" "}
          <a {...linkTo("/")}>Play one</a>
        </p>
      ) : (
        <ul className="matches">
          {matches.map((m) => (
            <MatchRow key={m.id} match={m} />
          ))}
        </ul>
      )}
      {hasMore && (
        <button className="more-link" disabled={loading.busy} onClick={() => void loadMore()}>
          {loading.busy ? "Loading…" : "Show older games"}
        </button>
      )}
    </section>
  );
}
