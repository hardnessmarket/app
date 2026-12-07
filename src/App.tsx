import { Component, useEffect, useState, type ReactNode } from "react";
import { WalletMenu } from "./components/WalletMenu";
import { Home, HowItWorks, Markets } from "./components/Home";
import { MarketPage } from "./components/MarketPage";
import { CurvesPage } from "./components/CurvesPage";
import { BrandMark } from "./components/BrandMark";
import { Footer } from "./components/Footer";
import { Terms, Privacy } from "./components/Legal";
import { AppDataProvider, useApp } from "./chain/AppData";
import { RESTRICTED_NOTE, useRestricted } from "./geo";

function useRoute() {
  const get = () => location.hash.replace(/^#/, "").split("?")[0] || "/";
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => { setRoute(get()); window.scrollTo({ top: 0 }); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

const NAV = [
  ["#/markets", "Markets"],
  ["#/curves", "Curves"],
  ["#/how", "How it works"],
] as const;

/** Keeps one broken page from blanking the whole site. Resets on navigation. */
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
      <section className="section">
        <div className="card">
          <h3>Something went wrong showing this page</h3>
          <p className="small muted">Your funds aren't affected: nothing is sent without your wallet's approval. Try reloading.</p>
          <p className="tiny muted">{this.state.failed.message}</p>
          <button className="btn btn--ink" onClick={() => location.reload()}>Reload</button>
        </div>
      </section>
    );
  }
}

function Ribbon() {
  const { mode, chain } = useApp();
  const restricted = useRestricted();
  if (restricted) return <div className="demo-ribbon demo-ribbon--restricted" role="status">🚫 {RESTRICTED_NOTE} You can still browse the markets.</div>;
  if (mode === "live") {
    const local = /localhost|127\.0\.0\.1/.test(chain?.rpcUrls.default.http[0] ?? "");
    return <div className="demo-ribbon demo-ribbon--live">🟢 {local ? `Local test chain (${chain?.name} settings)` : `Live on ${chain?.name}`} · contracts not audited</div>;
  }
  if (mode === "demo") return <div className="demo-ribbon">🧪 Demo data · no markets are deployed yet · trades use play money</div>;
  return <div className="demo-ribbon">…</div>;
}

function WalletButton() {
  const { mode, wallet, chain, connect, switchChain } = useApp();
  if (mode !== "live") return null;
  if (!wallet) return <button className="chip chip--wallet" onClick={connect}>Connect wallet</button>;
  if (chain && wallet.chainId !== chain.id) return <button className="chip chip--tomato" onClick={switchChain}>Wrong network</button>;
  return <WalletMenu wallet={wallet} />;
}

export function App() {
  return (
    <AppDataProvider>
      <Shell />
    </AppDataProvider>
  );
}

function Shell() {
  const route = useRoute();
  let page;
  if (route === "/") page = <Home />;
  else if (route === "/markets") page = <Markets />;
  else if (route === "/how") page = <HowItWorks />;
  else if (route === "/curves") page = <CurvesPage />;
  else if (route === "/terms") page = <Terms />;
  else if (route === "/privacy") page = <Privacy />;
  else if (route.startsWith("/market/")) page = <MarketPage key={route} id={decodeURIComponent(route.slice(8))} />;
  else page = <Home />;

  return (
    <>
      <Ribbon />
      <header className="topbar">
        <a className="logo" href="#/">
          <BrandMark size={34} />
          <span>hardness<em>market</em></span>
        </a>
        <nav>
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className={`#${route}` === href ? "is-on" : ""}>{label}</a>
          ))}
          <WalletButton />
        </nav>
      </header>
      <main><PageBoundary key={route}>{page}</PageBoundary></main>
      <Footer />
    </>
  );
}
