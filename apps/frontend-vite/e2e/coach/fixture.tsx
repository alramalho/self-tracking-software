// Renders the real web components for the Coach tab change with illustrative data, for screenshots.
// Open /e2e/coach/?view=coach|plan|home|profile|settings|notifications|reactions (&inbox=empty) and add &theme=dark for dark mode.
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import BottomNav from "../../src/components/BottomNav";
import { PlanRendererv2 } from "../../src/components/PlanRendererv2";
import { HomeTodo } from "../../src/components/home-todo/HomeTodo";
import { CheckinsCard } from "../../src/components/profile/CheckinsCard";
import ProfileSettingsPopover, { type ActiveView } from "../../src/components/profile/ProfileSettingsPopover";
import { Route as CoachRoute } from "../../src/routes/coach";
import Notifications from "../../src/components/Notifications";
import ReactionPicker from "../../src/components/ReactionPicker";
import { useState } from "react";
import { plans } from "./data";
import "../../src/index.css";

const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "coach";
document.documentElement.classList.toggle("dark", params.get("theme") === "dark");

const desktop = params.get("width") === "desktop";
const CoachPage = CoachRoute.options.component!;
const Page = () => (
  <main className={`mx-auto min-h-screen ${desktop ? "max-w-xl" : "max-w-[430px]"} bg-background pb-28 text-foreground`}>
    <Outlet />
    {!desktop && <BottomNav />}
  </main>
);
const Plan = () => (
  <div className="flex flex-col gap-4 p-4">
    <h1 className="text-3xl font-bold">Plans</h1>
    <PlanRendererv2 selectedPlan={plans.find((p) => p.id === (params.get("plan") ?? "half")) as never} />
  </div>
);
const Home = () => (
  <div className="flex flex-col gap-4 p-4">
    <h1 className="text-2xl font-bold">Alex</h1>
    <HomeTodo />
  </div>
);
const Profile = () => (
  <div className="flex flex-col gap-2 p-4">
    <h1 className="text-2xl font-bold">Alex</h1>
    <p className="text-sm text-muted-foreground">@alex</p>
    <CheckinsCard />
  </div>
);

const NotificationsView = () => (
  <div className="flex flex-col gap-4 p-4">
    <h1 className="text-2xl font-bold">Notifications</h1>
    <Notifications />
  </div>
);

const ReactionsView = () => {
  const [show, setShow] = useState(true);
  const [mine, setMine] = useState<string[]>(["🔥"]);
  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">Home</h1>
      <div className="relative h-[420px] overflow-hidden rounded-2xl bg-gradient-to-br from-slate-700 via-slate-900 to-black">
        <div className="absolute left-3 top-3 flex gap-2" data-testid="badges">
          {mine.map((emoji) => (
            <span key={emoji} className="rounded-full bg-white/80 px-3 py-1 text-lg">{emoji} 1</span>
          ))}
        </div>
        <div className="absolute bottom-3 right-3 flex flex-col items-end gap-2">
          <ReactionPicker
            show={show}
            onToggle={() => setShow(!show)}
            selectedEmojis={mine}
            variant="overlay"
            onSelect={(emoji) => {
              (window as unknown as { __picked: string[] }).__picked = [
                ...((window as unknown as { __picked?: string[] }).__picked ?? []),
                emoji,
              ];
              setMine((list) => (list.includes(emoji) ? list.filter((e) => e !== emoji) : [...list, emoji]));
              setShow(false);
            }}
          />
        </div>
      </div>
    </div>
  );
};

const Settings = () => (
  <ProfileSettingsPopover
    open
    onClose={() => {}}
    initialActiveView={(params.get("settings") as ActiveView | null) ?? "main"}
  />
);

const root = createRootRoute({ component: view === "settings" ? Settings : Page });
const route = (path: string, component: () => JSX.Element | null = () => null) =>
  createRoute({ getParentRoute: () => root, path, component });
const router = createRouter({
  routeTree: root.addChildren([
    route("/coach", CoachPage as () => JSX.Element),
    route("/plans", Plan),
    route("/", Home),
    route("/profile/$username", Profile),
    route("/notifications", NotificationsView),
    route("/reactions", ReactionsView),
    route("/message-ai"),
    route("/add"),
    route("/insights/dashboard"),
    route("/edit-plan/$planId"),
  ]),
  history: createMemoryHistory({
    initialEntries: [view === "reactions" ? "/reactions" : view === "notifications" ? "/notifications" : view === "plan" ? "/plans" : view === "home" ? "/" : view === "profile" ? "/profile/alex" : "/coach"],
  }),
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
