import type { GameId } from "./games/registry";

export type GameGroupId = "all" | "quiz" | "brain" | "puzzle" | "skill" | "party" | "couples";
export type GameCategoryId = Exclude<GameGroupId, "all">;

/** Subset of web UI icon glyphs used by the game catalog and category navigation. */
export type CatalogIconName =
  | "help"
  | "puzzle"
  | "letters"
  | "star"
  | "grid"
  | "bulb"
  | "link2"
  | "bolt"
  | "layers"
  | "chat"
  | "search"
  | "chart"
  | "users"
  | "eye"
  | "heart"
  | "shield"
  | "pencil";

export interface SeoFaq {
  readonly q: string;
  readonly a: string;
}

export interface GameGroupDef {
  readonly id: GameGroupId;
  readonly label: string;
  /** Display name alias kept identical to `label` for existing web catalog callers. */
  readonly name: string;
  readonly icon: CatalogIconName | null;
  readonly slug: string | null;
  readonly path: string;
  readonly ogImage: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly intro: string;
  readonly faqs: readonly SeoFaq[];
}

export interface CatalogGameDef {
  readonly id: GameId;
  /** Canonical URL slug: `"sudoku"` for `id === "logic"`, else `id`. */
  readonly slug: string;
  readonly aliasSlugs?: readonly string[];
  readonly name: string;
  /** Existing short card description. */
  readonly description: string;
  /** How few and how many can play, matching `${minPlayers}-${maxPlayers} players`. */
  readonly players: string;
  /** The game's single fixed category: never two. */
  readonly groups: readonly [GameCategoryId];
  readonly art: string;
  /** Full 16:10 cover picture (`/art/covers/<id>.webp`); omitted on `quiz`. */
  readonly cover?: string;
  /** 1200x630 JPEG Open Graph preview card (`/og/games/<slug>.jpg`). */
  readonly ogImage: string;
  readonly colors: readonly [string, string];
  readonly icon: CatalogIconName;
  /** Existing tile link target (`/games/quiz`, `/games/jigsaw`), or `null` if it opens a room directly. */
  readonly href: string | null;
  /** Game ID opened directly from a HomePage tile, or `null` for games with dedicated pickers. */
  readonly starts: GameId | null;
  /** Canonical SEO landing page path (`/games/<slug>`). */
  readonly landingPath: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly longSummary: string;
  readonly howToPlay: readonly string[];
  readonly modes: readonly string[];
  readonly contentSummary: string;
  readonly greatFor: readonly string[];
  readonly keywords: readonly string[];
  readonly faqs: readonly SeoFaq[];
  readonly relatedIds: readonly GameId[];
}

export interface QuizTopicSeoDef {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly path: string;
  readonly ogImage: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly longSummary: string;
  readonly covers: readonly string[];
  readonly faqs: readonly SeoFaq[];
}

export interface GuidePageDef {
  readonly slug: "play-with-friends" | "study-and-exams";
  readonly path: `/${"play-with-friends" | "study-and-exams"}`;
  readonly title: string;
  readonly h1: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly intro: string;
  readonly ogImage: string;
  readonly faqs: readonly SeoFaq[];
}

/** Fixed category order across the Games page, SidePanel, hubs, and sitemaps. */
export const GAME_GROUPS: readonly GameGroupDef[] = [
  {
    id: "all",
    label: "All",
    name: "All",
    icon: null,
    slug: null,
    path: "/games",
    ogImage: "/og/default.jpg",
    seoTitle: "All 23 Free Online Multiplayer Party & Brain Games | Whizard",
    seoDescription:
      "Browse all 23 free multiplayer browser games on Whizard across Quiz, Brain Games, Puzzles, Word & Skill, Party & Social, and Couples. No download or sign-up.",
    intro:
      "Explore all 23 live browser games on Whizard — from Bible and global trivia quizzes to Sudoku, Impostor, Draw & Guess, and couples challenges. Every game runs free in any phone or desktop browser with instant room codes and QR invites.",
    faqs: [
      {
        q: "How many games are free to play on Whizard?",
        a: "All 23 games on Whizard are free to play in your browser with up to 20 players in a room, with no download or account required.",
      },
      {
        q: "Do friends need an app or account to join?",
        a: "No. Share a 6-character room code, invite link, or QR code and everyone joins straight in their phone or desktop browser.",
      },
      {
        q: "Can I play Whizard games solo as well as with friends?",
        a: "Yes. Sixteen of the 23 games support solo play alongside live multiplayer rooms, and you can also practise custom question banks and daily emoji puzzles on your own.",
      },
      {
        q: "Which Whizard games work for large groups or TV game nights?",
        a: "Every room supports TV display mode for living rooms, classrooms, and churches. With Pro, live rooms scale up to 200 people for crowd-ready games, and Tests by Link scale up to 500 participants.",
      },
    ],
  },
  {
    id: "quiz",
    label: "Quiz",
    name: "Quiz",
    icon: "bulb",
    slug: "quiz",
    path: "/games/quiz",
    ogImage: "/og/games/quiz.jpg",
    seoTitle: "Free Online Multiplayer Quiz & Trivia Topics | Whizard",
    seoDescription:
      "Play free live multiplayer trivia across 12+ quiz topics and 2,490+ questions — Bible, Quran, History, Science, Football, Nigerian Culture & more. No sign-up.",
    intro:
      "Pick from 12+ curated quiz topics covering 2,490+ fact-checked questions, community question banks, or your own custom study banks. Play Classic, Speed, or Elimination rounds solo or live with friends.",
    faqs: [
      {
        q: "How many quiz topics and questions are included?",
        a: "Whizard ships with 2,490 fact-checked questions across 12 core topics — including 510 Bible questions and 180 each in Quran, Geography, History, Science, Animals, Football, Movies, Music, Nigerian Culture, General Knowledge, and Pop Culture — plus live admin-managed topics and community banks.",
      },
      {
        q: "What quiz game modes can I choose?",
        a: "Play Classic mode at your own pace with no clock, Speed mode with 10, 20, or 30-second timers that reward faster answers, or Elimination mode for 3 or more players where lowest scorers are knocked out each round.",
      },
      {
        q: "Can I host a quiz using my own questions?",
        a: "Yes. With a Pro account you can create custom question banks by typing questions in or importing Word (.docx/.doc), CSV, and plain text files, then run them live in rooms or as timed Tests by Link.",
      },
      {
        q: "Do Bible and Quran quiz questions include references?",
        a: "Yes. Every Bible question includes a verse reference and every Quran question includes a surah, ayah, or Sira reference shown during review along with clear explanations.",
      },
    ],
  },
  {
    id: "brain",
    label: "Brain Games",
    name: "Brain Games",
    icon: "bulb",
    slug: "brain-games",
    path: "/games/brain-games",
    ogImage: "/og/games/sudoku.jpg",
    seoTitle: "Free Online Multiplayer Brain Games & Logic Puzzles | Whizard",
    seoDescription:
      "Challenge friends in 5 free browser brain games: Sudoku, Connections, Pattern Sequences, Higher or Lower, and Mind Reader. Solo or multiplayer, no sign-up.",
    intro:
      "Sharpen logic, deduction, and general intuition with five head-to-head browser brain games. Every player gets the exact same grid, sequence, or clue deck in real time — play solo or race up to 20 friends.",
    faqs: [
      {
        q: "Which brain games can I play on Whizard?",
        a: "Whizard’s Brain Games section features five live browser games: Sudoku (4×4, 6×6, and 9×9), Connections (36 four-group word grids), Pattern / Sequences, Higher or Lower (558 sourced stat cards), and Mind Reader (five-clue deduction).",
      },
      {
        q: "Can I play Whizard brain games alone?",
        a: "Yes. All five Brain Games support 1 to 20 players, so you can practise solo or share a room code to compete on the exact same puzzle against friends.",
      },
      {
        q: "Do players get the exact same puzzle in multiplayer brain games?",
        a: "Yes. Whizard seeds every multiplayer round on the server so everyone solves the identical Sudoku grid, word grid, number sequence, or clue deck simultaneously.",
      },
    ],
  },
  {
    id: "puzzle",
    label: "Puzzles",
    name: "Puzzles",
    icon: "puzzle",
    slug: "puzzles",
    path: "/games/puzzles",
    ogImage: "/og/games/jigsaw.jpg",
    seoTitle: "Free Online Multiplayer Puzzle Games in Browser | Whizard",
    seoDescription:
      "Play 3 free multiplayer puzzle games with friends: Jigsaw with custom photos, Emoji Decoder, and Say What? gibberish & rebus puzzles. Instant browser rooms.",
    intro:
      "Race friends through visual and wordplay puzzles built for instant browser play: assemble custom-photo Jigsaw puzzles, crack hidden Emoji Decoder phrases, or sound out Say What? phonetic gibberish and rebus clues.",
    faqs: [
      {
        q: "What puzzle games are available on Whizard?",
        a: "Puzzles includes Jigsaw (36 curated pictures plus custom photo upload), Emoji Decoder (236 emoji phrase puzzles across 7 categories), and Say What? (132 gibberish and rebus wordplay puzzles).",
      },
      {
        q: "Can I upload my own picture to make a multiplayer jigsaw puzzle?",
        a: "Yes. On the Jigsaw picker you can upload any photo from your phone or computer and race friends on 16, 25, 36, or ~100 shaped Insane pieces.",
      },
      {
        q: "Are Whizard puzzle games playable on mobile phones?",
        a: "Yes. All three puzzle games work smoothly in mobile and desktop browsers with touch-friendly piece swapping, drag-and-drop Insane trays, multiple-choice Easy levels, and typed Hard challenges.",
      },
    ],
  },
  {
    id: "skill",
    label: "Word & Skill",
    name: "Word & Skill",
    icon: "bolt",
    slug: "word-and-skill",
    path: "/games/word-and-skill",
    ogImage: "/og/games/word-rush.jpg",
    seoTitle: "Free Online Multiplayer Word & Skill Browser Games | Whizard",
    seoDescription:
      "Test speed and vocabulary across 6 free browser games: Word Rush, Word Chain, Category Clash, Memory, Reaction, and Spot It. Play solo or live with friends.",
    intro:
      "Fast-twitch reflexes meet quick-thinking wordplay across six live browser games. Race clocks in Word Rush, keep chains alive in Word Chain, think creatively in Category Clash, or test eyes and recall in Spot It, Memory, and Reaction.",
    faqs: [
      {
        q: "Which word and reflex games are in Word & Skill?",
        a: "Word & Skill includes Word Rush, Word Chain, Category Clash (Scattergories-style), Memory, Reaction, and Spot It — all free in your browser with live scoreboards.",
      },
      {
        q: "Are Word & Skill games playable solo and multiplayer?",
        a: "Yes. All six Word & Skill games start from 1 player, letting you practise solo (including Word Chain Solo Blitz) or compete live with 12 to 20 friends in a room.",
      },
      {
        q: "How does Whizard keep reaction and speed games fair online?",
        a: "The server synchronizes round seeds, clocks, and scoring allowances so every player faces the same puzzle or target timing and scores transparently on the shared leaderboard.",
      },
    ],
  },
  {
    id: "party",
    label: "Party & Social",
    name: "Party & Social",
    icon: "users",
    slug: "party-and-social",
    path: "/games/party-and-social",
    ogImage: "/og/games/impostor.jpg",
    seoTitle: "Free Online Multiplayer Party & Social Games | Whizard",
    seoDescription:
      "Host instant game nights with 6 free browser party games: Impostor, Draw & Guess, Most Likely To, Would You Rather, Bluff Master, and Whose Eyes? No sign-up.",
    intro:
      "Turn any hangout, Discord call, or living room TV into an instant game night. Expose hidden spies in Impostor, sketch frantic clues in Draw & Guess, vote on friends in Most Likely To, split the room in Would You Rather, spot lies in Bluff Master, or identify famous eyes.",
    faqs: [
      {
        q: "What are the best free browser party games on Whizard?",
        a: "Party & Social features six crowd-pleasing group games: Impostor (4–12 players), Draw & Guess (2–16), Most Likely To (3–20), Would You Rather (2–20), Bluff Master (1–20), and Whose Eyes? (1–20).",
      },
      {
        q: "Can we play Whizard party games in the same room or over Zoom and Discord?",
        a: "Yes. Play over voice/video calls from anywhere, or put the room on a TV or projector with Whizard TV Mode while everyone uses their own phone as a controller.",
      },
      {
        q: "Does Impostor support spoken clues for in-person game nights?",
        a: "Yes. Impostor lets groups choose typed clues or out-loud spoken clues with a quick Hide Card button so players sitting around the same table can keep their secret word hidden.",
      },
    ],
  },
  {
    id: "couples",
    label: "Couples",
    name: "Couples",
    icon: "heart",
    slug: "couples",
    path: "/games/couples",
    ogImage: "/og/games/how-well.jpg",
    seoTitle: "Free Online Games for Couples & Best Friends | Whizard",
    seoDescription:
      "Play free online games for couples, date nights, and long-distance friends: How Well Do You Know Me? and Predict Me. Join by code on any phone, no sign-up.",
    intro:
      "Made for date nights, long-distance calls, and best-friend hangouts. Take turns in the spotlight with How Well Do You Know Me? and Predict Me to see who truly knows your habits, stories, and wildest answers.",
    faqs: [
      {
        q: "Can two people play Whizard couples games together?",
        a: "Yes. Both How Well Do You Know Me? and Predict Me start from 2 players and also scale up to 20 players for double dates, best-friend groups, and family nights.",
      },
      {
        q: "Are Whizard couples games good for long-distance relationships?",
        a: "Yes. One partner creates a free room and texts the 6-character code or invite link — both players answer live on their phones from anywhere in the world with no app download.",
      },
      {
        q: "What question packs are included in Couples games?",
        a: "How Well Do You Know Me? includes 216 questions across Couples, Best Friends, Friend Group, and Family packs, while Predict Me includes 80 open-ended prompts across Couples, Best Friends, Friend Group, and Chaotic packs.",
      },
    ],
  },
];

/**
 * All 23 live games in exact display order matching `apps/web/src/catalog.ts` on `origin/main`.
 * Single source of truth for game cards, landing pages, SSR HTML, JSON-LD, sitemap, and llms-full.txt.
 */
export const CATALOG_GAMES: readonly CatalogGameDef[] = [
  {
    id: "quiz",
    slug: "quiz",
    name: "Quiz",
    description: "Test your knowledge across fun topics",
    players: "1-20 players",
    groups: ["quiz"],
    art: "/art/games/quiz.webp",
    ogImage: "/og/games/quiz.jpg",
    colors: ["#ff8c1a", "#4a1530"],
    icon: "help",
    href: "/games/quiz",
    starts: null,
    landingPath: "/games/quiz",
    seoTitle: "Free Online Multiplayer Quiz & Trivia Game | Whizard",
    seoDescription:
      "Play free live multiplayer quizzes with friends across 12+ topics and 2,490+ fact-checked questions, or host custom question banks. No sign-up required.",
    longSummary:
      "Whizard Quiz puts everyone on the exact same multiple-choice questions at the same instant, with live scores, streaks, and explanations at review. Choose from 12 shipped topics (2,490 fact-checked questions) plus live admin topics, community banks, or your own custom question banks in Classic, Speed, or Elimination mode.",
    howToPlay: [
      "Pick any quiz topic, community bank, or custom question bank and open a room.",
      "Share the 6-character room code, invite link, or QR code with friends, classmates, or a group.",
      "Choose Classic (untimed), Speed (10, 20, or 30s per question), or Elimination (3+ players) and pick Easy, Medium, Hard, or Auto difficulty.",
      "Lock in answers together and review explanations and verse references after each round.",
    ],
    modes: [
      "Classic (untimed, move on together)",
      "Speed (10s, 20s, or 30s clock — faster answers earn more points)",
      "Elimination (3+ players; lowest scorers knocked out until the final)",
      "Difficulty: Easy, Medium, Hard, or Auto (ramps up)",
      "5, 10, 15, or 20 questions free (up to 500 custom rounds & 200-player big rooms with Pro)",
    ],
    contentSummary:
      "2,490 fact-checked questions across 12 shipped topics (Bible 510; Quran, Geography, History, Science, Animals, Football, Movies, Music, Nigerian Culture, General Knowledge, and Pop Culture 180 each), plus live D1 topics and community or custom banks.",
    greatFor: [
      "Friends & family trivia nights",
      "Youth groups, Bible study & church gatherings",
      "Classrooms & study groups",
      "Solo practice and mistake review",
    ],
    keywords: [
      "multiplayer quiz game",
      "free online trivia with friends",
      "live browser quiz",
      "Bible trivia multiplayer",
      "custom quiz maker",
    ],
    faqs: [
      {
        q: "How many people can join a Whizard Quiz room?",
        a: "Up to 20 players can join free with no sign-up. With Pro, Classic and Speed quiz rooms support big crowds of up to 200 live players.",
      },
      {
        q: "Can I practise Whizard quizzes by myself?",
        a: "Yes. Quiz supports 1 to 20 players, so you can start a solo room on any topic or use Study Dashboard mistake review on custom and community banks.",
      },
      {
        q: "Are explanations shown after each question?",
        a: "Yes. Every shipped topic includes explanations at review, and Bible and Quran questions also display scripture or Sira references.",
      },
    ],
    relatedIds: ["higher-lower", "mind-reader", "bluff-master", "whose-eyes"],
  },
  {
    id: "jigsaw",
    slug: "jigsaw",
    name: "Jigsaw",
    description: "Race to put the picture back together",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/jigsaw.webp",
    cover: "/art/covers/jigsaw.webp",
    ogImage: "/og/games/jigsaw.jpg",
    colors: ["#ffb52c", "#3d1a6e"],
    icon: "puzzle",
    href: "/games/jigsaw",
    starts: null,
    landingPath: "/games/jigsaw",
    seoTitle: "Multiplayer Jigsaw Puzzle Online — Custom Photos | Whizard",
    seoDescription:
      "Race friends on the same browser jigsaw puzzle! Pick from 36 pictures across 6 themes or upload your own photo, from 16 to ~100 shaped pieces. Free online.",
    longSummary:
      "Everyone in the room receives the exact same scrambled picture and races to assemble it first. Choose from 36 curated pictures across six themes, hit Surprise Me, or upload your own photo — then swap tiles cleanly on Easy, Medium, and Hard grids or drag interlocking shaped pieces on Insane mode.",
    howToPlay: [
      "Choose one of 36 curated pictures across 6 themes, pick Surprise Me, or upload your own photo.",
      "Select Classic, Speed (7–17 min), or Elimination mode and a difficulty from Easy (16 pieces) up to Insane (~100 shaped pieces).",
      "Share your room link or QR code so everyone gets the identical scramble.",
      "Tap two tiles to swap them on Easy–Hard, or drag shaped pieces from the tray in Insane mode to finish first.",
    ],
    modes: [
      "Classic, Speed (7–17 minute clock), and Elimination (Auto difficulty progression)",
      "Easy: 16 pieces (4×4 swap grid)",
      "Medium: 25 pieces (5×5 swap grid)",
      "Hard: 36 pieces (6×6 swap grid)",
      "Insane: ~100 shaped jigsaw pieces dragged from a tray onto the picture",
    ],
    contentSummary:
      "36 curated pictures across 6 themes (Animals 5, Food 5, Nigeria 5, Football 5, Places 5, Whizard 11) plus Surprise Me and custom photo uploads from your device.",
    greatFor: [
      "Relaxed solo puzzle breaks",
      "Head-to-head puzzle races with friends",
      "Family game nights with personal photos",
      "Phone and tablet touch play",
    ],
    keywords: [
      "multiplayer jigsaw puzzle online",
      "custom photo jigsaw puzzle",
      "free browser jigsaw with friends",
      "online jigsaw race",
    ],
    faqs: [
      {
        q: "Can I use my own photo in Whizard Jigsaw?",
        a: "Yes. You can upload your own image directly from your phone or computer and race friends to put it back together in a private room.",
      },
      {
        q: "How does Insane Jigsaw differ from Easy, Medium, and Hard?",
        a: "Easy (16 pieces), Medium (25), and Hard (36) use fast tap-to-swap tiles, while Insane cuts the picture into roughly 100 shaped jigsaw pieces that you drag from a tray onto the board.",
      },
      {
        q: "Can I play Whizard Jigsaw solo?",
        a: "Yes. Jigsaw works for 1 to 20 players in your browser with zero sign-up or download.",
      },
    ],
    relatedIds: ["emoji-decoder", "say-what", "logic", "spot-it"],
  },
  {
    id: "word-rush",
    slug: "word-rush",
    name: "Word Rush",
    description: "Unscramble and fill in words fast",
    players: "1-20 players",
    groups: ["skill"],
    art: "/art/games/word-rush.webp",
    cover: "/art/covers/word-rush.webp",
    ogImage: "/og/games/word-rush.jpg",
    colors: ["#6b45ff", "#23145a"],
    icon: "letters",
    href: null,
    starts: "word-rush",
    landingPath: "/games/word-rush",
    seoTitle: "Word Rush — Free Online Multiplayer Word Scramble | Whizard",
    seoDescription:
      "Unscramble jumbled words and fill missing letters faster than your friends in Word Rush. 240 words with hints, Speed & Elimination modes, free in browser.",
    longSummary:
      "Word Rush throws scrambled words and missing-letter puzzles at the whole room simultaneously with a short clue for every round. You get up to five tries per word before the clock runs out, with faster solves earning bigger points in Speed mode or keeping you alive in Elimination.",
    howToPlay: [
      "Start a Word Rush room and invite friends with the room code or link (or play solo).",
      "Pick Speed or Elimination mode, choose Easy, Medium, Hard, or Auto difficulty, and set 5, 10, or 15 rounds (20, 30, or 45 seconds).",
      "Read the hint and unscramble the letters or fill in the blanks before the timer hits zero.",
      "You have up to 5 tries each round — solve quickly to top the live scoreboard.",
    ],
    modes: [
      "Speed mode (1–20 players free; supports big rooms up to 200 with Pro)",
      "Elimination mode (3+ players; knocked out round by round)",
      "Levels: Easy, Medium, Hard, or Auto",
      "5, 10, or 15 rounds; 20s, 30s, or 45s per round",
    ],
    contentSummary:
      "240 curated English words with clues across three difficulty tiers (97 Easy, 80 Medium, 63 Hard), featuring both anagram scrambles and missing-letter formats.",
    greatFor: [
      "Word game lovers & vocabulary warm-ups",
      "Quick 5-minute office or classroom breaks",
      "Large live crowd games (Pro Speed mode)",
      "Solo word scramble practice",
    ],
    keywords: [
      "online word scramble multiplayer",
      "free word unscramble game with friends",
      "browser anagram race",
      "Word Rush game",
    ],
    faqs: [
      {
        q: "How many tries do you get per word in Word Rush?",
        a: "Each player gets up to 5 tries per round to crack the scrambled word or missing letters before time expires.",
      },
      {
        q: "Does Word Rush work for large groups?",
        a: "Yes. Word Rush takes up to 20 players free, and with a Pro host Speed mode opens up to 200 live players in one room.",
      },
      {
        q: "Can I adjust the difficulty in Word Rush?",
        a: "Yes. Hosts can choose Easy (97 words), Medium (80 words), Hard (63 words), or Auto so puzzles start friendly and ramp up.",
      },
    ],
    relatedIds: ["word-chain", "category-clash", "emoji-decoder", "say-what"],
  },
  {
    id: "memory",
    slug: "memory",
    name: "Memory",
    description: "Remember, match and win",
    players: "1-12 players",
    groups: ["skill"],
    art: "/art/games/memory.webp",
    cover: "/art/covers/memory.webp",
    ogImage: "/og/games/memory.jpg",
    colors: ["#15b58c", "#0b2a3c"],
    icon: "star",
    href: null,
    starts: "memory",
    landingPath: "/games/memory",
    seoTitle: "Multiplayer Memory Game Online — Visual Recall | Whizard",
    seoDescription:
      "Study 6 visual items for seconds, then answer surprise recall questions before the room does. Free online multiplayer memory game for 1–12 players, no sign-up.",
    longSummary:
      "Every round flashes a seed-generated set of six distinct items on every player’s screen for just 3, 5, or 8 seconds before hiding them. Then the twist hits: you might be asked which item was never shown, which item stood in position N, or how many of a kind appeared.",
    howToPlay: [
      "Open a Memory room for 1 to 12 players and pick 5, 10, or 15 rounds.",
      "Choose how long each 6-item tray stays visible: 3, 5, or 8 seconds.",
      "Memorize the icons, their exact order, and how many of each kind appear.",
      "When the cards flip away, answer the surprise recall question fast to score points.",
    ],
    modes: [
      "Reveal timer: 3s (intense), 5s (balanced), or 8s (relaxed)",
      "Round counts: 5, 10, or 15 rounds",
      "Three rotating question types: missing item, exact position, and category count",
      "1 to 12 players solo or head-to-head",
    ],
    contentSummary:
      "Procedurally seed-generated 6-item visual memory trays with server-synchronized reveal windows and three distinct recall challenge types so no two games repeat.",
    greatFor: [
      "Family-friendly play across all ages",
      "Short focus & observation warm-ups",
      "Head-to-head visual recall battles",
      "Solo brain training",
    ],
    keywords: [
      "online multiplayer memory game",
      "visual memory browser game",
      "free memory game with friends",
      "recall party game",
    ],
    faqs: [
      {
        q: "What kinds of questions does Whizard Memory ask?",
        a: "After showing six items briefly, each round asks one of three question types: which item was not shown, what stood in a specific numbered position, or how many items of a certain kind appeared.",
      },
      {
        q: "How many players can play Memory together?",
        a: "Memory supports 1 to 12 players simultaneously in a live room, with everyone seeing the exact same 6-item set at the exact same moment.",
      },
      {
        q: "Can we make rounds easier or harder?",
        a: "Yes. The host can set the viewing window to 8 seconds for younger players or casual rounds, 5 seconds for standard play, or 3 seconds for a fast challenge.",
      },
    ],
    relatedIds: ["spot-it", "reaction", "patterns", "logic"],
  },
  {
    id: "logic",
    slug: "sudoku",
    aliasSlugs: ["logic"],
    name: "Sudoku",
    description: "Crack the grid with clues and clear thinking",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/logic.webp",
    cover: "/art/covers/logic.webp",
    ogImage: "/og/games/sudoku.jpg",
    colors: ["#1aa6ff", "#0c1d5c"],
    icon: "grid",
    href: null,
    starts: "logic",
    landingPath: "/games/sudoku",
    seoTitle: "Multiplayer Sudoku Online — Free 4×4, 6×6 & 9×9 | Whizard",
    seoDescription:
      "Race friends on the exact same Sudoku grid online! Play free 4×4, 6×6, or 9×9 multiplayer Sudoku in Classic, Speed, or Elimination mode with no sign-up.",
    longSummary:
      "Whizard Sudoku turns the classic number puzzle into a tense live race. Every player in the room solves the exact same verified unique-solution grid — pick bite-sized 4×4, medium 6×6, or full 9×9 boards with up to three mistakes allowed, solo or against up to 20 friends.",
    howToPlay: [
      "Create a Sudoku room and share the code or QR link with friends (or play solo).",
      "Choose board size — Easy (4×4), Medium (6×6), or Hard (9×9) — and select Classic, Speed (5, 10, or 15 min), or Elimination.",
      "Fill each row, column, and box without repeating a number; stay within 3 mistakes.",
      "Track live progress as everyone races to complete the identical grid first.",
    ],
    modes: [
      "Easy (4×4 grid), Medium (6×6 grid), and Hard (classic 9×9 grid)",
      "Classic mode (untimed), Speed mode (5, 10, or 15 minutes), and Elimination",
      "Up to 3 mistakes allowed per board",
      "1 to 20 players solving the exact same seeded puzzle",
    ],
    contentSummary:
      "Seed-generated unique-solution Sudoku grids across 4×4, 6×6, and 9×9 sizes so every multiplayer room gets a fresh, verified fair puzzle.",
    greatFor: [
      "Competitive Sudoku races with friends",
      "Beginners learning on 4×4 and 6×6 grids",
      "Daily solo logic practice",
      "Phone and desktop browser play",
    ],
    keywords: [
      "multiplayer sudoku online",
      "free sudoku with friends",
      "online sudoku race",
      "4x4 6x6 9x9 sudoku browser",
    ],
    faqs: [
      {
        q: "Do all players get the same Sudoku board in multiplayer?",
        a: "Yes. Every player in a Whizard Sudoku room solves the exact same seed-generated grid simultaneously, making every race completely fair.",
      },
      {
        q: "What Sudoku grid sizes are available?",
        a: "Choose Easy (4×4) for quick rounds, Medium (6×6) for a brisk challenge, or Hard (9×9) for full classic Sudoku.",
      },
      {
        q: "How many mistakes are allowed in Whizard Sudoku?",
        a: "You are allowed up to 3 mistakes per puzzle, rewarding careful deduction alongside speed.",
      },
    ],
    relatedIds: ["connections", "patterns", "jigsaw", "mind-reader"],
  },
  {
    id: "patterns",
    slug: "patterns",
    name: "Pattern / Sequences",
    description: "Crack the number or visual pattern before the clock runs out",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/patterns.webp",
    cover: "/art/covers/patterns.webp",
    ogImage: "/og/games/patterns.jpg",
    colors: ["#06b6d4", "#1e1b4b"],
    icon: "bulb",
    href: null,
    starts: "patterns",
    landingPath: "/games/patterns",
    seoTitle: "Pattern & Number Sequences Game Online — Free | Whizard",
    seoDescription:
      "Spot the rule behind number and visual sequence puzzles before time runs out. Play Pattern / Sequences solo or with up to 20 friends free in your browser.",
    longSummary:
      "Pattern / Sequences challenges you to spot the hidden mathematical or visual rule in a progression and pick what comes next from four choices. After every round Whizard reveals the exact underlying rule, and back-to-back right answers build streak bonuses.",
    howToPlay: [
      "Open a Pattern / Sequences room for 1 to 20 players and invite friends by code or link.",
      "Pick Easy, Medium, Hard, or Auto difficulty, 5/10/15 rounds, and a 10, 15, or 20-second round clock.",
      "Inspect the sequence of numbers or symbols and pick the missing next element from 4 choices.",
      "Chain correct rounds for streak bonuses and read the revealed rule after every puzzle.",
    ],
    modes: [
      "Difficulty: Easy, Medium, Hard, or Auto",
      "Round counts: 5, 10, or 15 rounds",
      "Timer: 10s, 15s, or 20s per puzzle",
      "4 multiple-choice answers with rule reveal and streak bonuses",
    ],
    contentSummary:
      "Procedurally generated number and visual pattern sequences with verified unique rules shown at the end of every round so puzzles stay fresh every session.",
    greatFor: [
      "Logic & pattern-recognition practice",
      "Quick head-to-head brain races",
      "Classroom warm-ups & puzzle clubs",
      "Solo sequence streaks",
    ],
    keywords: [
      "number sequence game online",
      "pattern recognition multiplayer game",
      "free logic sequence puzzles",
      "brain game with friends",
    ],
    faqs: [
      {
        q: "Does Pattern / Sequences explain how each answer works?",
        a: "Yes. At the end of every round, Whizard displays the exact rule behind the number or visual sequence so everyone learns how the pattern worked.",
      },
      {
        q: "Can I play Pattern / Sequences solo or with friends?",
        a: "Both. Rooms support 1 to 20 players, and everyone sees the exact same sequence and 4 answer choices simultaneously.",
      },
      {
        q: "How long does a game take?",
        a: "With 5, 10, or 15 rounds and 10 to 20-second timers, most matches finish in 2 to 5 minutes.",
      },
    ],
    relatedIds: ["logic", "connections", "memory", "higher-lower"],
  },
  {
    id: "connections",
    slug: "connections",
    name: "Connections",
    description: "Find the four groups hiding in sixteen words",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/connections.webp",
    cover: "/art/covers/connections.webp",
    ogImage: "/og/games/connections.jpg",
    colors: ["#b05bff", "#2a0f5c"],
    icon: "link2",
    href: null,
    starts: "connections",
    landingPath: "/games/connections",
    seoTitle: "Multiplayer Connections Word Game Online — Free | Whizard",
    seoDescription:
      "Find 4 hidden groups of 4 in a 16-word grid faster than your friends! 36 curated Connections puzzles across Easy, Medium & Hard — free in browser, no sign-up.",
    longSummary:
      "Sixteen words sit on the board, hiding four clever categories of four. Tap four related words to lock in a group while dodging clever red herrings — you have up to four mistakes to solve all four sets faster than everyone else in the room.",
    howToPlay: [
      "Create a Connections room and share the room code or link (1–20 players).",
      "Choose Classic, Speed (3, 5, or 10 minutes), or Elimination mode and pick Easy, Medium, or Hard.",
      "Select 4 words that share a hidden theme and submit your guess — watch out for overlap traps.",
      "Solve all 4 groups within 4 mistakes to finish ahead of your friends.",
    ],
    modes: [
      "Classic (untimed), Speed (3, 5, or 10 min), and Elimination",
      "Difficulty tiers: Easy, Medium, and Hard",
      "Up to 4 mistakes allowed per 16-word board",
      "1 to 20 players racing on the same board",
    ],
    contentSummary:
      "36 hand-crafted 16-word Connections puzzles evenly balanced across 12 Easy, 12 Medium, and 12 Hard boards.",
    greatFor: [
      "Daily word-puzzle fans",
      "Friendly head-to-head word grouping races",
      "Solo brain teasers",
      "Cozy coffee-break sessions",
    ],
    keywords: [
      "multiplayer connections game online",
      "16 words 4 groups game with friends",
      "free word grouping puzzle",
      "browser connections game",
    ],
    faqs: [
      {
        q: "How many mistakes are allowed in Whizard Connections?",
        a: "Players get up to 4 mistakes per board to uncover all four hidden groups of four words.",
      },
      {
        q: "How many Connections puzzles are included?",
        a: "Whizard includes 36 curated 16-word Connections boards: 12 Easy, 12 Medium, and 12 Hard.",
      },
      {
        q: "Can I play Connections head-to-head with friends?",
        a: "Yes. Everyone in the room tackles the exact same 16-word grid at the same time, with live progress and Classic, Speed, or Elimination rules.",
      },
    ],
    relatedIds: ["logic", "mind-reader", "category-clash", "word-rush"],
  },
  {
    id: "reaction",
    slug: "reaction",
    name: "Reaction",
    description: "Be the fastest. Sharp eyes, quick fingers.",
    players: "1-20 players",
    groups: ["skill"],
    art: "/art/games/reaction.webp",
    cover: "/art/covers/reaction.webp",
    ogImage: "/og/games/reaction.jpg",
    colors: ["#2f78ff", "#101c5e"],
    icon: "bolt",
    href: null,
    starts: "reaction",
    landingPath: "/games/reaction",
    seoTitle: "Multiplayer Reaction Speed Test Game Online | Whizard",
    seoDescription:
      "Test your reflexes live against friends! Tap synchronized targets across Easy to Insane 7×7 grids, track fastest ms & streaks — free browser game, no sign-up.",
    longSummary:
      "Reaction puts pure reflexes on the line with seed-synchronized targets that appear at the exact same moment on every player’s screen. Start on a single-tile reflex test or crank it up to a 7×7 Insane grid where finding and tapping the right square milliseconds faster wins the crown.",
    howToPlay: [
      "Open a Reaction room for 1 to 20 players and invite friends with a quick code or QR scan.",
      "Pick Easy (1 tile), Medium (2 tiles), Hard (4 tiles), or Insane (5×5, 6×6, or 7×7 grid), plus 5/10/15 rounds and a 2, 3, or 5-second tap window.",
      "Wait for the synchronized signal — don’t tap early — then hit the target tile as fast as you can.",
      "Chain clean first-try hits for a +1,000 streak bonus and compare fastest single hit and average milliseconds.",
    ],
    modes: [
      "Easy (1 tile), Medium (2 tiles), Hard (4 tiles)",
      "Insane mode with selectable 5×5, 6×6, or 7×7 target grids",
      "5, 10, or 15 rounds; 2s, 3s, or 5s tap window",
      "+1,000 first-try streak bonus plus fastest hit and average ms stats",
    ],
    contentSummary:
      "Seed-synchronized millisecond reflex rounds tracking exact reaction times, fastest single hit, average response time, and clean first-try streaks.",
    greatFor: [
      "Fast 2-minute tiebreakers between friends",
      "Reflex & reaction-time challenges",
      "Phone touch-speed showdowns",
      "Solo personal-best ms chasing",
    ],
    keywords: [
      "multiplayer reaction time game",
      "online reflex test with friends",
      "free reaction speed browser game",
      "fastest finger game online",
    ],
    faqs: [
      {
        q: "Does Reaction show my exact millisecond speed?",
        a: "Yes. Whizard tracks both your fastest single hit and your average reaction time in milliseconds alongside round points.",
      },
      {
        q: "What is Insane mode in Reaction?",
        a: "Instead of tapping a single flashing tile, Insane mode puts the target inside a 5×5, 6×6, or 7×7 grid so both visual scanning and quick fingers decide the winner.",
      },
      {
        q: "Can I test my reaction time solo?",
        a: "Yes. Reaction works from 1 up to 20 players right in your phone or desktop browser with zero sign-up.",
      },
    ],
    relatedIds: ["spot-it", "memory", "word-rush", "patterns"],
  },
  {
    id: "category-clash",
    slug: "category-clash",
    name: "Category Clash",
    description: "A category, a letter, and only the answers nobody else thought of",
    players: "1-16 players",
    groups: ["skill"],
    art: "/art/games/category-clash.webp",
    cover: "/art/covers/category-clash.webp",
    ogImage: "/og/games/category-clash.jpg",
    colors: ["#ff7a45", "#3b1250"],
    icon: "layers",
    href: null,
    starts: "category-clash",
    landingPath: "/games/category-clash",
    seoTitle: "Category Clash — Free Scattergories-Style Game | Whizard",
    seoDescription:
      "Play Category Clash with friends: one category, one letter, and points only for answers nobody else picked! 33 categories, 3,009 answers, free in browser.",
    longSummary:
      "A Scattergories-inspired race for creative thinkers: every round pairs a category with a starting letter. Type answers before time expires — duplicate answers cancel out for zero points, unique answers earn a +50 bonus, rare answers earn +50 more, and unlisted entries go to a fast 15-second group vote.",
    howToPlay: [
      "Create a Category Clash room for 1 to 16 players and pick a pack (Everyday, Naija & Africa, Around the World, Fun & Entertainment, or Mixed).",
      "Set 5, 10, or 15 rounds and a 30, 45, or 60-second round clock.",
      "When the category and starting letter appear, type valid answers before the buzzer — avoid obvious picks others will duplicate.",
      "Matched answers score 0, unique answers score +50, rare answers earn +50 extra, and creative unlisted answers get a 15-second room vote.",
    ],
    modes: [
      "Packs: Everyday (15), Naija & Africa (8), Around the World (5), Fun & Entertainment (5), or Mixed",
      "5, 10, or 15 rounds; 30s, 45s, or 60s timer",
      "Unique (+50) and rare (+50) answer bonuses; duplicates score 0",
      "Built-in 15-second group vote to accept or reject unlisted answers",
    ],
    contentSummary:
      "33 curated categories backed by 3,009 verified answers across 4 regional and global packs, plus live group voting on creative unlisted submissions.",
    greatFor: [
      "Fans of Scattergories & Name-Place-Animal-Thing",
      "Nigerian, African & international friend groups",
      "Voice-call game nights & classroom word play",
      "Creative solo brainstorming",
    ],
    keywords: [
      "online scattergories alternative",
      "name place animal thing multiplayer",
      "free category word game with friends",
      "Category Clash Whizard",
    ],
    faqs: [
      {
        q: "How is Category Clash scored?",
        a: "If two players submit the same answer, it scores 0 points. Unique valid answers earn a +50 bonus, and rare answers earn an extra +50 bonus.",
      },
      {
        q: "What happens if I type a real answer that isn’t in the built-in list?",
        a: "Unlisted answers trigger a quick 15-second group vote so the room can decide together whether your creative answer counts.",
      },
      {
        q: "Does Category Clash include Nigerian and African categories?",
        a: "Yes. Alongside Everyday, Around the World, and Fun & Entertainment, there is a dedicated Naija & Africa pack with 8 categories, or you can play Mixed.",
      },
    ],
    relatedIds: ["word-chain", "word-rush", "connections", "most-likely-to"],
  },
  {
    id: "word-chain",
    slug: "word-chain",
    name: "Word Chain",
    description: "Keep the chain going, last letter to first",
    players: "1-12 players",
    groups: ["skill"],
    art: "/art/games/word-chain.webp",
    cover: "/art/covers/word-chain.webp",
    ogImage: "/og/games/word-chain.jpg",
    colors: ["#2ec4a0", "#0d2e3a"],
    icon: "link2",
    href: null,
    starts: "word-chain",
    landingPath: "/games/word-chain",
    seoTitle: "Word Chain Online — Free Last-Letter Word Game | Whizard",
    seoDescription:
      "Play Word Chain live with friends or Solo Blitz! Chain words from last letter to first against a shrinking clock and 270,000-word dictionary. Free in browser.",
    longSummary:
      "Keep the chain alive as the turn clock shrinks 6% with every word down to a frantic 5 seconds. Play open Last Letter mode backed by a ~270,000-word English dictionary or switch to Category Chain (Animals, Countries, Foods, or Nigerian cities & towns) with three lives, optional minimum word length, and a Solo Blitz clock.",
    howToPlay: [
      "Open a Word Chain room for 1 to 12 players and pick Last Letter or Category Chain mode.",
      "Customize rules: 10, 15, or 20-second starting turn clock (or 60/90/120s Solo Blitz), minimum word length 2–5, and optional hard-letter bans.",
      "On your turn, type a valid unused word starting with the previous word’s final letter before the shrinking timer expires.",
      "Every player starts with 3 lives — stay sharp as the clock accelerates to be the last player standing.",
    ],
    modes: [
      "Last Letter mode (~270,000 English word server dictionary, 60 starters)",
      "Category Chain packs: Animals, Countries, Foods, and Nigerian cities & towns",
      "Multiplayer elimination (3 lives; 10/15/20s clock shrinks 6% per word down to 5s)",
      "Solo Blitz mode (60s, 90s, or 120s nonstop chain)",
      "Optional hard-letter bans and minimum word length (2–5 letters)",
    ],
    contentSummary:
      "60 starter words backed by an ~270,000-word English dictionary plus four curated Category Chain packs including Nigerian cities & towns.",
    greatFor: [
      "Quick-thinking vocabulary showdowns",
      "Shiritori & last-letter word game fans",
      "Solo 60–120s blitz high-score runs",
      "Groups of 2–12 friends on phones",
    ],
    keywords: [
      "online word chain game",
      "last letter first letter multiplayer",
      "free browser shiritori game",
      "Word Chain with friends",
    ],
    faqs: [
      {
        q: "How many words does Word Chain’s dictionary recognize?",
        a: "Last Letter mode validates words server-side against a ~270,000-word English dictionary, while Category Chain checks themed packs like Animals, Countries, Foods, and Nigerian cities & towns.",
      },
      {
        q: "Can I play Word Chain by myself?",
        a: "Yes. Solo play runs as a 60, 90, or 120-second Solo Blitz where you build the longest unbroken chain you can.",
      },
      {
        q: "Does the timer get faster during a match?",
        a: "Yes. In multiplayer, each accepted word trims 6% off the turn timer (down to a 5-second floor), building tension until only one player keeps their lives.",
      },
    ],
    relatedIds: ["word-rush", "category-clash", "connections", "say-what"],
  },
  {
    id: "emoji-decoder",
    slug: "emoji-decoder",
    name: "Emoji Decoder",
    description: "Crack the phrase hidden in the emojis",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/emoji-decoder.webp",
    cover: "/art/covers/emoji-decoder.webp",
    ogImage: "/og/games/emoji-decoder.jpg",
    colors: ["#ffb02e", "#4a1d6e"],
    icon: "star",
    href: null,
    starts: "emoji-decoder",
    landingPath: "/games/emoji-decoder",
    seoTitle: "Emoji Decoder — Free Multiplayer Emoji Puzzles | Whizard",
    seoDescription:
      "Decode 236 clever emoji puzzles across Movies, Songs, Food, Idioms & Nigerian phrases! Play live Speed or Elimination rooms or the Daily Emoji Challenge free.",
    longSummary:
      "Read a short string of emojis and crack the hidden movie, song, idiom, place, food, compound word, or Nigerian & African phrase before the room beats you to it. Emoji Decoder features 236 handcrafted Unicode puzzles across seven categories and also powers Whizard’s free Daily Emoji Challenge.",
    howToPlay: [
      "Create an Emoji Decoder room (1–20 players free; up to 200 in Pro Speed rooms) or try the Daily Challenge at /daily.",
      "Pick Mixed or any of 7 themed categories, choose Speed or Elimination mode, and pick Easy (4 choices), Medium (letter counts), Hard (typed), or Auto.",
      "Study the emoji clues and submit your answer within 3 tries before the 20, 30, or 45-second clock runs out.",
      "Faster solves earn higher scores across 5, 10, or 15 rounds.",
    ],
    modes: [
      "Speed mode (1–20 players free; up to 200 in Pro big rooms) & Elimination mode (3+ players)",
      "Difficulty: Easy (4 choices), Medium (letter-count hints), Hard (typed answer), or Auto",
      "5, 10, or 15 rounds; 20s, 30s, or 45s per puzzle; 3 tries per round",
      "Also powers the free 5-puzzle Daily Challenge (/daily) with streaks and shareable grids",
    ],
    contentSummary:
      "236 cross-platform Unicode emoji puzzles across 7 categories: Compound Words (36), Movies (36), Places (34), Food (33), Songs (33), Sayings & Idioms (32), and Nigerian & African (32), plus Mixed.",
    greatFor: [
      "All-ages family & youth game nights",
      "Daily 2-minute puzzle streaks (/daily)",
      "Big-crowd church, school & office quizzes",
      "Pop-culture & Nigerian phrase fans",
    ],
    keywords: [
      "emoji puzzle game online",
      "guess the emoji multiplayer",
      "daily emoji challenge",
      "free emoji trivia with friends",
    ],
    faqs: [
      {
        q: "How many emoji puzzles are in Emoji Decoder?",
        a: "Emoji Decoder includes 236 cross-platform emoji puzzles across 7 categories: Compound Words, Movies, Places, Food, Songs, Sayings & Idioms, and Nigerian & African.",
      },
      {
        q: "Is there a daily Emoji Decoder puzzle?",
        a: "Yes. Visit /daily every day for 5 fresh Emoji Decoder puzzles shared worldwide, complete with streak tracking and a spoiler-free shareable result grid.",
      },
      {
        q: "Can younger players or beginners play Emoji Decoder easily?",
        a: "Yes. Easy mode gives 4 multiple-choice answers, Medium reveals word letter counts, Hard lets pros type answers freely, and Auto ramps up across the match.",
      },
    ],
    relatedIds: ["say-what", "jigsaw", "word-rush", "spot-it"],
  },
  {
    id: "say-what",
    slug: "say-what",
    name: "Say What?",
    description: "Decode phonetic gibberish and visual rebus wordplay",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/say-what.webp",
    cover: "/art/covers/say-what.webp",
    ogImage: "/og/games/say-what.jpg",
    colors: ["#ff6b4a", "#3d1266"],
    icon: "chat",
    href: null,
    starts: "say-what",
    landingPath: "/games/say-what",
    seoTitle: "Say What? — Free Gibberish & Rebus Puzzle Game | Whizard",
    seoDescription:
      "Sound out phonetic gibberish (Mad Gab style) and crack visual rebus puzzles live with friends! 132 curated wordplay puzzles, speech hints, free in browser.",
    longSummary:
      "Say What? blends two beloved wordplay formats in one chaotic multiplayer browser game: read silly phonetic gibberish aloud until a real phrase clicks (Mad Gab style), or decode clever visual rebus layouts. Play Mixed, Gibberish-only, or Rebus-only with optional browser speech hints on Easy and Medium.",
    howToPlay: [
      "Open a Say What? room and share the room code or link with friends (or practise solo).",
      "Choose Mixed, Gibberish, or Rebus puzzles, pick Speed or Elimination mode, and choose Easy (4 choices), Medium (letter counts), Hard (typed), or Auto.",
      "Say the phonetic clue aloud — or tap the optional “Say it” speech button on Easy/Medium Gibberish (−20% round points) — to hear the real phrase.",
      "Crack the hidden phrase within 3 tries across 5, 10, or 15 rounds.",
    ],
    modes: [
      "Puzzle types: Mixed, Gibberish (Mad Gab style), or Rebus (visual wordplay)",
      "Speed mode (1–20 free; supports crowd Speed rooms with Pro) & Elimination (3+ players)",
      "Levels: Easy (4 choices), Medium (letter counts), Hard (typed), or Auto",
      "Optional browser speech-synthesis “Say it” hint on Easy/Medium Gibberish (−20% round pts)",
      "5, 10, or 15 rounds; 20s, 30s, or 45s per round; 3 tries",
    ],
    contentSummary:
      "132 handcrafted wordplay puzzles split evenly between 66 phonetic Gibberish clues and 66 visual Rebus layouts.",
    greatFor: [
      "Voice-call & living-room laugh-out-loud nights",
      "Fans of Mad Gab & visual rebus riddles",
      "Families, classrooms & icebreakers",
      "Solo wordplay puzzle breaks",
    ],
    keywords: [
      "online mad gab game free",
      "gibberish word game multiplayer",
      "rebus puzzle game with friends",
      "Say What browser game",
    ],
    faqs: [
      {
        q: "What is the difference between Gibberish and Rebus in Say What?",
        a: "Gibberish puzzles look like nonsense words that sound like a real phrase when spoken aloud, while Rebus puzzles use visual arrangement, size, and position of words to hide a saying.",
      },
      {
        q: "How does the “Say it” audio hint work?",
        a: "On Easy and Medium Gibberish rounds, you can tap “Say it” to have your browser speak the phonetic phrase aloud for a small 20% round-point deduction.",
      },
      {
        q: "How many puzzles are in Say What?",
        a: "Say What? ships with 132 puzzles — 66 phonetic Gibberish puzzles and 66 visual Rebus puzzles — playable in Mixed or dedicated packs.",
      },
    ],
    relatedIds: ["emoji-decoder", "word-rush", "jigsaw", "mind-reader"],
  },
  {
    id: "spot-it",
    slug: "spot-it",
    name: "Spot It",
    description: "Spot the odd one out before time runs out",
    players: "1-20 players",
    groups: ["skill"],
    art: "/art/games/spot-it.webp",
    cover: "/art/covers/spot-it.webp",
    ogImage: "/og/games/spot-it.jpg",
    colors: ["#3ccc45", "#0d3230"],
    icon: "search",
    href: null,
    starts: "spot-it",
    landingPath: "/games/spot-it",
    seoTitle: "Spot It — Free Multiplayer Odd-One-Out Grid Game | Whizard",
    seoDescription:
      "Find the hidden odd-one-out tile in 4×4 to 7×7 emoji, letter, color, and arrow grids faster than friends! Speed & Elimination modes, free online, no sign-up.",
    longSummary:
      "Spot It fills every player’s screen with an identical grid of 16 to 49 tiles where just one tile breaks the pattern — a subtly different emoji, lookalike letter, shifted color shade, or rotated arrow. Spot and tap the odd one out within three tries before the clock expires.",
    howToPlay: [
      "Create a Spot It room (1–20 players free; up to 200 in Pro Speed rooms) and invite friends.",
      "Choose Speed or Elimination mode, Easy/Medium/Hard/Auto difficulty, 5/10/15 rounds, and 15, 20, or 30 seconds per grid.",
      "Scan the 4×4 to 7×7 grid for the single mismatched emoji, letter, color shade, or arrow rotation.",
      "Tap the odd tile within 3 tries — faster finds earn higher points.",
    ],
    modes: [
      "Speed mode (1–20 free; supports big rooms up to 200 with Pro) & Elimination (3+ players)",
      "Difficulty: Easy, Medium, Hard, or Auto (grids scale from 4×4 up to 7×7)",
      "4 visual puzzle kinds: emoji, lookalike letter, color shade, and arrow rotation",
      "5, 10, or 15 rounds; 15s, 20s, or 30s per round; 3 tries",
    ],
    contentSummary:
      "Seed-generated 4×4 through 7×7 visual odd-one-out grids across four distinct perception challenges so every round is synchronized and endlessly replayable.",
    greatFor: [
      "All-ages play with zero language barrier",
      "Large church, school & community crowd games",
      "Quick 2-minute visual perception races",
      "Mobile tap-and-play sessions",
    ],
    keywords: [
      "odd one out multiplayer game",
      "spot the difference grid game online",
      "visual speed game with friends",
      "Spot It Whizard",
    ],
    faqs: [
      {
        q: "What kinds of odd-one-out grids appear in Spot It?",
        a: "Spot It rotates across four visual challenge types: mismatched emojis, lookalike letters, subtle color shades, and rotated arrows on 4×4 to 7×7 grids.",
      },
      {
        q: "Can large groups play Spot It together?",
        a: "Yes. Up to 20 people play free, and with Pro Speed mode supports up to 200 live players simultaneously.",
      },
      {
        q: "How many mistakes can I make in a round?",
        a: "Each player gets up to 3 tries per grid before the round closes, keeping wild tapping in check.",
      },
    ],
    relatedIds: ["reaction", "memory", "jigsaw", "emoji-decoder"],
  },
  {
    id: "higher-lower",
    slug: "higher-lower",
    name: "Higher or Lower",
    description: "Is the next one higher or lower? Keep your streak alive",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/higher-lower.webp",
    cover: "/art/covers/higher-lower.webp",
    ogImage: "/og/games/higher-lower.jpg",
    colors: ["#ffb020", "#3a1160"],
    icon: "chart",
    href: null,
    starts: "higher-lower",
    landingPath: "/games/higher-lower",
    seoTitle: "Higher or Lower Online — 558 Real-World Cards | Whizard",
    seoDescription:
      "Guess whether the next country, movie, footballer, song, or science fact is higher or lower! 558 sourced cards across 20 decks — solo or multiplayer free.",
    longSummary:
      "Compare real-world numbers across 558 sourced cards in 20 themed decks — from country populations and box-office hits to football careers, Nigerian states, music milestones, and nature stats. Play sudden-death streak runs solo, or battle up to 20 friends in Classic rounds or Elimination.",
    howToPlay: [
      "Open a Higher or Lower room and pick Mixed or one of 6 categories (Countries, Movies, Football, Nigeria, Science & Nature, Music).",
      "Choose Classic mode (10, 15, or 20 rounds with friends; sudden-death streak solo) or Elimination (2+ players) with a 5, 8, 10, or 15-second pick timer.",
      "Look at the revealed card’s real statistic and bet whether the hidden card is higher or lower.",
      "Build consecutive correct picks for streak bonuses up to +500 points.",
    ],
    modes: [
      "Classic mode: 10, 15, or 20 rounds in multiplayer; sudden-death high-score streak when playing solo",
      "Elimination mode (2+ players; wrong guess knocks you out)",
      "Pick timer: 5s, 8s, 10s, or 15s; streak bonus up to +500",
      "6 categories (20 decks) or Mixed",
    ],
    contentSummary:
      "558 sourced real-world stat cards across 20 decks in 6 categories: Countries (2 decks, 128 cards), Movies (3 decks, 107 cards), Football (4 decks, 86 cards), Nigeria (3 decks, 84 cards), Science & Nature (6 decks, 83 cards), and Music (2 decks, 70 cards).",
    greatFor: [
      "Trivia & stats fans who love quick intuition bets",
      "Addictive solo sudden-death streak runs",
      "Football, movie & geography debates with friends",
      "Fast 3-minute multiplayer battles",
    ],
    keywords: [
      "higher or lower multiplayer game",
      "free higher lower browser game",
      "trivia comparison game online",
      "higher or lower with friends",
    ],
    faqs: [
      {
        q: "What decks are included in Higher or Lower?",
        a: "Whizard features 558 sourced cards across 20 decks in 6 categories — Countries, Movies, Football, Nigeria, Science & Nature, and Music — or you can mix them all.",
      },
      {
        q: "How does solo Higher or Lower work?",
        a: "When playing solo in Classic mode, Higher or Lower switches to a sudden-death streak run where you keep going until your first miss.",
      },
      {
        q: "Can we play Higher or Lower as an elimination party game?",
        a: "Yes. Elimination mode works from just 2 players up to 20, knocking players out on misses until one winner remains.",
      },
    ],
    relatedIds: ["quiz", "bluff-master", "mind-reader", "patterns"],
  },
  {
    id: "most-likely-to",
    slug: "most-likely-to",
    name: "Most Likely To",
    description: "Hilarious questions about your group",
    players: "3-20 players",
    groups: ["party"],
    art: "/art/games/most-likely-to.webp",
    cover: "/art/covers/most-likely-to.webp",
    ogImage: "/og/games/most-likely-to.jpg",
    colors: ["#ff4545", "#4a0c26"],
    icon: "users",
    href: null,
    starts: "most-likely-to",
    landingPath: "/games/most-likely-to",
    seoTitle: "Most Likely To Online — Free Multiplayer Party Game | Whizard",
    seoDescription:
      "Play Most Likely To online with 3–20 friends! 262 prompts across Classic, Family, Work & Couples packs with optional anonymous voting. Free in browser, no app.",
    longSummary:
      "Who in the group is most likely to text the wrong chat or forget their own birthday? Every round drops a sharp group prompt and everyone votes on the friend it fits best — toggle anonymous votes if you dare, and score 100 points whenever you read the room and match the top pick.",
    howToPlay: [
      "Create a Most Likely To room for 3 to 20 players and invite your crew by code, link, or QR.",
      "Pick Classic, Family, Work, or Couples pack, set 5, 10, or 15 rounds, and choose 10, 15, 20, or 30 seconds to vote.",
      "Toggle anonymous votes on or off depending on how spicy you want the reveals.",
      "Vote for the friend who fits the prompt best — earn 100 points for reading the room and matching the majority.",
    ],
    modes: [
      "4 packs: Classic (67), Family (65), Work (65), and Couples (65)",
      "Optional anonymous voting toggle",
      "5, 10, or 15 rounds; 10s, 15s, 20s, or 30s vote timer",
      "100 points for matching the room’s top pick",
    ],
    contentSummary:
      "262 original prompts organized into 4 tailored packs: Classic (67), Family (65), Work (65), and Couples (65).",
    greatFor: [
      "House parties & birthday game nights",
      "Family holidays & reunions (Family pack)",
      "Team socials & office icebreakers (Work pack)",
      "Double dates & Discord hangouts",
    ],
    keywords: [
      "most likely to online multiplayer",
      "who's most likely to browser game",
      "free party game for friends",
      "anonymous voting party game",
    ],
    faqs: [
      {
        q: "How many players do you need for Most Likely To?",
        a: "Most Likely To starts at 3 players and supports up to 20 players in one live browser room.",
      },
      {
        q: "Are there family-friendly and work-safe packs?",
        a: "Yes. Choose from four tailored packs — Classic (67 prompts), Family (65), Work (65), and Couples (65) — so every crowd gets prompts that fit.",
      },
      {
        q: "Can votes be hidden so nobody knows who picked them?",
        a: "Yes. The host can turn on anonymous voting in the room lobby before starting.",
      },
    ],
    relatedIds: ["would-you-rather", "impostor", "bluff-master", "how-well"],
  },
  {
    id: "would-you-rather",
    slug: "would-you-rather",
    name: "Would You Rather",
    description: "Two wild choices — pick a side and see how the room splits",
    players: "2-20 players",
    groups: ["party"],
    art: "/art/games/would-you-rather.webp",
    cover: "/art/covers/would-you-rather.webp",
    ogImage: "/og/games/would-you-rather.jpg",
    colors: ["#ff4f8b", "#241975"],
    icon: "users",
    href: null,
    starts: "would-you-rather",
    landingPath: "/games/would-you-rather",
    seoTitle: "Would You Rather Online — Multiplayer Party Game | Whizard",
    seoDescription:
      "Debate 90 wild dilemmas live with 2–20 friends in Would You Rather! Pick Classic, Chaotic, Couples, or Deep & Weird packs, see live room splits — free online.",
    longSummary:
      "Every round puts two impossible choices on the screen and locks everyone’s vote in secret before revealing the live room split. Siding with the majority earns 100 points, while an exact 50/50 deadlock triggers a 150-point Split Mind bonus for the whole room.",
    howToPlay: [
      "Open a Would You Rather room for 2 to 20 players and share the room code or QR.",
      "Pick Classic, Chaotic, Couples, or Deep & Weird pack, set 5, 10, or 15 rounds, and pick a 10, 15, 20, or 30-second timer.",
      "Choose whether votes are shown or kept anonymous.",
      "Lock in your side — majority voters score 100 points, and an exact 50/50 split awards 150 “Split Mind” points to everyone.",
    ],
    modes: [
      "4 themed packs: Classic (25), Chaotic (25), Couples (20), and Deep & Weird (20)",
      "Majority side scores 100 pts; exact 50/50 split awards 150 “Split Mind” pts to all",
      "Optional anonymous voting",
      "5, 10, or 15 rounds; 10s, 15s, 20s, or 30s per dilemma",
    ],
    contentSummary:
      "90 debate-sparking dilemmas across 4 packs: Classic (25), Chaotic (25), Couples (20), and Deep & Weird (20).",
    greatFor: [
      "Instant conversation starters & icebreakers",
      "Discord, FaceTime & Zoom hangouts",
      "Couples date nights & road trips",
      "Groups of 2 to 20 friends",
    ],
    keywords: [
      "would you rather multiplayer online",
      "free would you rather with friends",
      "online party debate game",
      "couples would you rather browser",
    ],
    faqs: [
      {
        q: "How do you score points in Whizard Would You Rather?",
        a: "Players on the majority side score 100 points, and if the room splits exactly 50/50 everyone wins a 150-point “Split Mind” bonus.",
      },
      {
        q: "Can two people play Would You Rather together?",
        a: "Yes. Would You Rather supports 2 to 20 players and includes a dedicated Couples pack alongside Classic, Chaotic, and Deep & Weird.",
      },
      {
        q: "Can we hide who voted for which side?",
        a: "Yes. Toggle anonymous votes in room settings before starting the game.",
      },
    ],
    relatedIds: ["most-likely-to", "how-well", "predict-me", "bluff-master"],
  },
  {
    id: "bluff-master",
    slug: "bluff-master",
    name: "Bluff Master",
    description: "Two truths and a lie: can you spot the bluff?",
    players: "1-20 players",
    groups: ["party"],
    art: "/art/games/bluff-master.webp",
    cover: "/art/covers/bluff-master.webp",
    ogImage: "/og/games/bluff-master.jpg",
    colors: ["#ff5fa2", "#3b0f5c"],
    icon: "chat",
    href: null,
    starts: "bluff-master",
    landingPath: "/games/bluff-master",
    seoTitle: "Bluff Master — Online Two Truths and a Lie Game | Whizard",
    seoDescription:
      "Spot the fake fact across 200 sourced trivia sets or write your own Two Truths and a Lie with friends! Play solo or 1–20 multiplayer free in your browser.",
    longSummary:
      "Two statements are true and one is a convincing lie — can you sniff out the bluff? Play Classic mode solo or with up to 20 friends across 200 sourced fact sets in seven topics, or switch to Your Own mode (3+ players) to write real truths and bold lies about yourself and fool the room.",
    howToPlay: [
      "Create a Bluff Master room and choose Classic (1–20 players) or Your Own (3+ players).",
      "In Classic, pick Mixed or one of 7 fact topics and set 5, 10, or 15 rounds with a 15–45s pick clock.",
      "In Your Own, everyone gets 60, 90, or 120 seconds to write two truths and one believable lie about themselves (1–2 turns each).",
      "Spot the lie fast to score points — and in Your Own mode, earn bonus points for every friend fooled by your bluff.",
    ],
    modes: [
      "Classic mode (1–20 players, solo-ready): 200 sourced sets across 7 topics + Mixed",
      "Your Own mode (3+ players): write 2 truths & 1 lie about yourself (60/90/120s write, 1–2 turns each)",
      "5, 10, or 15 rounds; 15s, 20s, 30s, or 45s pick timer",
    ],
    contentSummary:
      "200 sourced Two Truths & a Lie sets across 7 topics: Animals (29), Nigeria (29), Science & Space (29), Food (29), Human Body (28), History (28), and Around the World (28), plus custom player-written rounds.",
    greatFor: [
      "Icebreakers & team get-to-know-you sessions",
      "Trivia lovers who enjoy fact-vs-fiction twists",
      "Parties of 3–20 friends in Your Own mode",
      "Solo Classic bluff-spotting sessions",
    ],
    keywords: [
      "two truths and a lie online game",
      "multiplayer bluffing browser game",
      "spot the lie trivia game",
      "free icebreaker game online",
    ],
    faqs: [
      {
        q: "Can we write our own Two Truths and a Lie in Bluff Master?",
        a: "Yes. With 3 or more players, switch to “Your Own” mode so everyone writes two personal truths and one lie, then takes turns trying to fool the group.",
      },
      {
        q: "Can I play Bluff Master solo?",
        a: "Yes. Classic mode works from 1 to 20 players using 200 sourced fact-and-bluff sets across 7 topics.",
      },
      {
        q: "What topics are in Classic Bluff Master?",
        a: "Classic covers Animals, Nigeria, Science & Space, Food, Human Body, History, and Around the World, plus a Mixed deck.",
      },
    ],
    relatedIds: ["impostor", "most-likely-to", "quiz", "higher-lower"],
  },
  {
    id: "whose-eyes",
    slug: "whose-eyes",
    name: "Whose Eyes?",
    description: "Name the famous face from just their eyes",
    players: "1-20 players",
    groups: ["party"],
    art: "/art/games/whose-eyes.webp",
    cover: "/art/covers/whose-eyes.webp",
    ogImage: "/og/games/whose-eyes.jpg",
    colors: ["#ffb52c", "#4a1a12"],
    icon: "eye",
    href: null,
    starts: "whose-eyes",
    landingPath: "/games/whose-eyes",
    seoTitle: "Whose Eyes? — Guess the Celebrity by Their Eyes | Whizard",
    seoDescription:
      "Recognize famous stars from just a strip of their eyes! Play Whose Eyes? across Football, Nollywood, Nigerian Music & Politics — free multiplayer online.",
    longSummary:
      "All you get is a tight crop of a famous person’s eyes — type who it is before the full portrait reveals. Whose Eyes? ships with 82 starter celebrities across Football, Nollywood, Nigerian Music, and Nigerian Politics plus live admin-curated additions, complete with forgiving typo and nickname matching.",
    howToPlay: [
      "Open a Whose Eyes? room for 1 to 20 players and invite friends by code or link.",
      "Pick categories, choose Classic (everyone who gets it scores) or Speed (first right answer wins the round), and pick Auto, Easy, Medium, Hard, or Insane.",
      "Study the cropped eye strip and type the celebrity’s name within 3 tries before the 10, 15, or 20-second timer ends.",
      "Watch the full face reveal at the end of every round across 5, 10, or 15 rounds.",
    ],
    modes: [
      "Classic mode (everyone correct scores) & Speed mode (first right answer takes the round)",
      "Difficulty: Auto, Easy, Medium, Hard, or Insane",
      "5, 10, or 15 rounds; 10s, 15s, or 20s timer; 3 tries with forgiving alias/typo matching",
    ],
    contentSummary:
      "82 starter celebrities across 4 categories — Nigerian Politics (22), Nollywood (21), Football (20), and Nigerian Music (19) — plus live admin-managed faces and categories.",
    greatFor: [
      "Nigerian, African & football pop-culture nights",
      "Visual celebrity trivia fans",
      "Living room TV game nights",
      "Solo celebrity-spotting challenges",
    ],
    keywords: [
      "guess the celebrity by their eyes",
      "Nollywood celebrity quiz game",
      "football player eyes quiz",
      "Nigerian music trivia online",
    ],
    faqs: [
      {
        q: "Does Whose Eyes? forgive small spelling mistakes?",
        a: "Yes. Whose Eyes? uses forgiving alias and typo matching so small misspellings or well-known stage names still count.",
      },
      {
        q: "Which celebrity categories are included?",
        a: "Starter packs cover Football, Nollywood, Nigerian Music, and Nigerian Politics, plus additional faces and categories managed live.",
      },
      {
        q: "What is the difference between Classic and Speed mode?",
        a: "In Classic mode every player who names the face before time runs out scores points; in Speed mode the first correct answer wins the round.",
      },
    ],
    relatedIds: ["quiz", "bluff-master", "most-likely-to", "impostor"],
  },
  {
    id: "how-well",
    slug: "how-well",
    name: "How Well Do You Know Me?",
    description: "Find out who really knows you",
    players: "2-20 players",
    groups: ["couples"],
    art: "/art/games/how-well.webp",
    cover: "/art/covers/how-well.webp",
    ogImage: "/og/games/how-well.jpg",
    colors: ["#a347ff", "#2d0d5c"],
    icon: "heart",
    href: null,
    starts: "how-well",
    landingPath: "/games/how-well",
    seoTitle: "How Well Do You Know Me? — Couples & Friends Quiz | Whizard",
    seoDescription:
      "Play How Well Do You Know Me? online with your partner, best friends, or family! 216 spotlight quiz questions across 4 packs — 2–20 players, free in browser.",
    longSummary:
      "One player steps into the spotlight and secretly picks their true answer from four choices while their partner or friends rush to guess what they chose. Accurate guessers earn 750–1,000 points based on speed, and the spotlight player earns 500 points for every person who knows them right.",
    howToPlay: [
      "Create a room for 2 to 20 players and send the code or link to your partner, besties, or family.",
      "Pick one of 4 packs (Couples, Best Friends, Friend Group, or Family), choose 5, 10, or 15 rounds, and pick a 15, 20, or 30-second clock.",
      "Each round puts one person in the spotlight to pick their honest answer privately while everyone else guesses.",
      "Compare answers live — guessers earn 750–1,000 pts and the subject earns 500 pts per correct guess.",
    ],
    modes: [
      "4 packs: Couples (55), Best Friends (54), Friend Group (54), and Family (53)",
      "Rotating spotlight format for 2 to 20 players",
      "5, 10, or 15 rounds; 15s, 20s, or 30s per round",
      "750–1,000 pts for accurate guessers; 500 pts per match for the spotlight player",
    ],
    contentSummary:
      "216 personal multiple-choice questions split across 4 packs: Couples (55), Best Friends (54), Friend Group (54), and Family (53).",
    greatFor: [
      "Date nights & long-distance couples",
      "Best-friend sleepovers & calls",
      "Family dinners & holiday gatherings",
      "Double dates & birthday parties",
    ],
    keywords: [
      "how well do you know me game online",
      "free couples quiz multiplayer",
      "best friend quiz game live",
      "long distance relationship browser game",
    ],
    faqs: [
      {
        q: "Can just two people play How Well Do You Know Me?",
        a: "Yes. It works smoothly for 2 players on a date night or long-distance call, and scales up to 20 players for friend groups and families.",
      },
      {
        q: "How many questions are included?",
        a: "There are 216 curated questions across four tailored packs: Couples (55), Best Friends (54), Friend Group (54), and Family (53).",
      },
      {
        q: "Do we need accounts to play?",
        a: "No. One person creates a room and shares the 6-character code or link — everyone joins straight in their phone browser for free.",
      },
    ],
    relatedIds: ["predict-me", "would-you-rather", "most-likely-to", "bluff-master"],
  },
  {
    id: "predict-me",
    slug: "predict-me",
    name: "Predict Me",
    description: "One player answers in secret — everyone else predicts what they'll say",
    players: "2-20 players",
    groups: ["couples"],
    art: "/art/games/predict-me.webp",
    cover: "/art/covers/predict-me.webp",
    ogImage: "/og/games/predict-me.jpg",
    colors: ["#ec4899", "#3b0764"],
    icon: "heart",
    href: null,
    starts: "predict-me",
    landingPath: "/games/predict-me",
    seoTitle: "Predict Me — Free Online Couples & Friends Game | Whizard",
    seoDescription:
      "Take turns in the hot seat answering 80 open-ended prompts while your partner or friends predict your exact answer! Automatic matching + “Close enough!” button.",
    longSummary:
      "Unlike multiple-choice quizzes, Predict Me lets the hot-seat player type any real open-ended answer in secret while everyone else tries to write the exact same response. Exact and fuzzy matches automatically award +200 points, and the hot-seat player can tap “Close enough!” during reveal to award +150 points to hilarious near-misses.",
    howToPlay: [
      "Start a Predict Me room for 2 to 20 players and invite your partner or friend group.",
      "Pick Couples, Best Friends, Friend Group, or Chaotic pack, 5/8/12 rounds, and a 20, 30, or 45-second answer clock.",
      "The rotating hot-seat player types their real secret answer while everyone else predicts what they will say.",
      "Exact or fuzzy matches auto-score +200 pts, and the hot-seat player can grant +150 pts with “Close enough!” during the reveal.",
    ],
    modes: [
      "4 packs: Couples (20), Best Friends (20), Friend Group (20), and Chaotic (20)",
      "Open-ended typed predictions with automatic fuzzy matching (+200 pts)",
      "Hot-seat “Close enough!” approval button (+150 pts)",
      "5, 8, or 12 rounds; 20s, 30s, or 45s timer",
    ],
    contentSummary:
      "80 open-ended prompts across 4 packs — Couples (20), Best Friends (20), Friend Group (20), and Chaotic (20).",
    greatFor: [
      "Couples who want open-ended laughs beyond multiple choice",
      "Best friends & inside-joke crews",
      "Long-distance video calls",
      "Small groups of 2 to 20 players",
    ],
    keywords: [
      "predict me game online",
      "couples prediction game browser",
      "open ended best friend game",
      "free date night game online",
    ],
    faqs: [
      {
        q: "How is Predict Me different from How Well Do You Know Me?",
        a: "How Well Do You Know Me? gives 4 multiple-choice options, whereas Predict Me uses open-ended typed answers with fuzzy matching and a Hot Seat “Close enough!” button.",
      },
      {
        q: "What happens if my prediction has slightly different wording?",
        a: "Automatic fuzzy matching catches minor spelling differences for +200 points, and the hot-seat player can also click “Close enough!” to award +150 points when you captured the right idea.",
      },
      {
        q: "How many people can play Predict Me?",
        a: "Predict Me plays great with 2 players (couples or besties) and scales up to 20 players in a room.",
      },
    ],
    relatedIds: ["how-well", "would-you-rather", "most-likely-to", "draw-and-guess"],
  },
  {
    id: "mind-reader",
    slug: "mind-reader",
    name: "Mind Reader",
    description: "Guess the secret from clues, the fewer the better",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/mind-reader.webp",
    cover: "/art/covers/mind-reader.webp",
    ogImage: "/og/games/mind-reader.jpg",
    colors: ["#8a4dff", "#1b0f4a"],
    icon: "bulb",
    href: null,
    starts: "mind-reader",
    landingPath: "/games/mind-reader",
    seoTitle: "Mind Reader — 5-Clue Deduction Game Online Free | Whizard",
    seoDescription:
      "Guess the secret word from 5 progressive clues — earlier solves score more! 162 secrets across 5 topics, solo or 1–20 players free in your browser.",
    longSummary:
      "Five clues drop one by one, moving from mysteriously vague to unmistakably clear. Solve on Clue 1 to bank up to 1,000 points plus a +200 first-to-solve bonus — forgiving fuzzy matching handles minor typos, and every reveal ends with a crisp fun fact.",
    howToPlay: [
      "Open a Mind Reader room for 1 to 20 players and pick Mixed or one of 5 topics (Nigeria & Africa, Animals, Food, Places, Things).",
      "Choose Easy, Medium, Hard, or Auto difficulty, 5/10/15 rounds, and 4, 6, or 8 seconds per clue.",
      "Read each clue as it arrives and type the secret word as early as you dare.",
      "Clue 1 solves earn up to 1,000 points plus a +200 first-to-solve bonus, followed by a fun fact reveal.",
    ],
    modes: [
      "5 topics: Nigeria & Africa (33), Animals (33), Food (32), Places (32), Things (32), plus Mixed",
      "Progressive 5-clue reveal: up to 1,000 pts on clue 1 + 200 first-to-solve bonus",
      "Levels: Easy, Medium, Hard, or Auto; 5/10/15 rounds; 4s, 6s, or 8s per clue",
      "Forgiving fuzzy answer matching and fun fact on every reveal",
    ],
    contentSummary:
      "162 five-clue secrets across 5 themed decks (Nigeria & Africa 33, Animals 33, Food 32, Places 32, Things 32), each paired with a reveal fun fact.",
    greatFor: [
      "Fans of 20 Questions & progressive riddle games",
      "Trivia players who love fast lateral thinking",
      "Classrooms & family living-room play",
      "Solo clue-deduction challenges",
    ],
    keywords: [
      "5 clue guessing game online",
      "multiplayer riddle deduction game",
      "free browser word guessing game",
      "Mind Reader Whizard",
    ],
    faqs: [
      {
        q: "How does scoring work in Mind Reader?",
        a: "Each secret reveals up to five clues from vague to obvious. Solving on Clue 1 awards up to 1,000 points, later clues award fewer points, and the first solver in a multiplayer room earns a +200 bonus.",
      },
      {
        q: "What topics are available in Mind Reader?",
        a: "Play Mixed or focus on Nigeria & Africa, Animals, Food, Places, or Things — 162 five-clue secrets in total.",
      },
      {
        q: "Does Mind Reader tolerate minor typos?",
        a: "Yes. Forgiving fuzzy matching accepts slight spelling errors so fast typists aren’t unfairly penalized.",
      },
    ],
    relatedIds: ["connections", "quiz", "higher-lower", "say-what"],
  },
  {
    id: "impostor",
    slug: "impostor",
    name: "Impostor",
    description: "Find the impostor before it’s too late",
    players: "4-12 players",
    groups: ["party"],
    art: "/art/games/impostor.webp",
    cover: "/art/covers/impostor.webp",
    ogImage: "/og/games/impostor.jpg",
    colors: ["#5b3cf0", "#171456"],
    icon: "shield",
    href: null,
    starts: "impostor",
    landingPath: "/games/impostor",
    seoTitle: "Impostor Word Game Online — Free Social Deduction | Whizard",
    seoDescription:
      "Play Impostor free online with 4–12 friends! One spy knows only the category while everyone gives 1-word clues. 294 secret words, typed or out-loud play.",
    longSummary:
      "Everyone in the room sees the same secret word except one hidden impostor, who only sees the category. Take turns giving careful one-word clues (typed online or spoken aloud in person with a quick Hide Card button), vote out the suspect, and watch the caught impostor attempt a dramatic final 8-choice guess to steal the round.",
    howToPlay: [
      "Gather 4 to 12 players in a room by code, link, or QR and pick Mixed or one of 6 word packs.",
      "Choose typed clues (great for remote play) or out-loud clues with the Hide Card privacy button (great around a table).",
      "Everyone except the Impostor sees the secret word; give sharp one-word clues that prove you know it without giving it away.",
      "Vote out the suspected Impostor — if caught, the Impostor still gets one 8-choice final guess to escape with points.",
    ],
    modes: [
      "6 packs: Jobs (50), Things at Home (50), Animals (49), Places (49), Food (48), Sports (48), plus Mixed",
      "Clue modes: Typed (online/remote) or Out-Loud (in-person with Hide Card toggle)",
      "3, 5, or 8 rounds; 15/20/30s clue clock; 20/30/45s vote clock",
      "Caught impostor gets a tense final 8-choice secret-word guess",
    ],
    contentSummary:
      "294 secret words across 6 everyday packs (Jobs 50, Things at Home 50, Animals 49, Places 49, Food 48, Sports 48) plus Mixed.",
    greatFor: [
      "In-person hangouts, camps & dorm game nights",
      "Discord & Zoom social-deduction crews",
      "Fans of Spyfall, Chameleon & Mafia word games",
      "Groups of 4 to 12 friends",
    ],
    keywords: [
      "impostor word game online",
      "free social deduction browser game",
      "chameleon spyfall alternative online",
      "impostor party game with friends",
    ],
    faqs: [
      {
        q: "How many players are needed for Impostor?",
        a: "Impostor requires 4 to 12 players so there are enough clues and suspects for real social deduction.",
      },
      {
        q: "Can we play Impostor in person in the same room?",
        a: "Yes. Pick Out-Loud clue mode and tap the Hide Card button after checking your role so friends sitting beside you can’t peek at your phone.",
      },
      {
        q: "What happens if the group votes out the Impostor?",
        a: "Even when caught, the Impostor gets one last chance to guess the secret word from 8 choices and salvage the round.",
      },
    ],
    relatedIds: ["draw-and-guess", "bluff-master", "most-likely-to", "would-you-rather"],
  },
  {
    id: "draw-and-guess",
    slug: "draw-and-guess",
    name: "Draw & Guess",
    description: "Sketch the secret word fast while your friends race to guess it",
    players: "2-16 players",
    groups: ["party"],
    art: "/art/games/draw-and-guess.webp",
    cover: "/art/covers/draw-and-guess.webp",
    ogImage: "/og/games/draw-and-guess.jpg",
    colors: ["#ff9e2c", "#2d1266"],
    icon: "pencil",
    href: null,
    starts: "draw-and-guess",
    landingPath: "/games/draw-and-guess",
    seoTitle: "Draw & Guess Online — Free Multiplayer Pictionary | Whizard",
    seoDescription:
      "Sketch secret words on a live 10-color canvas while 2–16 friends race to guess! 294 words across 6 packs, progressive letter hints, free in browser, no sign-up.",
    longSummary:
      "Classic online Pictionary built right into your phone or desktop browser. One player sketches a secret word on a smooth 10-color 600×400 canvas while everyone else races to guess it in live chat as progressive letter hints unlock over 45, 60, or 80 seconds.",
    howToPlay: [
      "Create a Draw & Guess room for 2 to 16 players and share the room code or QR link.",
      "Pick Mixed or one of 6 word packs (Food, Animals, Places, Jobs, Things at Home, Sports), 1–3 rotations (up to 18 turns), and 45, 60, or 80 seconds per turn.",
      "When it’s your turn to draw, pick a secret word and sketch it with 10 colors and adjustable brush sizes — no letters!",
      "Guessers race to type the word as letter hints reveal; faster guesses earn more points for both guesser and artist.",
    ],
    modes: [
      "6 packs: Jobs (50), Things at Home (50), Animals (49), Places (49), Food (48), Sports (48), plus Mixed",
      "1, 2, or 3 full rotations (capped at 18 turns); 45s, 60s, or 80s draw timer",
      "Live 10-color 600×400 canvas with touch & mouse support",
      "Progressive letter hints as the clock ticks down",
    ],
    contentSummary:
      "294 drawable secret words shared across 6 accessible everyday packs (Food, Animals, Places, Jobs, Things at Home, Sports) plus Mixed.",
    greatFor: [
      "Family game nights with kids & adults",
      "Remote Discord, Zoom & FaceTime hangouts",
      "Fans of Skribbl & Pictionary on phones",
      "Groups of 2 to 16 players",
    ],
    keywords: [
      "free online pictionary with friends",
      "draw and guess multiplayer browser",
      "skribbl alternative mobile friendly",
      "drawing party game no signup",
    ],
    faqs: [
      {
        q: "Does Draw & Guess work well on mobile phones?",
        a: "Yes. The 600×400 10-color canvas supports smooth finger sketching on phones and tablets as well as mouse or trackpad drawing on laptops.",
      },
      {
        q: "How many people can play Draw & Guess together?",
        a: "Draw & Guess supports 2 to 16 players in one room, with 1, 2, or 3 rotations capped cleanly at 18 turns.",
      },
      {
        q: "Are hints given if nobody guesses the drawing right away?",
        a: "Yes. Progressive letter hints automatically reveal as the 45, 60, or 80-second timer winds down to keep rounds moving.",
      },
    ],
    relatedIds: ["impostor", "most-likely-to", "would-you-rather", "emoji-decoder"],
  },
];

/** The 13 quiz topics that ship with dedicated `/og/topics/<id>.jpg` preview cards. */
export const BUNDLED_TOPIC_OG_IDS: readonly string[] = [
  "bible",
  "quran",
  "geography",
  "history",
  "science",
  "animals",
  "football",
  "movies",
  "music",
  "nigerian-culture",
  "general-knowledge",
  "pop-culture",
  "african-culture",
];

const BUNDLED_TOPIC_OG_SET = new Set<string>(BUNDLED_TOPIC_OG_IDS);

/** Curated SEO & GEO metadata for all 12 shipped quiz topics plus live D1 `african-culture`. */
export const TOPIC_SEO: readonly QuizTopicSeoDef[] = [
  {
    id: "bible",
    name: "Bible",
    tagline: "Stories, verses and wisdom",
    path: "/quiz/bible",
    ogImage: "/og/topics/bible.jpg",
    seoTitle: "Bible Quiz Online — 510 Free Multiplayer Trivia Qs | Whizard",
    seoDescription:
      "Play 510 fact-checked Bible trivia questions with friends or solo on Whizard! Covers Old & New Testament stories and verses with scripture references. Free.",
    longSummary:
      "Test your scripture knowledge across 510 fact-checked Bible questions evenly balanced across Easy (170), Medium (170), and Hard (170). Roughly 60% Old Testament and 40% New Testament, every question shows its Bible verse reference and explanation at review — ideal for youth fellowships, family nights, and personal study.",
    covers: [
      "Old Testament stories, patriarchs, judges, kings, and prophets (~60%)",
      "New Testament Gospels, parables, miracles, Acts, and epistles (~40%)",
      "Key biblical people, places, and wisdom books",
      "Direct scripture verse references & explanations shown at review",
    ],
    faqs: [
      {
        q: "How many Bible quiz questions are on Whizard?",
        a: "Whizard ships with 510 fact-checked Bible questions: 170 Easy, 170 Medium, and 170 Hard, spanning both Old and New Testaments.",
      },
      {
        q: "Do Bible quiz answers show the scripture reference?",
        a: "Yes. Every Bible question includes its verse reference and a brief explanation during round review.",
      },
      {
        q: "Can our church youth group play Whizard Bible Quiz together?",
        a: "Yes. Up to 20 players join free by room code or QR (no sign-up), and with Pro you can run live Bible quizzes for up to 200 people on phones and a TV or projector.",
      },
    ],
  },
  {
    id: "quran",
    name: "Quran",
    tagline: "Surahs, verses and teachings",
    path: "/quiz/quran",
    ogImage: "/og/topics/quran.jpg",
    seoTitle: "Quran Quiz Online — 180 Free Multiplayer Questions | Whizard",
    seoDescription:
      "Play 180 fact-checked Quran trivia questions solo or live with friends on Whizard! Surahs, prophets, verses & Sira with ayah references. Free, no sign-up.",
    longSummary:
      "Explore 180 carefully fact-checked Quran questions across Easy (60), Medium (60), and Hard (60). Covering surahs and their names, stories of the prophets, revelation, worship, and Sira, every question displays its ayah or Sira reference at review so study circles and families learn together.",
    covers: [
      "Surahs, their meanings, order, and Makki/Madani context",
      "Verses, parables, and stories of the prophets",
      "Revelation, pillars of worship, and Sira milestones",
      "Ayah or Sira references & explanations shown at review",
    ],
    faqs: [
      {
        q: "How many Quran quiz questions are included?",
        a: "Whizard ships with 180 fact-checked Quran questions split evenly across 60 Easy, 60 Medium, and 60 Hard questions.",
      },
      {
        q: "Do questions include surah and ayah references?",
        a: "Yes. Every Quran question comes with an ayah or Sira reference shown during review alongside a concise explanation.",
      },
      {
        q: "Can families and Islamic study circles play live together?",
        a: "Yes. Start a Classic, Speed, or Elimination room free for up to 20 people (or up to 200 live with Pro) — no sign-up or app download needed.",
      },
    ],
  },
  {
    id: "geography",
    name: "Geography",
    tagline: "Places, maps and landmarks",
    path: "/quiz/geography",
    ogImage: "/og/topics/geography.jpg",
    seoTitle: "Geography Quiz Online — 180 Free World Trivia Qs | Whizard",
    seoDescription:
      "Play 180 free multiplayer Geography quiz questions on Whizard: world capitals, rivers, mountains, borders, landmarks, and Africa & Nigeria. Solo or live rooms.",
    longSummary:
      "Travel the globe across 180 fact-checked Geography questions spanning Easy (60), Medium (60), and Hard (60). From world capitals, rivers, deserts, oceans, and famous landmarks to African and Nigerian geography, compete live in Classic, Speed, or Elimination mode.",
    covers: [
      "World capitals, countries, borders, and island nations",
      "Major rivers, lakes, mountains, deserts, and oceans",
      "Iconic natural wonders and human landmarks",
      "Dedicated coverage of African and Nigerian geography",
    ],
    faqs: [
      {
        q: "How many Geography questions are on Whizard?",
        a: "Whizard ships with 180 fact-checked Geography questions: 60 Easy, 60 Medium, and 60 Hard.",
      },
      {
        q: "Does the Geography quiz cover African and Nigerian places too?",
        a: "Yes. Alongside global capitals, rivers, and landmarks, the topic includes rich questions on African and Nigerian geography.",
      },
      {
        q: "Can students use this for geography practice?",
        a: "Yes. Play solo untimed in Classic mode with explanations after every question, or challenge classmates in Speed rooms.",
      },
    ],
  },
  {
    id: "history",
    name: "History",
    tagline: "Moments that shaped the world",
    path: "/quiz/history",
    ogImage: "/og/topics/history.jpg",
    seoTitle: "History Quiz Online — 180 Free World History Trivia | Whizard",
    seoDescription:
      "Test your knowledge across 180 fact-checked History quiz questions: ancient empires, world wars, revolutions, inventions, and African history. Free online.",
    longSummary:
      "Journey from ancient civilisations to modern independence movements across 180 fact-checked History questions (60 Easy, 60 Medium, 60 Hard). Covering empires, explorers, world wars, breakthroughs, Cold War turning points, and African & Nigerian history, every round teaches as you compete.",
    covers: [
      "Ancient civilisations, dynasties, and global empires",
      "Explorers, scientific inventions, and political revolutions",
      "World wars, the Cold War, and independence eras",
      "African and Nigerian historical milestones",
    ],
    faqs: [
      {
        q: "What periods does Whizard History Quiz cover?",
        a: "Questions span ancient civilisations, empires, explorers, inventions, world wars, revolutions, independence movements, the Cold War, and African & Nigerian history.",
      },
      {
        q: "How many difficulty levels are available?",
        a: "Choose Easy (60 Qs), Medium (60 Qs), Hard (60 Qs), or Auto so difficulty ramps up during your match.",
      },
      {
        q: "Do players need an account to join a History trivia room?",
        a: "No. Share the 6-character code or link and up to 20 friends join free straight from their browser.",
      },
    ],
  },
  {
    id: "science",
    name: "Science",
    tagline: "How the world works",
    path: "/quiz/science",
    ogImage: "/og/topics/science.jpg",
    seoTitle: "Science Quiz Online — 180 Free Physics, Bio & Space | Whizard",
    seoDescription:
      "Play 180 fact-checked Science quiz questions solo or with friends: physics, chemistry, biology, human body, earth science, and space. Free browser trivia.",
    longSummary:
      "Challenge friends or sharpen class revision across 180 fact-checked Science questions evenly split across Easy (60), Medium (60), and Hard (60). Covering physics, chemistry, biology, the human body, earth science, space, units, and famous discoveries, every answer comes with a crisp explanation.",
    covers: [
      "Physics, chemistry, elements, and measurement units",
      "Biology, ecosystems, and the human body",
      "Earth science, weather, astronomy, and space exploration",
      "Famous scientists and landmark discoveries",
    ],
    faqs: [
      {
        q: "Which science branches are covered?",
        a: "The 180-question bank spans physics, chemistry, biology, the human body, earth science, space, units, and landmark scientific discoveries.",
      },
      {
        q: "Is Whizard Science Quiz good for classrooms?",
        a: "Yes. Teachers can host live Classic or Speed rounds on a classroom screen or assign timed Tests by Link for homework.",
      },
      {
        q: "Are explanations included for tricky questions?",
        a: "Yes. Explanations appear during review so players understand the science behind every correct answer.",
      },
    ],
  },
  {
    id: "animals",
    name: "Animals",
    tagline: "Wildlife from every habitat",
    path: "/quiz/animals",
    ogImage: "/og/topics/animals.jpg",
    seoTitle: "Animals Quiz Online — 180 Free Wildlife Trivia Qs | Whizard",
    seoDescription:
      "Explore 180 free multiplayer Animals trivia questions on Whizard: mammals, birds, sea life, insects, habitats, diets & African wildlife. Play solo or live.",
    longSummary:
      "From ocean depths to African savannas, Animals packs 180 fact-checked wildlife questions across Easy (60), Medium (60), and Hard (60). Test your knowledge of mammals, birds, reptiles, fish, insects, habitats, diets, and animal group names with friends or family.",
    covers: [
      "Mammals, birds, reptiles, fish, insects, and marine life",
      "Animal habitats, diets, adaptations, and migration",
      "Collective group names and baby animal terms",
      "Iconic African wildlife and conservation facts",
    ],
    faqs: [
      {
        q: "Is the Animals quiz family- and kid-friendly?",
        a: "Yes. Easy mode offers 60 approachable wildlife questions great for families and younger players, while Medium and Hard challenge serious animal buffs.",
      },
      {
        q: "How many Animals trivia questions are included?",
        a: "Whizard ships with 180 fact-checked Animals questions — 60 Easy, 60 Medium, and 60 Hard.",
      },
      {
        q: "Can I play solo or in a group?",
        a: "Both. Start a solo room immediately or share a code for up to 20 free players online.",
      },
    ],
  },
  {
    id: "football",
    name: "Football",
    tagline: "Clubs, players and the beautiful game",
    path: "/quiz/football",
    ogImage: "/og/topics/football.jpg",
    seoTitle: "Football Quiz Online — 180 Free Soccer Trivia Qs | Whizard",
    seoDescription:
      "Settle football debates across 180 free multiplayer trivia questions: World Cup, AFCON, legendary players, famous clubs, stadiums, rules & Nigerian football.",
    longSummary:
      "Bring the matchday banter online with 180 fact-checked Football questions across Easy (60), Medium (60), and Hard (60). Covering World Cup and continental tournaments, legendary players, famous clubs and stadiums, laws of the game, and Nigerian football history.",
    covers: [
      "FIFA World Cup and continental tournaments including AFCON",
      "Legendary footballers, records, and award winners",
      "Iconic clubs, derbies, stadiums, and laws of the game",
      "Nigerian Super Eagles, Super Falcons, and football heritage",
    ],
    faqs: [
      {
        q: "Does the Football quiz include AFCON and Nigerian football?",
        a: "Yes. Alongside the World Cup, Champions League, global clubs, and legends, there is strong coverage of continental tournaments and Nigerian football.",
      },
      {
        q: "What is the best mode for matchday watch parties?",
        a: "Speed mode (10 or 20s clock) or Elimination mode (3+ players) with TV Mode on the living-room screen creates instant matchday energy.",
      },
      {
        q: "How many Football questions are available?",
        a: "There are 180 fact-checked Football questions evenly divided into 60 Easy, 60 Medium, and 60 Hard.",
      },
    ],
  },
  {
    id: "movies",
    name: "Movies",
    tagline: "Film, screen and cinema",
    path: "/quiz/movies",
    ogImage: "/og/topics/movies.jpg",
    seoTitle: "Movies Quiz Online — 180 Free Film & Cinema Trivia | Whizard",
    seoDescription:
      "Play 180 free multiplayer Movies trivia questions online: famous directors, iconic characters, animation, franchises, Best Picture & Nollywood. No sign-up.",
    longSummary:
      "From Hollywood blockbusters and animated classics to Nollywood favourites, Movies packs 180 fact-checked cinema questions across Easy (60), Medium (60), and Hard (60). Test your memory of directors, iconic characters, franchises, Oscars, and cinema firsts.",
    covers: [
      "Iconic films, directors, actors, and memorable characters",
      "Major franchises, animation, and Best Picture winners",
      "Cinema milestones and behind-the-scenes firsts",
      "Classic and modern Nollywood hits",
    ],
    faqs: [
      {
        q: "Does the Movies quiz include Nollywood films?",
        a: "Yes. Alongside international cinema, animation, franchises, and Academy Award winners, Whizard’s Movies topic features Nollywood classics and modern hits.",
      },
      {
        q: "How many Movies trivia questions are included?",
        a: "180 fact-checked questions in total: 60 Easy, 60 Medium, and 60 Hard.",
      },
      {
        q: "Can movie-night friends join straight from their phones?",
        a: "Yes. Scan the room QR code or enter the 6-character code in any browser — free for up to 20 players with no sign-up.",
      },
    ],
  },
  {
    id: "music",
    name: "Music",
    tagline: "Artists, genres and songs",
    path: "/quiz/music",
    ogImage: "/og/topics/music.jpg",
    seoTitle: "Music Quiz Online — 180 Free Songs & Artists Trivia | Whizard",
    seoDescription:
      "Test your music knowledge across 180 free multiplayer trivia questions: artists, albums, genres, instruments, classical composers & Afrobeats to gospel.",
    longSummary:
      "Spanning global charts, classical masters, and Afrobeat to gospel, Music brings 180 fact-checked questions across Easy (60), Medium (60), and Hard (60). Challenge friends on artists, bands, hit songs, albums, instruments, music terms, and African & Nigerian sounds.",
    covers: [
      "Iconic global artists, bands, albums, and chart-topping songs",
      "Instruments, music theory terms, and classical composers",
      "Major genres from hip-hop and pop to rock and jazz",
      "African & Nigerian music — Afrobeat, Afrobeats, highlife, and gospel",
    ],
    faqs: [
      {
        q: "What genres appear in Whizard Music Quiz?",
        a: "Questions cover global pop, hip-hop, rock, classical composers, instruments, music terminology, and African & Nigerian music from classic Afrobeat to gospel.",
      },
      {
        q: "How many Music questions are shipped?",
        a: "180 fact-checked questions split cleanly across Easy (60), Medium (60), and Hard (60).",
      },
      {
        q: "Can I play solo or host a music quiz night?",
        a: "Both. Play 1 to 20 players free in Classic, Speed, or Elimination mode with zero sign-up.",
      },
    ],
  },
  {
    id: "nigerian-culture",
    name: "Nigerian culture",
    tagline: "Language, food and tradition",
    path: "/quiz/nigerian-culture",
    ogImage: "/og/topics/nigerian-culture.jpg",
    seoTitle: "Nigerian Culture Quiz — 180 Free Naija Trivia Qs | Whizard",
    seoDescription:
      "Play 180 fact-checked Nigerian Culture quiz questions online! Languages, states & capitals, food, festivals, attire, literature, Nollywood, music & history.",
    longSummary:
      "Celebrate Nigeria’s rich diversity across 180 fact-checked questions evenly balanced across Easy (60), Medium (60), and Hard (60). From languages, peoples, states, and iconic dishes to festivals, traditional attire, landmarks, literature, Nollywood, music, and national history — play solo or battle friends worldwide.",
    covers: [
      "Nigerian languages, peoples, states, capitals, and national symbols",
      "Traditional dishes, festivals, ceremonies, and cultural attire",
      "Landmarks, Nigerian literature, and historical turning points",
      "Nollywood and Nigerian musical heritage",
    ],
    faqs: [
      {
        q: "What does the Nigerian Culture quiz cover?",
        a: "Its 180 questions cover Nigerian languages and peoples, states and capitals, food, festivals, attire, national symbols, landmarks, literature, Nollywood, music, and history.",
      },
      {
        q: "Is Nigerian Culture Quiz fun for diaspora families and friends?",
        a: "Yes. Anyone anywhere in the world joins the same live room by link or code on their phone with no app download or sign-up.",
      },
      {
        q: "What difficulty levels are available?",
        a: "Pick Easy (60 Qs), Medium (60 Qs), Hard (60 Qs), or Auto to ramp up from everyday Naija knowledge to deep cultural trivia.",
      },
    ],
  },
  {
    id: "general-knowledge",
    name: "General knowledge",
    tagline: "A bit of everything",
    path: "/quiz/general-knowledge",
    ogImage: "/og/topics/general-knowledge.jpg",
    seoTitle: "General Knowledge Quiz — 180 Free Multiplayer Qs | Whizard",
    seoDescription:
      "Play 180 free multiplayer General Knowledge quiz questions with friends: everyday science, inventions, language, art, flags, food origins, sports & mythology.",
    longSummary:
      "The all-rounder crowd-pleaser: 180 fact-checked General Knowledge questions across Easy (60), Medium (60), and Hard (60). Expect crisp questions spanning language, numbers, everyday science, inventions, art, literature, flags, food origins, sports rules, and world mythology.",
    covers: [
      "Language, literature, art, and world mythology",
      "Everyday science, numbers, and famous inventions",
      "World flags, food origins, and cultural facts",
      "Sports rules and classic pub-quiz knowledge",
    ],
    faqs: [
      {
        q: "Why choose General Knowledge for a mixed group?",
        a: "Because questions span language, science, inventions, art, flags, food, sports, and mythology, everyone at the table gets moments to shine.",
      },
      {
        q: "How many General Knowledge questions are on Whizard?",
        a: "180 fact-checked questions evenly split into 60 Easy, 60 Medium, and 60 Hard.",
      },
      {
        q: "Can we run a live pub-style quiz on a TV?",
        a: "Yes. Open TV Mode on a TV or projector and let everyone buzz in from their own phone using the room code or QR.",
      },
    ],
  },
  {
    id: "pop-culture",
    name: "Pop culture",
    tagline: "TV, trends and celebrities",
    path: "/quiz/pop-culture",
    ogImage: "/og/topics/pop-culture.jpg",
    seoTitle: "Pop Culture Quiz Online — 180 Free TV & Trends Qs | Whizard",
    seoDescription:
      "Play 180 free multiplayer Pop Culture trivia questions on Whizard: TV shows, cartoons, video games, superheroes, brands, internet history & African pop culture.",
    longSummary:
      "Test how online you really are across 180 fact-checked Pop Culture questions in Easy (60), Medium (60), and Hard (60). Covering iconic TV shows, cartoons, video games and consoles, toys, brands, superheroes, reality TV, internet history, and African & Nigerian pop culture.",
    covers: [
      "Beloved TV shows, sitcoms, cartoons, and memorable characters",
      "Video games, consoles, superheroes, toys, and global brands",
      "Internet moments and reality TV history",
      "African and Nigerian pop culture highlights",
    ],
    faqs: [
      {
        q: "What topics are inside Pop Culture Quiz?",
        a: "Questions span TV shows, cartoons, video games, consoles, toys, brands, superheroes, internet & reality TV history, and African & Nigerian pop culture.",
      },
      {
        q: "How many Pop Culture questions are included?",
        a: "Whizard ships with 180 fact-checked Pop Culture questions: 60 Easy, 60 Medium, and 60 Hard.",
      },
      {
        q: "Which game mode works best for Pop Culture nights?",
        a: "Speed mode with a 10 or 20-second timer keeps energy high, or try Elimination with 3+ friends to crown one pop-culture champion.",
      },
    ],
  },
  {
    id: "african-culture",
    name: "African culture",
    tagline: "Heritage, history, food and music across Africa",
    path: "/quiz/african-culture",
    ogImage: "/og/topics/african-culture.jpg",
    seoTitle: "African Culture Quiz Online — Free Live Trivia | Whizard",
    seoDescription:
      "Play African Culture multiplayer trivia online on Whizard! Celebrate heritage, history, languages, food, landmarks, and music across Africa. Free, no sign-up.",
    longSummary:
      "Explore the heritage, history, cuisine, languages, landmarks, and musical traditions of the African continent in live multiplayer or solo trivia rooms. Play in Classic, Speed, or Elimination mode with explanations shown at review.",
    covers: [
      "African heritage, kingdoms, languages, and traditions",
      "Iconic dishes, festivals, and cultural dress across regions",
      "African music, film, literature, and creative legends",
      "Landmarks and modern milestones across the continent",
    ],
    faqs: [
      {
        q: "What does the African Culture quiz cover?",
        a: "It spans African history, languages, food, festivals, landmarks, literature, film, and music from across the continent.",
      },
      {
        q: "Can friends in different countries play together?",
        a: "Yes. Share a 6-character room code or invite link and up to 20 people join live in their browser for free with no sign-up.",
      },
      {
        q: "What quiz modes can we play?",
        a: "Play untimed Classic rounds, fast-paced Speed mode (10, 20, or 30s), or Elimination mode for 3 or more players.",
      },
    ],
  },
];

/** High-intent utility guides answering real player, organiser, and study queries. */
export const GUIDE_PAGES: readonly GuidePageDef[] = [
  {
    slug: "play-with-friends",
    path: "/play-with-friends",
    title: "Play With Friends",
    h1: "Play Multiplayer Games Online with Friends",
    seoTitle: "Play Multiplayer Games Online with Friends — No Sign-Up | Whizard",
    seoDescription:
      "How to host a free online game night on Whizard: 23 browser games for 2 to 200 players, instant room codes and QR links, TV display mode, and zero downloads.",
    intro:
      "Everything you need to host an effortless online or living-room game night: pick any of 23 free browser games, share a 6-character room code or QR scan, put live scores on a TV with TV Mode, and jump straight in — nobody needs an app or account.",
    ogImage: "/og/default.jpg",
    faqs: [
      {
        q: "How do friends join a Whizard game room?",
        a: "Open any game to create a room, then share the 6-character room code, direct invite link, or on-screen QR code. Friends join immediately in their phone or laptop browser with no sign-up.",
      },
      {
        q: "What are the best Whizard games for 2 players vs big groups?",
        a: "For 2 players, try How Well Do You Know Me?, Predict Me, Would You Rather, Sudoku, Jigsaw, or Higher or Lower. For 4–12 players, Impostor, Draw & Guess, and Most Likely To shine. For crowds over 20, Pro hosts can run Quiz, Word Rush, Emoji Decoder, Say What?, and Spot It for up to 200 live players.",
      },
      {
        q: "How does TV Mode work for living rooms and hangouts?",
        a: "Open whizard.xyz/tv on a smart TV, laptop connected to a projector, or shared Zoom screen and enter your room code. The big screen shows the round and live scoreboard while everyone plays from their own phone.",
      },
      {
        q: "Is playing with friends on Whizard free?",
        a: "Yes. Every one of Whizard’s 23 games is completely free for rooms up to 20 players, with no ads and no sign-up required.",
      },
    ],
  },
  {
    slug: "study-and-exams",
    path: "/study-and-exams",
    title: "Study & Exams",
    h1: "Study Tools, Custom Question Banks & CBT Exams",
    seoTitle: "Free Online Quiz Maker, Question Banks & CBT Exams | Whizard",
    seoDescription:
      "Build custom question banks from Word, CSV, or text, review mistakes solo, run timed CBT exam simulations, and share Tests by Link on Whizard.",
    intro:
      "Turn study notes and past papers into interactive practice. Explore free community question banks and 12+ quiz topics, practise mistakes solo, simulate timed CBT exams, or upgrade to Pro to import Word (.docx/.doc), CSV, and plain text banks and send Tests by Link to up to 500 participants.",
    ogImage: "/og/default.jpg",
    faqs: [
      {
        q: "What study tools are free on Whizard?",
        a: "Quiz topics (2,490+ questions), community question banks, solo practice, mistake review, timed CBT exam simulation on accessible banks, and Tests by Link for up to 20 participants are all free.",
      },
      {
        q: "What file formats can I import to build a custom question bank?",
        a: "With Pro, you can type questions directly or bulk-import Word documents (.docx and .doc), CSV spreadsheets, and plain text files.",
      },
      {
        q: "How do Tests by Link and study group homework work?",
        a: "Pick a topic or custom question bank, set a time limit and closing deadline, and send the link. Participants type their name and complete the timed exam without seeing answers beforehand; Pro organisers can review individual answers and download all scores as a spreadsheet.",
      },
      {
        q: "Do students or test takers need to pay or create an account?",
        a: "No. Only the organiser pays for Pro when running larger groups or custom imports — every student or participant joins rooms and takes tests for free.",
      },
    ],
  },
];

// --- Lookup indexes ---

const GAMES_BY_ID = new Map<string, CatalogGameDef>(CATALOG_GAMES.map((g) => [g.id, g]));
const GAMES_BY_SLUG = new Map<string, CatalogGameDef>(CATALOG_GAMES.map((g) => [g.slug, g]));
const GAMES_BY_ALIAS = new Map<string, CatalogGameDef>();
for (const game of CATALOG_GAMES) {
  if (game.aliasSlugs) {
    for (const alias of game.aliasSlugs) {
      GAMES_BY_ALIAS.set(alias, game);
    }
  }
}

const GROUPS_BY_ID = new Map<string, GameGroupDef>(GAME_GROUPS.map((g) => [g.id, g]));
const GROUPS_BY_SLUG = new Map<string, GameGroupDef>();
for (const group of GAME_GROUPS) {
  if (group.slug) GROUPS_BY_SLUG.set(group.slug, group);
}

const TOPICS_BY_ID = new Map<string, QuizTopicSeoDef>(TOPIC_SEO.map((t) => [t.id, t]));
const GUIDES_BY_SLUG = new Map<string, GuidePageDef>(GUIDE_PAGES.map((g) => [g.slug, g]));

// --- Lookup & formatting helpers ---

export function gameById(id: string): CatalogGameDef | undefined {
  return GAMES_BY_ID.get(id);
}

export function gameBySlug(slug: string): CatalogGameDef | undefined {
  return GAMES_BY_SLUG.get(slug);
}

export function gameByAliasSlug(slug: string): CatalogGameDef | undefined {
  return GAMES_BY_ALIAS.get(slug);
}

export function groupBySlug(slug: string): GameGroupDef | undefined {
  return GROUPS_BY_SLUG.get(slug);
}

export function groupById(id: string): GameGroupDef | undefined {
  return GROUPS_BY_ID.get(id);
}

export function topicSeoById(id: string): QuizTopicSeoDef | undefined {
  return TOPICS_BY_ID.get(id);
}

export function guideBySlug(slug: string): GuidePageDef | undefined {
  return GUIDES_BY_SLUG.get(slug);
}

function cleanText(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? " " : (input[i] ?? "");
  }
  return out.replace(/\s+/g, " ").trim();
}

function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function truncateClean(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen).trimEnd();
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace >= Math.floor(maxLen * 0.6)) {
    return sliced.slice(0, lastSpace).trimEnd();
  }
  return sliced;
}

function buildDynamicTopicTitle(name: string): string {
  const candidates = [
    `${name} Quiz Online — Free Multiplayer Trivia | Whizard`,
    `${name} Quiz — Free Multiplayer Trivia | Whizard`,
    `${name} Quiz — Free Online Trivia | Whizard`,
    `${name} Quiz — Free Trivia | Whizard`,
    `${name} Quiz | Whizard`,
  ];
  for (const candidate of candidates) {
    if (candidate.length <= 65) return candidate;
  }
  const suffix = " Quiz | Whizard";
  return `${truncateClean(name, 65 - suffix.length)}${suffix}`;
}

function buildDynamicTopicDescription(
  name: string,
  tagline: string,
  questionCount?: number,
): string {
  const countPhrase =
    questionCount && questionCount > 0 ? `${questionCount} live questions` : "live questions";
  const shortName = truncateClean(name, 42);
  const shortTagline = tagline ? truncateClean(tagline.replace(/\.+$/, ""), 44) : "";

  const candidates = [
    shortTagline
      ? `Play ${shortName} multiplayer quiz online on Whizard (${countPhrase}): ${shortTagline}. Classic, Speed & Elimination modes — free in browser, no sign-up.`
      : `Play ${shortName} multiplayer trivia quiz online on Whizard with ${countPhrase}. Compete live in Classic, Speed, or Elimination mode — free in browser, no sign-up.`,
    `Play ${shortName} trivia quiz online on Whizard (${countPhrase}) in Classic, Speed, or Elimination mode with friends or solo — free in any browser, no sign-up.`,
    `Play ${shortName} quiz online on Whizard with friends or solo in Classic, Speed & Elimination modes — free browser multiplayer trivia, no sign-up required.`,
  ];

  for (const candidate of candidates) {
    if (candidate.length >= 120 && candidate.length <= 160) return candidate;
  }
  const fallback = candidates[candidates.length - 1] ?? "";
  if (fallback.length > 160) {
    return `${truncateClean(fallback, 159)}.`;
  }
  return fallback;
}

/**
 * Returns SEO & GEO metadata for any shipped or dynamic D1 quiz topic.
 * Always enforces `seoTitle.length <= 65` and `120 <= seoDescription.length <= 160`.
 */
export function topicSeoFor(topic: {
  id: string;
  name: string;
  tagline?: string;
  questionCount?: number;
}): QuizTopicSeoDef {
  const curated = TOPICS_BY_ID.get(topic.id);
  if (curated) {
    if (topic.questionCount && topic.questionCount > 0 && topic.id === "african-culture") {
      return {
        ...curated,
        longSummary: `Explore ${topic.questionCount} live questions celebrating the heritage, history, cuisine, languages, landmarks, and musical traditions of the African continent. Play solo or with friends in Classic, Speed, or Elimination mode with explanations at review.`,
      };
    }
    return curated;
  }

  const name = cleanText(topic.name) || titleFromSlug(topic.id) || "Trivia";
  const tagline = cleanText(topic.tagline ?? "") || "Live multiplayer quiz questions";
  const ogImage = BUNDLED_TOPIC_OG_SET.has(topic.id)
    ? `/og/topics/${topic.id}.jpg`
    : "/og/default.jpg";
  const countText =
    topic.questionCount && topic.questionCount > 0
      ? `${topic.questionCount} curated questions`
      : "curated trivia questions";

  return {
    id: topic.id,
    name,
    tagline,
    path: `/quiz/${topic.id}`,
    ogImage,
    seoTitle: buildDynamicTopicTitle(name),
    seoDescription: buildDynamicTopicDescription(name, tagline, topic.questionCount),
    longSummary: `Play ${name} trivia live on Whizard with ${countText}. ${tagline}. Join solo or invite up to 20 friends free by room code or QR in Classic, Speed, or Elimination mode.`,
    covers: [
      tagline,
      "Easy, Medium, Hard, and Auto difficulty progression",
      "Classic (untimed), Speed (10–30s), and Elimination modes",
      "Instant review explanations after each round",
    ],
    faqs: [
      {
        q: `How do I play the ${name} quiz with friends?`,
        a: `Start a ${name} quiz room on Whizard and share the 6-character code, invite link, or QR code. Up to 20 friends join free in any phone or desktop browser with no sign-up.`,
      },
      {
        q: `Can I play ${name} trivia solo?`,
        a: `Yes. Whizard Quiz supports 1 to 20 players, so you can practise ${name} solo in Classic or Speed mode any time.`,
      },
      {
        q: `What quiz modes work with ${name}?`,
        a: `Play untimed Classic mode, timed Speed mode (10, 20, or 30 seconds per question), or Elimination mode for 3 or more players.`,
      },
    ],
  };
}

/** A cover's smaller copy, for small cards and phones: `/art/covers/x.webp` → `x-640.webp`. */
export const coverSmall = (cover: string): string => cover.replace(/\.webp$/, "-640.webp");

/** Both of a cover's sizes, for an `<img srcSet>`. */
export const coverSrcSet = (cover: string): string => `${coverSmall(cover)} 640w, ${cover} 1280w`;

/** The fewest people a game can be played with, from its `players`. */
export const fewestPlayers = (game: Pick<CatalogGameDef, "players">): number =>
  parseInt(game.players, 10);

/** Whether people can play it yet. */
export const isPlayable = (game: { href: string | null; starts?: GameId | null }): boolean =>
  game.href !== null || Boolean(game.starts);

export const cardWash = ([top, bottom]: readonly [string, string]): string =>
  `linear-gradient(165deg, ${top} 0%, color-mix(in oklab, ${top} 55%, ${bottom}) 45%, ${bottom} 100%)`;
