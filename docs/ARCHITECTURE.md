# Whizard Architecture

Whizard is a free, real-time platform for playing games with friends: a couple on a long-distance call, or a room full of people on game night. Players join a room with a nickname and a room code, everyone gets the same challenge at the same time, and results appear live.

Quiz was the launch game, followed by Word Rush and Spot It, then Jigsaw, Connections, Logic, Reaction, Memory, and the social games How Well Do You Know Me?, Impostor, Most Likely To and Whose Eyes?. The platform is built so that more games (social and party games) plug into the same room system. The full list is in [GAMES.md](GAMES.md).

This document covers the system design, the key decisions behind it, and the order we build it in.

## Goals

- **Instant to play.** The first game needs no sign-up. Open the link, pick a nickname, play. Next time, the same name and avatar take you straight into the lobby, where tapping your own name changes them. After that game, [an account](#the-free-game) is needed to play more; it's free, and adds stats, friends and pings.
- **Fair.** Everyone gets the same content in the same order. The server owns rules, scoring and timing, so a slow connection doesn't cost points and nobody can cheat from the browser.
- **Fast.** Moving between questions should feel instant. The first page load should be quick on a phone over 4G.
- **Cheap to run with unpredictable traffic.** Usage will come in bursts (evenings, weekends, game nights). Idle time should cost close to nothing, and a sudden spike shouldn't need manual scaling.
- **One platform, many games.** Adding a game means writing its rules and its screens. Rooms, lobbies, reconnection and timing are shared.

## Non-goals (for now)

- Global leaderboards (leaderboards are per friend group)
- Native mobile apps (the web app should work well on phones)
- 3D games

## High-level design

```mermaid
flowchart LR
    subgraph Client["Browser (React + Vite)"]
        UI[Lobby / game / results screens]
        CV["Canvas games (Phaser, lazy-loaded)"]
    end

    subgraph Edge["Cloudflare"]
        W["Worker<br/>HTTP API + WebSocket routing"]
        DO["Room<br/>(one Durable Object per room)"]
        D1[("D1<br/>Content, accounts,<br/>match history")]
        R2[("R2<br/>Images")]
    end

    Q["Question files<br/>(reviewed in commits)"]

    UI -- "HTTPS: create room" --> W
    UI <-- "WebSocket" --> W
    W -- "route by room code" --> DO
    DO -- "draw content" --> D1
    CV -. "images" .-> R2
    Q -- "bundled at build" --> DO
```

The web app and the Worker deploy together as a single Cloudflare Worker: the Worker handles `/api/*` and serves the built web app for everything else. Client and API share one origin, so there's no CORS setup.

### Why a room is a Durable Object

A game room is small, short-lived and needs one source of truth. A Cloudflare Durable Object is exactly that: a single-threaded instance with its own storage, addressed by name. We name each one after its room code.

- **No routing layer.** Every player who connects with code `K7QX2M` reaches the same instance. There's no Redis pub/sub and no sticky sessions.
- **Authoritative and race-free.** One thread handles all messages for a room, so two answers arriving at the same moment can't corrupt state.
- **Close to the players.** The object is created near the first player to connect, at the edge.
- **Costs nothing while idle.** With the WebSocket hibernation API, a room waiting in the lobby isn't billed for wall-clock time. Traffic spikes just mean more rooms, and each room runs on its own.

## Repository layout

A TypeScript monorepo using pnpm workspaces:

```
whizard/
├── apps/
│   ├── web/            React + Vite client (dev server runs the Worker too)
│   └── server/         Cloudflare Worker, Room Durable Object, accounts API, D1 migrations
├── packages/
│   ├── protocol/       Message types and runtime validation (zod), shared by client and server
│   ├── game-core/      Pure game logic: room rules, game modules, scoring
│   └── content/        Question bank (server-only: it holds the answers)
└── docs/
```

`game-core` does no I/O, so it's easy to unit-test and the server and client can't drift apart on the rules.

## How games plug in

The room and the games are separate. The **room** handles everything every game needs: connections, nicknames, the host, the lobby, reconnection, timers, saving state and sending updates. A **game module** holds only the rules of one game, as pure functions:

```ts
interface GameModule<Settings, Content, State, Action, View> {
  id: string; // "quiz", "word-rush", "impostor", ...
  minPlayers: number; // 1 means it can be played solo
  maxPlayers: number;
  settingsSchema: ZodType<Settings>; // what the host can choose in the lobby
  actionSchema: ZodType<Action>; // what a player can send during the game
  contentNeeded(settings: Settings): ContentRequest | null; // e.g. 20 easy Bible questions; null if it makes its own
  setup(args: { settings; players; content: Content; seed: number; now: number }): State;
  onAction(state: State, playerId: string, action: Action, now: number): State | Rejection;
  onPlayerLeft(state: State, playerId: string, now: number): State;
  tick(state: State, now: number): State; // apply whatever is due: timeouts, next rounds
  nextWakeAt(state: State): number | null; // when tick next has something to do
  isFinished(state: State): boolean;
  viewFor(state: State, playerId: string): View; // what this player may see
}
```

Time is just another input. The room calls `tick` when `nextWakeAt` is reached, using its Durable Object alarm, and before every action. So a module never manages timers, and a test can jump straight to any moment by passing a time.

This shape covers every game on the list:

- **Hidden information** goes through `viewFor`. A quiz player never receives the answer before answering. In Impostor, only the impostor's view says "you are the impostor", and theirs is the only one without the word (see [Impostor](#impostor)).
- **Typed text** in an action, such as an Impostor clue, is named by the module's optional `typedText(action)`. The room checks it against the admins' blocked words, as it does nicknames (`blockedTypedText` in `gameRules.ts`), and refuses the action before the module sees it.
- **Timed games** (quiz questions, Reaction, Memory, Draw & Guess) report their next deadline through `nextWakeAt`, and the room wakes them with `tick`.
- **Solo play** needs nothing special: a game with `minPlayers: 1` can start with just the host in the room. The home screen has a "Play solo" button that creates a room and goes straight to the game settings.
- **Social and party games** use the same actions: votes, typed answers and drawing strokes are all player actions. Most Likely To (`games/mostLikelyTo/`) is the first: a timed vote per prompt that closes early once everyone has voted, then a server-timed reveal. Until the reveal a view says only _who_ has voted, never who for, and with anonymous votes on the reveal shows the tally without the voters.
- **Randomness** comes only from the `seed`, so a game can be replayed exactly from its seed and action log. That makes bugs reproducible and tests deterministic.

Each game's screens live in the web app under `src/games/<id>/`. Canvas-heavy games load Phaser on demand, so players of other games never download it.

### How Well Do You Know Me?

The first social game is `how-well` (rules in `packages/game-core/src/games/howWell/`, screens in `apps/web/src/games/howWell/`). The subject reads each question about themselves: `fillYou` turns “What's {name}'s ideal Saturday?” into “What's your ideal Saturday?”, and everyone else gets `fillName`; a content test checks every prompt reads right both ways. Each round one player is the **subject**: whoever has had the fewest turns, the next in seat order after the last subject, so a game turns round the room in seat order. A newcomer or a returning player is counted as having had as many turns as the rest, so they take their place in the current cycle rather than several turns in a row; players who leave drop out of the rotation. The round runs intro (3 s), answer (the host's 15, 20 or 30 s, the same clock for the subject and the guessers, closing early once everyone has answered) and reveal (6 s). `viewFor` sends only who has answered until the reveal, never the subject's pick or anyone's guess. A right guess scores 750 to 1,000 by speed (timed as in the quiz, below); the subject scores 500 for each right guess. A round is void, scoring nothing, if the subject doesn't answer in time or leaves mid-round, and the game ends if fewer than two players are left. Questions come from the content bank: one pack per game, drawn like quiz questions (below) and tracked as seen under `how-well`.

### Whose Eyes?

`whose-eyes` (rules in `packages/game-core/src/games/whoseEyes/`, screens in `apps/web/src/games/whoseEyes/`) runs intro (3 s), answer (the host's 10, 15 or 20 s) and reveal (6 s) like How Well, but everyone answers the same thing: a typed name for a strip of a famous person's eyes. Names are matched by `matchesWhoseEyesAnswer`: normalized to letters and digits with accents and spaces dropped (`answerKey`), then a listed name or whole words of one, with no typos allowed, unlike the shared `matchesAnswer` of the other typing games. The admin page refuses a name that's already someone else's in the category. Classic resolves when time runs out or everyone is done; Speed resolves on the first right answer the room processes, which is the order the Durable Object receives them. `viewFor` sends the eyes URL from the intro on (so screens can load it before it opens) and only who has got it; the name, the whole photo, its credit and every guess wait for the reveal.

People come from two places, drawn together with `drawWhoseEyes` and tracked as seen under `whose-eyes` (history from before a game could mix categories is under `whose-eyes:<topic>`, which `loadSeen` reads too): the starter set (`packages/content/src/whoseEyes/people.json`, pictures in `apps/web/public/art/whose-eyes/` under random 16-hex names) and admin uploads (`whose_eyes_people` in D1, migration `0029`; served by `GET /api/whose-eyes/pictures/:key` under random 32-hex keys, one per picture). Categories are the four in `WHOSE_EYES_TOPICS` (one set for every country; the ids `nigerian-music`, `nigerian-politics` and `nollywood` are from when three were Nigerian only) plus `whose_eyes_categories` (migration `0035`); `GET /api/whose-eyes/categories` lists the ones with someone in them, without saying how many. The room's `categories` setting holds the picked ids, and an empty list is all of them; a room saved with the older single `topic` still works (`whoseEyesCategories`). How hard each person is sits in `whose_eyes_difficulty` (migration `0040`), keyed by the person's game id, the starter set's too; no row plays as medium (`WHOSE_EYES_UNSET_DIFFICULTY`). The room's `difficulty` goes to `drawWhoseEyes`, which takes the wanted difficulty's people first and then the nearest one's. More photos of anyone, starter set included, are in `whose_eyes_photos` (migration `0030`), keyed by the person's game id. What admins change about a starter (the category they were moved to, a resized first photo) sits in `whose_eyes_starters` (migration `0042`), so server code reads the set through `starterPeople`, never `WHOSE_EYES_PEOPLE` directly; an upload's own row is changed. A game loads its topic's and `withPictures` gives each drawn person one of theirs at random, from the game's seed. The admin page finds the eyes with MediaPipe's face detector, run in the browser (`apps/web/src/admin/faceDetect.ts`, loaded only there; its WebAssembly is served at `/mediapipe/` by a plugin in `apps/web/vite.config.ts`, the model is `apps/web/public/models/face-detector.tflite`), places the strip from them (`eyesBoxFromEyes`), and crops both pictures in the browser (`apps/web/src/admin/eyesCrop.ts`) and sends them as base64 JPEG or WebP; the server checks the type by its first bytes and the size (80 KB eyes, 300 KB photo).

## Countries

The quiz and Whose Eyes? lean to the room's countries. A question or person has `countries` (two-letter codes); none means **General**, for everyone.

- **The room.** `RoomSettings.countries` starts as the host's country: the one picked in Settings (`whizard:country` on the device, so guests have it too, sent when the room is made), or else Cloudflare's. The host changes it under Countries in the room's settings, up to 12; an empty list is General only. Rooms from before this have none set and draw from everything.
- **The draw.** `mixer` in `packages/content/src/index.ts` gives half of a game to the room's countries, shared between them, and half to General, each filling in for the other when it runs short. Nothing is for a country the room hasn't picked. Whose Eyes? borrows from other categories before that, since a small category may have hardly anyone General.
- **What's offered.** A quiz topic or Whose Eyes? category with nothing General in it carries `countries` in its public list, and is offered only in rooms with one of them.
- **Where they're kept.** What ships says so in its JSON file. What admins set is in `content_countries` (migration `0043`), by question or person id, over what ships; `[]` there is General picked on purpose. Everything in Nigerian culture is Nigeria's unless marked otherwise. `apps/server/src/countries.ts` puts the two together, and a room that can't read the table still starts, with everything as it ships.

## Quiz (launch game)

The host picks a **mode**, a **category**, a **level** (easy, medium, hard or Auto, see [Levels](#levels-and-auto)) and the **number of questions** (5, 10, 15 or 20): the game's length in Classic and Speed, which are one round, and each round's in Elimination. The room draws one question set. Quiz can be played solo.

| Mode            | Questions                                                                      | Points                                                            |
| --------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| **Classic**     | No clock. Answer, then move on.                                                | The full points for the question's level for each right answer    |
| **Speed**       | A countdown on every question: 10, 20 or 30 seconds, host's choice             | 50% to 100% of the points for a right answer, the faster the more |
| **Elimination** | Everyone on the same question with a countdown; knock-out rounds, then a final | As in Speed                                                       |

In both modes, ties are broken by who answered faster overall. A Classic question still closes after 5 minutes without an answer, so a player who walks away can't hold up everyone's final results.

The catalogue launches with twelve categories — Bible, Quran, Geography, History, Science, Animals, Football, Movies, Music, Nigerian culture, General knowledge, Pop culture — seeded into D1 and editable by admins without a deploy (see [Topics](#topics)).

**Everyone starts together, then plays at their own pace.** The first question appears for every player at the same moment, and every player gets the same questions in the same order. After that nobody waits for anybody: answering takes you straight on to your next question.

**Between questions:**

| Playing          | After each answer                                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| **With friends** | The result and points show for about a second, then the next question appears. The explanations wait for the end. |
| **Solo**         | The result and its explanation show for 3 seconds, with a Skip button.                                            |

Signed-in players change this in **Settings**, and it's saved to their account:

- **Explanations:** after each question (solo games only) or at the end. With friends they always wait for the results.
- **After you answer:** pause 3 seconds, with Skip, or go straight on: the next question comes the moment you answer. Signed-in players choose; a guest gets the pause when playing solo and a one-second glance with friends. An explanation shows only while the result waits to be read, so going straight on leaves it for the review.

Guests get the table above. This pacing is decided entirely on the player's own screen: the server only needs to hear "next", so the settings don't change the game rules.

**Live scores.** On tablets and computers, a panel shows everyone's points as they play, with a bar under each name for how close they are to the leader and a medal for the top three. Phones leave it out to keep the question and answers large. Either way it shows **rank, name and points only**: what anyone else got right or wrong stays private.
**The quiz screen.** The quiz is in the game look every game shares (see Inside a game). Classic and Speed share one screen (`QuizPlay` in `games/quiz/QuizScreen.tsx`, styles in `styles/quiz.css`): "Question 4 of 10" at the top left, the big timer in Speed (Classic has none), the topic line, then the question and its lettered answers (A to D) as flat night tiles, one column on a phone and two by two from tablets up. The answer you pick turns purple; when the question closes the right one turns green and a wrong pick red. The verdict, the explanation and "Next in 3" sit under the answers, with Skip as the pill along the bottom. Phones show faces for the scores; on a computer the board (bars for how close each player is to the leader, medals for the top three) sits beside the question. The answers are shared with Elimination (`Choices`, `RevealedChoices`). On a 1366×768 laptop the whole screen fits with no scrolling, even with the explanation and Skip of solo play.

**Results.** Whoever finishes first sees the rankings straight away. They fill in as the others finish, and players still going show as "Playing…". Once everyone is done, the top three go on a podium.

**Review.** Every player gets a private review of their own game at the end: each question, their answer, the correct answer and the explanation where the category has one.

**Late joiners.** By default, someone who arrives mid-game joins the running game, starting from the first question with their own countdown. The host's **Allow late join** stays on until they turn it off; with it off, a newcomer watches until the next one instead. It works because every player already moves at their own pace.

**Coming back to a game.** Anyone who was in the running game can always go back into it, with their score and progress, whatever the late-join setting; late join only decides whether a _newcomer_ can enter. Someone who quit it and stayed in the room gets **Rejoin the game** (`rejoinGame`). Someone who left the room, or was dropped after 10 minutes offline, is recognised when they come back (by their account, or the browser's guest ID, against the game's roster) and returns as the same player, under the name they played with. A dropped player is marked as having left the game, so nobody is kept waiting for them. The game decides how they come back (`onPlayerJoined` with a player it already has): in the quiz, Word Rush and Spot It the question they were on starts again with a countdown, so time away doesn't count against them; Jigsaw, Connections and Logic races carry on with the puzzle on the same clock; in Reaction the round that went on without them counts as missed, and someone new comes in from the next round (straight in during the countdown); in Memory a round that went on without them counts as unanswered; in Impostor they come back into the round they started (a clue turn that passed without them stays skipped), and someone new waits for the next round; in Most Likely To leaving drops their vote and every vote for them from an open vote, and coming back lets them vote again in it, while a newcomer votes from the next round; in an Elimination game they're back in if no cut was made while they were away, and watch if one was.

### Elimination

A mode for 3 or more players, in the quiz, Word Rush and Spot It. All three use the same knock-out rules (`games/knockout/knockout.ts`); each game only brings its items (questions, words or grids) and what a move on one is worth. Unlike Classic and Speed, **everyone plays each question together**: it opens for all at the same moment, and closes when time runs out or everyone still in is done with it (answered, solved, out of tries or given up). Then everyone sees the right answer for 3.5 seconds.

- **Rounds.** The number the host picks is **per round**: every knock-out round has that many questions, and so does the final. There are as many knock-out rounds as players to knock out, at most 6 (`roundCount`, `planRounds`). At 10 a round, 3 players play one round and the final (20 questions), 5 players three rounds and the final (40), and 8 or more six rounds and the final (70). The lobby says how long the game will be for the players there.
- **Who goes.** At the end of each round the lowest total scores are knocked out (`keepCount`). Each round keeps the same share of the players still in, so the field shrinks geometrically to exactly two: with 20 players the rounds knock out 6, 5, 3, 2, 1 and 1; with 12, 3, 2, 2, 1, 1 and 1; with 5, one a round. Every round knocks out at least one, and leaves enough for later rounds to knock out one each. It's worked out from whoever is still in, so players leaving don't break it: if only two are left, the final starts early, and if only one is left, they win.
- **Ties.** Totals are compared by points, then by answer time (faster stays). Two players level on both at the cut line both stay, so that round knocks out one fewer; if that leaves more than two after the last round, one extra one-question round follows, using one of 5 spare questions drawn for the game.
- **Knocked out.** Players who go out stay in the room and watch: they see each question, the answers and the rest of the game, but can't answer. Late joiners watch too.
- **The final.** The two finalists start again from zero for a round's worth of questions. If they're level, sudden-death questions follow from the spares until one leads; if the spares run out, the faster player wins.
- **Placings.** The winner, the runner-up, then everyone knocked out, later knock-outs placing higher; within a round, the higher score places higher. Match history and the stats record the game with mode `elimination`.

Between phases there are short screens: each round's knock-outs (6 seconds, with "You're through" or "You're out, you finished 5th"), and the finalists' introduction (5 seconds). All the timing is on the server, in the game's state, so every player sees the same thing at the same time.

### Levels and Auto

Every game with levels offers **Easy**, **Medium**, **Hard** and **Auto** (`games/levels.ts`), in every mode. A fixed level keeps the whole game at it. **Auto** starts easy and gets harder, mixing the three levels as it goes. Harder items are worth more: 1,000, 1,250 and 1,500 points.

Auto splits the game into stages: the knock-out rounds and the final in Elimination, or up to 5 even stages in Classic and Speed. With `p` running from 0 at the first stage to 1 at the last, each stage's share of easy, medium and hard is (1 − p)², 2p(1 − p) and p². They always add up to 1, all easy at the start, all hard at the end. Each stage's share becomes whole items by the nearest counts that add up, ties going to the harder level, with the easier ones first. The final and sudden death are all hard. For 20 players at 10 questions a round:

| Round | Easy / medium / hard share | Questions (easy, medium, hard) |
| ----- | -------------------------- | ------------------------------ |
| 1     | 100 / 0 / 0                | 10, 0, 0                       |
| 2     | 69 / 28 / 3                | 7, 3, 0                        |
| 3     | 44 / 44 / 11               | 4, 5, 1                        |
| 4     | 25 / 50 / 25               | 2, 5, 3                        |
| 5     | 11 / 44 / 44               | 1, 4, 5                        |
| 6     | 3 / 28 / 69                | 0, 3, 7                        |
| Final | 0 / 0 / 100                | 0, 0, 10                       |

The plan is made before the game starts (`levelPlan`, `knockoutLevelPlan`), from the settings and how many are playing, and the room draws content to match it (`drawQuestionPlan`, `drawWords`): each level's least-used items, in the plan's order. A long game can need more of a level than the bank has (hard throughout for 20 players at 20 a round is 145 questions, and a topic has 60 hard ones); then that level borrows from the nearest one (hard from medium, then easy), so nothing repeats within a game.

### Topics

The quiz's topics are a catalogue in D1, not a list in the code. The `topics` table (migration `0020_topics.sql`) holds each topic's immutable id (a slug), its name, tagline, two tile colours, sort order and any uploaded artwork; the migration seeds the twelve that ship with the game, copied from `QUIZ_CATEGORIES` (`packages/game-core/src/games/quiz/settings.ts`), which remains the shipped fallback. Each Worker reads the table through `getTopics` (`apps/server/src/topics.ts`), cached for 15 seconds; every admin mutation drops that cache before its response goes out, so an edit isn't held up by it.

- **`GET /api/quiz/categories`** — the public catalogue: every live topic in sort order, minus the ones an admin turned off (`topics_off`), each with its tagline, colours, artwork URL and how many questions it can still play. Served `Cache-Control: no-store`.
- **`GET /api/topics/:id/art`** — a topic's picture: the uploaded WebP behind its versioned URL (`?v=` counts every replace, so no client keeps a stale tile), or a redirect to the artwork that ships with the site. Only an id nobody knows gets a 404.
- **Admin CRUD at `/api/admin/topics`** — create (the server mints the slug from the name), rename, re-tagline, recolour (the id never changes), upload or replace artwork (a WebP between 32 and 2048 px a side and under 400 KB, checked server-side), and delete — only while the topic has no questions in the bank or added by hand, otherwise `409` "That topic has questions — delete them first." Nothing cascades — settings that pointed at the topic are tidied so a future topic reusing the id doesn't inherit them — and every write is in `admin_log`.
- **Client cache** — the web app keeps one catalogue per mode in memory (`useTopics("public" | "admin")` in `apps/web/src/topics.ts`): public is what players browse and pick, admin is the full list the admin pages use. Fetched once for the whole app; `invalidateTopics()` clears both so the next render refetches.
- **Fallback, never a mix** — if D1 can't be read or holds no usable row, games and screens get the whole shipped twelve from `QUIZ_CATEGORIES`, not a blend of sources that never agreed. The client mirrors this: when the fetch fails, the shipped rows stand in.

Admins manage the catalogue at **Topics** (`/admin/topics`): add, rename, recolour, upload a picture, delete. Turning topics on and off stays under **Games** (`/admin/games`), with the new-room defaults.

## Word Rush and Spot It

Both games have two modes. **Elimination** is the quiz's, above. In **Speed** (`games/rounds/rounds.ts`) everyone gets the same puzzles and the first one appears for everyone at the same moment, then each player works through them at their own pace, like a Classic or Speed quiz. A round ends when the player solves it, gives up, runs out of tries or runs out of time. The result shows for about 1.5 seconds, then the next round starts. Each game only brings its puzzles, how a guess is checked, and what a puzzle looks like to the player.

- **Points.** A solve earns 50% to 100% of the round's points by speed, less 10% for each wrong try, and never less than 10%. Giving up, running out of tries or time earns nothing. Ties are broken by total time.
- **Tries.** A wrong try is shown to the player (the word crossed out, or the tapped cell marked) and shakes the puzzle. A guess that couldn't be right, such as a word of the wrong length, is turned down without costing a try, and so is the same guess twice.
- **Settings:** the mode, the level, 5, 10 or 15 rounds, and the time per round.
- **Results:** a podium and final rankings as in the quiz, and each player's own rounds: the word, or which grid, and how it went.

### Word Rush

Each round is a word with a hint (Animal, Food, Nigerian food, City…), shown one of two ways, chosen from the seed:

- **Unscramble:** the letters in a shuffled order that never already spells an accepted word. Players type or tap the letter tiles.
- **Missing letters:** the word with some letters hidden, never the first. Players type just the missing ones, which fill the gaps.

There's no button to check the word: it's checked as soon as the last slot is filled (`WordPuzzle` in `RoundsScreen.tsx`). A right one goes to the result and on to the next round; a wrong one shakes, turns red for a moment and plays the wrong sound, and its letters stay. Tapping a letter in the word sends it back to its tile and leaves a gap, and the next letters fill the gaps from the first one on. Filling in a word that's already been tried shakes again without costing a try.

The words come at the level picked, or on Auto from easy to hard. The words are in `packages/content/src/words/source.txt` (240 at launch: 97 easy, 80 medium, 63 hard). `pnpm --filter @whizard/content words` turns them into `words.json`, using an English word list (`an-array-of-english-words`, MIT) to work out two things for each word, so a real word is never marked wrong:

- **Other words from the same letters** (LION: LOIN), which count when unscrambling.
- **Which letters to hide:** 2 for easy words, 3 for medium, 4 for hard (at most half the word), spread out rather than in a run, picked so that at most two other words fit the pattern; those count too. Short words with too many look-alikes get fewer gaps.

A room draws one word per round at that round's level, avoiding words the room used and ones its players have seen before, the same way as quiz questions.

### Spot It

Each round is a grid with exactly one cell that's different. Tap it. The grids are made from the room's seed, so everyone gets the same ones and nothing comes from the content bank. Four kinds take turns: look-alike emoji, look-alike letters (E and F, O and Q, 8 and B), a slightly different shade of a colour, and an arrow turned a little. Each level sets the grid and how subtle the difference is: easy is 4 by 4 with obvious pairs, an 18% shade and a 45° turn; medium is 5 by 5, 12% and 25°; hard is 6 by 6 with the closest look-alikes, 7% and 12°. Grids grow by one in the second half of the game, so Auto runs from 4 by 4 to 7 by 7. Three wrong taps lose the round. The result shows the grid again with the odd one marked.

## Impostor

The rules are in `packages/game-core/src/games/impostor/` and the screens in `apps/web/src/games/impostor/`, built from the shared play parts (`games/play.tsx`). A clue the server turns down (a repeat, the word itself, a blocked word) comes back as a `bad_action` error, which `RoomClient.onRejected` hands to the screen for its bottom line. A round runs through phases, each ended by the room's tick or early by the players:

1. **Role** (6 seconds): everyone reads their card. The crew get the category and the word; the impostor gets the category and "you're the impostor".
2. **Clues**: one timed turn each, in an order shuffled from the seed that never opens with the impostor, who needs a clue to go on (their other places are equally likely). If the opener leaves before giving a clue, the turns still to come are drawn again the same way. Typed clues are one word of up to 24 characters, checked against the blocked words by the room, never repeating one already given, and, for the crew only, never the word itself; they show to everyone as they arrive. Spoken clues are said out loud and the turn ends with "done" or the timer. A player who has left is skipped.
3. **Vote**: everyone votes for someone else; it closes when everyone still in has voted, or on the timer. The most votes accuses; a tie or no votes lets the impostor escape.
4. **Last chance** (20 seconds), only when the impostor is the one accused: they pick the word from eight, the word and seven others from its category.
5. **Reveal** (10 seconds): the impostor, the word, every vote, the guess and the round's points, then the next round.

- **Secrecy.** Views are built per player: the impostor's never holds the word (until the eight choices of a last chance), nobody else's says who the impostor is, and votes show only who has voted until the reveal. The tests check this by changing the hidden parts of the state and asserting that the other players' views don't change.
- **The impostor** is picked from the seed each round: never last round's when anyone else can be, and among the rest whoever has had the role least, so a game shares it out evenly.
- **Points:** 1,000 to each crew member who voted for the impostor, 1,500 to an impostor the vote missed, and 750 to a caught impostor who picks the word.
- **Leaving.** The impostor leaving ends the round as a crew win (no points); the current clue-giver leaving skips their turn; fewer than three players left ends the game, and the unfinished round isn't counted.
- **Words** come from `packages/content/src/impostor/words.json`: six categories (Food, Animals, Places, Jobs, Things at home, Sports) of 48 to 50 words each. A game draws one word per round (`drawImpostorWords`), never the same one twice and the least used first, as with questions; Mixed takes the categories in turn. The eight choices never include another round's word.

## Room lifecycle

```mermaid
stateDiagram-v2
    [*] --> Lobby: host creates room
    Lobby --> Lobby: players join / leave, host picks game and settings
    Lobby --> Playing: host starts
    Playing --> Finished: game module reports results
    Finished --> Playing: play again
    Finished --> Lobby: change settings
    Finished --> [*]: idle timeout
    Lobby --> [*]: idle timeout
```

- **Room codes** are 6 characters from an alphabet with no look-alike characters (no `0/O`, `1/I/L`). That gives about 890 million combinations. Creating a room claims the code in its Durable Object. If the code is already in use, the server tries another.
- **Room state** lives in Durable Object storage, so it survives hibernation and restarts. The rules for joining, leaving, host handover and expiry are pure functions in `game-core`, and the Durable Object applies them.
- **Players who drop** stay in the room, shown as offline, for 10 minutes so they can come back.
- **Host handover:** if the host leaves, the longest-connected player becomes host right away. If the host only loses connection or taps back by mistake, they keep the role for 2 minutes first, so a locked phone doesn't hand it over. Either way it's only standing in: the room keeps its `owner` (whoever opened it, known again by their player, account or browser), and the role goes back to them as soon as they return. **Change Host** in the lobby's Host Options, or **Pick new host** when leaving, hands the role over for good (`transferHost`): the new host becomes the owner, and the old one doesn't get it back by rejoining. Someone standing in only passes on the standing in. The results' **Home** button asks before leaving a room with others in it, and offers the host **Pick next game**. Every other page shows a "Return to your room" bar while the room is still open (see [Reconnection](#reconnection)), so a host who went back can walk straight back in, with everyone still there.
- **Queueing games:** the host lines up to 8 games to play after this one (`ui/gameQueue.tsx`; `setPlaylist`, the room's `playlist`), from the line above Slide to Play on a phone or the Game Night panel on a computer. Any game can go in, in any order and more than once, or a ready-made queue starts it off; everyone else sees what's up next. When a game ends, the host's results offer **Play Again**, **Next** (the first queued game, by name) and **Change Game**. Next (`nextPlaylistGame`, `advancePlaylist` in `game-core`) takes that game off the queue and brings everyone back to the room with it chosen, on its usual settings, ready to start. The message names the game the host saw, so a double tap doesn't skip one, it's refused while a game is running, and a game turned off since it was queued is passed over.
- **Quitting a game** mid-game takes a player back to the room page, not home: they stay in the room while the others play on, and they're in the next game (`quitGame`; the room snapshot lists them in `sittingOut`). If nobody is left playing, the game ends. Once a game is over, the host can start the next one or change the settings from there, which brings everyone back to the lobby.
- **Ending a game:** every game's **Quit** button asks first, and the host with others in the room is offered both choices: quit alone, or **End for everyone**, which brings everyone back to the room (`backToLobby` — host-only, allowed while the game runs, no results recorded) so the host can change the settings and start again. A player without the host's hat is only asked about quitting themselves, and someone on their own is simply asked. A host waiting in the room while the game runs without them has **End Game** in the room's bar. Either way, everyone else hears it in a toast: “Ada ended the game.”
- **Ending the room:** the host can end it for everybody at once with **End Room** in the bar, which asks first, then sends every player home with the reason and deletes the room (`endRoom`; a close code of its own, 4405). Anyone else trying is refused (`not_host`), and a host who only lost connection still keeps the grace period above — ending a room is a choice, never something that happens to them.
- **Toasts** tell everyone in the room who joined, who left the game, who left the room, and who the host is now.
- **Cleanup** runs from a Durable Object alarm. A room is deleted 30 minutes after the last player disconnects, or straight away when the last player in it leaves.
- **Room settings** belong to the host: the most players the room takes (2 to 20) and whether late joiners can enter a running game.
- **Limits:** up to 20 players per room, or as many as the host's Pro covers (see [Big rooms](#big-rooms)); nicknames up to 20 characters (emoji welcome), unique within the room. Each player picks an avatar from a built-in set, or makes their own (see Avatars).
- **Rooms can be opened with a game already set up**, such as a topic picked on the Quiz Topics page, or Word Rush or Spot It from their cards on the Games page. In the lobby the host can switch to another game, which starts from that game's settings.

## Real-time protocol

JSON messages over one WebSocket per player. Every message has a `type` and is validated with zod on both ends. Messages that fail validation are dropped.

| Client → Server                                                                | Purpose                                                                                              |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `join { protocolVersion, nickname, avatar?, guestId?, sessionToken?, claim? }` | Join, or rejoin with the token from an earlier `welcome`. `claim` asks for an offline player's place |
| `answerClaim { id, accept }`                                                   | Says whether someone asking for an offline player's place is them                                    |
| `watch { protocolVersion }`                                                    | Show the room on a television (`/tv`): view only, never a player                                     |
| `leave {}`                                                                     | Leave the room for good                                                                              |
| `profile { nickname, avatar? }`                                                | Change your own nickname or avatar between games                                                     |
| `ping { t }`                                                                   | Measure round-trip time and clock offset                                                             |
| `chooseGame { game }`                                                          | Host switches the room to another game in the lobby                                                  |
| `configure { settings }`                                                       | Host changes the game settings in the lobby                                                          |
| `roomSettings { maxPlayers?, lateJoin? }`                                      | Host changes who can join                                                                            |
| `transferHost { playerId }`                                                    | Host makes another player in the room the host                                                       |
| `start {}`                                                                     | Host starts a game, or plays again from the results                                                  |
| `action { action }`                                                            | A game move (an answer, "next"), validated by the game's own schema                                  |
| `backToLobby {}`                                                               | Host returns everyone to the lobby to change settings                                                |
| `quitGame {}`                                                                  | Quit the running game but stay in the room for the next one                                          |
| `rejoinGame {}`                                                                | Go back into the running game after quitting it, with the score kept                                 |
| `chat { text, replyTo? }`                                                      | Say something in the room chat, in answer to another message with `replyTo`                          |
| `chatReact { messageId, emoji }`                                               | React to a chat message, in place of your last reaction to it; null takes it off                     |

| Server → Client                                        | Purpose                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `welcome { playerId, sessionToken, room, serverTime }` | Joined. Includes the full room snapshot                                         |
| `room { room }`                                        | Players, host, who's online, phase or settings changed                          |
| `pong { t, serverTime }`                               | Reply to `ping`                                                                 |
| `error { code, message }`                              | Something was rejected, with a message for the user                             |
| `game { view }`                                        | This player's view of the game from `viewFor`, including live standings         |
| `screen { room, view, serverTime }`                    | What a television shows: the room without its chat, and `screenViewOf`          |
| `chat { message }`                                     | A chat message: a new one, or one already sent as it is now, with its reactions |

A television has no player, so it takes no place in the room and doesn't keep it open. Its view (`packages/game-core/src/screen.ts`) is the same few fields for every game: standings, progress, the round's clock and who has answered. The questions are left out on purpose; players have them on their phones. A room can be on up to 10 screens, and players are told when one starts showing it.

The protocol has a version number, so an old client gets a clear "please refresh" message instead of breaking. When a room can't be used (it doesn't exist or has expired, the client is out of date, or the player opened it somewhere else), the server closes the connection with a specific close code and the client shows a message instead of reconnecting.

### Reconnection

On first join the server issues a random `sessionToken`, which the browser keeps in `localStorage` for a day. If a phone locks, the network drops or the tab is closed and reopened, the client reconnects with backoff and sends the token. The room restores that player's place: same player, same score, same question. Opening the same room in a second tab moves the player there, and the first tab says so.

Without the token, a returning player is still the same player, with their place, score and tonight's wins:

- **Known by their browser or account.** The browser's guest ID, or the account they're signed in to, finds their place (`placeOf`), whether they're offline or their old connection hasn't dropped yet. Someone using one account on two devices under two names keeps two places. Players who left or timed out are remembered (`former`) and come back under the same player ID; someone an admin removed isn't.
- **On a browser the room doesn't know,** the nickname alone proves nothing, so it never hands over the place. If that player is offline, or hasn't been heard from for 20 seconds, the join screen offers **That's me, let me back in** (`join` with `claim`). The host sees "Tolu wants back in. Is it them?" on whatever screen they're on and answers with `answerClaim`; while the host is away, anyone in the room can.

Someone who came back as a new player anyway (another phone, another name) has a row for each in tonight's standings. The names alone don't say they're one person, so the host does: **Someone listed twice?** in the lobby's Host Options adds the rows they pick into one (`combineScores`), and later wins under any of those players go to it (`sameAs`).

**Opening the site** (`/` or `/games`) takes a player straight back into the room they're in (`ReturnToRoom`): the last one in this browser, or for someone signed in, the one their account is in on any device (`GET /api/me/room`, from `account_rooms`). It offers the bar instead when the room is open in another tab or device, when they're alone in it with no game running, or when they moved to another page themselves. Leaving the room, or hiding the bar, ends it.

## Fair timing and scoring

**The server holds the answers.** Nothing a player shouldn't know yet is ever sent to their browser. The server checks every answer.

**Answer choices are shuffled per room** on the server, so the correct answer isn't always in the same position.

**Timing doesn't punish slow connections.** Measuring purely on the server would count each player's network delay as thinking time, which is unfair when one player is on the other side of the world. Instead:

1. The client measures how long the question was on screen before the tap (`clientElapsedMs`, using `performance.now()`).
2. The server measures the time between sending the question and receiving the answer.
3. The server accepts the client's time if it's at most 1.5 seconds faster than its own measurement, which covers network delay on a slow connection. A faster claim is raised to that limit, and a slower one is capped at the server's time.

**Simultaneous starts.** For games where everyone must see something at the same moment (the quiz's first question, Reaction's options, Memory's reveal), the server sends the content slightly ahead with a start time in server time. Each client works out its clock offset from `ping`/`pong`, keeping the estimate from the fastest recent round trip, and reveals the content at that moment. A player on a slow connection sees the question at the same instant as everyone else instead of a few hundred milliseconds late.

**No early hints.** Nobody sees anyone else's score until they've finished their own game, so a jump in someone's score can't give an answer away.

**Speed scoring** (in `game-core`, easy to tune). Classic gives the full base points for every right answer:

```
points = correct ? round(base × (0.5 + 0.5 × (1 − elapsed / timeLimit))) : 0
base   = 1000 (easy) · 1250 (medium) · 1500 (hard)
```

A correct answer earns between 50% and 100% of the base points, depending on speed. A wrong answer or a timeout earns 0. Ties are broken by total time taken.

## Content bank

Game content is prepared ahead of time and stored, not written while players wait. That keeps games starting instantly, keeps the cost fixed however many people play, and means everything has been checked before anyone sees it.

Each game that needs content gets its own set: quiz questions first, then Word Rush's words (see [Word Rush](#word-rush)), group sets (Connections), Impostor's secret words (see [Impostor](#impostor)), How Well Do You Know Me?'s question packs (`packages/content/src/howWell/`, one file per pack: Couples, Best friends, Family, Friend group, at least 50 each, every question with four choices and `{name}` where the subject's nickname goes), and later prompts for the other social games (Most Likely To, Would You Rather, Predict Me). Mind Reader's secrets live in `packages/content/src/mindReader/`, one file per topic (each secret with a level, an answer, aliases, five clues and a fun fact); a game asks for one per round at its level plan (`mind-reader-secrets`), drawn like quiz questions and tracked as seen under `mind-reader`. Its clues are revealed by `tick`, so `viewFor` only ever holds the clues already shown, and the answer only from the reveal. Emoji Decoder's puzzles live in `packages/content/src/emojiDecoder/`, one file per category; a game asks for one per round at its level plan (`emoji-puzzles`), drawn like quiz questions, each with three wrong answers from its category for Easy's multiple choice, and tracked as seen under `emoji-decoder`. Word Chain draws a starting word (`word-chain`); its Category Chain lists live in `packages/content/src/categories/`, and its English word list is the `an-array-of-english-words` package, imported dynamically by the room (`loadEnglishWords`) so it costs nothing until a Word Chain game takes an action. Category Clash draws a category and a fair letter per round (`category-clash`) from the same category lists, the least used categories first, climbing in level for solo games; only the answers for that letter go into the game's state. Most Likely To's prompts live in `packages/content/src/prompts/most-likely-to.json`, at least 60 in each of four packs (Classic, Family, Work, Couples); a game asks for one per round from its pack (`most-likely-to-prompts`), drawn the same way as questions, and players' seen prompts are kept under `most-likely-to`. Tests check each pack's size, that no prompt repeats or near-repeats another, and a list of words no prompt may use.

### Where questions live

The questions are JSON files in `packages/content/src/questions/`, one per category, bundled with the Worker. At a few thousand questions that is small, fast and needs no database. Every change goes through a pull request, so each new question gets reviewed and tested before it ships.

What changes while the site runs lives in D1 instead: which questions each player has seen, reports that take a question out of play, and questions admins edit or add from the **Content** page (`custom_questions`). A row with a shipped question's ID replaces it; any other ID is a new question. Games, reports and the topic counts all read the shipped bank with those rows applied (`loadBank`), which each Worker reloads at most every 15 seconds, so an edit reaches new games within a minute; if D1 can't be reached, games fall back to the shipped bank. Admin edits pass the same checks as the shipped bank (limits, four different answers, no giveaways, Bible and Quran references, no near-duplicates in the category or repeats of another category's fact). To make an edit permanent, copy it into the category's JSON file through a pull request and then undo the edit. That gives the benefits the original plan wanted from moving the whole bank to D1 (no redeploy to retire a bad question, no repeats) without moving the questions themselves, which only pays off at many thousands. The room draws questions through a single `drawContent` function, so moving the bank later wouldn't change the rooms.

A lint rule blocks the web app from importing `packages/content`, so answers can never end up in the browser.

### Drawing a question set

- **Avoiding repeats.** Each room remembers the last 300 questions it used, and each player's questions from the last 60 days are kept in `seen_questions`, under their account or, for guests, the random guest ID their browser sends. When a game starts, the draw ranks the pool: questions the room hasn't used and no player has seen come first, then ones fewer of the players have seen, then the ones seen longest ago. Ties are broken by the game's seed, and the chosen set is shuffled. A guest's history moves to their account when they sign up.
- **The pool sets the limit.** Every category has 60 questions per level, so three of the longest games fit before anything comes back, and the ranking then brings back the ones seen longest ago.
- **Reporting.** Every question in the end-of-game review has a "Report this question" link with four reasons (wrong answer, unclear or a typo, out of date, offensive) and no free text, so there's nothing to moderate. Reports go to `question_reports`, one per person per question (by account, or the guest ID), tied to a fingerprint of the question's wording and answers. Once 3 people report the current wording, the question is left out of new games, with no redeploy. Editing a question changes its fingerprint, so a fixed question comes back with a clean slate; one that's fine as it is can be kept, or a bad one retired for good, from the admin **Reports** page (or the **Keep a reported question** workflow). Reported questions, their reasons and their status are listed at the end of the **Site stats** report. Reports are rate-limited to 20 a minute per address and deleted after a year.
- **Stale facts:** time-sensitive questions are re-verified on a schedule, and retired if they no longer hold ("Who won the last World Cup?").

### Quality checks

Every question in the bank must pass these checks, which run as tests on every push:

- **Shape:** four choices, length limits, a known category and level, and a verse reference for Bible questions or a reference for Quran questions.
- **No giveaways:** all four choices are different, and the answer doesn't appear in the prompt.
- **No duplicates:** within a category, no two questions share a prompt. Two questions with the same answer and prompts at least 70% similar (by character trigrams) also count as the same question. This keeps "Which river flows through Cairo?" and "…through Baghdad?" apart while catching rewordings.
- **No repeats across categories:** a fact belongs to one category. Across categories the bar is lower, the same answer and prompts at least 50% alike, because a player who plays both would get it twice.
- **Enough to play:** at least 60 questions at every level of every category, three of the longest games' worth.

### Adding questions

New questions are written in batches and fact-checked independently before they ship: someone who didn't write a batch reviews every question as a skeptic and fixes or replaces anything doubtful. The tests above then gate the commit. The full standard, including the format, the rules and what to avoid in each category, is in [QUESTIONS.md](QUESTIONS.md).

Admins can also upload a whole batch at once from the **Content** page (**Import file**, a JSON or CSV file in the bank's own row shape). `POST /api/admin/questions/import` checks every row with the same rules as a question typed by hand: rows that fail come back with their row number and what to fix, rows that repeat what the bank or an earlier row already asks are skipped rather than refused, and everything that passes is stored in `custom_questions` beside single additions under ids that continue the category's own numbering — an import joins `bible-510` as `bible-511` rather than restarting at 1 — with one line in the admin log.

### Starter set

The launch bank had 740 questions: 140 Bible, and 60 (20 per level) in each of the other ten categories. Each set was written, then reviewed by a separate fact-checker that assumed nothing. That review changed 28 questions, mostly tightening explanations, removing a second defensible answer, or replacing questions that were too easy for their level.

The bank then grew to 1,980: 180 in every category, 60 per level. The new questions went through the same two steps, with each category's writer and fact-checker working separately. The fact-checkers changed or replaced about a fifth of them: removing claims in explanations that couldn't be confirmed, swapping wrong choices that could also be defended, rewording anything that depended on the translation (Bible) or could go out of date, and cutting facts another category already asks. The same pass removed 22 older questions that repeated another category's, such as "What is the chemical symbol for gold?" in both Science and General knowledge.

Quran was added later as a twelfth category with 180 of its own, 60 per level, every question carrying a reference: an ayah where the answer comes from the Quran itself, or a named source such as Ibn Ishaq for the Sira. That took the bank to 2,160 across twelve categories. The Bible category has since been expanded from 180 questions to 510 (170 per level), taking the bank to 2,490.

## Accounts

Anyone can play their first game as a guest with just a nickname. After that they need an account, which also adds the features that need a lasting identity:

- **Friends:** add friends by username or with an invite link.
- **Pings:** tell a friend you're free to play. They get a notification with a link to your room ("Tolu wants to play. Join K7QX2M").
- **History and stats:** every game you've played, your wins and losses against each friend, your best at each game and your streak of days played.
- **Group leaderboards:** save a friend group ("Game night crew") and see who tops each category across the games you've played together.

Guests appear in results like everyone else, but nothing is saved for them.

### The free game

Each browser gets one game without an account, ever, in any room, alone or with others. After it, the player signs in before they play another (`mustSignIn` in `game-core`'s `room.ts`).

- **What uses it up:** a game played to its end. Quitting one, or a host ending it for everyone, doesn't. When a game finishes, the room marks its guests (`freeGameUsed`) and adds their browsers to `free_games`, as a one-way code of the guest ID. Every new join and every start checks that table, so another room doesn't give another game. A cleared browser or a private window does; nothing on the server can tell those apart from a new visitor.
- **The room decides, not the page.** `startGame` leaves out anyone who must sign in, and refuses (`sign_in_required`) if that's the host. `mustSignIn` in the room snapshot is what the page shows it from: a bar on the results, a prompt when the next game comes round (`ui/SignInDialog.tsx`), and a "Signing in" badge on their seat.
- **Nobody waits for them.** The host can start without them. They stay in the room with their place and scores, and someone who signs in while that game runs goes into it if the room allows late joins, or else into the next one.
- **Signing in** with a passkey happens in the room: one press makes an account named after their nickname. The page then opens a new connection (`refreshAccount`), since the server reads the sign-in when a socket opens, and the same player comes back with the account on them. Google leaves the site and comes back to the room through `next`.
- **Who it doesn't apply to:** everyone in a room whose host has Pro (`proHost`, set as the host comes in or a game starts, and kept for the life of the room, like its size), so a class or a church needs no accounts; everyone, while admins have paused sign-ups; and tests by link and the daily puzzles, which aren't rooms.
- If the database can't be reached, a guest plays on: an extra free game is better than a room that won't start.

### Identity

- A **player** exists inside one room. A **user** is an account. When a signed-in player opens a room's WebSocket, the Worker checks their session cookie and passes their user ID and username to the room in a header it always rebuilds itself, so a client can't claim to be someone else. It only does this for connections from our own pages, because browsers send cookies with WebSocket upgrades from any site.
- The room records the account on the player. Other players see only the username, never the user ID. Game modules don't know the difference between guests and accounts.
- Each browser also keeps a random **guest ID**, sent when joining. **Signing up or signing in** moves games played with that guest ID in the past week onto the account, so the game that convinced someone to sign up still counts.

### Sign-in

Sign-in is by **passkey**, the phone or computer's screen lock (face, fingerprint or PIN), or by **Google** — never a password. There's nothing to remember, nothing to reset, no email service, and nothing phishable stored on the server.

- The WebAuthn ceremony is verified with **SimpleWebAuthn**, a widely used library, rather than hand-written crypto. Challenges are stored for five minutes and deleted on first use.
- Passkeys are discoverable, so signing in needs no username: the browser offers the accounts it has.
- Passkeys sync across a person's devices (iCloud Keychain, Google Password Manager). For a device that doesn't sync, a signed-in user can add another passkey.
- A session is a random 256-bit token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. The database stores only its SHA-256 hash. Sessions last 60 days and are extended when used.
- Requests that change anything must come with our own `Origin`, which blocks cross-site request forgery.

**Sign in with Google** is the second way in (`google.ts`). There are still no passwords anywhere.

- A hand-written OAuth 2.0 authorization-code flow with PKCE: `GET /api/auth/google/start?mode=signin|link&next=/path` stores the flow (PKCE verifier, mode, `next`, and for a link the signed-in user) in `auth_challenges` under a random `state`, sets that state in an `HttpOnly` `__Host-` cookie for ten minutes, and redirects to Google. `GET /api/auth/google/callback` needs the `state` to match the cookie, takes the flow out of the table (used once), swaps the code at `oauth2.googleapis.com/token`, and reads `sub`, `email` and `email_verified` from the id_token. That token came straight from Google over TLS, so its signature isn't checked, but its `aud`, `iss` and `exp` are. An unverified email is refused.
- A Google account is found by Google's stable `sub` (`google_identities`), **never by email**: a typed email isn't proof of anything, so matching on it would let anyone claim someone else's account. A `sub` nobody has linked may be the wrong account, so the callback makes nothing: it keeps the identity for 30 minutes in `auth_challenges` (kind `google_new`, found by an `HttpOnly` cookie) and sends them to `/account?google_new=1`, which asks if they have used Whizard before. Someone who has signs in with their passkey and the Google account is linked to it (`POST /api/auth/google/new/link`), or picks another Google account; someone new creates the account there (`POST /api/auth/google/new`: username from the Google name, with a number on the end if taken; display name from the Google name; no photo). One Google account per Whizard account and the other way round.
- Signed-in players link Google from Settings → Sign-in, and can unlink it while a passkey remains; the last passkey can be removed while Google is linked. Google-only players can add a passkey from the same place. Right after a passkey sign-up the profile suggests linking Google, once.
- The browser remembers the username last signed in and how (`LastSignIn`), and shows it wherever someone signs in, so they come back the same way. In a room, someone it remembers is offered their passkey before a new account.
- Accounts nothing was ever done with (`UNUSED` in `adminUsers.ts`) are left out of the admin account totals and listed under "Never used".
- `next` is only ever a path on this site. The redirect URI is built from the request's origin, so production, the PR preview worker and localhost all work. The callback adds `?google=linked` or `?google_error=<code>` to the page it returns to, which shows a toast and tidies the address (`ui/GoogleResult.tsx`).
- `GOOGLE_CLIENT_ID` is a plain var in `wrangler.jsonc`; `GOOGLE_CLIENT_SECRET` is a Worker secret, pushed by CI from the GitHub secret of the same name. Without both the button is hidden (`GET /api/auth/google`). Locally, put both in `apps/server/.dev.vars`. Starts and callbacks are rate-limited per address (`AUTH_LIMIT`).

### The address

Whizard lives at **whizard.xyz**. It's a custom domain on the `whizard` Worker, added in the Cloudflare dashboard (Worker → Settings → Domains & Routes) and deliberately not in `wrangler.jsonc`: PR previews deploy from the same file under another name and would take the domain from production. Deploys leave it alone.

The first address, `whizard.aristhegf.workers.dev`, serves the same Worker, and its pages send browsers on to the same path at the new one (`apps/web/src/moving.ts`, `apps/server/src/move.ts`). A plain redirect would lose what browsers keep per address, so the page posts it over in a form: everything in `localStorage` (guest ID, open rooms, avatar and so on), and a one-time code, good for two minutes, that the new address swaps for a session.

- The new address only accepts that post with the old one's `Origin`, which other sites can't fake, so nobody can plant their account or details in someone else's browser.
- Only a browser's first move brings anything. Later visits through old links just go to the page, so signing out here isn't undone by a sign-in left there. Anything already at the new address wins, except that open rooms from both are kept.
- The old page first asks the new address's `/api/health`. If it can't be reached (some schools and offices block newer domains), the player stays on the old address, which works in full. A tab that stayed asks again after five minutes, on its next load or when the player comes back to it on a browsing page. Home-screen apps installed from the old address stay there too.
- **Passkeys** made at the old address only work there. The new sign-in page links to **Use your old passkey**, a page at the old address that signs in and comes back signed in.
- **Pings** turned on at the old address keep arriving. Turning them on at the new one, or signing out there, drops the old subscription.

The old address has to stay up for as long as anyone might have an old link or passkey.

### Recording results

When a game finishes, the room saves one match record to D1: the game, category, level and mode, and each player's placing, score and correct answers (and, for Reaction, their fastest tap), with their user ID or guest ID. The room keeps a roster of who started, so a result is saved even if someone closes the tab before the end. Players who quit mid-game aren't included.

Stats, head-to-head records and leaderboards are all queries over these records, so new stats can be added later without touching any game. History shows your own correct answers but only other players' placings and scores.

`GET /api/me/stats` (`playerStats` in `matches.ts`) gives the profile its numbers: games, wins (first place in games with at least one other player) out of those games, each game played with its wins and its best, and the streak.

- **A game's best.** The quiz's is the topic with the most answers right. Jigsaw, Connections and Logic have the fastest solve: no player's own time is stored, but a solo game that was solved to the end (`correct` equals `rounds`) lasts exactly as long as that player took, so it's `finished_at - started_at`, counting the few seconds of countdown at the start. A game with others lasts until the last one finishes, so it's never timed. Without a solved solo game, and for Word Rush, Spot It and Memory, it's the most points in one game. Reaction's is its fastest single tap, the fastest of those across your games (`best_ms`, kept with the match, shown as "Fastest reaction" and in the history row); with no recorded tap, the points count instead.
- **The streak** is the days in a row with at least one finished game, up to today or yesterday, and the longest run ever. Days are counted in the viewer's time zone: the page sends how many minutes its clock is ahead of UTC (`?tz=`), and without it they're UTC days.

These queries are unit-tested against the real migrations in an in-memory SQLite database (`testDb.ts`, using Node's `node:sqlite` behind the few D1 calls the server makes).

A daily scheduled job deletes expired sessions and, after the week-long claim window, removes guest IDs. Games that no account holder played are deleted at that point.

```sql
users           (id, username, display_name, show_explanations, pause_after_answer, pings,
                 quiet_start, quiet_end, time_zone, created_at)
passkeys        (id, user_id, public_key, counter, transports, name, created_at, last_used_at)
sessions        (id /* token hash */, user_id, created_at, expires_at)
auth_challenges (id, kind, challenge, data, expires_at)
google_identities (user_id, sub UNIQUE, email, linked_at)
matches         (id, game, category, difficulty, mode, rounds, player_count, started_at, finished_at)
match_players   (match_id, placing, user_id, guest_id, nickname, score, correct)
free_games      (browser /* hash of a guest ID */, played_at)
friend_requests      (from_id, to_id, created_at)
friends              (user_id, friend_id, muted, last_pinged_at, last_ping_room, created_at)  -- one row each way
friend_groups        (id, owner_id, name, created_at)
friend_group_members (group_id, user_id)
push_subscriptions   (endpoint, user_id, p256dh, auth, created_at)
server_keys          (name, value, created_at)                  -- the VAPID key pair
```

Schema changes are numbered SQL migrations in `apps/server/migrations/`. CI applies new ones before each deploy; `pnpm dev` and the browser tests apply them to the local database.

### Friends and groups

- **Adding a friend** sends a request by username, from an invite link (`/add/username`), or from the results screen after playing with someone signed in. Asking someone who already asked you makes you friends straight away. Removing works from either side and also clears any pending request.
- A friendship is stored as two rows, one each way, so each person keeps their own settings for the other, such as muting their pings.
- **Head-to-head records** come from games you both finished: whoever placed higher won that game.
- **Profiles.** Each player has a page at `/u/username` (`PlayerScreen.tsx`, `GET /api/users/:username/profile`), opened from a friend in the friends list or on your profile. Anyone signed in sees only the name, avatar and username, with Add friend, Accept or Requested. A friend's page adds "Friends since", Ping to play (the same as Ping on the friends list), a ⋯ menu to mute their pings or remove them, your record against each other, their games, wins and the game they play most, and your last 10 games together, each with who did better. The invite link `/add/username` still works as before.
- **Groups** are saved sets of friends, like "Game night crew". Every member sees the group; only the person who made it can rename it or change who's in it, and only their friends can be added. The **group leaderboard** counts games where at least two members finished together, overall or for one category, and the member who placed highest among them wins that game.

### Tests by link

A test (`/tests`, `apps/server/src/tests.ts`) is a set of questions with a time limit and a closing time, taken alone from `/t/:id` by anyone who has the link. No account: people type their name, and a name can take a test once.

- **The questions are copied** into the `tests` row when it's made, so later edits to a topic or bank don't change a test under way.
- **Marking is on the server.** Each try has its own seed, which orders the questions and choices; the browser gets them with nothing to say which is right, and answers are marked at every save. A phone that dies still leaves a score, and time running out ends a try by itself (15 seconds' grace for answers in flight).
- **Coming back.** The browser keeps the try's ID, a secret key and the answers in `localStorage`, so a reload carries on. The organiser can delete a result to let that name start again.
- **Leaving the page.** The browser counts how often someone leaves the test (another tab, app or window, a locked screen, or closing it) for 3 seconds or more, and for how long, and sends the totals with the answers. The organiser sees them; people are told before they start. It is a hint, not proof: a browser can be made to lie, and a call looks the same as a search.
- **Limits.** How many people may start comes from the organiser's plan (below). Their own questions, the CSV and each person's answers need Pro.

`/organisations` explains tests and live quizzes to schools, churches and teams.

### Pro and sizes

`packages/protocol/src/plans.ts` has the prices. Free covers 20 people in a test; Pro covers 50, and every further 50 (or part) costs one more monthly price. `pro_memberships.people` keeps the size. Changing size keeps the worth of the time left. The same size covers live rooms, up to 200 (`MAX_ROOM_PEOPLE`, the largest tested).

One payment gives one month and doesn't renew. Bachs sends its webhook more than once, so a payment is known by its checkout ID and counts once. Without `BACHS_WEBHOOK_SECRET` (a Worker secret) the webhook answers 503 and no payment is credited.

### Big rooms

A room holds 20 people (`MAX_PLAYERS`) unless a host has Pro. Its `limit` is set when it's made and looked up again when the host connects or the role is handed over (`fitPlan`), and it only goes up, so a room never shrinks under the people in it.

- **Which games.** Games where everyone plays at their own pace set `crowd` (Quiz, Word Rush, Emoji Decoder and Spot It, but not their Elimination). Any other game takes its first `maxPlayers`; the rest of the room watches, and the lobby tells the host so.
- **Who hears what.** Up to 20 people, every change goes to everyone at once. Above that, sending every score to everyone on every tap would be tens of thousands of messages a question. So a move or an arrival reaches at once only the players whose own screen it changes (`screensChanged`, from the game's `movedOn`), and everyone gets the new scores together up to 2 seconds later (`flush`). The list of who's in the room goes out only when it has changed, and at most every 10 seconds during a game.
- **On screen.** The lobby, the boards during a game and the television show the first few and count the rest. The results list everyone.
- **Joining together.** A whole school can share one address, so `JOIN_LIMIT` allows 1,000 connections a minute from one.

### Notifications

A **ping** tells a friend you're in a room and want them to join: "Ada wants to play. Tap to join room K7QX2M." Tapping it opens the room. In the lobby it's behind **Ping Friend** in the invites, which opens the host's friends, each with Ping.

- A ping reaches a friend **two ways**. On Whizard itself: the room is kept with the ping (`friends.last_ping_room`, for 15 minutes), and any page the friend has open asks for waiting pings every 20 seconds and when it's looked at again (`GET /api/pings`, `ui/PingInbox.tsx`), showing "Ada wants to play" with Join along the top; this needs no permission, so it's what makes sure a ping arrives. And as a notification, on the devices they turned pings on in, for when Whizard isn't open. The sender sees "Pinged" either way; pings off, quiet hours and muting hold back both.

- Pings use **Web Push**, which works in current browsers, including on iPhone once Whizard is added to the home screen (the site has a web app manifest and icons for this). A small service worker (`/sw.js`) shows the notification and opens the room; it caches nothing.
- Each browser that turns pings on stores a push subscription. The server encrypts and signs each ping itself (with PushForge, which uses Web Crypto and runs in Workers) and sends it straight to the browser's push service. Subscriptions the push service reports as gone are deleted.
- The signing key pair (VAPID) is generated by the server on first use and kept in D1, so there's no secret to set up. Only the public half is ever sent to browsers.
- Only endpoints on the browsers' own push services are accepted, so the server never posts to an arbitrary URL.
- You can ping from the lobby, or from your friends list, which opens a new room and pings from there. One ping per friend per minute.
- The person being pinged decides: they can turn pings off entirely, mute one friend, or set quiet hours, which are checked in their own time zone. The sender only learns that a ping couldn't be delivered, not why.

A native app later registers with the same system, so pings work the same way there.

### Privacy

Accounts mean storing personal data, so they launch with a plain-language privacy policy (`/privacy`), a minimum age of 13 confirmed at sign-up, a JSON download of everything stored, and account deletion. Deleting removes the account, passkeys, linked Google account, sessions and settings; the player's rows in other people's games become "Former player" with no link back.

## Site stats

The home page shows two live numbers, "visitors so far" and "here now", and `/stats` shows the fuller picture for the last 7, 30 or 90 days: visitors, visits, page views, rooms created, games played and average visit length, a chart of visitors and games per day, and top pages, sources, countries, topics, devices and game modes.

- **Presence.** Every open tab keeps one small WebSocket to a single `Presence` Durable Object (`/api/presence`). "Here now" is the number of different visitors with a socket open, sent to everyone at most every 2 seconds when it changes. Tabs send `ping` every 30 seconds, which Cloudflare answers without waking the object; once a minute it closes sockets that have been quiet for 150 seconds, so phones that dropped off don't linger. A tab in the background disconnects after 2 minutes and reconnects when it's shown again.
- **Visits.** A socket's first message (`hello`) carries a random visitor ID the browser keeps (separate from the guest ID used in games), the page, the device type from the screen width, and the source: `utm_source` if the link has one, else the referring site. The Worker adds the country from Cloudflare and the visitor's network: the whole IPv4 address, or the first half of an IPv6 one.
- **Recognising people.** The presence object turns the network and the browser's user agent into a one-way code, an HMAC with a secret kept in `server_keys`, so the address is never stored and the code can't be reversed. A visit is from a known person if either the browser ID or the network code has been seen; only when neither has is it a new visitor. So a private window, cleared storage or a script making up IDs from one connection counts once, and "here now" counts people, not IDs. Network codes match for 30 days after they were last seen (addresses get reassigned) and are then deleted. Mobile networks put many phones behind one address, so two people on the same network with the same phone and browser can be counted as one: the numbers lean low rather than high. Crawlers and headless browsers are never counted.
- **Storage.** `visitor_people` has one row per person with their first and last day, which gives unique counts for any range; `visitor_browsers` and `visitor_networks` map browser IDs and network codes to people. Everything else is a daily total in `daily_counts` (`day`, `metric`, `count`); breakdowns use a prefix such as `page:games`, `topic:bible` or `source:whatsapp`. Rooms, games (started and finished, players, topic, mode), accounts and pings are counted where they happen. A failed stats write is logged and never breaks the thing being counted.
- **Reading them.** `GET /api/stats?range=7|30|90` builds the page's numbers in three queries and caches them for two minutes. For the raw tables, run the **Site stats** workflow in GitHub Actions; it prints every total and breakdown to the run summary.
- To share a link and see how it did, add a campaign tag, e.g. `?utm_source=whatsapp`.

## Admin dashboard

`/admin` is for accounts marked as admin (`users.is_admin`), set with the **Admins** workflow in GitHub Actions (a username, then grant or revoke). The page checks the signed-in account, and every `/api/admin/*` request checks it again on the server, so the page being public does nothing on its own.

- **Dashboard.** Five headline numbers for the last 7, 30 or 90 days, each compared with the period before: games played, unique players, rooms created, completion rate (finished games over started ones) and average players per room. Below them: games per day, live activity, the most played games and topics, players per game, retention (the share of new players who came back 1, 7 and 30 days later), countries, and room behaviour (invites, join rate, rematches, rooms nobody else joined). The panels sit on one 12-column grid, so their edges line up row to row at every width. The menu shows how many reported questions are waiting. Numbers refresh every minute, the activity feed every 15 seconds.
- **Where the numbers come from.** Most are daily totals in `daily_counts`: `room_joins`, `rooms_shared` (a second player joined), `games_started`, `rematches`, `invites` (a copied or shared invite link), and `game_size:<bucket>` for finished games. Unique and returning players come from `player_days`, one row per player (account, or guest ID) per day they started a game, kept 400 days. The activity feed is `activity`: short events like "room created" or "game finished" with no names, deleted after 7 days.
- **Reports.** Reported questions with their reasons and counts, for the current wording only. **Keep** puts a question back in play, **Retire** takes it out for good (`question_retired`), **Reopen** undoes either. Every decision is written to `admin_log`.
- **Users.** Every account with its games, wins (first place in games with two or more players) and last day played, searchable by username or name and sortable by newest, most games or last played, 50 at a time. **Suspend** sets `users.suspended_at` and deletes the account's sessions: it's signed out everywhere, can't sign in (`account_suspended`), and is hidden from friend search and the public leaderboard. **Unsuspend** undoes it. **Delete** runs the same deletion as a player deleting their own account. Admins can't be suspended or deleted here; revoke the role first.
- **Staff.** A smaller role than admin (`users.is_staff`), given and taken away by username at **Staff** (`/admin/staff`). Each member of staff has their own permissions, which an admin ticks there (`users.staff_can`, a JSON list of `STAFF_PERMISSIONS`; NULL is the starting set `NEW_STAFF_CAN`: add photos and people, create categories, read the analytics). The others are renaming categories, setting how hard people are, moving people to another category, changing the names that count for a person, and removing photos, people and empty categories. In `/admin` staff see only the pages and buttons they have a permission for. An endpoint is opened to staff by `requireStaff(context, …)` with the permissions that let them in; every other one calls `requireAdmin`, which turns them away, so a new admin endpoint is closed to staff unless it says otherwise. Taking someone off the staff and adding them back starts them afresh. A renamed category keeps its id, so people and open rooms aren't touched; for one that ships with the code, the new name is a `whose_eyes_categories` row with its id. The page shows admins how many photos each member of staff added today, this week (from Monday) and this month, in the admin's own time zone, a chart of 30 days and the latest 24 photos. It counts `whose-eyes:add` and `whose-eyes:photo-add` in `admin_log`, so photos taken out later still count, and these staff entries are left out of **Admin Activity** in Settings. It also lists the latest 20 things each of them did (photos, people, categories, joining and leaving). **Invites:** an admin can invite an email address instead (`staff_invites`). The link, `/staff-invite?code=…`, works once for 7 days; whoever opens it signs in or signs up and activates the role on that account. Only the code's hash is stored, and the row with the address is deleted when the invite is used, cancelled or expired. `email.ts` sends it through Resend from hello@whizard.xyz when the `RESEND_API_KEY` Worker secret is set (pushed by the `deploy` job from the Actions secret); without it, or if sending fails, the page gives the admin the link to pass on.
- **Goals.** The team's goals for a year (`goals`, one per year and metric), set and changed at `/admin/goals`. Each has four targets, where to be by the end of each quarter, and the last is the goal for the year; typing that one fills in the others at 10%, 30% and 60% of it, which can be changed. Targets live in D1 only, never in the code. New visitors and games started are summed from `daily_counts` since 1 January. Accounts in use (the same rule as **Users**), paying Pro members (free Pro left out) and followers are totals, so `metric_days` keeps one a day: the nightly run saves accounts and Pro, and the climb starts from the last total before the quarter, or the first one in it. A goal's colour is how it stands against an even climb to the current quarter's target (`goalMaths.ts`): green at or above it, amber with at least three quarters of it done, red below that; today isn't held against it. Follower counts for YouTube and X are read every night (`followers.ts`) when the `YOUTUBE_API_KEY` and `X_BEARER_TOKEN` Worker secrets are set, which the `deploy` job pushes from the Actions secrets of the same names; any other count is typed in on the page. TikTok (`tiktok.ts`) only gives the count to an app our account has let in: with `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` set the same way, the page shows **Connect TikTok**, which an admin presses once, signed in to our TikTok. The app needs Login Kit, the scopes `user.info.basic` and `user.info.stats`, and the redirect address `https://whizard.xyz/api/admin/tiktok/callback`; its sandbox is enough for an account we own. The refresh token is in `server_keys` and changes every time it is used. Admins only.
- **Rooms.** Rooms open right now, from `live_rooms`. Each room writes its row whenever something shown there changes (players, who's connected, the phase, the game settings), not on every answer, and deletes it when it closes; the nightly clean-up removes any row not updated for a day. **Close room** tells the room's Durable Object to send everyone away with close code 4403 ("This room was closed by Whizard.") and delete itself.
- **Analytics.** The public stats page's detailed visitor numbers for 7, 30 or 90 days, with the period before for comparison: visitors, new visitors, visits, page views and average visit length; visitors per day; new and returning visitors, visits per visitor and sign-ups; top pages; and, for new visitors, sources, countries and devices; plus the topics and modes played.
- **Moderation.** Admins keep a list of blocked words (`blocked_words`), each matching as a whole word or anywhere inside a name. Room nicknames, usernames and account names at sign-up, profile names and group names are all checked; a name using one is refused with "That name isn't allowed here" and counted as `names_refused`. The check undoes accents and look-alikes (0 for o, 4 or @ for a, $ for s), reads spaced or dotted letters as one word, and squeezes repeated letters, so "T r 0 o l l" matches "troll". The same matcher is in `@whizard/protocol`, so the page can test a name. Chosen names go to `recent_names` for 7 days; the page lists them, flagged ones first, matched against the current list, so blocking a word also flags names already in use. **Remove from room** has the room's Durable Object close that player's sockets (close code 4406, "You were removed from this room by Whizard.") and take them out of the room; **Reset name** sets an account's name to its username or a group's to "Group". Returning players keep their nickname when they reconnect.
- **Settings.** Site switches in `site_settings`, read through `siteSettings` (each Worker reloads them at most every 15 seconds, and falls back to everything open if D1 can't be reached): an announcement shown across the top of every page except rooms (served by the public `GET /api/site`; a visitor can close it until there's a new one), **Pause new rooms** (`POST /api/rooms` answers 503 "New rooms are paused", except for the deploy's smoke test; open rooms carry on) and **Pause sign-ups** (new accounts are refused; signing in and guests still work). Admins can make another account an admin by username or take the role away (not their own), so the **Admins** workflow is only needed for the first one. The page lists the latest 50 entries of `admin_log` in words.
- Every admin action (report decisions, suspending, deleting, closing a room, question edits, blocked words, removed players and reset names, settings and admin changes) is written to `admin_log`.
- **Questions.** The bank in play by topic and level, with any level under 30 marked (players see repeats sooner there); the hardest questions (fewer than half right) and the easiest (three in four or more), once a question has 5 answers; and a level check for questions with 10 answers whose share right doesn't fit their level, such as an easy question under 40%. The numbers come from `question_stats` and `question_wrong_picks`: when a game finishes, each question's answers, correct answers, timeouts and the wrong answers picked are added for its current wording, so editing a question starts its numbers again. They're totals, with nothing about who answered.
- **Content.** Browse and search the whole bank by topic, level and status (added, edited, out of play), sorted by ID, hardest first or most played. The editor changes a question's wording, answers, level, sub-topic, explanation and reference; **Undo my edits** puts a shipped question back, **Delete question** removes an added one, and the question can be taken out of play or put back. It shows how the question has played, including the wrong answers picked most, and the shipped wording next to an edit.
- **Games.** Every game in the catalog with its finished games over 30 and 7 days; games that exist can be turned off (`games_off`), which stops new rooms for them while rooms already playing finish. **New Room Defaults** (`quiz_defaults`) set the topic, level, number of questions, mode and time a quiz room starts with; a topic someone picked on the topics page still wins, and hosts can change anything in the lobby. Each quiz topic can be turned off (`topics_off`): it's left out of `GET /api/quiz/categories`, so the topics page hides it and the lobby shows it as unavailable, and the room refuses it if someone picks it or starts a game with it. At least one topic stays on, and the default topic can't be turned off. `newRoomSettings` applies all of this when a room is made: the built-in settings, then the defaults, then the room's own choice, leaving out anything that doesn't fit.
- **Topics.** The quiz's catalogue itself, at **Topics** (`/admin/topics`): add a topic (the server mints its id from the name), rename it, change its tagline and colours, upload or replace its picture, and delete one — only while it has no questions anywhere, and never its id, so questions, stats and imports keep pointing at it. Turning topics on and off stays under **Games**, above. The catalogue itself is described under [Quiz → Topics](#topics).
- **Payments.** Online payments (Bachs) arrive by themselves; others are recorded by hand. **Record a Payment** (a username, how many months, the amount in naira, bank transfer, cash or other, and a note such as the transfer reference) goes in `payments` and extends the account's row in `pro_memberships`; more paid time is added after what's left. **Give Pro for Free** does the same without a payment, for 1 to 12 months or with no end, and **End Pro** ends it now. The page shows Pro members (soonest to end first), money recorded in the last 30 days and in all, memberships ending within a week, and the latest 100 payments. When an account is deleted its payments stay, without the username. What Pro unlocks is checked on the server with `isProUser` (`apps/server/src/payments.ts`): making a question bank of your own (`POST /api/banks`) or a copy of a community bank (`POST /api/banks/:id/fork`), and importing Word, CSV and text files into a bank. Without Pro these answer `403` with the code `pro_required`, and the banks page shows its Pro prompt with a link to `/pricing`. Playing, quiz topics and practising community banks stay free, and banks a player already has (from before, or kept after Pro ends) stay theirs to view, practise, edit, add to and delete.

## Visual design

A dark, cozy game-night look: deep navy and purple with warm lamp glows behind every screen, glassy panels, and bright cards for each game and topic.

- **Type:** playful, confident, premium and game-native, never childish. Bricolage Grotesque for everything expressive: headings, game titles, badges, chips, scores and the share picture's headline (`--display`). Inter for the working interface: body copy, buttons, inputs, tabs and small print (`--body`). Both are variable fonts bundled with the app, in their optical-size builds, so big headings get each family's tighter display cut on their own.
- **Background:** behind every page, the Cursor Ring Field from Originkit (`components/originkit/cursor-ring-field.tsx`, kept as published; `ui/RingFieldBackdrop.tsx`): a field of purple, pink and blue dashes on near-black, with a ring that drifts on its own and follows the pointer. It's mounted once for the whole app, so it keeps running from page to page. Anyone who turns on Reduce animations, or whose device asks for less motion, gets the still glow instead, as do browsers drawing WebGL in software (no graphics chip, acceleration off, remote desktops, headless test browsers), where the field would slow everything down.
- **Colour:** purple for primary actions, gold for the big "Create a Room" call to action and for scores, green and red for right and wrong answers. Tokens live at the top of `apps/web/src/styles/base.css`.
- **Layouts:** every page outside a game has the same top bar: the logo; Play, Create, Stats and Leaderboard; a Join Room box for room codes; who's here; friend requests (signed in); and the avatar menu, which holds the profile or Sign in, Friends and Settings. About, Pricing and Privacy are linked at the bottom of every page: one slim row under the screens that fit the window. Phones keep the logo and the code box at the top, with Play, Create, Leaderboard, Stats and Me (the same menu) in tabs at the bottom. Game screens drop the navigation to give the question room.
- **Home:** guests get the welcome page (`WelcomePage.tsx`): "Games Are Better Together", Create a Room and Explore Games, what makes Whizard easy, how it works, and a short About. Signed-in accounts go straight to the Play screen. The page stays blank for the moment it takes to learn which, so neither flashes up first.
- **Play screen:** "What do you want to play?", the kinds of game as chips, and the mascot on the most played game's big card. It fits the screen with no scrolling everywhere. On laptops and computers the other games sit beside it six at a time with arrows, and the chips narrow them down. On phones and small tablets only Quiz's card shows, and a chip opens a sheet from the bottom, as wide as the screen, with that kind's games to swipe through (a phone on its side scrolls instead). `/games` shows this screen to everyone.
- **Room chat** (`ui/chat/`, `styles/chat.css`): one chat for the room and every game in it, kept as long as the room is (the last 300 messages, in the room's own storage, deleted with it). It opens from the lobby, from the chat button in every game's top line (`PlayTop`) and by the reactions button on the results: a sheet on phones (which closes when a game starts under it, and fits itself to what an on-screen keyboard leaves), a panel in the corner from 768px wide, clear of the game. Press and hold a message (or right-click it, or use the button beside it with a mouse) to react, reply or copy; slide it right to reply. The emoji offered (the Whizard ones first, see Whizard emojis) are a fixed list in `packages/protocol/src/chat.ts`, which is also what the server takes as reactions. The full history is sent only on joining; after that each new or changed message goes out on its own. A television never gets the chat.
- **Room lobby** (`RoomScreen.tsx` `Lobby`, `styles/lobby.css`): one screen, drawn for a phone of 390 by 780 or a screen of 1440 by 900 and scaled as a whole (CSS `zoom`, set from the window's size) to fit whatever it's on, from a narrow phone to a television, so everything grows or shrinks together instead of wrapping; its sheets and dialogs scale with it. Inside it, lengths are in the drawing's own pixels (`--lvw`, `--lvh` in place of `vw`, `svh`), and anything that follows a pointer divides by the zoom (`cssZoom` in `ui/common.tsx`). A screen that's short for its width (a phone on its side) stops shrinking at 0.72 and scrolls instead, so it stays readable. The lobby's look follows a few rules, set as tokens at the top of `styles/lobby.css`: gold is the one accent (what you press to go on, who the host is, what's chosen) and only Slide to Play glows; corners are 24px on panels, 18px on the cards on them, 12px on controls, and round on tags and the slider; no text is set under 0.875rem, which is still 11px once the page is scaled to 0.8; buttons and headings are in title case; and the players stand on the page itself as a face and a name each (the host with a crown on the corner of theirs), empty seats as rings, with no boxes round them. The settings are one set of rows for every game (`games/settingRows.tsx`: `ModeRow`, `LevelRow`, `LengthRow`, `TimeRow`, `FixedTimeRow`), so each game only hands over its choices and they read, sit and look the same everywhere: under Game, Game Mode, Level, the game's own row (the jigsaw's picture), Length (Questions, Rounds, or so many per round in Elimination) and Time; under Room, Max Players and Allow Late Join. A row a game doesn't have is left out rather than moved; a time that follows from the other choices (No clock in a Classic quiz, the jigsaw's countdown for its level) shows locked where Time would be. Choices are just their names, with no line under them, and the one (i) is on Game Mode (`ui/InfoTip.tsx`, a popover, so it shows over a sheet), which also says how long an Elimination game will be with the players in the room. Every game's settings are locked while it's being played. Quit and Leave ask in one of Whizard's own dialogs (`ui/ConfirmDialog.tsx`) when there's something to lose; the browser's own confirm box isn't shown by every app that embeds a browser, where it answers "no" without asking. The bar has Leave on the left (it asks the host whether to leave, pick a new host first, or end the room, and asks anyone else first when others are in the room) and beside it the host's crown (**Host Options**: Change Host, Someone listed twice?, End Room), the connection in the middle, and Invite (the link, a QR code and Ping Friend) and Settings (where sound is) on the right. The floating reactions button shows in games only, not here. On laptops and computers it is three columns: the game card (a cover in the game's colours, what it is, who it is for, how it is set, and Change Game) and the room chat's button on the left; the tilted "Your Game Room" title with the mascot, the room code in a plain box (its copy button copies the code with the link), the players as cards (the host in gold, empty seats waiting) and Slide to Play on the screen's centre line (`ui/SlideToPlay.tsx`: the same slide alone or with friends, so a stray tap can't start the game; it takes the slide anywhere on the bar, keeps hold of the finger, and sits clear of the screen's left and bottom edges, where a sideways swipe belongs to the phone); the game settings on a sign hanging on two cords, tilted as one piece with everything on it (the game card leans the same way), running down beside the players, and Make Public, on the right. Phones and tablets (phone-width, centred) keep the title, code, players, and under them a solid purple tray that fills the foot of the screen: the game's picture leaning on its edge (tap it for the game's card), its name, Change Game, its main settings as big tiles that open Game Settings, a gold Slide to Play, and bubbles for the chat and, once there are any tonight or a playlist, the scores; what those open comes in sheets from the bottom. The tray is solid colour with thick bottom edges, not outlined boxes. Players marking themselves ready isn't built yet. The pencil on the quiz's card and Change Game open a sheet from the bottom: from the pencil the quiz's topics, then its settings; from Change Game, a sheet with the games side by side, to swipe through; choosing one goes on, in the same sheet, to the quiz's topics (for the quiz) and then the game's settings, with Back and Done, so the host sets it up there and then. A setting's choices open under it, as wide as the choice itself (the transitions.dev accordion in `styles/transitions.css`, `ui/SettingSelect.tsx`), on phones and computers alike; gold marks the open setting, the chosen option and a switch that's on. On the sign they make the sign longer: it hangs over the page rather than sitting in it, so it grows down over Make Public and nothing else moves, and past the foot of the page its settings scroll inside it. In a sheet they float, so the sheet keeps its height: over the rows below, or above, or slid up over their own row where neither side has room. Arriving from Ping on the friends page opens the invites, where that ping is sent.
- **Showing the home screens:** the welcome and Play screens appear all at once, not the words first and the pictures after. `index.html` starts fetching the logo, the hero or mascot, the game art and both fonts as the page opens (only at `/` and `/games`, so a room link doesn't pay for them), and `usePageReveal` (used through `TopLayout`'s `reveal`) keeps the screen hidden until its pictures are decoded and its fonts are here, then fades it in. It never waits more than 1.6 seconds. The list of games preloaded in `index.html` matches the first page of cards; update it if the first six games change.
- **Loading the code:** only the home screens (welcome and Play), the top bar and the shared libraries (React, the animation library, the data checks) come with the first load. Every other page (the room and its games, admin, account, settings, player profiles, avatar, friends, stats, pricing, about, privacy, topics, jigsaw) is its own file, fetched when it's opened (`lazy` in `App.tsx`, with nothing shown for the moment it takes). From the home screens the room's code is also fetched once the page is idle (`ui/idle.ts`), so Create and Join open at once. Keep new pages out of `App.tsx`'s static imports, or they join the first load again.
- **Inside a game:** games are moving to one look, night and purple (`games/play.tsx`, `styles/play.css`; every game: Jigsaw, Spot It, Word Rush, Connections, Logic, Reaction, Memory and the quiz). The pieces are shared, so a change in one place changes every game: `PlayFrame` and `PlayScreen` (the frame and the one-column screen), `PlayTop`, `PlayTimer`, `PlayFaces` (scores on a phone), `PlayBoard` (every game's leaderboard on a tablet or computer, the quiz's and Elimination's included; a game only says what to show for each player, through `rowsFrom`), `Staged` (the play area with the board beside it), `PlayMistakes` (the mistakes-left dots), `EliminationFrame` (every Elimination screen's frame: where the game is and how many are still in) and `eliminationRows` (its board and faces), the `play-tile` class (every game's tiles) and the `play-pill` buttons. Small phones (an iPhone SE) get a smaller clock and closer spacing, so a game fits one screen. How far along you are sits at the top left as plain text ("5 / 16 placed"), bare Settings and red Quit icons at the top right, and a big timer under them. Tiles are flat with small rounded corners and thin gaps, on night-blue; what you pick turns Whizard purple (gold is kept for first place). Phones show the scores as each player's face, place and score, with no names; tablets and computers keep the board with names. On a computer the board sits beside the play area (the grid, the letters, the jigsaw's board or canvas), its top and bottom level with it, and scrolls inside if the list is long (`play-stage`, `Staged`); in Jigsaw the picture to copy sits at the bottom of that column, level with the bottom of the tray (Insane) or the board. Who joins, leaves or comes back shows as one slim line of text at the very bottom of the screen (`PlayToast`, fed by `ui/gameNotice.tsx`), in place of the usual toast. A game's own buttons (Skip, and later Submit or Shuffle) are pills along the bottom (`play-actions`). Word Rush's letters are the same flat tiles (a row of up to four, else two rows); the letters you type fill the slots in purple, given ones stay night-blue, the next slot is outlined while typing, and delete, Give up and Check are one row of pills. Spot It's grid is the approved one: flat night tiles 3px apart with corners about 11% of a tile; the tile you tap flashes purple, a wrong one dims red, and the odd one is ringed when the round ends. Connections' sixteen words are the same flat tiles, a little wider than tall so the whole game fits a phone; the four you pick turn purple, a found group becomes one coloured bar the width of the grid, the mistakes left are purple dots, and Shuffle, Deselect All and Submit are the row of pills. Logic's grid is the same flat cells, 3px apart and 9px between boxes (an empty track between them in the grid's columns and rows, so the cells stay in reading order); given numbers are white, yours purple, the cell you pick purple with its row, column and box lifted. The number keys are a row of tiles along the bottom. On a phone the grid shrinks to the screen's height so the keys stay on it, and on a small phone the rules line is hidden while you play. In Jigsaw each loose piece is drawn inside its own square, knobs and all, so pieces never overlap each other or the board's edge; when you solve it the gaps close and the pieces join into the picture. Reaction's board is Spot It's grid of flat tiles at the round's size — one big tile on Easy, a pair, four, or the full grid of up to 49 — under the announcement of what to tap; a wrong tile flashes red where you tap it without locking anything, and the target rings green once the round settles for you. Between rounds the live standings come up under the times — ranks, places gained or lost since last round, first-try streaks and everyone's average — and rounds found first try in a row pay a streak bonus (1,000 for each round past the first two) into the final score. Memory's six items are the same flat tiles three across, the emoji big with the name under it, and between rounds the right answer is green in the same choice tiles the quiz uses. Most Likely To puts its prompt under a small purple "Most likely to", the players as two columns of the same flat tiles (face and name; your vote fills purple) and a row of faces at the bottom that light up as people vote; the reveal rings the winner (or each winner on a tie) in purple, big, with their voters' faces unless votes are anonymous, the rest with a vote as rows, and a pill when your vote read the room. The winner scales and fades in, and nothing moves with reduced motion on.
- **Jigsaw levels and modes:** four levels: Easy (16 pieces), Medium (25), Hard (36), and Insane, about a hundred pieces (`jigsawGrid`), all dragged from a tray onto the canvas. Rooms saved with the old pieces-per-side setting read it as a level (9 and 16 pieces are Easy now). Three modes (`JIGSAW_MODES`): **Classic** has no clock on screen (an hour's limit stops an idle player holding everyone up) and the first to finish wins; **Speed** is against a countdown, and if time runs out the most pieces placed wins; **Elimination** (3 players or more) is a new puzzle each round against the countdown. The countdown is a fair pace for the pieces plus a few minutes, rounded up to the half minute (`jigsawTimeLimit`): Easy 7:00, Medium 8:00, Hard 9:30, Insane 17:00. Puzzles saved before trays still swap, so those games carry on. In Elimination, finishing keeps you safe; of the rest, the fewest pieces placed go out (ties: who reached their count later). Each round cuts about the same share of the group as every game's Elimination (`keepCount`), so it lands on two for the final, where the first to finish wins. A round ends when time runs out, or as soon as enough have finished that the rest are out anyway. Who went out shows for 8 seconds, then the next round starts on its own. The level is the host's for every round, or Auto, which climbs from Easy to Insane for the final (`jigsawLevelPlan`). The first round uses the chosen picture and every round after a different one. Someone knocked out, or joining late, watches; someone who left and comes back before the next cut carries on, and after it watches. At the end, **Next Jigsaw** starts another game straight away, same mode and level: a chosen picture moves on to the next in the list, and Surprise me (or a photo) gets one the room hasn't had lately. Games stored before modes existed carry on as Classic races (`upgrade` in `jigsaw.ts`).
- **Connections and Logic modes:** the same three as Jigsaw (`CONNECTIONS_MODES`, `LOGIC_MODES`), with the level (Connections' Easy, Medium or Hard; Logic's grid size) the host's for every round. **Classic** has no clock on screen (an hour's limit stops an idle player holding everyone up) and the first to solve it wins; **Speed** is against the minutes chosen, and if time runs out the most progress wins (Connections: groups found, then fewer mistakes; Logic: cells filled, then fewer mistakes); **Elimination** (3 players or more) is a new puzzle each round, each round against the minutes chosen. Solving it keeps you safe; of the rest, the least progress goes out (ties: who reached their count later), and running out of mistakes counts as done but not solved. Each round cuts the same share as every game's Elimination (`keepCount`), down to two for the final, where the first to solve it wins (if time runs out, the most progress). A round ends when time runs out, when everyone still in is done, or as soon as enough have solved it that the rest are out anyway. Who went out shows for 8 seconds (the knock-out panel every Elimination shares, `CutPanel` in `games/elimination/parts.tsx`), then the next round starts on its own. Connections asks the content bank for one puzzle per round (`count` on its request), the least used ones as with a single puzzle; Logic makes its grids one after another from the seed, so a race gets the same grid it always did. Someone knocked out, or joining late, watches the others' progress; someone who left and comes back before the next cut carries on, and after it watches. Rooms saved before modes read as Speed, and games stored before them carry on as Speed races (`upgrade` in `connections.ts` and `logic.ts`).
- **Jigsaw canvas:** the pieces start in a tray under the picture's canvas, in the same shuffled order for everyone (the puzzle's `tray`). Drag one out and drop it near its own spot and it snaps in and locks (a `place` action; the server only keeps which are placed); drop it anywhere else on the canvas and it stays there, on this device only (kept in `localStorage` for this game, so a reload keeps it), until moved again or dragged back to the tray. Neighbours dropped together snap into one cluster, which drags as one; dropping a cluster on its home locks every piece of it that lines up. The canvas has the picture's shape: the site's pictures are square, and a host's photo keeps its own shape (between 1:2 and 2:1; the cropper frames all of it to begin with, and the upload sends `?aspect=`), cut into about a hundred near-square pieces. The smaller levels always use a square, and show a photo in another shape cropped to its middle. The canvas never shifts off its background: pinch or the mouse wheel zooms in place, and zoomed in past the view, dragging empty space moves the view within it (its edges never cross the view's). A double-tap on the canvas zooms in to fill the view and a double-tap around it zooms back out to fit (`games/jigsaw/InsaneBoard.tsx`). Phones take a piece out of the tray by dragging it up; sideways swipes scroll the tray. With a mouse, resting on the arrow at either end of the tray slides it along, and a click jumps a trayful.
- **Settings:** a dialog anyone can open from the avatar menu or the room's bar. Sound and Reduce animations are kept on the device; Reduce animations starts out as the device's own setting, and once the player uses it their choice wins both ways (`display.ts`). Styles are still written with `@media (prefers-reduced-motion: …)`; the build (`apps/web/reducedMotionCss.ts`) turns that into a check for `data-reduce-motion` on the page, and code asks `prefersStill()`, never `matchMedia`. Signed-in players also get the quiz settings above.
- **Profile and settings pages** (`AccountScreen.tsx`, `SettingsScreen.tsx`, `styles/profile.css`) are in the games' night and purple look: flat tiles 3px apart on night blue, purple for what's on or chosen, and gold only for a first place. The night and purple tokens (`--night`, `--night-tile`, `--night-lift`, `--accent`, `--accent-soft`) are at the top of `styles/base.css`, shared with the games. `/account` is the profile: Sign out and a gear for Settings at the top right, your avatar, name, username and when you joined, Edit profile and Share (your invite link, through the share sheet or copied), four tiles (games, wins out of games with others, win rate, streak), your games with each one's best, recent games (with Show older games) and your friends. On a phone it's one column, with the first four games and "All N games"; on a computer the profile card, tiles and friends are a column on the left whose top is level with the first game and whose bottom is level with the last recent game (the card stretches; the two sections on the right share the page's rows through `subgrid`), and the games are three across. `/account/settings` is reached only from the gear, with Back to the profile: Profile (display name, username with its week-long lock, avatar), Playing (the same sound, animation and quiz settings as the dialog, through the same controls in `ui/SettingControls.tsx`), Pings, Privacy (the public leaderboard), Sign-in (passkeys, and a linked Google account) and Your data (download, delete). Sign out is only on the profile. The rows say what they are and little else. History titles are the game and its level ("Bible Quiz · Medium", "Spot It · Auto", "Logic · Medium 6×6"; `matchInfo.ts`).
- **Artwork** is plain image files in `apps/web/public/art/`: `mascot/`, `games/` (one per game), `topics/` (one per quiz category), `avatars/` (`a01` to `a18`), `creature-parts/` (the avatar creator's parts) and `avatar-parts/` (older human avatars), see Avatars, and the logo (`logo-mark.webp` for the crown W, `logo-lockup.webp` for the full logo). To update a picture, replace the file with one of the same name; transparent WebP works best. The favicon and app icons in `apps/web/public/` are made from the crown W.

### Sound

Sounds are made in the browser with the Web Audio API (`apps/web/src/sounds.ts`), so there are no audio files to download or license: a tick for each second of the countdown and a higher note as the question appears, a two-note chime for a right answer and a low slide for a wrong one, quiet ticks in the last five seconds of a Speed question, a short fanfare on the final results, and a soft pop when someone joins the lobby. Browsers only allow sound after a tap, so audio starts on the first one. A speaker button in the lobby and game bars mutes everything, remembered on the device.

### Avatars

Players pick one of the 18 ready-made avatars, or make their own in the **avatar creator** at `/avatar` ("Build your Whizard"), which every avatar picker offers (`CREATOR_OPEN` in `apps/web/src/avatar/parts.ts` turns that off for all but admins). Avatars are **Whizard creatures**, in the style of the mascot and its friends: 3 head shapes (wide, round, square) and 10 kinds (Whizzy, bear, cat, bunny, pup, dragon, unicorn, martian, elf, ember) in 14 colours, with patterns, cheeks, eyes, eyebrows, mouths, glasses, hats, outfits and a background colour. Someone making their first starts from the ready-made one they had picked. Nigerian clothes have their own heading in the creator (`nigerian` on the option), in honour of the founder: the agbada, isiagu, Hausa kaftan, ankara and coral beads, with the gele, fila, Hausa cap, okpu agu and coral crown (okuku). The okpu agu is the striped knitted cap, not the plain red one, which in some places is only for titled men.

- **The parts** are listed in `apps/web/src/avatar/creature.ts`, with their palettes, the avatar code and the order they're drawn in. The art is `apps/web/public/art/creature-parts/<head shape>/<part>/<option>/`: `front.webp` is grey and takes the player's colour, and `details.webp` has its own colours plus the shadows the part casts, as see-through black or white, so one file suits every skin colour. All of it is the same window of the 1024 grid (`WINDOW`), so parts need no positioning.
- **Why everything fits.** Every part is modelled in `scripts/avatar-art/creatures.js` as a solid on the head, once for each head shape (`SHAPES`): mouths are cut into it, eyes lie on its surface, and eyelids are its own skin. Hats are made once for each kind (`<head shape>/hat/<hat>/<kind>/`), so ears come through them. Hats that cover the head (`covers`) use the kind's `-tucked` body where it has one, without the horn or tuft that would poke through. Run `node scripts/avatar-art/creatures.mjs [name…]` to make the files again (`--look` for quick, rough ones). A new kind needs every hat made for it, and a new head shape needs every part.
- **The look.** Creatures are soft glossy plastic, as in the Whizard art. The grey in a `front` file is a place on a ramp, not a brightness: `creatureTable` turns it into the colour's own shade, plain and light tones (`SKINS`: purple goes from violet to pink, orange from red to yellow), so nothing goes grey in the shade, and the edges glow. A new skin colour needs all three tones.
- **Framing.** `creatureFrame` zooms in on short creatures and out for tall ears and hats, using each option's `top`.
- **The code.** A made-up avatar is stored and sent as a short code, `w2.` followed by one id per part in the order of `CREATURE_FIELDS` (`packages/protocol/src/accounts.ts`), e.g. `w2.cat.2.stripes…`. It goes wherever a built-in avatar id goes: the join message, the account, the room and match history. The server only checks its shape (`isAvatarValue`), allowing up to 32 parts. New parts are only ever added to the end, so older codes stay valid, and the web app draws any part it doesn't know as the default. Ids are never renamed, and colours are only ever added to the end of a palette.
- **The ready-made ones** (`a01` to `a18`) are recipes of the creator's own parts, in `apps/web/src/avatar/samples.ts`. They're saved and sent as their short ids, and shown from pictures drawn ahead of time into `apps/web/public/art/avatars/`, so the join screen loads 18 small files instead of dozens of parts. They're offered in a mixed order (`SAMPLE_ORDER`). New ones go on the end of `AVATAR_IDS`. After changing a recipe, or any art or drawing code it uses, run `node scripts/avatar-art/samples.mjs` to draw them again.

#### Whizard emojis

The room chat has its own emojis (`WHIZARD_EMOJIS` in `packages/protocol/src/chat.ts`): one set of emotions for everyone, each shown on the face of whoever sent it. That's their own avatar, made or ready-made, or the purple mascot for someone without one or with a human avatar.

- **In a message** each is one character from Unicode's private range, so the server treats it as text and it can be a reaction like any other emoji. A character is never given another meaning, and new ones go on the end. Copying a message puts the ordinary emoji (`plain`) in its place.
- **The art.** `scripts/avatar-art/moods.js` models each emotion as a whole face, once for each head shape (`creature-parts/<head shape>/mood/<emotion>/`), with the things round the head in `creature-parts/prop/`. The heads without a body are in `<head shape>/head/<kind>/`, so a new kind needs one too. `creatures.mjs` makes them all.
- **Drawing** is in `apps/web/src/avatar/emoji.ts`: the player's head, markings and hat with the emotion between them, cropped close. Glasses and outfits are left out.
- **In the text box**, which can't show pictures, the characters are blank and as wide as an emoji (`styles/whizard-emoji.woff`), and the pictures are drawn over them by a copy of the text laid out the same way (`.chat-draft`). `ui/chat/WhizardEmoji.tsx` is the same everywhere else.

#### Human avatars, from before the creatures

Codes that start with `w1.` are human avatars. They can't be made any more, but anyone who has one keeps it: it's still drawn, from `parts.ts`, `code.ts` and `layers.ts` in `apps/web/src/avatar/`, and stays in their avatar picker until they build a creature. The rest of this section is about them.

- **Art made in code.** The clothes, hats, glasses, jewellery and head extras are modelled in `scripts/avatar-art/items.js` as solids on the avatar's grid, next to a stand-in for the painted head, and photographed by a small ray marcher (`studio.js`) lit like the painted art: the head hides what's behind it, and each item gives a `shadow` file for the skin. The `hd` hairstyles, the beards, the freckles, the smiles (`m30` to `m36`) and the two fairest skin tones (`8` and `9`, recoloured from `0`) are painted on canvases in `paint.js`; the curls are made of curls from the Short curls art. `node scripts/avatar-art/shoot.mjs [name…]` makes the files again (add `--look` for a quick, rough look).
- **Hair under a hat.** Hats that cover the top of the head show the hair from the hat's edge down (`HAT_LINE` in `layers.ts`): the style itself, or for big styles a low cut (`underHat`). Twists have their own `hat-back` and `hat-front` files.
- **The human code.** It's `w1.` followed by one id per part in the order of `AVATAR_FIELDS` (`packages/protocol/src/accounts.ts`), e.g. `w1.classic.4.none…`. It goes wherever a built-in avatar id goes: the join message, the account, the room and match history. The server only checks its shape (`isAvatarValue`), allowing up to 32 parts. New parts are only ever added to the end, so older codes stay valid, and the web app draws any part it doesn't know as the default. Part, colour, pose and expression ids are never renamed, and colours are only ever added to the end of a palette.
- **Poses.** Each pose is its own template, with every part drawn for that angle, in `apps/web/public/art/avatar-parts/<pose>/<category>/<option>/<file>`. A pose can reuse another's art flipped left to right (`mirrorOf`). Each option lists the poses it has art for. Today there's one pose, `front`.
- **The parts** are listed in `apps/web/src/avatar/parts.ts`: the files each option has, whether a hat covers the top of the hair, all of it or none, whether a part is painted once for each value of another part (`paintedFor`: a head per skin tone, `head-3.webp`; an eye per eye colour, `open-3.webp`; a mouth per skin tone, `mouth-3.webp`, with only the lips recoloured to suit the skin; every mouth hangs from the same line under the nose, and open mouths are made smaller so none is more than 100 pixels tall on the grid and reaches the chin), and whether it's a pair (`pair`): eyes, lashes and eyebrows are drawn for the left of the picture only, and the right is the same art flipped around the middle of the face. Lashes are made once for each eye shape (`paintedFor: "eyes"`, `lashes-e3.webp`): when the files are made, the top edge of each eye's lid is measured and the base of each lash style is bent onto it, column by column, so the lashes grow out of the lid with no gap on any eye shape. Past the outer corner the lashes keep their own flick, and they stop at the inner corner. The eyebrows move up or down with the eye shape (`browDrop`), so they sit as far above every eye as above Eyes 2, and move up a little more for lashes tall enough to reach them (`browLift`, only Lashes 11 today), leaving at least 8 pixels between lashes and brows on the grid. The eye gap moves the eyes, lashes and eyebrows out from (or in to) the middle together, 6 pixels on the grid per step. The head comes with its neck and shoulders, so clothes are drawn over it. A unit test checks that every listed file exists, in every pose and tone.
- **Hair on the template.** New hair is drawn by the owner's image generator on the head template (the bald head on a 1024 × 1224 canvas, 200 pixels of room above the grid), so it fits the head as it is. The generator often changes the picture's size and moves the head, so the picture (a see-through background counting as white) is resized and moved until its skin lines up best with the template's. The hair is what's darker than the template there and not skin coloured, outside the face itself. Deep inside the hair it's solid; near its edges, and where it fades into the skin (a fade haircut), how see-through it is comes from how much darker it is than the template. Styles go in as drawn. One that the owner finds too big for the head (the short curls) is pulled in: along lines from the middle of the head, hair outside the skull keeps 55% of its distance from it, most at the top and upper sides and not at all below the eyes, so long hair still falls as drawn. It's turned to grey for the hair colour, and a soft `shadow` file of it is drawn on the skin just after the head. Styles made this way have ids starting `hc`.
- **Hair from other art.** The first test styles (`hb`) were painted on a head with a longer, narrower face than ours, so each style is bent to fit when its files are made, rather than scaled as one piece (which made it sit on the head like a wig): the crown is sized so its edge just above the hairline (250 on the grid) sits on our skull plus the hair's own thickness, and follows the skull's curve lower down; the face opening is widened to 410 wide, a little narrower than the head, so the hair covers the sides of the head instead of stopping at its edge; the hair around the face keeps the crown's proportions, so it isn't blown up; and between the hairline and the ears the hair always reaches past the edge of the skull. Hair files reach 200 pixels above the grid (`above`), so tall styles like buns fit, and the whole avatar is drawn at 85% of its circle from the bottom (`FRAME` in `render.ts`), leaving room above the head as in the reference art; close-ups in the creator show the parts at full size. Long hair has a `back` file drawn behind the head: the hair behind the neck, and a dark fill for the back of the hair between the hair and the face. The hair is turned to grey for the hair colour, and hair cuffs are kept in their own colours in a `details` file drawn over it.
- **Colours.** Parts the player recolours (hair, eyebrows, facial hair, clothes, some hats) are drawn in grey with the main colour at 55% grey, and the browser colours them with a gradient map: dark greys become the shadow colour, the main grey the chosen colour, light greys the highlight, and white stays white.
- **Expressions.** The player only picks their parts; the saved expression is Happy, which uses the mouth they picked. The other faces (laughing, wink, cheeky, surprised, thinking) each use one of the mouths, and are for the game to pull for a reaction (`avatarPicture` takes a `Face`); the winks need eyes with a closed version. A wink joins half of the open eyes with half of the closed ones.
- **Drawing.** `avatar/layers.ts` works out which files to draw, back to front. `avatar/render.ts` draws them on a canvas, on a glowing disc with a bright rim like the art direction, and keeps each picture once drawn. Nothing is uploaded.

### Sharing results

Every results screen's **Share** button makes a 1080 × 1920 (9:16) picture of the game (`apps/web/src/share/`), sized for stories and statuses. `outcomes.ts` works out what kind of finish it was, the best thing that's true first: last one standing, perfect score, winner, fastest player, bad result, runner-up, top 3, a big crowd, nailed it, or not bad. In Elimination, going out in the first round of four or more is a bad result; otherwise it's knocked out. Each finish has its own headline, mascot, colour and call to action. `shareCard.ts` draws it: the logo, the game and its mode and level, a big headline, the sharer's score, the leaderboard with bars (the top five, or four and the sharer, then "+ N more players") or the solo stats, a call to action, and a QR code. The background is an arena with a spotlight and confetti (`public/art/share/stage.webp`); bad results and knock-outs get it dim and grey, with a facepalming or dazed mascot. The QR code opens the site at whatever address it's served from, so it will follow a domain once there is one; the address isn't written out. The picture is drawn in the browser on a canvas, so nothing is uploaded. It uses the site's two fonts: Bricolage Grotesque for the headline, scores, names and the handwritten-style note, and Inter for the small print. A dialog shows it with **Share** (the phone's share sheet, where it can share files) and **Download**.

## Canvas games (after launch)

Jigsaw and Draw & Guess use **Phaser**, loaded only when one of those games starts. Spot It and Reaction turned out not to need it: their grids are plain buttons.

- **Identical boards:** every player's jigsaw pieces are generated from the room's seed, as Spot It's grids are, so everyone gets the same challenge.
- **Draw & Guess** sends the drawer's strokes in small batches through the room to the other players, who redraw them as they arrive.
- **Images** come from a curated set, or the host uploads one. Uploads are resized in the browser, stored in R2 under the room, and deleted when the room expires.

## Performance targets

| Metric                        | Target                                                   |
| ----------------------------- | -------------------------------------------------------- |
| Next question after answering | 1 network round trip (typically under 100 ms)            |
| Initial JavaScript            | under 150 KB gzipped. Phaser and game screens load later |
| Time to interactive on 4G     | under 2 s                                                |
| Room creation                 | under 300 ms                                             |

## Security and abuse

- **Rate limiting** per address with the Workers rate-limiting binding, each minute: 30 new rooms, 120 room connections (joins and reconnects), 100 presence connections and 20 question reports. The limits are generous because mobile networks put many people behind one address.
- **Validation** of every incoming message with a size cap. Unknown or malformed messages are dropped.
- **Nickname and text filtering** for length, characters and a basic profanity list. This matters more once social games let players type answers.
- **Guests leave almost nothing behind.** Nicknames, typed answers and uploaded images live only as long as the room, and a one-way code remembers that the browser has had its [free game](#the-free-game). Account data is covered in [Privacy](#privacy).
- **Account sessions** are checked by the Worker. The room only ever receives a verified user ID, never a password or token it has to trust.
- **Hidden information stays on the server** until a player is allowed to see it.
- **Stats resist faking.** Presence only accepts sockets from the site's own pages, one `hello` per socket, and at most 100 connections a minute from one address. Made-up visitor IDs from one connection are matched by network code, so only someone rotating through many addresses could inflate the counts.

## Testing and CI

- **Unit tests** (Vitest) for `game-core`: every game module, scoring, timing clamps, content drawing. Game modules are pure, so tests replay a seed and a list of actions and check the result.
- **Integration tests** for the Room Durable Object, using Cloudflare's Vitest pool to run it in the real Workers runtime.
- **End-to-end tests** (Playwright, phone-sized screens): several browsers join the same room, reload, drop off and hand over the host role. Full games are added with each game.
- **GitHub Actions** on every push and pull request (the `CI` workflow): `check` (format, lint, typecheck, unit tests and a production build, about a minute) and `e2e`, the browser tests, split across six machines that run side by side (`--shard=1/6` to `6/6`, about a sixth of the time each). On main, `deploy` waits for all of them, then puts the site live and smoke-tests it.
- **Before pushing a change**, run format, lint, typecheck and the unit tests, and the browser tests for what the change touches (`pnpm exec playwright test e2e/jigsaw.spec.ts`, say); CI runs the whole browser suite before anything merges.

## Key decisions

| Decision          | Chosen                                                                                                          | Alternatives considered                                           | Why                                                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Real-time backend | Cloudflare Workers + Durable Objects                                                                            | Node.js + `ws`/Socket.IO on a VM, with Redis for multiple servers | Rooms map directly to Durable Objects. No routing layer, no always-on server bill, handles spikes on its own                                                                                |
| Game rules        | Pure game modules behind one interface                                                                          | Separate server code per game                                     | New games reuse rooms, reconnection and timing. Rules are testable and replayable without a network                                                                                         |
| Frontend          | React + Vite, TypeScript                                                                                        | Next.js                                                           | The app is interactive and client-side. A single-page app is simpler and faster to load                                                                                                     |
| Transport         | Raw WebSocket + zod-validated JSON                                                                              | Socket.IO, Colyseus                                               | Small, explicit, typed protocol with no extra runtime dependency                                                                                                                            |
| Content           | Pre-built, verified content bank                                                                                | Generating content live per game                                  | Instant starts, fixed cost, everything checked, easy to avoid repeats                                                                                                                       |
| 2D games          | Phaser (lazy-loaded)                                                                                            | Plain canvas                                                      | Mature 2D engine, good fit for jigsaws, drawing and reaction games                                                                                                                          |
| 3D                | Not now                                                                                                         | PlayCanvas                                                        | No 3D game is planned yet. Revisit if one is designed                                                                                                                                       |
| Accounts          | Needed after one free game; they add stats, friends and pings                                                   | Required sign-up; no accounts at all                              | Required sign-up loses people before their first game; never asking left most visitors playing without one. With no accounts, there's no way to reach a friend or keep head-to-head records |
| Sign-in           | Passkeys, verified with SimpleWebAuthn, plus Sign in with Google (hand-written OAuth with PKCE); sessions in D1 | Passwords; email links; hosted auth (Clerk, Auth0)                | Nothing to remember or reset and nothing phishable stored. Needs no email service or third-party client, and costs nothing per user                                                         |
| Language          | TypeScript everywhere                                                                                           | Java                                                              | One language across client, server and tools, with shared types. The Workers runtime runs JavaScript/TypeScript                                                                             |

## Build plan

| Milestone                    | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **M0: Foundations**          | Monorepo, lint/format, CI, Worker + Room Durable Object, web app, room codes, WebSocket ping                                                                                                                                                                                                                                                                                                                                                                                                                     | Done   |
| **M1: Rooms**                | Nicknames, live lobby, invite link, host and host handover, reconnection, room expiry, end-to-end tests                                                                                                                                                                                                                                                                                                                                                                                                          | Done   |
| **M2: Quiz**                 | Game module runner, game settings in the lobby, solo play, synchronized start with own-pace play, points-only leaderboard, private review, 140 hand-checked Bible questions                                                                                                                                                                                                                                                                                                                                      | Done   |
| **M3: Content**              | Question bank for all 11 categories (740 questions, independently fact-checked), quality checks in CI, a written standard for adding questions                                                                                                                                                                                                                                                                                                                                                                   | Done   |
| **M4: Accounts and friends** | Sign-in, quiz preferences (explanations during the quiz), profiles, friends, pings (web push), match history, head-to-head records, group leaderboards, account deletion and export                                                                                                                                                                                                                                                                                                                              | Done   |
| **M5: Launch**               | Sounds with a mute button, no repeated questions (per room and per player), reporting questions with automatic retirement, rate limiting, live visitor counts and a public stats page, privacy policy                                                                                                                                                                                                                                                                                                            | Done   |
| **M6: Admin**                | Dashboard (headline numbers, charts, retention, live activity), reported questions, users (suspend and delete), live rooms (close), visitor analytics, the question bank with answer numbers and a level check, editing and adding questions without a redeploy, blocked words and name moderation, site switches (announcement, pausing rooms and sign-ups), admins managed from the page, an admin activity log, games and topics on and off with new room defaults, Pro members and payments recorded by hand | Done   |
| **After launch**             | New games category by category, in the order in [GAMES.md](GAMES.md)                                                                                                                                                                                                                                                                                                                                                                                                                                             |        |

The first playable version is **M0 to M2**: you and a friend can play a Bible quiz together.

## Running locally

```sh
pnpm install
pnpm dev          # web app and Worker together on http://localhost:5173
pnpm test         # unit tests
pnpm e2e          # browser tests (starts its own server)
pnpm lint && pnpm typecheck
```

## Open items

- **Deploys** run from CI on every green push to `main`, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. The job creates the D1 database the first time and applies new migrations before deploying.
- The Cloudflare API token needs **D1 → Edit** as well as the Workers permissions, so the deploy job can create the database and run migrations.
