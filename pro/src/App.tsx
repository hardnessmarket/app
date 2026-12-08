import { Component, useEffect, useState, type ReactNode } from "react";
import { AppDataProvider } from "./chain/AppData";
import { Footer, Header, StatusBar } from "./components/Layout";
import { Integrations } from "./pages/Integrations";
import { MarketDetail } from "./pages/MarketDetail";
import { Markets } from "./pages/Markets";
import { Overview } from "./pages/Overview";
import { Privacy, Terms } from "./pages/Legal";
import { Research } from "./pages/Research";
import { Spec } from "./pages/Spec";

const TITLES: [string, string][] = [
  ["/markets", "Markets"],
  ["/market/", "Market"],
  ["/integrations", "Integrations"],
  ["/spec", "Specification"],
  ["/research", "Research"],
  ["/terms", "Terms of Service"],
  ["/privacy", "Privacy Policy"],
];

function useRoute() {
  const get = () => location.hash.replace(/^#/, "").split("?")[0] || "/";
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => {
      const next = get();
      setRoute((prev) => {
        // Moving between sections of the same document keeps the scroll position the section link set.
        const doc = (r: string) => r.split("/").slice(0, 2).join("/");
        if (doc(prev) !== doc(next) || !/^\/(spec|integrations)/.test(next)) window.scrollTo({ top: 0 });
        return next;
      });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    const t = TITLES.find(([p]) => route.startsWith(p));
    document.title = t ? `${t[1]} · Hardnessmarket` : "Hardnessmarket";
  }, [route]);
  return route;
}

/** Keeps one failing page from blanking the site. Resets on navigation. */
class PageBoundary extends Component<{ children: ReactNode }, { failed?: Error }> {
  state: { failed?: Error } = {};
  static getDerivedStateFromError(failed: Error) {
    return { failed };
  }
  componentDidCatch(e: Error) {
    console.error(e);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="wrap page">
        <p className="eyebrow">Error</p>
        <h1>This page failed to render.</h1>
        <p className="lede">No transaction is sent without your wallet's approval, so funds are unaffected. Reload to try again.</p>
        <p className="xs faint mono">{this.state.failed.message}</p>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}

function page(route: string) {
  const [, top, sub] = route.split("/");
  switch (top) {
    case "": return <Overview />;
    case "markets": return <Markets />;
    case "market": return <MarketDetail id={decodeURIComponent(sub ?? "")} />;
    case "integrations": return <Integrations section={sub} />;
    case "spec": return <Spec section={sub} />;
    case "research": return <Research />;
    case "terms": return <Terms />;
    case "privacy": return <Privacy />;
    default: return <Overview />;
  }
}

export function App() {
  const route = useRoute();
  // Document pages keep their instance across section links; every other route remounts.
  const key = /^\/(spec|integrations)/.test(route) ? route.split("/")[1] : route;
  return (
    <AppDataProvider>
      <StatusBar />
      <Header route={route} />
      <main id="main">
        <PageBoundary key={key}>{page(route)}</PageBoundary>
      </main>
      <Footer />
    </AppDataProvider>
  );
}
