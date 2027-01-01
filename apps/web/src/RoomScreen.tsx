import {
  ELIMINATION_MIN_PLAYERS,
  BLUFF_OWN_MIN_PLAYERS,
  emojiCategoryName,
  sayWhatTypeName,
  HOW_WELL_MIN_PLAYERS,
  JIGSAW_PICTURES,
  photoPicture,
  LEVEL_NAMES,
  MAX_PLAYERS,
  mostPlayers,
  type GameId,
  mostLikelyToGame,
  wouldYouRatherGame,
  drawAndGuessGame,
  predictMeGame,
  NICKNAME_INPUT_MAX_LENGTH,
  QUIZ_VARIANTS,
  ROUNDS_MODES,
  reactionLevelName,
  type AnyQuizView,
  type ConnectionsView,
  type BluffView,
  type HigherLowerView,
  type EmojiDecoderView,
  type SayWhatView,
  type HowWellView,
  type JigsawView,
  type LogicView,
  type ImpostorView,
  type MemoryView,
  type MindReaderView,
  type WordChainView,
  type CategoryClashView,
  type WouldYouRatherView,
  type DrawAndGuessView,
  type PredictMeView,
  type PatternsView,
  type MostLikelyToView,
  type QuizSettings,
  type ReactionView,
  type WhoseEyesView,
  type SpotItView,
  type WordRushView,
} from "@whizard/game-core";
import { AVATAR_IDS } from "@whizard/protocol";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  ActionSwapCascadeIcon,
  ActionSwapCascadeText,
} from "@/components/motion/action-swap-cascade";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Tooltip } from "@/components/motion/tooltip";
import { BIG_ROOM_GAMES } from "./bigRooms";
import { loadAccount, useAccount } from "./account";
import { ProCheckoutDialog } from "./ui/ProGate";
import { PingFriendsDialog } from "./FriendsScreen";
import { ProfileDialog } from "./ProfileDialog";
import { CATALOG, GAME_GROUPS, coverSmall, isPlayable, type CatalogGame } from "./catalog";
import { ConnectionsScreen } from "./games/connections/ConnectionsScreen";
import {
  ConnectionsSettingsRows,
  connectionsModeName,
  parseConnectionsSettings,
} from "./games/connections/ConnectionsSettingsRows";
import { useJigsawPhoto } from "./games/jigsaw/JigsawPhoto";
import { JigsawScreen } from "./games/jigsaw/JigsawScreen";
import {
  JigsawSettingsRows,
  parseJigsawSettings,
  levelSummary,
  pictureName,
} from "./games/jigsaw/JigsawSettingsPanel";
import { LogicScreen } from "./games/logic/LogicScreen";
import {
  gridName,
  LogicSettingsRows,
  logicModeName,
  parseLogicSettings,
} from "./games/logic/LogicSettingsRows";
import { ImpostorScreen } from "./games/impostor/ImpostorScreen";
import {
  ImpostorSettingsRows,
  impostorSummary,
  parseImpostorSettings,
} from "./games/impostor/ImpostorSettingsRows";
import { BluffScreen } from "./games/bluffMaster/BluffScreen";
import {
  BluffSettingsRows,
  bluffSummary,
  parseBluffSettings,
} from "./games/bluffMaster/BluffSettingsRows";
import { HigherLowerScreen } from "./games/higherLower/HigherLowerScreen";
import {
  HigherLowerSettingsRows,
  higherLowerSummary,
  parseHigherLowerSettings,
} from "./games/higherLower/HigherLowerSettingsRows";
import { HowWellScreen } from "./games/howWell/HowWellScreen";
import {
  HowWellSettingsRows,
  howWellSummary,
  parseHowWellSettings,
} from "./games/howWell/HowWellSettingsRows";
import { MemoryScreen } from "./games/memory/MemoryScreen";
import { MindReaderScreen } from "./games/mindReader/MindReaderScreen";
import { WordChainScreen } from "./games/wordChain/WordChainScreen";
import { CategoryClashScreen } from "./games/categoryClash/CategoryClashScreen";
import {
  CategoryClashSettingsRows,
  categoryClashSummary,
  parseCategoryClashSettings,
} from "./games/categoryClash/CategoryClashSettingsRows";
import { WouldYouRatherScreen } from "./games/wouldYouRather/WouldYouRatherScreen";
import {
  WouldYouRatherSettingsRows,
  parseWouldYouRatherSettings,
  wouldYouRatherSummary,
} from "./games/wouldYouRather/WouldYouRatherSettingsRows";
import { DrawAndGuessScreen } from "./games/drawAndGuess/DrawAndGuessScreen";
import {
  DrawAndGuessSettingsRows,
  drawAndGuessSummary,
  parseDrawAndGuessSettings,
} from "./games/drawAndGuess/DrawAndGuessSettingsRows";
import { PredictMeScreen } from "./games/predictMe/PredictMeScreen";
import {
  PredictMeSettingsRows,
  parsePredictMeSettings,
  predictMeSummary,
} from "./games/predictMe/PredictMeSettingsRows";
import { PatternsScreen } from "./games/patterns/PatternsScreen";
import {
  PatternsSettingsRows,
  parsePatternsSettings,
  patternsSummary,
} from "./games/patterns/PatternsSettingsRows";
import {
  WordChainSettingsRows,
  parseWordChainSettings,
  wordChainSummary,
} from "./games/wordChain/WordChainSettingsRows";
import {
  MindReaderSettingsRows,
  mindReaderSummary,
  parseMindReaderSettings,
} from "./games/mindReader/MindReaderSettingsRows";
import { MemorySettingsRows, parseMemorySettings } from "./games/memory/MemorySettingsRows";
import { MostLikelyToScreen } from "./games/mostLikelyTo/MostLikelyToScreen";
import {
  MostLikelyToSettingsRows,
  packName,
  parseMostLikelyToSettings,
} from "./games/mostLikelyTo/MostLikelyToSettingsRows";
import { QuizScreen } from "./games/quiz/QuizScreen";
import { QuizSettingsRows, parseQuizSettings } from "./games/quiz/QuizSettingsPanel";
import { CountryButton } from "./ui/CountryPicker";
import { TopicOptions } from "./games/quiz/TopicPicker";
import { ReactionScreen } from "./games/reaction/ReactionScreen";
import { useCategories } from "./games/whoseEyes/categories";
import { WhoseEyesScreen } from "./games/whoseEyes/WhoseEyesScreen";
import {
  WhoseEyesSettingsRows,
  parseWhoseEyesSettings,
  whoseEyesSummary,
} from "./games/whoseEyes/WhoseEyesSettingsRows";
import { ReactionSettingsRows, parseReactionSettings } from "./games/reaction/ReactionSettingsRows";
import { RoundsEliminationScreen } from "./games/rounds/RoundsEliminationScreen";
import { RoundsScreen } from "./games/rounds/RoundsScreen";
import {
  RoundsSettingsRows,
  isRoundsGame,
  roundsNoun,
  parseRoundsSettings,
} from "./games/rounds/RoundsSettingsRows";
import { Notice } from "./Notice";
import type { RoomClient, RoomClientState, RoomSnapshot } from "./roomClient";
import { navigate, roomPath, tvPath } from "./router";
import { loadAvatar, loadNickname, saveNickname } from "./storage";
import { Avatar } from "./ui/Avatar";
import { BottomSheet } from "./ui/BottomSheet";
import { AvatarPicker, openAvatarCreator } from "./ui/AvatarPicker";
import { Brand } from "./ui/Chrome";
import { FestiveAmbient } from "./ui/Festive";
import { useMediaQuery } from "./ui/common";
import { useConfirm } from "./ui/ConfirmDialog";
import { ChatPanel } from "./ui/chat/ChatPanel";
import { RoomChatContext, useRoomChat, useRoomChatState } from "./ui/chat/useRoomChat";
import { InfoTip } from "./ui/InfoTip";
import { Loading } from "./ui/Loading";
import { useShakeOnError } from "./ui/errorShake";
import { focusSetting, SettingRow, SettingSelect } from "./ui/SettingSelect";
import { SettingGroup } from "./games/settingRows";
import { canGenerateArt, preloadGeneratingArt } from "./ui/GeneratingArt";
import { LobbyFloor, LobbyMascot } from "./ui/toys/LobbyToys";
import { useToast } from "./ui/toast";
import { GameNoticeContext, GameNotices } from "./ui/gameNotice";
import { CombineSheet, GameNightPanel } from "./ui/GameNightBar";
import { GameQueue, NextGameContext, QueueThumb, gameName } from "./ui/gameQueue";
import { Icon, type IconName } from "./ui/Icon";
import { LiveReactions } from "./ui/LiveReactions";
import { SeatClaims } from "./ui/SeatClaims";
import { RoomGlow } from "./ui/RoomGlow";
import { QrCode } from "./ui/QrCode";
import { usePrefersStill } from "./display";
import { reportInvite } from "./presence";
import { play, setMusicMode } from "./sounds";
import { topicName } from "./topics";
import { SignInBar, SignInDialog } from "./ui/SignInDialog";
import { SettingsButton } from "./ui/SettingsDialog";
import { SlideToPlay } from "./ui/SlideToPlay";
import { useRoom } from "./useRoom";

export function RoomScreen({ code }: { code: string }) {
  const { client, state } = useRoom(code);
  const [notices] = useState(() => new GameNotices());
  useRoomToasts(state, notices);
  const toast = useToast();
  const account = useAccount();
  const [resumeUpgrade, setResumeUpgrade] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("upgrade") === "pro",
  );
  const showUpgradeDialog = resumeUpgrade && !(account.status === "ready" && account.user?.isPro);
  // For what needs a yes first: quitting a game in progress, leaving a room with others.
  const ask = useConfirm();

  // Seamless return from Bachs checkout or guest sign-in: refresh Pro status right in this room.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    const upgrade = params.get("upgrade");
    if (!payment && upgrade !== "pro") return;
    window.history.replaceState(null, "", window.location.pathname);

    if (payment === "cancelled") {
      toast.show({
        title: "Checkout cancelled",
        description: "You weren’t charged — you’re right back in your room.",
        status: "info",
      });
      return;
    }

    if (payment === "success") {
      toast.show({
        title: "Welcome to Whizard Pro!",
        description: "Custom rounds (up to 500) and all Pro features are now unlocked.",
        status: "success",
      });
      void loadAccount();
      // Poll briefly in case the Bachs webhook lands a second or two after redirect.
      let tries = 0;
      const timer = window.setInterval(() => {
        tries++;
        void loadAccount();
        if (tries >= 6) window.clearInterval(timer);
      }, 2000);
      return () => window.clearInterval(timer);
    }
  }, [toast]);

  // Adaptive lightweight synth music: cozy groove in the lobby, upbeat pulse during games.
  const roomPhase = state.room?.phase ?? null;
  useEffect(() => {
    if (roomPhase === "lobby") setMusicMode("lobby");
    else if (roomPhase === "playing") setMusicMode("game");
    else setMusicMode("off");
    return () => setMusicMode("off");
  }, [roomPhase]);

  // Subtle droplet ping when another player sends a Room Chat message.
  const lastChatId = useRef<string | null>(null);
  useEffect(() => {
    const newest = state.room?.chat.at(-1);
    if (!newest) return;
    if (
      lastChatId.current !== null &&
      newest.id !== lastChatId.current &&
      newest.playerId !== state.playerId
    ) {
      play("chat");
    }
    lastChatId.current = newest.id;
  }, [state.room?.chat, state.playerId]);

  const room = state.room;
  const joined = !!(state.playerId && room);
  // Someone who quit the game waits in the room for the next one.
  const sittingOut =
    joined && room!.phase !== "lobby" && room!.sittingOut.includes(state.playerId!);
  const me = joined ? room!.players.find((p) => p.id === state.playerId) : undefined;
  // They've had their one game without an account. The next one waits until they sign in, in the
  // room with everyone; the results of the one they just finished stay on screen.
  const mustSignIn = me?.mustSignIn ?? false;
  const inGame =
    joined &&
    room!.phase !== "lobby" &&
    !!state.game &&
    !sittingOut &&
    !(mustSignIn && room!.phase === "playing");
  const user = account.status === "ready" ? account.user : null;
  // Signed in since this page connected: come back in as that account. Once for each account, so
  // a sign-in the server won't take doesn't go round and round.
  const cameInAs = useRef<string | null>(null);
  useEffect(() => {
    if (!mustSignIn || !user || cameInAs.current === user.id) return;
    cameInAs.current = user.id;
    client.refreshAccount();
  }, [mustSignIn, user, client]);
  // They may have signed in since this page opened, in another tab say. Look before asking, and
  // again whenever they come back to this page, so nobody signed in is told to do it twice.
  const signedOut = mustSignIn && !user && account.status === "ready";
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!signedOut) return;
    let live = true;
    const check = () => {
      if (!document.hidden) void loadAccount().then(() => live && setChecked(true));
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      live = false;
      setChecked(false);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [signedOut]);
  // Signed in, but the room hasn't heard: pressing for the next game tells it again.
  const roomMissedIt = mustSignIn && !!user && state.askingSignIn;
  useEffect(() => {
    if (!roomMissedIt) return;
    client.askSignIn(false);
    client.refreshAccount();
  }, [roomMissedIt, client]);
  // It's asked for as the next game comes round, not over the results.
  const nextIsDue = signedOut && checked && roomPhase !== "finished";
  useEffect(() => {
    if (nextIsDue) client.askSignIn(true);
  }, [nextIsDue, client]);
  useEffect(() => {
    if (!mustSignIn) client.askSignIn(false);
  }, [mustSignIn, client]);

  // One chat for the room, whatever is on screen. A game that starts isn't left under its sheet.
  const chatFloats = useMediaQuery(FLOATING_CHAT);
  const wideLobby = useMediaQuery(WIDE_LOBBY);
  const startsUnder = !chatFloats && inGame && room!.phase === "playing";
  const chat = useRoomChat(client, room, state.playerId, startsUnder ? "game" : null);

  if (state.fatal) return <Notice message={state.fatal} />;

  const view = inGame
    ? (state.game as
        | AnyQuizView
        | WordRushView
        | SpotItView
        | JigsawView
        | ConnectionsView
        | LogicView
        | ReactionView
        | MemoryView
        | MostLikelyToView
        | ImpostorView
        | HowWellView
        | BluffView
        | HigherLowerView
        | WhoseEyesView
        | EmojiDecoderView
        | SayWhatView
        | MindReaderView
        | WordChainView
        | CategoryClashView
        | WouldYouRatherView
        | DrawAndGuessView
        | PredictMeView
        | PatternsView)
    : null;
  // Leaving mid-game can't be undone, so it asks first while you're still playing: in a
  // jigsaw until you finish, in Elimination only while you're still in it.
  let midGame = false;
  if (room?.phase === "playing" && view) {
    if (view.game === "jigsaw") {
      midGame = view.board !== null && !view.me?.finished && !view.final;
    } else if (view.game === "connections") {
      // In Elimination, solving a round only keeps you in: leaving still loses the game.
      midGame = view.words !== null && (view.round ? !view.final : view.answer === null);
    } else if (view.game === "logic") {
      midGame = view.grid !== null && (view.round ? !view.final : view.solution === null);
    } else if (view.game === "reaction") {
      // Anyone with a round still to play is mid-game; the results and the waiting screens aren't.
      midGame = view.stage.kind !== "done" && view.stage.kind !== "watching";
    } else if (view.game === "memory" || view.game === "impostor" || view.game === "mind-reader") {
      // Anyone with a round still to play is mid-game; the results and the waiting screens aren't.
      midGame = view.stage.kind !== "done" && view.stage.kind !== "watching";
    } else if (view.game === "category-clash") {
      midGame = view.stage.kind !== "done" && view.stage.kind !== "watching";
    } else if (view.game === "word-chain") {
      midGame = view.stage.kind !== "done" && !view.watching && !view.me?.out;
    } else if (
      view.game === "most-likely-to" ||
      view.game === "would-you-rather" ||
      view.game === "predict-me"
    ) {
      midGame = view.stage.kind !== "done" && view.status !== "watching";
    } else if (
      view.game === "how-well" ||
      view.game === "whose-eyes" ||
      view.game === "draw-and-guess" ||
      view.game === "patterns"
    ) {
      midGame = view.stage.kind !== "done";
    } else if (view.game === "bluff-master") {
      midGame = !["done", "watching", "queued"].includes(view.stage.kind);
    } else if (view.game === "higher-lower") {
      midGame = view.stage.kind === "pick" || view.stage.kind === "reveal";
    } else {
      const stage = view.stage.kind;
      const stillIn =
        "mode" in view ? view.me?.status === "in" || view.me?.status === "finalist" : true;
      midGame =
        stillIn &&
        (stage === "question" ||
          stage === "answer" ||
          stage === "reveal" ||
          stage === "cut" ||
          stage === "final" ||
          stage === "puzzle" ||
          stage === "result");
    }
  }
  const gameProps = {
    client,
    room: room!,
    playerId: state.playerId!,
    isHost: room?.hostId === state.playerId,
    latency: <Latency state={state} />,
    onQuit: () => quit(),
  };

  // Quitting a game that's still going takes you back to the room; the others play on, and
  // you're in the next game. Once it's over, the results' Home button leaves the room.
  const quit = () => {
    if (room?.phase !== "playing") {
      // The results' Home button. With others still here it asks first: a host after the next
      // game wants the room, not to walk out of it and hand it over.
      if (!room?.players.some((p) => p.connected && p.id !== state.playerId)) return leave("/");
      const hosting = room.hostId === state.playerId;
      ask({
        title: "Leave the room?",
        text: hosting ? standInNote(room) : "You can come back with the room code.",
        yes: "Leave",
        ...(hosting ? { alt: { label: "Pick next game", run: () => client.backToLobby() } } : {}),
        run: () => leave("/"),
      });
      return;
    }
    // Always a choice, kept to one line: quitting alone, and for the host with others
    // here, ending it for everyone instead. A player on their own is simply asked.
    const others = (room?.players.length ?? 0) > 1;
    const forEveryone = others && room?.hostId === state.playerId;
    ask({
      title: "Quit this game?",
      text: !others
        ? "You’ll go back to the room."
        : forEveryone
          ? "Quit on your own and the game goes on, or end it and everyone comes back to the room."
          : "Just you: you’ll go back to the room and can rejoin. The game goes on without you.",
      yes: "Quit",
      ...(forEveryone
        ? { alt: { label: "End for everyone", run: () => client.backToLobby() } }
        : {}),
      run: () => client.quitGame(),
    });
  };

  const leave = (to: string) => {
    const go = () => {
      client.leave();
      navigate(to);
    };
    if (!midGame) return go();
    ask({ title: "Leave this game?", text: "You can’t rejoin it.", yes: "Leave", run: go });
  };

  // The host waiting in the room while a game runs without them can end it for everybody:
  // everyone comes back, where the settings can be changed and the game started again. The
  // host in the game gets the same choice from Quit.
  const endGame = () =>
    ask({
      title: "End this game?",
      text: "Everyone will come back to the room, and this game’s scores won’t be kept.",
      yes: "End Game",
      run: () => client.backToLobby(),
    });

  const queued = room?.playlist[0];
  const nextGame = queued
    ? { name: gameName(queued), go: () => client.nextPlaylistGame(queued) }
    : null;

  return (
    <GameNoticeContext.Provider value={notices}>
      <NextGameContext.Provider value={nextGame}>
        <RoomChatContext.Provider value={chat}>
          <div className="page room-page">
            <h1 className="sr-only">Whizard room {code}</h1>
            {view?.game === "jigsaw" ? (
              <JigsawScreen {...gameProps} view={view} />
            ) : view?.game === "connections" ? (
              <ConnectionsScreen {...gameProps} view={view} />
            ) : view?.game === "logic" ? (
              <LogicScreen {...gameProps} view={view} />
            ) : view?.game === "reaction" ? (
              <ReactionScreen {...gameProps} view={view} />
            ) : view?.game === "memory" ? (
              <MemoryScreen {...gameProps} view={view} />
            ) : view?.game === "most-likely-to" ? (
              <MostLikelyToScreen {...gameProps} view={view} />
            ) : view?.game === "impostor" ? (
              <ImpostorScreen {...gameProps} view={view} />
            ) : view?.game === "how-well" ? (
              <HowWellScreen {...gameProps} view={view} />
            ) : view?.game === "bluff-master" ? (
              <BluffScreen {...gameProps} view={view} />
            ) : view?.game === "higher-lower" ? (
              <HigherLowerScreen {...gameProps} view={view} />
            ) : view?.game === "whose-eyes" ? (
              <WhoseEyesScreen {...gameProps} view={view} />
            ) : view?.game === "mind-reader" ? (
              <MindReaderScreen {...gameProps} view={view} />
            ) : view?.game === "word-chain" ? (
              <WordChainScreen {...gameProps} view={view} />
            ) : view?.game === "category-clash" ? (
              <CategoryClashScreen {...gameProps} view={view} />
            ) : view?.game === "would-you-rather" ? (
              <WouldYouRatherScreen {...gameProps} view={view} />
            ) : view?.game === "draw-and-guess" ? (
              <DrawAndGuessScreen {...gameProps} view={view} />
            ) : view?.game === "predict-me" ? (
              <PredictMeScreen {...gameProps} view={view} />
            ) : view?.game === "patterns" ? (
              <PatternsScreen {...gameProps} view={view} />
            ) : view && view.game !== "quiz" && "mode" in view ? (
              <RoundsEliminationScreen {...gameProps} view={view} />
            ) : view && view.game !== "quiz" ? (
              <RoundsScreen {...gameProps} view={view} />
            ) : view ? (
              <QuizScreen {...gameProps} view={view} />
            ) : joined ? (
              <>
                <FestiveAmbient />
                <Lobby
                  client={client}
                  state={state}
                  room={room!}
                  playerId={state.playerId!}
                  sittingOut={sittingOut}
                  onLeave={leave}
                  onEndGame={endGame}
                />
              </>
            ) : (
              <JoinScreen code={code} state={state} client={client} />
            )}
            {state.sending && (
              <p className="sending-note" role="status">
                Sending…
              </p>
            )}
            {joined && room && (
              <SeatClaims room={room} client={client} playerId={state.playerId!} />
            )}
            {/* The button is for the game; in the room there's the chat. */}
            {joined && (
              <LiveReactions client={client} playerId={state.playerId} watching={!inGame} />
            )}
            {chat.open && joined && (
              <ChatPanel
                client={client}
                room={room!}
                sending={state.sendingChat}
                playerId={state.playerId!}
                chat={chat}
                floating={chatFloats}
                side={wideLobby && !inGame ? "left" : "right"}
              />
            )}
            {mustSignIn && inGame && room!.phase === "finished" && (
              <SignInBar onSignIn={() => client.askSignIn(true)} />
            )}
            {signedOut && checked && state.askingSignIn && (
              <SignInDialog
                code={code}
                nickname={me!.nickname}
                onClose={() => client.askSignIn(false)}
              />
            )}
            {showUpgradeDialog && (
              <ProCheckoutDialog
                title="Unlock Custom Rounds with Pro"
                returnTo={roomPath(code)}
                onClose={() => setResumeUpgrade(false)}
              >
                Play up to 500 custom rounds in any round-based game — plus larger live rooms, your
                own question banks, and every Whizard Pro feature.
              </ProCheckoutDialog>
            )}
          </div>
        </RoomChatContext.Provider>
      </NextGameContext.Provider>
    </GameNoticeContext.Provider>
  );
}

/**
 * Toasts for who comes and goes, a new host, the connection dropping and coming back, and errors.
 * During a game, who comes and goes shows in the game's slim line at the bottom instead.
 */
function useRoomToasts(state: RoomClientState, notices: GameNotices) {
  const toast = useToast();
  const seen = useRef<{
    players: Map<string, string>;
    hostId: string | null;
    sittingOut: Set<string>;
    phase: string;
    screens: number;
  } | null>(null);
  const offline = useRef<string | null>(null);

  const { room, playerId, connection, notice } = state;

  // Something the server turned down, like starting a game without enough players.
  useEffect(() => {
    if (notice) toast.show({ title: notice, status: "error" });
  }, [notice, toast]);

  useEffect(() => {
    if (!room || !playerId) return;
    const players = new Map(room.players.map((p) => [p.id, p.nickname]));
    const sittingOut = new Set(room.sittingOut);
    const before = seen.current;
    seen.current = {
      players,
      hostId: room.hostId,
      sittingOut,
      phase: room.phase,
      screens: room.screens,
    };
    // The first snapshot after joining is just who's already here.
    if (!before) return;
    const say = (nickname: string, what: string, status: "info" | "neutral") => {
      const said = notices.say(
        <>
          <b>{nickname}</b> {what}
        </>,
      );
      if (!said) toast.show({ title: `${nickname} ${what}`, status });
    };
    // Everyone hears about a screen, so nobody watches a room unseen.
    if (room.screens > before.screens) say("A TV", "is showing this room", "info");
    // In a big room someone is always coming or going, and the player count says enough.
    const comingAndGoing = (nickname: string, what: string, status: "info" | "neutral") => {
      if (players.size <= MAX_PLAYERS) say(nickname, what, status);
    };
    for (const [id, nickname] of players) {
      if (!before.players.has(id)) comingAndGoing(nickname, "joined", "info");
    }
    for (const [id, nickname] of before.players) {
      if (!players.has(id)) comingAndGoing(nickname, "left the room", "neutral");
    }
    // Quitting a game keeps you in the room: the others hear you've left the game, and when
    // you go back in.
    for (const id of sittingOut) {
      const nickname = players.get(id);
      if (id !== playerId && nickname && !before.sittingOut.has(id)) {
        comingAndGoing(nickname, "left the game", "neutral");
      }
    }
    // Only mid-game: a new game clears the list for everyone.
    const stillPlaying = before.phase === "playing" && room.phase === "playing";
    for (const id of stillPlaying ? before.sittingOut : []) {
      const nickname = players.get(id);
      if (id !== playerId && nickname && !sittingOut.has(id)) {
        comingAndGoing(nickname, "is back in the game", "info");
      }
    }
    // A game that stops part-way through was ended by the host: one that runs its course
    // moves on to "finished", and only the host can bring everyone back mid-game.
    if (before.phase === "playing" && room.phase === "lobby" && room.hostId !== playerId) {
      const endedBy = room.hostId ? players.get(room.hostId) : undefined;
      if (endedBy) {
        toast.show({
          title: `${endedBy} ended the game`,
          description: "You’re back in the room.",
          status: "neutral",
        });
      }
    }
    const newHost = room.hostId && room.hostId !== playerId ? players.get(room.hostId) : null;
    if (newHost && before.hostId !== room.hostId) say(newHost, "is the host now", "info");
    if (room.hostId === playerId && before.hostId !== playerId) {
      toast.show({
        title: "You’re the host now",
        description: "You choose the settings and start the game.",
        status: "success",
      });
    }
  }, [room, playerId, toast, notices]);

  useEffect(() => {
    if (connection === "reconnecting" && !offline.current) {
      offline.current = toast.show({
        title: "Connection lost",
        description: "Reconnecting…",
        status: "loading",
        duration: 0,
        dismissible: false,
      });
    } else if (connection === "open" && offline.current) {
      toast.update(offline.current, {
        title: "Back online",
        description: undefined,
        status: "success",
        duration: 2500,
        dismissible: true,
      });
      offline.current = null;
    } else if (connection === "closed" && offline.current) {
      toast.dismiss(offline.current);
      offline.current = null;
    }
  }, [connection, toast]);
}

/** How the connection is doing: a green badge with the round trip, or a spinning one while
    (re)connecting. It only animates when the state changes, not on every new ping. */
export function Latency({ state }: { state: RoomClientState }) {
  const connected = state.connection === "open";
  return (
    <AnimatedBadge
      className={`net${connected ? "" : " warn"}`}
      status={connected ? "success" : "loading"}
      size="sm"
      contentKey={state.connection}
      aria-live="polite"
    >
      {connected
        ? state.latencyMs === null
          ? "Connected"
          : `${state.latencyMs}\u00a0ms`
        : state.connection === "connecting"
          ? "Connecting…"
          : "Reconnecting…"}
    </AnimatedBadge>
  );
}

// Joining --------------------------------------------------------------------------------------

function JoinScreen({
  code,
  state,
  client,
}: {
  code: string;
  state: RoomClientState;
  client: RoomClient;
}) {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  // The name they played under last time, or their account's.
  const known = loadNickname() || user?.displayName || "";
  // null until they type, so the account name can fill in once it has loaded.
  const [typed, setTyped] = useState<string | null>(null);
  const nickname = typed ?? known;
  const [picked, setPicked] = useState<string | null>(null);
  const avatar = picked ?? user?.avatar ?? loadAvatar() ?? AVATAR_IDS[0];
  const disabled = state.connection !== "open";
  const [attempt, setAttempt] = useState(0);
  const { ref, isError } = useShakeOnError<HTMLInputElement>(state.joinError, attempt);

  // Someone who has played before goes straight in with the same name and avatar. They can
  // change either in the lobby. If the name is taken here, the form below asks for another.
  const autoJoined = useRef(false);
  // Once they've asked for their place back, "Use another name" shows the form.
  const [asked, setAsked] = useState(false);
  const gaveUp = asked && !state.joining;
  // While the account loads, there may be a name coming: wait rather than flash the form.
  const goingStraightIn = (!!known || account.status === "loading") && !state.joinError;
  useEffect(() => {
    // A player coming back to this room is already rejoining with their session.
    if (!known || autoJoined.current || state.joining || state.connection !== "open") return;
    autoJoined.current = true;
    client.join(known, avatar);
  }, [known, avatar, state.joining, state.connection, client]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!nickname.trim()) return;
    setAttempt((n) => n + 1);
    client.join(nickname, avatar);
  };

  return (
    <div className="join-screen">
      <header className="topnav">
        <Brand />
      </header>
      <form className="panel join-card" onSubmit={handleSubmit}>
        <div className="code-box small-code">
          <span className="code-label">Room Code</span>
          <strong translate="no">{code}</strong>
        </div>
        {state.claiming ? (
          <>
            <p className="muted center" aria-live="polite">
              Asking the room to let you back in…
            </p>
            <button className="btn btn-block" type="button" onClick={() => client.cancelClaim()}>
              Use another name
            </button>
          </>
        ) : (state.joining || goingStraightIn) && !state.joinError && !gaveUp ? (
          <p className="muted center" aria-live="polite">
            Joining…
          </p>
        ) : (
          <>
            <label className="label" htmlFor="nickname">
              Choose a nickname
            </label>
            <input
              ref={ref}
              className={`t-input${isError ? " is-error" : ""}`}
              id="nickname"
              name="nickname"
              aria-invalid={isError}
              value={nickname}
              maxLength={NICKNAME_INPUT_MAX_LENGTH}
              autoComplete="nickname"
              placeholder="e.g. Tolu"
              autoFocus
              onChange={(event) => setTyped(event.target.value)}
            />
            <span className="label" id="avatar-label">
              Pick your avatar
            </span>
            <AvatarPicker
              value={avatar}
              onPick={setPicked}
              onMake={() => {
                // Keep what they typed for when they come back.
                if (nickname.trim()) saveNickname(nickname);
                openAvatarCreator(avatar);
              }}
              labelledBy="avatar-label"
              size={56}
            />
            <button
              className="btn btn-primary btn-block"
              type="submit"
              disabled={disabled || !nickname.trim()}
            >
              Join
            </button>
            {state.joinError && (
              <p className="error" role="alert">
                {state.joinError}
              </p>
            )}
            {state.nameAway && (
              <button
                className="btn btn-gold btn-block"
                type="button"
                disabled={disabled}
                onClick={() => {
                  setAsked(true);
                  client.claim(nickname);
                }}
              >
                That’s me, let me back in
              </button>
            )}
          </>
        )}
      </form>
    </div>
  );
}

// Lobby ----------------------------------------------------------------------------------------

const CAPACITY_OPTIONS = [2, 4, 6, 8, 10, 12, 16, 20, 50, 100, 150, 200];
/** Faces drawn in the lobby of a big room; the rest are counted. */
const LOBBY_FACES = 40;
/** Wide enough for the three-column lobby; narrower screens use sheets for the side panels. */
/**
 * The lobby is drawn for a phone of 390 by 780, or a screen of 1440 by 900, and scaled as a whole
 * to fit whatever it's on, from a narrow phone to a television: everything grows or shrinks
 * together instead of wrapping. A screen that's short for its width (a phone on its side) stops
 * shrinking at SMALLEST_FOR_HEIGHT and scrolls instead, so it stays readable.
 */
const LOBBY_PHONE = { width: 390, height: 780 };
const LOBBY_SCREEN = { width: 1440, height: 900 };
const LOBBY_WIDE_FROM = 1100;
/** Room for the chat to stand beside a game rather than over it. */
const FLOATING_CHAT = "(min-width: 768px) and (min-height: 560px)";
const SMALLEST_FOR_HEIGHT = 0.72;

let screenSize = { width: 0, height: 0 };

/**
 * The window's size, but for a phone's keyboard, which takes height from the window on some: the
 * lobby would shrink behind whatever is being typed in.
 */
function sizeWithoutKeyboard() {
  const typing =
    matchMedia("(pointer: coarse)").matches && !!document.activeElement?.matches("input, textarea");
  if (!typing || innerWidth !== screenSize.width) {
    screenSize = { width: innerWidth, height: innerHeight };
  }
  return screenSize;
}

function lobbyScale(): number {
  const { width, height } = sizeWithoutKeyboard();
  const drawn = width >= LOBBY_WIDE_FROM ? LOBBY_SCREEN : LOBBY_PHONE;
  const scale = Math.min(width / drawn.width, Math.max(height / drawn.height, SMALLEST_FOR_HEIGHT));
  return Math.round(scale * 1000) / 1000;
}

function onResize(listener: () => void) {
  addEventListener("resize", listener);
  return () => removeEventListener("resize", listener);
}

/** {@link lobbyScale}, kept up to date as the window changes. */
function useLobbyScale(): number {
  return useSyncExternalStore(onResize, lobbyScale, () => 1);
}

const WIDE_LOBBY = `(min-width: ${LOBBY_WIDE_FROM}px)`;
/** Seats shown in the players row, empty ones waiting, unless the room holds fewer. */
const LOBBY_SLOTS = 6;
// Swap for the mascot pointing at the code once that pose is drawn.
const LOBBY_MASCOT = "/art/mascot/hero.webp";
// Its size, so the space is kept while it loads and the title doesn't jump.
const LOBBY_MASCOT_SIZE = { width: 866, height: 857 };

/** The game's settings in one line, like "Classic quiz, Bible, Easy, 10 questions". */
function settingsSummary({
  gameId,
  settings,
  rounds,
  jigsaw,
  connections,
  logic,
  reaction,
  memory,
  mostLikelyTo,
  impostor,
  howWell,
  bluff,
  higherLower,
  players,
  whoseEyes,
  mindReader,
  wordChain,
  categoryClash,
  wouldYouRather,
  drawAndGuess,
  predictMe,
  patterns,
}: {
  gameId: string;
  settings: ReturnType<typeof parseQuizSettings> | null;
  rounds: ReturnType<typeof parseRoundsSettings> | null;
  jigsaw: ReturnType<typeof parseJigsawSettings> | null;
  connections: ReturnType<typeof parseConnectionsSettings> | null;
  logic: ReturnType<typeof parseLogicSettings> | null;
  reaction: ReturnType<typeof parseReactionSettings> | null;
  memory: ReturnType<typeof parseMemorySettings> | null;
  mostLikelyTo: ReturnType<typeof parseMostLikelyToSettings> | null;
  impostor: ReturnType<typeof parseImpostorSettings> | null;
  howWell: ReturnType<typeof parseHowWellSettings> | null;
  bluff: ReturnType<typeof parseBluffSettings> | null;
  higherLower: ReturnType<typeof parseHigherLowerSettings> | null;
  players: number;
  whoseEyes: ReturnType<typeof parseWhoseEyesSettings> | null;
  mindReader: ReturnType<typeof parseMindReaderSettings> | null;
  wordChain: ReturnType<typeof parseWordChainSettings> | null;
  categoryClash: ReturnType<typeof parseCategoryClashSettings> | null;
  wouldYouRather: ReturnType<typeof parseWouldYouRatherSettings> | null;
  drawAndGuess: ReturnType<typeof parseDrawAndGuessSettings> | null;
  predictMe: ReturnType<typeof parsePredictMeSettings> | null;
  patterns: ReturnType<typeof parsePatternsSettings> | null;
}): string | null {
  // The jigsaw's own line is written with dots, for the pages that list it; here it's a list.
  if (jigsaw) return levelSummary(jigsaw).replaceAll(" · ", ", ");
  // "Speed, Medium, 5 minutes"; Classic has no clock, and Elimination's is for each round.
  const puzzleTime = (mode: string, minutes: number) =>
    mode === "classic" ? "" : `, ${minutes} minutes${mode === "elimination" ? " a round" : ""}`;
  if (connections) {
    const { mode, level, minutes } = connections;
    return `${connectionsModeName(mode)}, ${LEVEL_NAMES[level]}${puzzleTime(mode, minutes)}`;
  }
  if (logic) {
    const { mode, size, minutes } = logic;
    const grid = gridName(size).replaceAll(" · ", ",");
    return `${logicModeName(mode)}, ${grid}${puzzleTime(mode, minutes)}`;
  }
  if (reaction) {
    const { rounds, tapSeconds } = reaction;
    return `${rounds} rounds, ${reactionLevelName(reaction)} level, ${tapSeconds}s to tap`;
  }
  if (memory) {
    const { rounds, revealSeconds } = memory;
    return `${rounds} rounds, ${revealSeconds}s to remember`;
  }
  if (mostLikelyTo) {
    const { pack, rounds, voteSeconds, anonymousVotes } = mostLikelyTo;
    return `${packName(pack)}, ${rounds} rounds, ${voteSeconds}s${anonymousVotes ? ", anonymous" : ""}`;
  }
  if (impostor) return impostorSummary(impostor);
  if (howWell) return howWellSummary(howWell);
  if (bluff) return bluffSummary(bluff);
  if (higherLower) return higherLowerSummary(higherLower, players);
  if (whoseEyes) return whoseEyesSummary(whoseEyes);
  if (mindReader) return mindReaderSummary(mindReader);
  if (wordChain) return wordChainSummary(wordChain);
  if (categoryClash) return categoryClashSummary(categoryClash);
  if (wouldYouRather) return wouldYouRatherSummary(wouldYouRather);
  if (drawAndGuess) return drawAndGuessSummary(drawAndGuess);
  if (predictMe) return predictMeSummary(predictMe);
  if (patterns) return patternsSummary(patterns);
  if (rounds) {
    const each =
      rounds.mode === "elimination"
        ? `${rounds.rounds} ${isRoundsGame(gameId) ? roundsNoun(gameId) : "rounds"} a round`
        : `${rounds.rounds} rounds`;
    const mode = ROUNDS_MODES.find((m) => m.id === rounds.mode)?.name;
    const category = rounds.theme
      ? `${gameId === "say-what" ? sayWhatTypeName(rounds.theme) : emojiCategoryName(rounds.theme)}, `
      : "";
    return `${category}${mode}, ${LEVEL_NAMES[rounds.level]}, ${each}, ${rounds.timeLimitSeconds}s each`;
  }
  if (settings) {
    const variant = QUIZ_VARIANTS.find((v) => v.id === settings.variant)?.name;
    const topic = settings.bankName ? `${settings.bankName} (Bank)` : topicName(settings.category);
    const level = settings.difficulty[0]!.toUpperCase() + settings.difficulty.slice(1);
    const count = `${settings.count} questions${settings.variant === "elimination" ? " a round" : ""}`;
    const time = settings.variant === "classic" ? "" : `, ${settings.timeLimitSeconds}s each`;
    return `${variant} quiz, ${topic}, ${level}, ${count}${time}`;
  }
  return null;
}

function Lobby({
  client,
  state,
  room,
  playerId,
  sittingOut,
  onLeave,
  onEndGame,
}: {
  client: RoomClient;
  state: RoomClientState;
  room: RoomSnapshot;
  playerId: string;
  /** Quit the game that's running (or just finished), and waiting for the next one. */
  sittingOut: boolean;
  onLeave: (to: string) => void;
  /** Host only: end the running game and bring everyone back to the room. */
  onEndGame: () => void;
}) {
  const ask = useConfirm();
  const isHost = room.hostId === playerId;
  // The game's settings can change in the lobby, or once a game is over, not while it runs.
  const canEdit = isHost && room.phase !== "playing";
  const gameId = room.game.id;
  const game = CATALOG.find((g) => g.id === gameId);
  const settings = gameId === "quiz" ? parseQuizSettings(room.game.settings) : null;
  const rounds = isRoundsGame(gameId) ? parseRoundsSettings(gameId, room.game.settings) : null;
  const jigsaw = gameId === "jigsaw" ? parseJigsawSettings(room.game.settings) : null;
  // Insane keeps a photo's own shape; the other levels use a square.
  const photo = useJigsawPhoto(
    room.code,
    isHost && gameId === "jigsaw",
    jigsaw?.level === "insane" ? "own" : "square",
  );
  const connections =
    gameId === "connections" ? parseConnectionsSettings(room.game.settings) : null;
  const logic = gameId === "logic" ? parseLogicSettings(room.game.settings) : null;
  const reaction = gameId === "reaction" ? parseReactionSettings(room.game.settings) : null;
  const memory = gameId === "memory" ? parseMemorySettings(room.game.settings) : null;
  const mostLikelyTo =
    gameId === "most-likely-to" ? parseMostLikelyToSettings(room.game.settings) : null;
  const impostor = gameId === "impostor" ? parseImpostorSettings(room.game.settings) : null;
  const howWell = gameId === "how-well" ? parseHowWellSettings(room.game.settings) : null;
  const bluff = gameId === "bluff-master" ? parseBluffSettings(room.game.settings) : null;
  const higherLower =
    gameId === "higher-lower" ? parseHigherLowerSettings(room.game.settings) : null;
  // The settings line names categories, so it follows the live list.
  useCategories();
  const whoseEyes = gameId === "whose-eyes" ? parseWhoseEyesSettings(room.game.settings) : null;
  const mindReader = gameId === "mind-reader" ? parseMindReaderSettings(room.game.settings) : null;
  const wordChain = gameId === "word-chain" ? parseWordChainSettings(room.game.settings) : null;
  const categoryClash =
    gameId === "category-clash" ? parseCategoryClashSettings(room.game.settings) : null;
  const wouldYouRather =
    gameId === "would-you-rather" ? parseWouldYouRatherSettings(room.game.settings) : null;
  const drawAndGuess =
    gameId === "draw-and-guess" ? parseDrawAndGuessSettings(room.game.settings) : null;
  const predictMe = gameId === "predict-me" ? parsePredictMeSettings(room.game.settings) : null;
  const patterns = gameId === "patterns" ? parsePatternsSettings(room.game.settings) : null;
  const connected = room.players.filter((p) => p.connected);
  const alone = connected.length <= 1;
  const elimination =
    settings?.variant === "elimination" ||
    rounds?.mode === "elimination" ||
    jigsaw?.mode === "elimination" ||
    connections?.mode === "elimination" ||
    logic?.mode === "elimination";
  // Higher or Lower's Elimination needs only a rival, not the knock-out rounds' three.
  const oneRival = higherLower?.mode === "elimination";
  // Elimination needs a crowd; How Well needs someone to guess; Most Likely To needs someone to
  // vote for besides you.
  const fewest =
    bluff?.mode === "own"
      ? BLUFF_OWN_MIN_PLAYERS
      : oneRival
        ? 2
        : elimination
          ? ELIMINATION_MIN_PLAYERS
          : howWell
            ? HOW_WELL_MIN_PLAYERS
            : mostLikelyTo
              ? mostLikelyToGame.minPlayers
              : wouldYouRather
                ? wouldYouRatherGame.minPlayers
                : drawAndGuess
                  ? drawAndGuessGame.minPlayers
                  : predictMe
                    ? predictMeGame.minPlayers
                    : 1;
  // Players who have to sign in before they can play again. A game can start without them.
  const mustSignIn = room.players.find((p) => p.id === playerId)?.mustSignIn ?? false;
  const signingIn = connected.filter((p) => p.mustSignIn && p.id !== playerId);
  const ready = connected.filter((p) => !p.mustSignIn).length;
  const needMore = Math.max(0, fewest - ready);
  const url = `${location.origin}${roomPath(room.code)}`;
  // Arriving from Ping on the friends page opens the invites, where that ping goes out.
  const [inviting, setInviting] = useState(() => new URLSearchParams(location.search).has("ping"));
  const [editingMe, setEditingMe] = useState(false);
  // Phones and tablets keep the room on one screen; these open in a sheet from the bottom.
  // Choosing a game happens in one too, on every screen: the games, then (for the quiz) its
  // topics, then the settings.
  const [sheet, setSheet] = useState<
    | "game"
    | "settings"
    | "scores"
    | "queue"
    | "games"
    | "topics"
    | "leave"
    | "hosting"
    | "host"
    | null
  >(null);
  // Adding up the rows of someone listed twice in tonight's standings.
  const [combining, setCombining] = useState(false);
  // Choosing a new host on the way out of the room, rather than staying in it.
  const [handingOver, setHandingOver] = useState(false);
  const chat = useRoomChatState()!;
  // Whether the settings were reached by choosing a game, which adds Back and Done to them.
  const [guided, setGuided] = useState(false);
  const wide = useMediaQuery(WIDE_LOBBY);
  const scale = useLobbyScale();
  const me = room.players.find((p) => p.id === playerId);

  // The quiz countdown's generating effect needs three.js; fetch it while everyone gathers.
  const isQuiz = room.game.id === "quiz";
  useEffect(() => {
    if (isQuiz && canGenerateArt()) void preloadGeneratingArt().catch(() => {});
  }, [isQuiz]);

  // A soft pop when someone new arrives in the lobby.
  const joined = useRef(connected.length);
  useEffect(() => {
    if (connected.length > joined.current) play("join");
    joined.current = connected.length;
  }, [connected.length]);

  const title = settings
    ? settings.bankName
      ? `${settings.bankName} Quiz`
      : `${topicName(settings.category)} Quiz`
    : (game?.name ?? "Quiz");
  const art =
    (jigsaw?.picture === "photo" && jigsaw.photo
      ? photoPicture(room.code, jigsaw.photo).src
      : jigsaw && JIGSAW_PICTURES.find((p) => p.id === jigsaw.picture)?.src) ||
    game?.cover ||
    (game?.art ?? "/art/games/quiz.webp");
  // A full picture (the jigsaw's own, or a game's cover) fills the frame; art sits in it.
  const fullPicture = !!jigsaw || !!game?.cover;
  const summary = settingsSummary({
    gameId,
    settings,
    rounds,
    jigsaw,
    connections,
    logic,
    reaction,
    memory,
    mostLikelyTo,
    impostor,
    howWell,
    bluff,
    higherLower,
    players: connected.length,
    whoseEyes,
    mindReader,
    wordChain,
    categoryClash,
    wouldYouRather,
    drawAndGuess,
    predictMe,
    patterns,
  });
  const kind = GAME_GROUPS.find((g) => g.id === game?.groups[0]);

  const canChangeTopic = isHost && !!(settings || jigsaw);
  const editTopic = () => {
    // The quiz's topics, then on to its settings, as when choosing a game.
    if (!jigsaw) {
      setGuided(true);
      return setSheet("topics");
    }
    if (!wide) setSheet("settings");
    requestAnimationFrame(() => focusSetting("picture"));
  };
  // On computers, a pencil on the card's cover; in the phone's sheet it's a button with its name
  // on, beside Change Game, so what's played is changed in the one place.
  const changeTopic = canChangeTopic && (
    <Tooltip content={jigsaw ? "Change picture" : "Change topic"}>
      <button
        className="icon-btn edit-btn"
        aria-label={jigsaw ? "Change picture" : "Change topic"}
        onClick={editTopic}
      >
        <Icon name="pencil" size={18} />
      </button>
    </Tooltip>
  );

  const changeGame = canEdit && (
    <button
      className="btn change-game"
      onClick={() => {
        setGuided(false);
        setSheet("games");
      }}
    >
      <Icon name="repeat" size={18} />
      Change Game
    </button>
  );

  const gameCard = (className: string) => (
    <div className={`panel lobby-game ${className}`}>
      <div className={fullPicture ? "game-cover picture" : "game-cover"} style={wash(game)}>
        <img src={art} alt="" />
        {className !== "in-sheet" && changeTopic}
      </div>
      <div className="game-info">
        <h2 className="summary-title">{title}</h2>
        {game?.description && <p className="game-desc">{game.description}</p>}
      </div>
      <ul className="game-tags" aria-label="About this game">
        <li>
          <Icon name="users" size={15} />
          {game?.players ?? "1-20 players"}
        </li>
        {kind && (
          <li>
            <Icon name={kind.icon ?? "games"} size={15} />
            {kind.name}
          </li>
        )}
        {jigsaw && (
          <li>
            <Icon name="puzzle" size={15} />
            {pictureName(jigsaw.picture)}
          </li>
        )}
      </ul>
      {summary && (
        <p className="game-setup">
          <Icon name="settings" size={16} />
          <span className="summary">{summary}</span>
        </p>
      )}
      {(className === "in-sheet" ? canChangeTopic : canEdit) && (
        <div className="game-actions">
          {className === "in-sheet" && canChangeTopic && (
            <button className="btn change-game" onClick={editTopic}>
              <Icon name="pencil" size={18} />
              {jigsaw ? "Change Picture" : "Change Topic"}
            </button>
          )}
          {className !== "in-sheet" && changeGame}
        </div>
      )}
    </div>
  );

  // Game, then room: the same rows in the same order in every game (games/settingRows.tsx).
  const settingsRows = (
    <div className="settings-list">
      <SettingGroup>Game</SettingGroup>
      {rounds && isRoundsGame(gameId) && (
        <RoundsSettingsRows
          game={gameId}
          settings={rounds}
          players={connected.length}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {settings && (
        <QuizSettingsRows
          settings={settings}
          players={connected.length}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {connections && (
        <ConnectionsSettingsRows
          settings={connections}
          players={connected.length}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {logic && (
        <LogicSettingsRows
          settings={logic}
          players={connected.length}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {reaction && (
        <ReactionSettingsRows
          settings={reaction}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {memory && (
        <MemorySettingsRows
          settings={memory}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {mostLikelyTo && (
        <MostLikelyToSettingsRows
          settings={mostLikelyTo}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {impostor && (
        <ImpostorSettingsRows
          settings={impostor}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {howWell && (
        <HowWellSettingsRows
          settings={howWell}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {bluff && (
        <BluffSettingsRows
          settings={bluff}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {higherLower && (
        <HigherLowerSettingsRows
          settings={higherLower}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {whoseEyes && (
        <WhoseEyesSettingsRows
          countries={room.settings.countries}
          settings={whoseEyes}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {mindReader && (
        <MindReaderSettingsRows
          settings={mindReader}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {categoryClash && (
        <CategoryClashSettingsRows
          settings={categoryClash}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {wouldYouRather && (
        <WouldYouRatherSettingsRows
          settings={wouldYouRather}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {drawAndGuess && (
        <DrawAndGuessSettingsRows
          settings={drawAndGuess}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {predictMe && (
        <PredictMeSettingsRows
          settings={predictMe}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {patterns && (
        <PatternsSettingsRows
          settings={patterns}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {wordChain && (
        <WordChainSettingsRows
          settings={wordChain}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
        />
      )}
      {jigsaw && (
        <JigsawSettingsRows
          settings={jigsaw}
          players={connected.length}
          editable={canEdit}
          onChange={(next) => client.configure(next)}
          onPickPhoto={photo.pick}
        />
      )}
      {((settings && !settings.bankId) || whoseEyes) && (
        <SettingRow
          icon="globe"
          id="room-countries"
          label="Countries"
          hint="About half comes from these countries. The rest is General, for everyone everywhere."
        >
          <CountryButton
            id="room-countries"
            className="country-setting"
            title="Pick Countries"
            label="Countries"
            countries={room.settings.countries ?? []}
            text={room.settings.countries ? undefined : "All"}
            disabled={!canEdit}
            onPick={(countries) => client.configureRoom({ countries })}
          />
        </SettingRow>
      )}
      <SettingGroup>Room</SettingGroup>
      <SettingRow icon="users" id="max-players" label="Max Players">
        <SettingSelect
          id="max-players"
          label="Max Players"
          value={String(room.settings.maxPlayers)}
          disabled={!isHost}
          options={CAPACITY_OPTIONS.filter((n) => n <= room.limit).map((n) => ({
            value: String(n),
            label: String(n),
            disabled: n < room.players.length,
          }))}
          onChange={(value) => client.configureRoom({ maxPlayers: Number(value) })}
        />
      </SettingRow>
      {isHost && room.limit <= MAX_PLAYERS && (
        <p className="setting-pro">
          More than {MAX_PLAYERS} people?{" "}
          <a href="/pricing" target="_blank" rel="noreferrer">
            See Pro
          </a>
        </p>
      )}
      <div className="setting-row toggle-row">
        <Icon name="clock" size={20} />
        <span className="setting-label">
          <span id="late-join-label">Allow Late Join</span>
        </span>
        <button
          className="switch"
          role="switch"
          aria-checked={room.settings.lateJoin}
          aria-labelledby="late-join-label"
          disabled={!isHost}
          onClick={() => client.configureRoom({ lateJoin: !room.settings.lateJoin })}
        />
      </div>
      <div className="setting-row toggle-row">
        <Icon name="users" size={20} />
        <span className="setting-label">
          <span id="settings-public-label">Make Public</span>
          <InfoTip label="About Make Public">
            When on, anyone on Whizard can find and join this room from Open Rooms.
          </InfoTip>
        </span>
        <button
          className="switch"
          role="switch"
          aria-checked={room.settings.isPublic}
          aria-labelledby="settings-public-label"
          disabled={!isHost}
          onClick={() => client.configureRoom({ isPublic: !room.settings.isPublic })}
        />
      </div>
    </div>
  );

  const slots = Math.min(room.settings.maxPlayers, Math.max(LOBBY_SLOTS, room.players.length));
  // You and the host are always among the faces drawn.
  const drawn =
    room.players.length > LOBBY_FACES
      ? room.players.filter((p, i) => i < LOBBY_FACES || p.id === playerId || p.id === room.hostId)
      : room.players;
  const most = mostPlayers({ id: room.game.id as GameId, settings: room.game.settings });
  const players = (
    <section className="lobby-players" aria-label="Players in the room">
      <div className="lobby-count">
        <span>
          {connected.length}/{room.settings.maxPlayers} players
        </span>
      </div>
      <ul className="player-list" aria-label="Players">
        {drawn.map((player) => {
          const mine = player.id === playerId;
          const face = <Avatar id={player.avatar} name={player.nickname} size={wide ? 84 : 60} />;
          return (
            <li
              key={player.id}
              className={`player${mine ? " me" : ""}${player.id === room.hostId ? " host" : ""}${player.connected ? "" : " offline"}`}
            >
              {mine ? (
                <button
                  className="player-me"
                  aria-label={`${player.nickname}: change your name or avatar`}
                  onClick={() => setEditingMe(true)}
                >
                  {face}
                  <span className="player-name">{player.nickname}</span>
                </button>
              ) : (
                <>
                  {face}
                  <span className="player-name">{player.nickname}</span>
                </>
              )}
              {player.id === room.hostId && (
                <span className="host-mark">
                  <Icon name="crown" size={15} />
                  <span className="sr-only">Host</span>
                </span>
              )}
              {mine && <span className="sr-only">You</span>}
              {!player.connected && (
                <AnimatedBadge status="warning" size="sm" className="offline-badge">
                  Offline
                </AnimatedBadge>
              )}
              {player.connected && player.mustSignIn && (
                <AnimatedBadge status="warning" size="sm" className="offline-badge">
                  Signing in
                </AnimatedBadge>
              )}
            </li>
          );
        })}
        {drawn.length < room.players.length && (
          <li className="player rest">
            <span className="rest-count">+{room.players.length - drawn.length}</span>
            <span className="player-name">more</span>
          </li>
        )}
        {Array.from({ length: slots - room.players.length }, (_, i) => (
          <li key={`waiting-${i}`} className="player waiting" aria-hidden="true">
            <span className="slot-ring">
              <Icon name="plus" size={wide ? 34 : 24} />
            </span>
            {i === 0 && <span className="player-name">Waiting…</span>}
          </li>
        ))}
      </ul>
    </section>
  );

  const dock = (
    <div className="lobby-dock">
      {isHost && !mustSignIn && signingIn.length > 0 && room.phase !== "playing" && (
        <p className="muted center need-more" role="status">
          {signingIn.length === 1
            ? `${signingIn[0]!.nickname} still has to sign in.`
            : `${signingIn.length} players still have to sign in.`}
          {needMore === 0 && " You can start without them."}
        </p>
      )}
      {isHost && ready > most && room.phase !== "playing" && (
        <p className="muted center need-more" role="status">
          {elimination ? "Elimination" : game?.name} takes {most} people. The first {most} play and
          the rest watch. {BIG_ROOM_GAMES}
        </p>
      )}
      {mustSignIn ? (
        <div className="sitting-out">
          <p className="muted center" role="status">
            {room.phase === "playing"
              ? "The next game has started. Sign in to play."
              : "You’ve played your free game. Sign in to play the next one."}
          </p>
          <button className="btn btn-gold btn-block" onClick={() => client.askSignIn(true)}>
            Sign in to play
          </button>
        </div>
      ) : sittingOut && room.phase === "playing" ? (
        <div className="sitting-out">
          <p className="muted center" role="status">
            You left this game. The others are still playing, and your score is kept.
          </p>
          <button className="btn btn-gold btn-block" onClick={() => client.rejoinGame()}>
            <Icon name="play" size={20} fill />
            Rejoin the Game
          </button>
        </div>
      ) : isHost && needMore > 0 ? (
        <p className="muted center need-more" role="status">
          {elimination ? "Elimination" : game?.name} needs at least {fewest} players.{" "}
          {signingIn.length >= needMore
            ? "It can start once they’re signed in."
            : `Invite ${needMore - signingIn.length} more to start.`}
        </p>
      ) : isHost ? (
        <SlideToPlay
          label={alone ? "Slide to Play Solo" : "Slide to Play"}
          name={alone ? "Slide to Play Solo" : "Slide to Play: start game for everyone"}
          doneLabel="Starting…"
          onDone={() => client.startGame()}
        />
      ) : (
        <p className="muted center waiting-note">Waiting for the host to start the game.</p>
      )}
    </div>
  );

  // Everyone in the room, as the 3D toy blocks see them.
  const toyPlayers = room.players.map((p) => ({ id: p.id, name: p.nickname }));
  const hero = (
    <section className="lobby-hero" aria-label="Room">
      {wide ? (
        <LobbyMascot
          src={LOBBY_MASCOT}
          width={LOBBY_MASCOT_SIZE.width}
          height={LOBBY_MASCOT_SIZE.height}
          roomCode={room.code}
          players={toyPlayers}
        />
      ) : (
        <img
          className="lobby-mascot"
          src={LOBBY_MASCOT}
          width={LOBBY_MASCOT_SIZE.width}
          height={LOBBY_MASCOT_SIZE.height}
          alt=""
        />
      )}
      <h2 className="lobby-title">
        <span>Your</span> <span className="gold">Game Room</span>
      </h2>
      <div className="code-box lobby-code">
        <span className="code-label">Room Code</span>
        <strong className="room-code" translate="no">
          {room.code}
        </strong>
        <CopyButton text={`Join my Whizard room with code ${room.code}: ${url}`} />
      </div>
    </section>
  );

  // Choosing a game doesn't end at the game: it goes on to its settings, by way of the topics
  // for the quiz, so the host sets it up there and then.
  const pickGame = (next: string) => {
    if (next !== gameId && canEdit) client.chooseGame(next);
    setGuided(true);
    setSheet(next === "quiz" ? "topics" : "settings");
  };

  const pickTopic = (category: QuizSettings["category"]) => {
    if (settings && canEdit && category !== settings.category) {
      client.configure({ ...settings, category });
    }
    setGuided(true);
    setSheet("settings");
  };

  // The sheets that are steps in choosing a game, which computers get too.
  const flowSheet =
    sheet === "games" ||
    sheet === "topics" ||
    sheet === "queue" ||
    sheet === "leave" ||
    sheet === "hosting" ||
    sheet === "host" ||
    (sheet === "settings" && guided);
  const hostSheet = sheet === "leave" || sheet === "hosting" || sheet === "host";
  const back =
    sheet === "topics"
      ? () => setSheet("games")
      : sheet === "settings" && guided
        ? () => setSheet(gameId === "quiz" ? "topics" : "games")
        : sheet === "host"
          ? () => setSheet(handingOver ? "leave" : "hosting")
          : null;

  // The host is asked whether to leave or end the room. For anyone else, a stray tap on Leave
  // shouldn't take them out while others are here.
  const leaveRoom = () => {
    if (isHost) return setSheet("leave");
    if (connected.length <= 1) return onLeave("/");
    ask({
      title: "Leave the room?",
      text: "You can come back with the room code.",
      yes: "Leave",
      run: () => onLeave("/"),
    });
  };

  // Handing the role over is for good, unlike leaving, so it asks first.
  const makeHost = (player: { id: string; nickname: string }) => {
    // The question would open underneath the sheet, so the sheet goes first.
    setSheet(null);
    ask({
      title: `Make ${player.nickname} the host?`,
      text: handingOver
        ? "You’ll leave the room, and they’ll stay the host even if you come back."
        : "They’ll choose the games and settings. Only they can make you the host again.",
      yes: handingOver ? "Make host and leave" : "Make host",
      tone: "gold",
      run: () => {
        client.transferHost(player.id);
        if (handingOver) onLeave("/");
      },
    });
  };

  // Ending the room takes everyone home at once, so it asks first: it can't be undone.
  const endRoom = () => {
    // The question would open underneath the sheet, so the sheet goes first.
    setSheet(null);
    if (room.players.length === 1) return client.endRoom();
    ask({
      title: "End the room for everyone?",
      text: "Everyone will be sent home and the room will close. This can’t be undone.",
      yes: "End Room",
      run: () => client.endRoom(),
    });
  };

  const endRoomOption = (
    <SheetOption
      icon="door"
      title="End Room"
      note="Closes the room for everyone"
      danger
      onClick={endRoom}
    />
  );

  const bar = (
    <header className="room-bar">
      <div className="room-exits">
        <Tooltip content="Leave the room" side="bottom">
          <button className="bar-btn leave-btn" aria-label="Leave" onClick={leaveRoom}>
            <Icon name="logout" size={20} />
          </button>
        </Tooltip>
        {isHost && (
          <Tooltip content="Host Options" side="bottom">
            <button className="bar-btn host-btn" onClick={() => setSheet("hosting")}>
              <Icon name="crown" size={20} />
              <span>Host Options</span>
            </button>
          </Tooltip>
        )}
        {isHost && room.phase === "playing" && (
          <Tooltip content="End the game and bring everyone back" side="bottom">
            <button className="bar-btn end-game-btn" aria-label="End Game" onClick={onEndGame}>
              <Icon name="flag" size={20} />
            </button>
          </Tooltip>
        )}
      </div>
      <Latency state={state} />
      <div className="room-actions">
        <Tooltip content="Invite Friends" side="bottom">
          <button className="bar-btn" onClick={() => setInviting(true)}>
            <Icon name="invite" size={20} />
            <span>Invite Friends</span>
          </button>
        </Tooltip>
        <SettingsButton />
      </div>
    </header>
  );

  return (
    // Everything in the lobby, its sheets and dialogs too, scales together.
    <div className="lobby-scale" style={{ zoom: scale, "--z": scale } as CSSProperties}>
      <RoomGlow game={gameId} />
      {photo.element}
      {wide ? (
        <div className="lobby wide">
          {bar}
          <aside className="lobby-left">
            {gameCard("game-summary")}
            <button
              type="button"
              className="lobby-chat-btn"
              aria-expanded={chat.open}
              aria-label={chat.unread > 0 ? `Room Chat, ${chat.unread} new` : "Room Chat"}
              onClick={chat.show}
            >
              <Icon name="chat" size={24} />
              Room Chat
              {chat.unread > 0 && <span className="chat-count">{chat.unread}</span>}
            </button>
          </aside>
          {hero}
          <div className="lobby-right">
            <aside className="lobby-settings" id="room-settings">
              <h2 className="section-title">
                <Icon name="settings" size={22} />
                Game Settings
              </h2>
              {/* One set of these controls at a time: while the sheet has them, the sign waits. */}
              {sheet === "settings" ? (
                <p className="dim small">They’re open in the panel below.</p>
              ) : (
                settingsRows
              )}
            </aside>
            <div className="lobby-night">
              <GameNightPanel room={room} isHost={isHost} onQueue={() => setSheet("queue")} />
            </div>
          </div>
          {players}
          {dock}
        </div>
      ) : (
        <div className="lobby compact">
          {bar}
          {hero}
          {players}
          <LobbyFloor roomCode={room.code} players={toyPlayers} />
          <section className="lobby-tray game-summary" aria-label="The game">
            <button
              className={fullPicture ? "tray-box picture" : "tray-box"}
              style={wash(game)}
              aria-label="About the Game"
              onClick={() => setSheet("game")}
            >
              <img src={art} alt="" />
            </button>
            <div className="tray-bubbles">
              {room.nightScores.length > 0 && (
                <button
                  className="tray-bubble"
                  aria-label="Scores"
                  onClick={() => setSheet("scores")}
                >
                  <Icon name="trophy" size={28} />
                </button>
              )}
              <button
                className="tray-bubble chat"
                aria-label={chat.unread > 0 ? `Chat, ${chat.unread} new` : "Chat"}
                onClick={chat.show}
              >
                <Icon name="chat" size={30} />
                {chat.unread > 0 && <span className="chat-count">{chat.unread}</span>}
              </button>
            </div>
            <div className="tray-name">
              <h2
                className={`tray-title${title.length > 13 ? " long" : title.length > 8 ? " mid" : ""}`}
              >
                {title}
              </h2>
              {/* Every setting in words; the tiles show only the main ones. */}
              <span id="tray-setup" className="summary sr-only">
                {jigsaw ? `${pictureName(jigsaw.picture)}, ${summary}` : summary}
              </span>
              {changeGame}
            </div>
            <button
              className="tray-settings"
              aria-label="Game Settings"
              aria-describedby="tray-setup"
              onClick={() => {
                setGuided(false);
                setSheet("settings");
              }}
            >
              <span className="tray-tiles">
                {mainSettings(summary, title).map((part) => (
                  <span key={part} className="tray-tile">
                    {part}
                  </span>
                ))}
              </span>
              <span className="tray-tile more">
                <Icon name="settings" size={24} />
              </span>
            </button>
            {(isHost || room.playlist.length > 0) && (
              <button className="tray-queue" onClick={() => setSheet("queue")}>
                {room.playlist.length > 0 ? (
                  <>
                    <span className="tray-queue-games">
                      {room.playlist.slice(0, 4).map((id, at) => (
                        <QueueThumb key={`${id}-${at}`} id={id} />
                      ))}
                    </span>
                    <span className="tray-queue-text">
                      Up next: {gameName(room.playlist[0]!)}
                      {room.playlist.length > 1 && ` and ${room.playlist.length - 1} more`}
                    </span>
                  </>
                ) : (
                  <>
                    <Icon name="plus" size={22} stroke={2.6} />
                    <span className="tray-queue-text">Queue the next games</span>
                  </>
                )}
              </button>
            )}
            {dock}
          </section>
        </div>
      )}

      {sheet && (!wide || flowSheet) && (!hostSheet || isHost) && (
        <BottomSheet
          labelledBy="lobby-sheet-title"
          className="lobby-sheet"
          onClose={() => setSheet(null)}
          header={(close) => (
            <div className="game-sheet-head">
              {back && (
                <button className="game-sheet-close" aria-label="Back" onClick={back}>
                  <Icon name="arrowLeft" size={20} stroke={2.4} />
                </button>
              )}
              <h2 id="lobby-sheet-title" className="game-sheet-title">
                {SHEET_TITLES[sheet]}
              </h2>
              <button className="game-sheet-close" aria-label="Close" onClick={close}>
                <Icon name="close" size={20} stroke={2.4} />
              </button>
            </div>
          )}
        >
          {(close) => (
            // Keyed, so each step of choosing a game comes in afresh.
            <div key={sheet} className={`lobby-sheet-body step-${sheet}`} data-float-choices>
              {sheet === "game" ? (
                gameCard("in-sheet")
              ) : sheet === "scores" ? (
                <GameNightPanel room={room} isHost={isHost} />
              ) : sheet === "queue" ? (
                <GameQueue
                  room={room}
                  client={client}
                  isHost={isHost}
                  onPlayNext={
                    room.phase === "playing"
                      ? null
                      : () => {
                          client.nextPlaylistGame(room.playlist[0]!);
                          close();
                        }
                  }
                />
              ) : sheet === "leave" ? (
                <div className="host-choices">
                  <SheetOption
                    icon="logout"
                    title="Leave"
                    note={
                      room.players.length === 1
                        ? "You’re the only one here, so the room will close"
                        : alone
                          ? "You can come back with the room code"
                          : standInNote(room).slice(0, -1)
                    }
                    onClick={() => onLeave("/")}
                  />
                  {!alone && (
                    <SheetOption
                      icon="crown"
                      title="Pick new host"
                      note="Hand the room over, then leave"
                      onClick={() => {
                        setHandingOver(true);
                        setSheet("host");
                      }}
                    />
                  )}
                  {endRoomOption}
                </div>
              ) : sheet === "hosting" ? (
                <div className="host-choices">
                  <SheetOption
                    icon="crown"
                    title="Change Host"
                    note={alone ? "Once a friend has joined" : "Choose who runs the room"}
                    disabled={alone}
                    onClick={() => {
                      setHandingOver(false);
                      setSheet("host");
                    }}
                  />
                  <SheetOption
                    icon="users"
                    title="Someone listed twice?"
                    note={
                      room.nightScores.length > 1
                        ? "Combine their scores into one"
                        : "Once two players have scores tonight"
                    }
                    disabled={room.nightScores.length < 2}
                    onClick={() => {
                      setSheet(null);
                      setCombining(true);
                    }}
                  />
                  {endRoomOption}
                </div>
              ) : sheet === "host" ? (
                <ul className="host-choices" aria-label="Choose the new host">
                  {connected
                    .filter((p) => p.id !== playerId)
                    .map((p) => (
                      <li key={p.id}>
                        <button className="host-choice" onClick={() => makeHost(p)}>
                          <Avatar id={p.avatar} name={p.nickname} size={44} />
                          <span className="player-name">{p.nickname}</span>
                          <Icon name="chevronRight" size={20} />
                        </button>
                      </li>
                    ))}
                </ul>
              ) : sheet === "games" ? (
                <GameCarousel value={gameId} onPick={pickGame} />
              ) : sheet === "topics" ? (
                // The quiz's settings arrive a moment after the room switches to it.
                settings ? (
                  <TopicOptions
                    countries={room.settings.countries}
                    value={settings.category}
                    labelledBy="lobby-sheet-title"
                    onPick={pickTopic}
                  />
                ) : (
                  <Loading />
                )
              ) : (
                <>
                  {settingsRows}
                  {guided && (
                    <button className="btn btn-gold btn-block sheet-done" onClick={close}>
                      Done
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </BottomSheet>
      )}

      {combining && isHost && (
        <CombineSheet room={room} client={client} onClose={() => setCombining(false)} />
      )}
      {editingMe && me && (
        <ProfileDialog
          nickname={me.nickname}
          avatar={me.avatar ?? AVATAR_IDS[0]}
          onSave={(nickname, avatar) => client.updateProfile(nickname, avatar)}
          onClose={() => setEditingMe(false)}
        />
      )}
      {inviting && (
        <InviteDialog
          code={room.code}
          url={url}
          screens={room.screens}
          onClose={() => setInviting(false)}
        />
      )}
    </div>
  );
}

/**
 * The first few of a game's settings, for the big tiles on a phone: as many as fit on one line,
 * without what its name already says. The rest are in the settings themselves.
 */
function mainSettings(summary: string | null, title: string): string[] {
  const parts = (summary ?? "").split(", ").filter((part) => part && !title.includes(part));
  const shown: string[] = [];
  for (const part of parts) {
    const length = shown.join("").length + part.length;
    if (shown.length === 3 || (shown.length > 0 && length > 30)) break;
    if (!shown.includes(part)) shown.push(part);
  }
  return shown;
}

/** One of the things to do in a sheet of them: its name, and what it does in a line. */
function SheetOption({
  icon,
  title,
  note,
  danger = false,
  disabled = false,
  onClick,
}: {
  icon: IconName;
  title: string;
  note: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`host-choice sheet-option${danger ? " danger" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={22} />
      <span className="sheet-option-text">
        <strong>{title}</strong>
        <span className="muted">{note}</span>
      </span>
      <Icon name="chevronRight" size={20} />
    </button>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Tooltip content={copied ? "Copied" : "Copy the code and link"}>
      <button
        className="icon-btn copy-btn"
        aria-label={copied ? "Copied" : "Copy the code and link"}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            reportInvite();
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            // Clipboard blocked; the code is on screen.
          }
        }}
      >
        <ActionSwapCascadeIcon value={copied ? "copied" : "copy"}>
          <Icon name={copied ? "check" : "copy"} size={26} />
        </ActionSwapCascadeIcon>
      </button>
    </Tooltip>
  );
}

/** The phone's share sheet where there is one, otherwise the link copied to paste anywhere. */
function ShareLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  const handleInvite = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Join my Whizard room", url });
        reportInvite();
      } else {
        await navigator.clipboard.writeText(url);
        reportInvite();
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // The share sheet was dismissed or the clipboard is blocked; the code is on screen anyway.
    }
  };

  return (
    <button className="btn btn-gold btn-block" onClick={handleInvite} aria-live="polite">
      <Icon name="link" size={20} />
      <ActionSwapCascadeText value={copied ? "copied" : "share"}>
        {copied ? "Link Copied" : "Share Link"}
      </ActionSwapCascadeText>
    </button>
  );
}

/** Everything for bringing people in: the link, a QR code to scan, and pinging friends. */
function InviteDialog({
  code,
  url,
  screens,
  onClose,
}: {
  code: string;
  url: string;
  /** Televisions showing the room now. */
  screens: number;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Arriving from Ping on the friends page goes straight to the friends, where that ping goes out.
  const [pinging, setPinging] = useState(() => new URLSearchParams(location.search).has("ping"));
  // Before the friends' dialog opens itself (in an effect), so that one lands on top of this.
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <>
      <dialog
        ref={dialog}
        className="app-dialog invite-dialog"
        aria-labelledby="invite-title"
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
        onClick={(event) => {
          // A tap on the dimmed backdrop closes it.
          if (event.target === dialog.current) onClose();
        }}
      >
        <div className="invite-head">
          <h2 id="invite-title" className="invite-title">
            Invite · <span translate="no">{code}</span>
          </h2>
          <button
            type="button"
            className="icon-btn invite-close"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="invite-qr">
          <QrCode value={url} label="QR code that opens this room" />
        </div>
        <div className="invite-actions">
          <ShareLinkButton url={url} />
          <a
            className="btn invite-btn"
            href={`https://wa.me/?text=${encodeURIComponent(`Join my Whizard game room (${code})! ${url}`)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="share" size={16} />
            WhatsApp
          </a>
          <button className="btn invite-btn" onClick={() => setPinging(true)}>
            <Icon name="bell" size={16} />
            Ping Friend
          </button>
        </div>
        <div className="invite-tv">
          <Icon name="device" size={20} />
          <p>
            <b>{screens > 0 ? "On a TV now" : "Show it on a TV"}</b>
            <span>
              Open <span translate="no">{location.host + tvPath()}</span> there and type the code.
            </span>
          </p>
          <a className="btn" href={tvPath(code)} target="_blank" rel="noopener">
            Open here
          </a>
        </div>
      </dialog>
      {pinging && <PingFriendsDialog code={code} onClose={() => setPinging(false)} />}
    </>
  );
}

/** A game's own colours, for its card's cover in the lobby and in the game chooser. */
function wash(game: CatalogGame | undefined): CSSProperties {
  return {
    "--wash-a": game?.colors[0] ?? "#ff8c1a",
    "--wash-b": game?.colors[1] ?? "#4a1530",
  } as CSSProperties;
}

/** What each of the lobby's sheets is called. */
/** What happens to the role when the host walks out: the longest here stands in for them. */
function standInNote(room: RoomSnapshot): string {
  const next = room.players.find((p) => p.connected && p.id !== room.hostId);
  return `${next?.nickname ?? "Someone else"} will host until you come back.`;
}

const SHEET_TITLES = {
  host: "Choose the New Host",
  hosting: "Host Options",
  leave: "Leave or End Room?",
  scores: "Tonight",
  queue: "Up Next",
  game: "About the Game",
  settings: "Game Settings",
  games: "Choose a Game",
  topics: "Choose a Topic",
} as const;

/**
 * The games side by side, to swipe through (or step through with the arrows), starting on the
 * room's game. It's the first step of Change Game.
 */
function GameCarousel({ value, onPick }: { value: string; onPick: (game: string) => void }) {
  const games = CATALOG.filter(isPlayable);
  const track = useRef<HTMLDivElement>(null);
  // Where the row is scrolled to: which dot is lit, and whether there's more either way.
  const [at, setAt] = useState({ dot: 0, start: true, end: true });
  const still = usePrefersStill();

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const dot = max > 0 ? Math.round((el.scrollLeft / max) * (games.length - 1)) : 0;
    setAt({ dot, start: el.scrollLeft <= 1, end: el.scrollLeft >= max - 1 });
  };

  // Open on the game the room is playing now.
  useEffect(() => {
    const index = games.findIndex((g) => g.id === value);
    const card = track.current?.children[Math.max(0, index)] as HTMLElement | undefined;
    card?.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
    onScroll();
    // Only on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The row's size changes as the sheet opens and the window resizes: check again whether there
  // is more either way, so the arrows show whenever there is.
  useEffect(() => {
    const el = track.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => onScroll());
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onScroll only reads the row
  }, []);

  // A mouse wheel only scrolls up and down: over the row, it moves the row along instead.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const left = Math.min(max, Math.max(0, el.scrollLeft + event.deltaY));
      if (left === el.scrollLeft) return;
      event.preventDefault();
      el.scrollLeft = left;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // The arrows move one card along, for a mouse or a keyboard.
  const step = (by: number) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (!el || !card) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    el.scrollBy({ left: by * (card.offsetWidth + gap), behavior: still ? "instant" : "smooth" });
  };

  return (
    <div className="picker-body">
      <div className="picker-row">
        <div
          ref={track}
          className="picker-track"
          role="radiogroup"
          aria-labelledby="lobby-sheet-title"
          onScroll={onScroll}
        >
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              role="radio"
              aria-checked={g.id === value}
              aria-label={g.name}
              aria-describedby={`picker-desc-${g.id}`}
              className="picker-card"
              style={wash(g)}
              onClick={() => onPick(g.id)}
            >
              <span className={g.cover ? "picker-art cover" : "picker-art"}>
                {g.cover ? (
                  <img src={coverSmall(g.cover)} alt="" loading="lazy" />
                ) : (
                  <img src={g.art} alt="" />
                )}
              </span>
              <span className="picker-name">{g.name}</span>
              <span className="picker-desc" id={`picker-desc-${g.id}`}>
                {g.description}
              </span>
              <span className="picker-meta">
                <Icon name="users" size={15} />
                {g.players}
              </span>
              {g.id === value && (
                <span className="picker-current">
                  <Icon name="check" size={14} />
                  Playing Now
                </span>
              )}
            </button>
          ))}
        </div>
        {/* The arrows sit on the row's ends, on the cards, so they're in sight whenever the games
          are, however tall the sheet comes out; each shows only while there's more that way. */}
        {!at.start && (
          <button
            className="icon-btn picker-arrow prev"
            aria-label="Previous games"
            onClick={() => step(-1)}
          >
            <Icon name="chevronLeft" size={24} />
          </button>
        )}
        {!at.end && (
          <button
            className="icon-btn picker-arrow next"
            aria-label="More games"
            onClick={() => step(1)}
          >
            <Icon name="chevronRight" size={24} />
          </button>
        )}
      </div>
      {/* Where in the row you are. Nothing to show when every game is already in view. */}
      <div className="picker-nav" hidden={at.start && at.end} aria-hidden="true">
        <span className="picker-dots">
          {games.map((g, i) => (
            <span key={g.id} className={i === at.dot ? "on" : undefined} />
          ))}
        </span>
      </div>
    </div>
  );
}
