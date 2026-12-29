import { useEffect, useLayoutEffect, useState } from "react";
import type { Activity, PageKey } from "../types";

type Tab = "overview" | "training" | "activities";
export type TrainingView = "week" | "analysis";
export type ActivityView = "calendar" | "list";
export const primaryViews = ["overview", "week", "analysis", "calendar", "list"] as const;
type PrimaryView = (typeof primaryViews)[number];
type Route = {
  tab: Tab;
  page: PageKey;
  view?: PrimaryView;
  detail?: string;
  sequence?: string[];
  overlay?: "settings" | "share";
  pushed?: boolean;
  y?: number;
};

function routeFor(page: PageKey, origin: Tab = "overview"): Route {
  switch (page) {
    case "overview":
    case "training":
    case "activities":
      return { tab: page, page };
    case "map-diary":
      return { tab: "activities", page };
    case "data":
    case "checkups":
      return { tab: origin, page };
    default:
      return { tab: "overview", page };
  }
}

function readRoute(): Route {
  const hash = location.hash.slice(1);
  const id = new URLSearchParams(location.search).get("activity");
  if (id) return { ...routeFor("activities"), detail: id };
  if (history.state?.health && history.state.hash === hash) return history.state.health;
  if (hash.startsWith("activity/")) return { ...routeFor("activities"), detail: hash.slice(9) };
  switch (hash) {
    case "training":
    case "activities":
    case "body":
    case "recovery":
    case "energy":
    case "map-diary":
    case "running-records":
    case "data":
    case "checkups":
      return routeFor(hash);
    default:
      return routeFor("overview");
  }
}

function write(route: Route, push: boolean) {
  const url = new URL(location.href);
  url.searchParams.delete("activity");
  const hash = route.detail ? "activity/" + route.detail : route.page;
  url.hash = hash;
  history[push ? "pushState" : "replaceState"]({ health: route, hash }, "", url);
}

export function useNavigation() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    write(readRoute(), false);
    const restore = () => setRoute(readRoute());
    window.addEventListener("popstate", restore);
    window.addEventListener("hashchange", restore);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("popstate", restore);
      window.removeEventListener("hashchange", restore);
    };
  }, []);
  useLayoutEffect(() => {
    window.scrollTo({ top: route.y ?? 0, behavior: "instant" });
  }, [route]);

  function go(next: Route, replace = false) {
    if (!replace) write({ ...route, y: window.scrollY }, false);
    write(next, !replace);
    setRoute(next);
  }
  function navigate(page: PageKey) {
    const next = routeFor(page, route.tab);
    if (page === route.tab && page === route.page) next.view = route.view;
    next.pushed = next.page !== next.tab;
    // Replace the settings drawer when it opens the data archive.
    go(next, Boolean(route.overlay) || (page === route.page && !route.detail));
  }
  function selectView(view: PrimaryView) {
    const tab = view === "overview" ? "overview" : view === "week" || view === "analysis" ? "training" : "activities";
    go({ tab, page: tab, view }, tab === route.tab);
  }
  function back() {
    if (route.pushed) history.back();
    else go(routeFor(route.tab), true);
  }
  function openActivity(activity: Activity, sequence?: Activity[]) {
    const ids = route.detail ? route.sequence : sequence?.map((row) => row.id);
    go({ ...route, detail: activity.id, sequence: ids, y: 0, pushed: route.detail ? route.pushed : true }, !!route.detail);
  }
  function overlay(value: "settings" | "share") {
    go({ ...route, overlay: value, pushed: true, y: window.scrollY });
  }
  return { route, navigate, selectView, back, openActivity, overlay };
}
