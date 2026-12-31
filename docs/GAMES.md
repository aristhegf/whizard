# Games

Every game runs in the same room: one room code, the same lobby, the same live results. The host picks the game in the lobby. Games that work alone can be played solo: start with nobody else in the room. See [ARCHITECTURE.md](ARCHITECTURE.md#how-games-plug-in) for how a game plugs in.

**Favourites:** signed-in players can heart any tile on the Games page, a game (`logic`) or a quiz topic (`quiz:bible`); they show as the first row of that page, and are kept with the account (`/api/favourites`, up to 100) and read anywhere through `useFavourites()` in `apps/web/src/favourites.ts`.

## Playable now

### 🧠 Quiz

Everyone answers the same questions. This is the foundation game and has the biggest content library.

- **Categories:** Bible, Quran, Geography, History, Science, Animals, Football, Movies, Music, Nigerian culture, General knowledge, Pop culture
- **How it plays:** everyone starts together on the same questions, then plays at their own pace. The leaderboard shows points only, and each player reviews their own answers at the end (details in [ARCHITECTURE.md](ARCHITECTURE.md#quiz-launch-game))
- **Players:** 1 to 16. Play solo, or with friends
- **Modes:** Classic (no clock, points for right answers), Speed (a timer on every question, faster answers score more) and Elimination (knock-out rounds, 3 or more players; the number of questions is per round, and the final has as many)
- **Levels:** Easy, Medium, Hard, or Auto, which starts easy and gets harder, mixing the three
- **Settings:** mode, category, level (easy, medium, hard), number of questions, and time per question for Speed

### 🔤 Word Rush

Everyone gets the same words, with a hint for each: unscramble one (`O I L N`, an animal) or fill in its missing letters (`P A _ R _ T`). Easy words first, harder ones later.

- **How it plays:** own pace, like the quiz. Type the word or tap the letters; a wrong word shakes and costs a try (5 a round). Give up to see the word and move on
- **Players:** 1 to 20
- **Modes:** Speed (own pace) and Elimination (everyone on the same word, knock-outs until two meet in a final; 3 or more players). In Elimination the number of words is per round, and the final has as many
- **Levels:** Easy, Medium, Hard, or Auto, which starts easy and gets harder
- **Settings:** 5, 10 or 15 rounds; 20, 30 or 45 seconds a round
- **Points:** faster solves score more, less a little for each wrong try (details in [ARCHITECTURE.md](ARCHITECTURE.md#word-rush-and-spot-it))

### 🔎 Spot It

Find the one cell in the grid that's different: an emoji, a letter, a shade of colour or an arrow's angle. The grid grows from 4 by 4 to 7 by 7 and the difference gets subtler.

- **How it plays:** own pace. Tap the odd one out; a wrong tap costs a try (3 a round)
- **Players:** 1 to 20
- **Modes:** Speed and Elimination, as in Word Rush
- **Levels:** Easy, Medium, Hard, or Auto
- **Settings:** 5, 10 or 15 rounds; 15, 20 or 30 seconds a round
- **Grids** are made from the room's seed, so everyone gets the same ones

### 🧩 Jigsaw

Race to put the picture back together: every piece starts in a tray, and a piece dropped on its own spot snaps in and locks.

- **How it plays:** the same picture and the same shuffled tray for everyone
- **Players:** 1 to 20
- **Modes:** Classic (no clock on screen, an hour's hidden limit; first finished wins), Speed (against the countdown, 7:00 to 17:00 by level; most pieces placed wins), Elimination (a new picture each round; the fewest pieces go out, until two meet in the final)
- **Levels:** Easy (16 pieces), Medium (25), Hard (36) and Insane (about a hundred, cut in the picture's own shape); Auto climbs a level a round in Elimination
- **Pictures:** ours by theme, or the host's own photo; **Next Jigsaw** starts another straight after, and Surprise me takes one the room hasn't had lately
- **See the full picture:** tapping the small picture by the pieces opens it as big as the screen allows; the game carries on behind it

### 🔦 Seek & Find

Explore a procedurally generated 3D room in first-person POV and race to find every hidden relic before your friends do. Every match reshuffles furniture slots, clutter, lighting palette, and item hiding spots from the room's seed so no two games are the same while everyone in the same room races the exact same layout.

- **Access (Pro + 3 free trials):** Seek & Find is a Pro feature. Non-Pro players (whether hosting or invited to a room) get 3 free timed trials (35 seconds each, tracked server-side per account or browser guest), after which the hunt pauses with a Subscribe-to-Pro prompt.
- **Themes (v1):** Wizard's Workshop and Treasure Vault (or Random); architecture supports Toy Store and Potion Lab in a follow-up release.
- **Controls:** Fullscreen 3D canvas with WASD/Arrow keys + drag-to-look + direct cursor click on desktop, and a bottom-left virtual thumbstick + drag-to-look + direct tap on mobile. Visible items can be clicked from anywhere with line of sight; drawers, cabinet doors, and treasure chests require walking within reach to open.
- **Difficulty:** Easy (5 items, color icons), Medium (8 items, monochrome silhouettes, 2–3 in containers), Hard (12 items shown as short 2–4 word clues, 4–5 in containers, plus lookalike decoys).
- **Modes & Players:** Classic and Speed, 1 to 20 players (solo supported). Ranking prioritizes finished fastest, then most items found, then score, then earliest last find. Wrong grabs incur a 1s shake and -25 pts; Magic Pulse (25s cooldown, -100 pts) reveals a golden directional glow toward one remaining item.

### 🔗 Connections

Find the four groups hiding in sixteen words: four words that go together, picked out of look-alike decoys.

- **How it plays:** pick four words at a time; a found group becomes one bar, and a wrong set costs one of your four mistakes
- **Players:** 1 to 20
- **Modes:** Classic (no clock; first to find all four groups wins), Speed (against the countdown; fastest solve wins, the most groups found if time runs out), Elimination (a new puzzle each round; the fewest groups go out, until two meet in the final)
- **Levels:** Easy, Medium or Hard — the puzzles come from the content bank
- **Settings:** mode, level and time: 3, 5 or 10 minutes, for the whole game in Speed and each round in Elimination

### 🔢 Logic

Fill the grid so every row, column and box holds each number once, from the clues already in it.

- **How it plays:** tap a cell, then a number key; a wrong pick costs one of your three mistakes
- **Players:** 1 to 20
- **Modes:** Classic (no clock; first to fill the grid wins), Speed (against the countdown; fastest solve wins, the most cells filled if time runs out), Elimination (a new grid each round; the fewest cells filled go out, until two meet in the final)
- **Levels:** Easy (4×4), Medium (6×6), Hard (9×9) — the grids are made from the room's seed, so a race gets the same one
- **Settings:** mode, level and time: 5, 10 or 15 minutes, for the whole game in Speed and each round in Elimination

### ⚡ Reaction

See the target, find it, tap it. The round says what to tap — “Tap the 🍌 Banana” — the countdown runs 3, 2, 1, and the options come up at an instant nobody can guess. The fastest correct tap wins.

- **How it plays:** all together, round by round. What to tap is announced, then the board appears on every screen at the same moment. A wrong tile flashes red where you tap it and you carry on — only the target counts, so a mistake never costs the round. Too slow and it's missed
- **Players:** 1 to 20
- **Levels:** Easy (1 tile: pure reaction), Medium (2: pick the right one), Hard (4: find it among four), Insane — a 5×5, 6×6 or 7×7 grid to search, the host picks the size
- **Settings:** level (and the grid for Insane); 5, 10 or 15 rounds; 2, 3 or 5 seconds to find and tap
- **Points:** faster taps score more, down to nothing at the end of the window; a miss scores nothing. The standings rank everyone by their average round, fastest first, and equal times share the rank. Rounds found first try — no wrong tile on the way — build a streak, and every round past the first two in a row pays a 1,000-point streak bonus
- **Between rounds:** the live standings come up with each round's times — rank, where everyone stood last round (▲▼ places gained or lost), first-try streaks on fire, and everyone's average
- **Sharing:** the share card leads with your fastest single hit and your average time, with the level it was played on
- **Timing:** each round's wait comes from the room's seed, and the options reach every screen at the same moment (details in [ARCHITECTURE.md](ARCHITECTURE.md#fair-timing-and-scoring))

### 🧠 Memory

Everyone sees the same six items for the same moment — 🐱 🦜 🍕 🎸 🐶 🚗 — then the items go and a question comes: which was NOT shown? What was in position 4? How many animals?

- **How it plays:** all together, round by round. Look while the clock runs out, then pick your answer; a right answer scores more the faster it is
- **Players:** 1 to 12
- **Settings:** 5, 10 or 15 rounds; 3, 5 or 8 seconds to remember
- **Questions:** three kinds, taking turns: the one that was not shown, what stood in a position, and how many of a kind
- **Timing:** the reveal is timed by the server, so every screen shows the items for exactly as long (details in [ARCHITECTURE.md](ARCHITECTURE.md#fair-timing-and-scoring))

### 🙋 Most Likely To

A prompt comes up — Most likely to… forget their own birthday — and everyone taps the player it fits best.

- **How it plays:** everyone votes for one player, themselves included, on a grid of faces; the faces at the bottom light up as people vote. The vote is timed and closes early once everyone has voted. The reveal (6 seconds) shows each player's votes, the winner or winners (ties are shared) and who voted for whom, unless votes are anonymous. The winner comes up big, everyone else with a vote as a row, and a vote that read the room says so
- **Players:** 3 to 20
- **Points:** 100 for a vote that reads the room: one for a player who ended with the most votes. Equal points share a placing
- **Settings:** 5, 10 or 15 rounds; 10, 15, 20 or 30 seconds to vote; prompt pack: Classic, Family, Work or Couples; anonymous votes on or off
- **Prompts:** at least 60 per pack in `packages/content/src/prompts/most-likely-to.json`, drawn from the room's seed with no repeats in a game, the least seen first
- **Coming and going:** votes for a player who leaves are dropped (their voters can vote again), and a newcomer votes and can be voted for from the next round

### 🕵️ Impostor

Everyone gets the same secret word except one player, the impostor, who only knows its category and has to blend in. Each player’s card can be hidden from anyone looking over their shoulder (the Hide button, or the word in the top line).

- **How it plays:** each round, everyone takes a timed turn to give a one-word clue, in an order picked at random, except that the impostor never goes first. Then everyone votes for who they think the impostor is. The most votes accuses; a tie lets the impostor escape. A caught impostor gets a last chance: pick the word from eight choices. The reveal shows the impostor, the word, every vote and the guess
- **Clues:** typed (one word, up to 24 characters, shown to everyone as it arrives and checked against the blocked words; the crew can’t say the word) or out loud, for a group in the same room: the screen shows whose turn it is, with a Done button
- **Players:** 4 to 12. The impostor changes every round, shared out evenly and never the same player twice in a row when anyone else can take it
- **Points:** 1,000 to each crew member who voted for the impostor; 1,500 to an impostor the vote missed; 750 to a caught impostor who picks the word
- **Settings:** 3, 5 or 8 rounds; 15, 20 or 30 seconds a clue; 20, 30 or 45 seconds to vote; typed or spoken clues; the words from Mixed, Food, Animals, Places, Jobs, Things at home or Sports
- **Comings and goings:** if the impostor leaves, the round ends as a crew win; a clue-giver who leaves is skipped; newcomers join from the next round; under three players left ends the game

### 💜 How Well Do You Know Me?

How well do your friends really know you? Each round one of you is in the spotlight.

- **How it plays:** each round one player is in the spotlight. A question about them comes up — “What's Ada's ideal Saturday?” — with four answers. They pick their true answer in private while everyone else guesses what they picked, on the same clock; the round ends early once everyone has answered. The subject reads the question about themselves (“What's your ideal Saturday?”). Then the reveal: their answer in green, with everyone's face on the answer they guessed
- **Turns:** the spotlight goes round in seat order, so everyone has a turn before anyone has a second. Players who leave drop out of the rotation; late joiners join it, in the current cycle
- **Players:** 2 to 20, so it works for a couple
- **Settings:** 5, 10 or 15 rounds; 15, 20 or 30 seconds to answer; a question pack: Couples, Best friends, Family or Friend group (the default)
- **Points:** a right guess scores 750 to 1,000, more the faster it came; the subject scores 500 for everyone who guessed them right. If the subject doesn't answer in time, or leaves mid-round, the round is void and nobody scores
- **Questions:** at least 50 in each pack, written for the game; a game never repeats one, and the draw avoids ones the players have seen lately

### 🤥 Bluff Master

Two truths and a lie: spot the lie.

- **Classic (1 to 20 players, works solo):** three statements on a topic — Human body, Animals, History, Nigeria, Science & space, Food, Around the world, or Mixed — two true and one false. Everyone picks the lie before the server-timed clock runs out (it closes early once everyone has picked). The reveal shows the lie and what's really so (with its source), one line on why each true one is true, and who picked what. A right pick scores 500 to 1,000, more the faster it came
- **Your Own (3 or more players):** players take turns as the bluffer, in an order from the room's seed. The bluffer types two true things and one lie about themselves (4 to 90 characters each, checked against the blocked words, with tap-to-use ideas for anyone stuck); the server shuffles them. Everyone else votes for the lie. The bluffer scores 500 for each player fooled; voters score 500 to 1,000 for spotting it. The reveal shows each statement with the faces of who picked it, as Most Likely To's does. A bluffer who doesn't write in time, or leaves, loses the turn and nobody scores
- **Settings:** mode; Classic's topic and 5, 10 or 15 rounds; Your Own's 1 or 2 turns each and 60, 90 or 120 seconds to write; 15, 20, 30 or 45 seconds to pick
- **Fairness:** which statement is the lie never leaves the server before the reveal, except to the bluffer who wrote it
- **Content:** 200 Classic sets in `packages/content/src/bluff/sets.json`, about 29 a topic, each lie with its correction and a source

### ⬆️ Higher or Lower

One card shows a thing and its value — Nigeria's population is about 233 million — and the next card's value is hidden. Does Ghana have more people, or fewer? Everyone picks Higher or Lower before the clock runs out, then the hidden value counts up, and that card becomes the one everyone can see.

- **How it plays:** all together, round by round. The picks are timed by the server and close early once everyone has picked; the hidden value (and its source) is never sent before the reveal. Up and Down arrow keys pick too
- **Categories:** Mixed (a few rounds from each in turn), Countries (populations, areas), Football (international goals and caps, World Cup goals, record transfer fees), Music (weeks at No. 1 on the Billboard Hot 100, album years), Movies (box office, Oscars, running times), Nigeria (state areas, history, Nollywood), Science & nature (mountains, towers, rivers, planets, speeds)
- **Players:** 1 to 20
- **Modes:** Classic and Elimination. Classic with friends plays 10, 15 or 20 rounds: a wrong pick breaks your streak but you stay in. Alone, Classic is one life — the game goes on until your first wrong pick, and your best streak is kept on the device. Elimination (2 or more players): a wrong or missed pick puts you out, unless nobody got the round right; the last one in wins
- **Points:** a right pick scores 500 to 1,000, more the faster it came; with friends, every right pick past the second in a row adds a 100-point streak bonus, up to 500
- **Settings:** category, mode, rounds (Classic with friends), and 5, 8, 10 or 15 seconds to pick
- **Cards:** over 500 in `packages/content/src/higherLower/`, each with the year of its figure (shown on the card) and its source (shown at the reveal). Cards come in decks measured the same way; the rounds chain from the room's seed, close values first, never two equal values, and never two too close to call once rounded (each deck sets the gap)

### 👀 Whose Eyes?

Only a strip of a famous person's eyes, cut from a photo. Who is it? The fastest to type the name wins, like the talk-show game.

- **How it plays:** a 3-second get-ready, then everyone sees the same eyes and types a name. Typing is forgiving: case, accents, spaces and punctuation don't matter, any listed name counts (stage name, real name, well-known nicknames) and small typos pass in longer names (one in 5–8 letters, two in 9 or more; short names must be exact). Each player has 3 tries a round; wrong names are only ever shown to the player who typed them. The reveal (6 seconds) shows the whole photo, the name, its credit, and who got it, fastest first
- **Modes:** **Classic** — everyone who names them scores, and the round ends when time runs out or everyone has got it or run out of tries. **Speed** — the first right answer the server hears takes the round and ends it there; nobody else scores
- **Players:** 1 to 20, so it works solo
- **Points:** 500 to 1,000 for a right answer, more the faster it came (timed as in the quiz). In Speed only the first scores
- **Settings:** Categories is **All**, a mixture of every one (the default), or **Choose**, which opens a pop-up where the host ticks one or more (Nigerian Music, Nigerian Politics, Nollywood, Football, and any added since; one with no faces yet isn't listed, and hosts aren't told how many faces a category has). Difficulty is **Auto** (the default: anyone, at random), Easy, Medium, Hard or Insane, one pick for all the categories played. When there are fewer people at that difficulty than rounds, the closest one fills in (the easier on a tie) rather than anyone coming up twice. Then Scoring, Classic or Speed; 5, 10 or 15 rounds; and 10, 15 or 20 seconds a round. **After every round** the whole photo and the name show for 6 seconds, with a Skip button that counts down; the next round starts early once everyone has skipped. Each player can keep the answers for the end instead, in their own Settings (**Whose Eyes?**, Show answers; remembered on the device, guests too), which shows them only how the round went and skips by itself. Either way the results end with every face from the game, each marked with how it went for you
- **People:** a starter set of 19 to 22 per shipped category (at least 15, the longest game) in `packages/content/src/whoseEyes/people.json`, with pictures in `apps/web/public/art/whose-eyes/`, all freely licensed from Wikimedia Commons and credited at the reveal. Admins add more under **Whose Eyes?** in the admin pages (`/admin/whose-eyes`): pick a photo and the box goes onto the eyes by itself (a face detector in the browser), with the 4:5 photo shown after the round framed around it; drag either if it's off (inside the eyes moves the eyes, anywhere else the photo frame), pull the slider beside the photo (up for smaller, down for bigger, clicking like a zip) or pinch to size the eyes, drag the dashed photo's corner to size that, give the names, and add. The photo is never stretched: the cropper keeps its shape. Pressing a person's name in the list (starter set or upload) adds more photos of them the same way; each game shows one of a person's photos, picked at random, and added photos can be taken out one by one. **New category** on the same page makes another category, by admins or staff; only an admin can delete one, once nobody is in it. Adding someone who's already in the category (their name, typed even a little differently) adds the photo to them instead, with any new names of theirs; another name that's someone else's is refused, naming it. Each person, starter set included, is set as easy, medium, hard or insane there, by admins and the staff allowed to; until then they play as medium. An upload's other names can be changed when it's picked; the starter set's ship with the site. The list runs A to Z. No credit is asked for, and the reveal shows none for uploads (the starter set's photos keep theirs, as their licences ask). The browser cuts both pictures and the server keeps them in D1. A game draws from the starter set and the uploads together, with no repeats in a game, the least seen first
- **No peeking:** before the reveal a player's screen only ever gets the eyes, under a file name or key that says nothing about who it is or where the whole photo is. The name, the photo and everyone's guesses arrive only at the reveal
- **Comings and goings:** a newcomer joins from the next round (straight in during the get-ready); a round ends early if everyone left still in it is done

### 🔮 Mind Reader

Guess the secret from five clues, revealed one at a time from vague to obvious: “It's an animal.” → “It can copy human speech.” → … → “It has a grey body and a bright red tail.” (an African grey parrot).

- **How it plays:** everyone gets the same secret, and the server shows the next clue every few seconds, the same moment on every screen (the last clue stays up twice as long). Type a guess at any time; a wrong guess shakes, shows struck through and costs a little, and you get three a round. The round ends when everyone has it or is out of guesses, or the time runs out. Then the answer comes up with a fun fact, and the clue each player got it on
- **Players:** 1 to 20. Solo plays the same rounds, scored on fewest clues and speed
- **Points:** 1,000 on clue 1, then 800, 600, 450 and 300, plus up to 100 for speed within the clue, less 50 for each wrong guess (never under 100). With others playing, the first right answer scores 200 more
- **Answers** are checked on the server, generously: case, accents, spacing, punctuation and a leading “the” don't matter, every secret has its aliases (grey parrot, African gray…), and longer answers forgive a typo or two (`packages/game-core/src/games/answers.ts`, shared with other typed-answer games)
- **Settings:** topic (Mixed, Animals, Places, Food, Things, Nigeria & Africa); level (Easy, Medium, Hard or Auto); 5, 10 or 15 rounds; 4, 6 or 8 seconds a clue
- **Secrets:** at least 30 a topic, 160 in all, in `packages/content/src/mindReader/`, each with five clues, aliases and a fact; tests check no clue gives away an accepted answer
- **Comings and goings:** someone new joins from the next secret (straight in during the countdown); someone who comes back carries on with the round they were in

### 😀 Emoji Decoder

Decode a phrase written in emojis: 🦁👑 = The Lion King, 🐢🚗🚗🚗 = go-slow, 🌧️🐱🐶 = raining cats and dogs.

- **How it plays:** on the shared rounds rules, like Word Rush. Speed is everyone starting together, then each at their own pace (solo, or a race with friends); Elimination is everyone on the same puzzle, knock-outs until two meet in a final (3 or more players). A wrong answer shakes and costs a try (3 a round); Give up moves on. Every puzzle ends by revealing the answer and a one-line “how to read it”
- **Levels:** Easy is multiple choice from four (wrong answers from the same category); Medium is typed, with the letter count shown word by word; Hard is typed with no help; Auto climbs from easy to hard. Sayings are the exception: always typed against their dashes, at every level, as a long phrase needs its shape to be fair
- **Answers** are checked on the server as generously as Mind Reader's (case, accents, spacing, punctuation, “the”, aliases such as `fast and furious` or `cote d'ivoire`, and a typo or two on longer answers). Typed answers go through the blocked-words check
- **Players:** 1 to 20
- **Settings:** category (Mixed, Compound words, Movies, Songs, Sayings & idioms, Nigerian & African, Food, Places); mode; level; 5, 10 or 15 rounds; 20, 30 or 45 seconds a round. The setting is called `theme` in the code, because the room reads a `category` setting as a quiz topic
- **Puzzles:** 236 in `packages/content/src/emojiDecoder/`, at least 30 a category. A test allows only emojis from Unicode 13 or earlier (no ZWJ sequences, flags or skin tones, nothing from Emoji 14 on) and none that look different from one platform to the next, such as the pistol. The one ZWJ sequence let through by name is 👩‍🦳 (Port Harcourt's "hair"), from Emoji 12.1 and one picture on every current phone

### 💬 Say What?

Decode phonetic gibberish (Mad Gab style: “Isle Of View” = I love you, “Eye Scream Cone” = Ice cream cone) and visual rebus wordplay (I over STAND = I understand, TOUCH going down = Touchdown).

- **How it plays:** on the shared rounds rules, like Emoji Decoder. Speed is everyone starting together, then each at their own pace (solo, or a race with friends); Elimination is everyone on the same puzzle, knock-outs until two meet in a final (3 or more players). A wrong answer shakes and costs a try (3 a round); Give up moves on. Every puzzle ends by revealing the answer and a one-line “how to read it”
- **Levels:** Easy is multiple choice from four (wrong answers from the same puzzle type); Medium is typed, with the letter count shown word by word; Hard is typed with no help; Auto climbs from easy to hard
- **“Say it” hint (Gibberish):** on Easy and Medium Gibberish puzzles, players can tap **Say it** to hear the clue read aloud quickly using browser speech synthesis. Using it takes 20% off that round's points (replaying the audio in the same round is free); disabled on Hard and on Rebus puzzles
- **Answers** are checked on the server as generously as Emoji Decoder's (`answers.ts`), and typed answers go through the blocked-words check
- **Players:** 1 to 20
- **Settings:** puzzle type (Mixed, Gibberish, Rebus); mode; level; 5, 10 or 15 rounds; 20, 30 or 45 seconds a round
- **Puzzles:** 132 in `packages/content/src/sayWhat/` (66 Gibberish, 66 Rebus), balanced across easy, medium and hard. Rebus clues use a structured layout spec (`stack`, `repeat`, `vertical`, `scramble`, `row`, `inside`) so every screen renders them consistently

### 🔗 Word Chain

Each word must start with the last letter of the one before: cat → tiger → rabbit → turtle.

- **Modes:** Last Letter (any real English word) and Category Chain (the word must also fit the category: Animals, Countries, Foods or Nigerian cities & towns; once the category has nothing left for a letter, any letter will do)
- **How it plays:** with friends (2 to 12), players take turns in an order from the seed, on a server-timed clock that starts at the host's 10, 15 or 20 seconds and gets 6% shorter with every word in the chain (never under 5). A word that isn't real, or isn't on the category's list, or a turn that runs out costs one of 3 lives, and the turn passes on. The last one standing wins (500 points). Solo, it's one chain against one clock (60, 90 or 120 seconds), with the same three lives; the best chain is kept on the device
- **Rules:** no word twice in the chain; a shortest-word setting (2 to 5 letters); hard letters bans words ending in E, S, T, D, Y, R or N, so harder letters come up. The screen checks the first letter, length, ending and repeats before sending, so a slip costs nothing; the server checks again
- **Points:** 50 a word plus 10 a letter
- **Words** are checked on the server against `an-array-of-english-words` (MIT, about 270,000 words from the Letterpress list), loaded on demand by the room the first time a Word Chain game needs it, and handed to the rules with `setWordChainDictionary`; it never reaches the web app. Category lists are in `packages/content/src/categories/`, written "Answer|alias", and matched generously. Typed words go through the blocked-words check
- **Comings and goings:** leaving passes your turn on with no life lost; coming back puts you back in the order with the lives you had; someone new watches and plays the next game

### 🔤 Category Clash

A category and a letter: “An animal beginning with B”. Type as many answers as you can before the clock runs out.

- **How it plays:** everyone gets the same category and letter, on a server-timed clock (30, 45 or 60 seconds; it ends early once everyone presses Done). Answers stay hidden until the reveal; everyone only sees how many each player has. An answer counts only if it genuinely starts with the letter (a leading “the” is set aside), and you can take one back while the clock runs
- **Scoring at the reveal (Scattergories-style):** a valid answer scores 100; one that two or more players gave scores nothing (“Repeated answers don't score”); with friends, an answer only you gave scores 50 more; a rare answer from the list scores 50 more. The reveal shows every player's answers and a few more from the list
- **Checking:** curated lists with aliases, matched generously (`answers.ts`). With friends, an answer that isn't on the list goes to a quick vote of everyone else (15 seconds; it counts if more say yes than no). Solo, it simply doesn't count
- **Content:** 33 categories in `packages/content/src/categories/`, shared with Word Chain: everyday (animals, foods, jobs, clothing, body parts, things in a kitchen or house…), Naija & Africa (Nigerian foods, cities, states, first names, slang, African countries and cities, Afrobeats & Nollywood words), around the world (countries, capitals, languages, car brands, sea creatures) and fun (cartoon characters, football clubs, instruments, toys & games). Answers are written "Answer|alias", a leading * marks a rare one; each category has a level (1 broad to 3 narrow). A letter is used for a category only with at least 4 answers starting with it
- **Settings:** 5, 10 or 15 rounds; 30, 45 or 60 seconds; the category pack (Mixed, Everyday, Naija & Africa, Around the world, Fun & entertainment)
- **Solo** climbs: broad categories and common letters first, narrow categories and rarer letters by the end
- **Players:** 1 to 16. Someone new joins from the next round; typed answers go through the blocked-words check

## After launch

New games are added one at a time. These are planned concepts, not necessarily playable catalogue entries yet.

| Game             | How it plays                                                                             | Notes                                                |
| ---------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Guess the Answer | Everyone answers an open question anonymously, then players guess who wrote each answer. | Typed answers need text filtering.                   |
| Guess the Song   | Identify a song, artist, album, decade or genre from an audio clip.                      | On hold: music needs licensing before this can ship. |

## Home-screen taxonomy

The catalogue has seven discovery views in this order: **All**, **Quiz**, **Brain Games**, **Puzzles**, **Word & Skill**, **Party & Social**, and **Couples**.

Each game is in exactly one category, never two (decided 2026-11-28). The All view includes every implemented catalogue game exactly once.

| Current catalogue game   | Category       |
| ------------------------ | -------------- |
| Quiz                     | Quiz           |
| Jigsaw                   | Puzzles        |
| Seek & Find              | Puzzles        |
| Emoji Decoder            | Puzzles        |
| Say What?                | Puzzles        |
| Word Rush                | Word & Skill   |
| Memory                   | Word & Skill   |
| Logic                    | Brain Games    |
| Pattern / Sequences      | Brain Games    |
| Connections              | Brain Games    |
| Higher or Lower          | Brain Games    |
| Mind Reader              | Brain Games    |
| Reaction                 | Word & Skill   |
| Word Chain               | Word & Skill   |
| Category Clash           | Word & Skill   |
| Spot It                  | Word & Skill   |
| Most Likely To           | Party & Social |
| Would You Rather         | Party & Social |
| How Well Do You Know Me? | Couples        |
| Predict Me               | Couples        |
| Impostor                 | Party & Social |
| Draw & Guess             | Party & Social |
| Bluff Master             | Party & Social |
| Whose Eyes?              | Party & Social |

On the Games page, Quiz is a section rather than a tile: its tiles are the quiz's live topics (Bible, Quran, History, Music…), each starting a quiz room on that topic.

Future game concepts should receive category assignments when they are actually implemented and added to the live catalogue.
