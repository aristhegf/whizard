# AGENTS.md — Whizard

Whizard is a live multiplayer party-games site: friends join a room by link, code or QR and play the same challenge together, with live scores. Free to play: the first game needs no sign-up, and after it a free account (passkey or Sign in with Google — never passwords) does, unless the room's host has Pro (see "The free game" in `docs/ARCHITECTURE.md`). Accounts also keep stats and friend lists. This file is the working context for AI agents (Antigravity CLI, OpenCode and others) — read it before changing code. Current as of 2026-10-14.

## Stack and layout

- pnpm monorepo, GitHub `aristhegf/whizard`, production: https://whizard.xyz (the old https://whizard.aristhegf.workers.dev sends browsers on; see "The address" in `docs/ARCHITECTURE.md`)
- `apps/web` — React + Vite + TypeScript + Phaser SPA; page styles in `apps/web/src/styles/`
- `apps/server` — Cloudflare Worker: WebSockets, server-authoritative game state, Durable Objects (one per game room), D1, cron and rate limits; migrations in `apps/server/migrations/`
- `packages/` — `protocol` (shared types), `game-core` (game logic), `content` (quiz content)
- `e2e/` — Playwright; unit tests are colocated `*.test.ts` (Vitest)
- CI (`.github/workflows/ci.yml`): on PRs, format check, lint, typecheck, unit tests, build and six sharded E2E jobs, and the `preview` job deploys the branch (see below). A push to `main` skips all of those (they ran on the PR) and only builds and deploys; a hand-started run on `main` does everything, then deploys.

## Commands

```sh
pnpm install
pnpm dev             # applies local D1 migrations, then serves the app
pnpm format          # prettier --write . — ALWAYS run before committing
pnpm format:check
pnpm lint            # eslint .
pnpm typecheck       # every workspace package + e2e tsconfig
pnpm test            # vitest run
pnpm e2e             # playwright test
pnpm build           # production build (vite + Cloudflare plugin)
```

## Deployment and PR previews

- Every green push to `main` auto-deploys to production. Never push to `main`, merge a PR, or run a deploy without the user's explicit approval.
- Each PR gets a **live preview**: CI builds the branch and deploys it to a separate disposable worker, then comments the URL on the PR (currently https://whizard-pr-preview.aristhegf.workers.dev). Cloudflare never issues version preview URLs for workers that use Durable Objects (this one does), which is why the preview is a separate worker. The preview shares the production D1 database, so data created in it is live; production traffic itself is untouched until merge.
- `apps/server/wrangler.jsonc` must keep the placeholder D1 `database_id` (`00000000-…`) in git — CI substitutes the real id via `apps/server/scripts/use-remote-db.sh`. Never commit the real id.
- CI secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `GOOGLE_CLIENT_SECRET` in Settings → Secrets and variables → Actions.
- Sign in with Google: the OAuth client ID is the plain var `GOOGLE_CLIENT_ID` in `apps/server/wrangler.jsonc`; the client secret is only a Worker secret, which the `preview` and `deploy` jobs push from the `GOOGLE_CLIENT_SECRET` Actions secret (`wrangler secret put … --name <worker>`). Google accounts are linked by Google's `sub`, never by matching an email. Its redirect URIs are registered in Google Cloud for production (both addresses), the PR preview and `http://localhost:5173`, all at `/api/auth/google/callback`; keep that path.
- Keep the `google-site-verification` meta tag in `apps/web/index.html` and the static description in its `#root`: the first proves site ownership to Google Search Console, the second is what Google's branding check reads. Removing either can lose the verified "Whizard" name and logo on Google's sign-in page.
- Passkeys are bound to the exact hostname, so production passkeys don't work on the PR preview worker; test sign-in there with a new account or Google.

## Current state (2026-10-27)

- **PR #70 was merged into `main`** — "feat: Bachs payments & pro plan, community banks, study groups & assignments, and timed CBT exam simulation" (commit `8df4286`): includes Bachs multi-currency payments, Pro bulk import gating, solo mistake review, study dashboard, community question bank discovery & forking, study groups with tutor assignment links & leaderboards, and timed CBT exam simulation mode.
- **PR #64 was merged** — "Redesign game cards with amber play button and responsive grid" (commit `4141585`): game cards now feature the amber pill button and compact 4x2 responsive desktop grid.
- **PR #65 was closed** — "Polish Whizard game cards" (branch `feat/game-card-visual-redesign`): closed as superseded by #64.
- Recently merged: #58 (game taxonomy), #59 (first card redesign round), #60 (mobile Games page discovery layout), #64 (game cards redesign), #66 (AGENTS.md handoff), #67 (compulsory leaderboard presence), #68 (custom bank practice & multiplayer rooms), #69 (Word docx/doc/txt bulk import), #70 (payments, pro, community banks, study groups, CBT exams).
- Note on CI: GitHub Actions runner spending limit currently needs to be raised/cleared in repository Settings → 'Billing & plans' to resume hosted CI/deploy runs. All tests, formatting, typechecking, and E2E specs pass locally (544/544 tests green).
- `docs/OPENCODE_HANDOFF.md` (branch `docs/opencode-whizard-handoff`) is an older handoff document; where it conflicts with this file, this file wins.

## Working agreement

- Inspect `git status` / `git diff` first. Never discard, reset, stash or checkout over the user's local changes.
- Use a feature branch and PR. No merges, no deploys, no pushes to `main` without approval.
- Always run `pnpm format` (then lint, typecheck, tests) before calling work done — CI fails on formatting.
- Never call a UI change complete because the code committed: verify the actual render at desktop (1440x900) and mobile (390x844, plus a short 375x667) viewports with screenshots, and run the relevant tests/E2E.
- Keep the catalogue, game mechanics, routes, room/lobby/reconnection behaviour and accessibility intact unless explicitly asked to change them.
- Make focused changes; leave unrelated files alone.

## Product constraints in force (do not relitigate)

**Taxonomy (category order fixed):** All, Quiz, Brain Games, Puzzles, Word & Skill, Party & Social, Couples. Each game is in exactly one category — never two (decided 2026-11-28). Do not add unimplemented concepts to the live catalogue (Mental Maths, Letter Rush, ThinkAlike and friends are ideas only). Aptitude Practice stays separate from casual Brain Games. Current assignments live in `apps/web/src/catalog.ts` and `docs/GAMES.md`.

**Navigation (after CrazyGames, decided 2026-11-28):** no top-bar links. A fixed top bar (menu button, logo, room-code box, account) stays at the top as the page scrolls, as a solid band the colour of the side strip. On computers (800px and wider) everything else is in the side strip (`apps/web/src/ui/SidePanel.tsx`): a narrow column of icons down the left, under the top bar. A real pointer's hover (or keyboard focus) widens it over the page with names, with no dimming or blur. The menu button hides or shows it (remembered). It holds Games with the six kinds of game under it, Create a room, Leaderboard, Stats, Pricing, Dashboard, the account (or Sign in), Settings, About and Privacy; there is no footer. On phones (under 800px), as on CrazyGames' phone site, there is no strip: a bottom bar has Dashboard, Games and Sign in (the player's own avatar, "Me", once signed in, which opens a small menu: Study dashboard, My profile, Sign out; there is no avatar in the phone's top bar, so the room-code box ends it) — no Create there, since pressing a game starts its room — and the menu button slides in a menu from the left, under the top bar, with every name: Games and its six kinds, Create a room, Leaderboard, Pricing, Friends / Question banks when signed in, Settings, About and Privacy. Stats is on computers only, not in the phone menu. A tap outside, a link or Escape closes the phone menu.

**Study dashboard (`/dashboard`, reworked 2026-12-26):** only studying, in this order: the one thing to do next on a purple tray (the bank with the most missed questions, else the one changed last, else picking a quiz topic), your question banks with the two ways to make one, then ready-made quizzes (topics and community banks). The player's record, games and friends are on their profile, and favourites are the first row of the Games page. Signed out, Dashboard (bottom bar or strip) goes to `/account?next=/dashboard` to sign in first. Pro tools (Create a custom quiz, Upload a question paper) show a lock for free players and open the Subscribe-to-Pro prompt (`apps/web/src/ui/ProGate.tsx`); community banks and quiz topics stay free.

**Page look (2026-12-26):** every page outside a room shares the room screen's look (`apps/web/src/styles/site.css`, scoped to `.site-page`): one solid purple `.tray` for the page's main thing with the one gold button, flat night tiles for everything else, and no outlined boxes. Question banks show as `BankRow` (`apps/web/src/ui/Study.tsx`) everywhere.

**Admin look (`/admin`, 2026-12-26):** the site's own look, laid out for work (`apps/web/src/styles/admin.css`, all under `.admin`): the night backdrop without the moving rings, Bricolage headings in sentence case, the purple tray for the headline numbers (`KpiTiles`) or a page's main form (`.on-tray`), night tiles for the rest, long lists as rows of tiles whose columns line up, pill buttons with one gold, and no outlines or glows. The menu is always spelled out, grouped, and folds behind a Menu button below 1100px. On phones (700px and below) everything is a size down: 0.85rem text, `--a-small` and `--a-tiny` for what sits under it, 34px buttons whose press area reaches past their edge, 14px panels. Fields keep 16px text, or iPhones zoom in on them. Use the site's colour tokens, never new greys.

**Tests by link (`/tests`, `/t/:id`) and `/organisations`:** see "Tests by link" and "Pro and sizes" in `docs/ARCHITECTURE.md`. The exam screen (`ExamView`) is shared with a bank's timed exam.

**Settings (`/settings`, `/account/settings` still works):** the menu, the avatar's menu and the profile's gear open this full page; guests get the settings kept on their device. Only a room's gear opens the short dialog (`SettingsDialog`), over the game.

**Homework (2026-12-26):** a private bank its owner assigns to a study group opens for that group's members (`bankHomework` in `apps/server/src/banks.ts`), and for nobody else. They see its name and how many questions it has, never the questions or answers beforehand: Practise makes a room, and the timed exam gets a paper without answers (`GET /api/banks/:id/paper`), then the answers once it's submitted. Leaving the group or removing the assignment closes it. Public banks still show their answers to everyone.

**Leaderboard (`/leaderboard`):** its own page, in the room screen's look (`apps/web/src/pages/LeaderboardPage.tsx`, `apps/web/src/styles/leaderboard.css`): the leaning title, the top three on solid blocks, and everyone else on the purple tray, your own row marked "You". The stats page keeps the top eight, with a link to it.

**Games page (after CrazyGames, decided 2026-11-28):** a big title ("All games") over a section for each kind of game (in the fixed category order), each its name over one row of picture tiles that slides sideways when there are more than fit (no "See all"): arrows show at either end only while the pointer or a finger is on the row and there is more that way, and the first time a row comes into sight it slides along by itself and back, to show it moves (not under reduced motion); in the Quiz section the games are the quiz's topics (Bible, Quran, History, Music…, from the live topic catalogue, ones with no questions left out), each tile starting a quiz room on it — Quiz is only a section, never a tile; the page scrolls. A kind picked in the strip (`/games?kind=puzzle`) shows just its games under its name, in a grid about six across on a computer and two on a phone, with an "All games" link back. Each tile is just the game's picture (the Uiverse weather card's landscape with the game's art, see `apps/web/src/styles/landscapeCard.css`), 16:10 at every size; the game's name slides up over it on hover or keyboard focus, and the whole tile plays the game. Its top-left corner says how few people can play (“2+” is two or more, from `players` in the catalogue, which a test holds to the game's own rules); the favourite heart is top right. Verify at 390x844, 375x667 and 1440x900: no horizontal page overflow.

**Visual direction:** premium playful identity — dark purple, luminous violet, warm yellow/orange actions, glossy game artwork, rounded cards. Game cards now follow the crowned neon-poster style from PR #64; judge it by the rendered result against the approved reference, not by reading the code.

## Key paths

- Catalogue and taxonomy: `apps/web/src/catalog.ts`, `docs/GAMES.md`
- Games page: `apps/web/src/pages/HomePage.tsx`
- Page styles: `apps/web/src/styles/pages.css`; shared layout, top bar and side strip: `apps/web/src/ui/Chrome.tsx`, `apps/web/src/ui/SidePanel.tsx`, `apps/web/src/styles/base.css`
- Worker/game rooms: `apps/server/src/`, config `apps/server/wrangler.jsonc`
- Architecture and product docs: `docs/ARCHITECTURE.md`, `docs/GAMES.md`, `docs/QUESTIONS.md`

## Local machine notes (Windows, this box)

- ~12 GB RAM total: a local `pnpm build` can die with a Rolldown OOM — if it does, let CI be the build authority rather than forcing it locally.
- For root-level eslint/tsc on a tight machine: set `NODE_OPTIONS="--max-old-space-size=4096 --max-semi-space-size=8"` and run package typechecks sequentially.
- PowerShell quirks: `gh --jq '…'` breaks (inner quotes get eaten) — fetch raw JSON and parse it instead; writes under `$env:TEMP` / `AppData` are blocked — keep scratch files inside the repo and delete them before committing.
- A dev/preview server is often already running on http://localhost:4173 (check before starting another).
