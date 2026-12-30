import { normalizeRoomCode } from "@whizard/game-core";
import { lazy, Suspense, useEffect } from "react";
import { hadSignedInHint, useAccount } from "./account";
import { Notice } from "./Notice";
import { HomePage } from "./pages/HomePage";
import { WelcomePage } from "./pages/WelcomePage";
import { pageOf, reportPage } from "./presence";
import { useLocationSearch, usePathname, useRoute } from "./router";
import { useRouteSeo } from "./seo";
import { Announcement } from "./ui/Announcement";
import { GoogleResult } from "./ui/GoogleResult";
import { Backdrop } from "./ui/Chrome";
import { RingFieldBackdrop } from "./ui/RingFieldBackdrop";
import { PingInbox } from "./ui/PingInbox";
import { ReturnToRoom } from "./ui/ReturnToRoom";

// Only the home screens ship with the first load. Every other page is fetched when it is opened,
// so the first screen isn't waiting on the room, the games, the admin area and the rest.
const AdminApp = lazy(() => import("./admin/AdminApp").then((m) => ({ default: m.AdminApp })));
const AccountScreen = lazy(() =>
  import("./AccountScreen").then((m) => ({ default: m.AccountScreen })),
);
const SettingsScreen = lazy(() =>
  import("./SettingsScreen").then((m) => ({ default: m.SettingsScreen })),
);
const PlayerScreen = lazy(() =>
  import("./PlayerScreen").then((m) => ({ default: m.PlayerScreen })),
);
const AvatarCreator = lazy(() =>
  import("./avatar/AvatarCreator").then((m) => ({ default: m.AvatarCreator })),
);
const JigsawPage = lazy(() =>
  import("./pages/JigsawPage").then((m) => ({ default: m.JigsawPage })),
);
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));
const PricingPage = lazy(() =>
  import("./pages/PricingPage").then((m) => ({ default: m.PricingPage })),
);
const StatsPage = lazy(() => import("./pages/StatsPage").then((m) => ({ default: m.StatsPage })));
const LeaderboardPage = lazy(() =>
  import("./pages/LeaderboardPage").then((m) => ({ default: m.LeaderboardPage })),
);
const TopicsPage = lazy(() =>
  import("./pages/TopicsPage").then((m) => ({ default: m.TopicsPage })),
);
const GameLandingPage = lazy(() =>
  import("./pages/GameLandingPage").then((m) => ({ default: m.GameLandingPage })),
);
const CategoryHubPage = lazy(() =>
  import("./pages/CategoryHubPage").then((m) => ({ default: m.CategoryHubPage })),
);
const QuizTopicPage = lazy(() =>
  import("./pages/QuizTopicPage").then((m) => ({ default: m.QuizTopicPage })),
);
const PlayWithFriendsPage = lazy(() =>
  import("./pages/PlayWithFriendsPage").then((m) => ({ default: m.PlayWithFriendsPage })),
);
const StudyExamsPage = lazy(() =>
  import("./pages/StudyExamsPage").then((m) => ({ default: m.StudyExamsPage })),
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);
const PrivacyScreen = lazy(() =>
  import("./PrivacyScreen").then((m) => ({ default: m.PrivacyScreen })),
);
const TvScreen = lazy(() => import("./TvScreen").then((m) => ({ default: m.TvScreen })));
const RoomScreen = lazy(() => import("./RoomScreen").then((m) => ({ default: m.RoomScreen })));
const AddFriendScreen = lazy(() =>
  import("./FriendsScreen").then((m) => ({ default: m.AddFriendScreen })),
);
const FriendsScreen = lazy(() =>
  import("./FriendsScreen").then((m) => ({ default: m.FriendsScreen })),
);
const GroupScreen = lazy(() => import("./FriendsScreen").then((m) => ({ default: m.GroupScreen })));
const BanksScreen = lazy(() => import("./BanksScreen").then((m) => ({ default: m.BanksScreen })));
const BankScreen = lazy(() => import("./BanksScreen").then((m) => ({ default: m.BankScreen })));
const BankExamScreen = lazy(() =>
  import("./BanksScreen").then((m) => ({ default: m.BankExamScreen })),
);
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const DailyPage = lazy(() => import("./pages/DailyPage").then((m) => ({ default: m.DailyPage })));
const PublicRoomsPage = lazy(() =>
  import("./pages/PublicRoomsPage").then((m) => ({ default: m.PublicRoomsPage })),
);

const TestsScreen = lazy(() => import("./TestsScreen").then((m) => ({ default: m.TestsScreen })));
const NewTestScreen = lazy(() =>
  import("./TestsScreen").then((m) => ({ default: m.NewTestScreen })),
);
const TestScreen = lazy(() => import("./TestsScreen").then((m) => ({ default: m.TestScreen })));
const TakeTestScreen = lazy(() =>
  import("./TakeTestScreen").then((m) => ({ default: m.TakeTestScreen })),
);
const StaffInviteScreen = lazy(() =>
  import("./StaffInviteScreen").then((m) => ({ default: m.StaffInviteScreen })),
);
const OrganisationsPage = lazy(() =>
  import("./pages/OrganisationsPage").then((m) => ({ default: m.OrganisationsPage })),
);

/** Guests render WelcomePage immediately for instant LCP; returning signed-in browsers wait briefly. */
function HomeRoute() {
  const account = useAccount();
  if (account.status === "loading") return hadSignedInHint() ? null : <WelcomePage />;
  return account.user ? <HomePage /> : <WelcomePage />;
}

export function App() {
  const route = useRoute();
  const pathname = usePathname();
  const search = useLocationSearch();
  const page = pageOf(route);
  useRouteSeo(pathname, search);
  // A room, or a television showing one: nothing else belongs on screen.
  const inRoom = route.name === "room" || route.name === "tv";
  // Someone taking a test isn't called away from it.
  const quiet = inRoom || route.name === "admin" || route.name === "takeTest";
  useEffect(() => reportPage(page), [page]);
  // Warm the room screen eagerly on home/games so tapping any game opens without waiting on JS.
  useEffect(() => {
    if (page !== "home" && page !== "games" && page !== "rooms") return;
    const timer = setTimeout(() => void import("./RoomScreen"), 120);
    return () => clearTimeout(timer);
  }, [page]);
  return (
    <>
      <Backdrop />
      {/* Nothing moves behind the admin pages' tables. */}
      {route.name !== "admin" && <RingFieldBackdrop />}
      {!inRoom && route.name !== "takeTest" && <Announcement />}
      <GoogleResult />
      <main>
        <Suspense fallback={null}>
          {route.name === "room" ? (
            <RoomRoute code={route.code} />
          ) : route.name === "tv" ? (
            <TvScreen code={route.code} />
          ) : route.name === "games" ? (
            <HomePage />
          ) : route.name === "topics" ? (
            <TopicsPage />
          ) : route.name === "jigsaw" ? (
            <JigsawPage />
          ) : route.name === "game" ? (
            <GameLandingPage slug={route.slug} />
          ) : route.name === "category" ? (
            <CategoryHubPage slug={route.slug} />
          ) : route.name === "quizTopic" ? (
            <QuizTopicPage topicId={route.topic} />
          ) : route.name === "guide" ? (
            route.slug === "play-with-friends" ? (
              <PlayWithFriendsPage />
            ) : (
              <StudyExamsPage />
            )
          ) : route.name === "notFound" ? (
            <NotFoundPage />
          ) : route.name === "account" ? (
            <AccountScreen />
          ) : route.name === "settings" ? (
            <SettingsScreen />
          ) : route.name === "player" ? (
            <PlayerScreen key={route.username} username={route.username} />
          ) : route.name === "avatar" ? (
            <AvatarCreator />
          ) : route.name === "friends" ? (
            <FriendsScreen />
          ) : route.name === "banks" ? (
            <BanksScreen />
          ) : route.name === "bank" ? (
            <BankScreen key={route.id} id={route.id} />
          ) : route.name === "bankExam" ? (
            <BankExamScreen key={route.id} id={route.id} />
          ) : route.name === "add" ? (
            <AddFriendScreen key={route.username} username={route.username} />
          ) : route.name === "group" ? (
            <GroupScreen key={route.id} id={route.id} />
          ) : route.name === "privacy" ? (
            <PrivacyScreen />
          ) : route.name === "stats" ? (
            <StatsPage />
          ) : route.name === "leaderboard" ? (
            <LeaderboardPage />
          ) : route.name === "daily" ? (
            <DailyPage />
          ) : route.name === "rooms" ? (
            <PublicRoomsPage />
          ) : route.name === "tests" ? (
            <TestsScreen />
          ) : route.name === "newTest" ? (
            <NewTestScreen />
          ) : route.name === "test" ? (
            <TestScreen key={route.id} id={route.id} />
          ) : route.name === "takeTest" ? (
            <TakeTestScreen key={route.id} id={route.id} />
          ) : route.name === "organisations" ? (
            <OrganisationsPage />
          ) : route.name === "staffInvite" ? (
            <StaffInviteScreen />
          ) : route.name === "admin" ? (
            <AdminApp section={route.section} item={route.item} />
          ) : route.name === "pricing" ? (
            <PricingPage />
          ) : route.name === "about" ? (
            <AboutPage />
          ) : route.name === "dashboard" ? (
            <DashboardPage />
          ) : (
            <HomeRoute />
          )}
        </Suspense>
      </main>
      {!quiet && <ReturnToRoom page={page} />}
      {/* Not in a room, where there's a game to get on with. */}
      {!quiet && <PingInbox />}
    </>
  );
}

function RoomRoute({ code }: { code: string }) {
  const normalized = normalizeRoomCode(code);
  if (!normalized) return <Notice message="That isn’t a valid room link." />;
  return <RoomScreen key={normalized} code={normalized} />;
}
