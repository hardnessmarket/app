import { useEffect, useState } from "react";
import { WalletMenu } from "./components/WalletMenu";
import { Home, HowItWorks, Markets } from "./components/Home";
import { MarketPage } from "./components/MarketPage";
import { CurvesPage, Verify } from "./components/Verify";
import { Lockjaw } from "./components/Lockjaw";
import { Footer } from "./components/Footer";
import { AppDataProvider, useApp } from "./chain/AppData";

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
  ["#/verify", "Verify"],
] as const;

function Ribbon() {
  const { mode, chain } = useApp();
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
  else if (route === "/verify") page = <Verify />;
  else if (route.startsWith("/market/")) page = <MarketPage key={route} id={decodeURIComponent(route.slice(8))} />;
  else page = <Home />;

  return (
    <>
      <Ribbon />
      <header className="topbar">
        <a className="logo" href="#/">
          <Lockjaw mood="smug" size={34} />
          <span>hardness<em>market</em></span>
        </a>
        <nav>
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className={`#${route}` === href ? "is-on" : ""}>{label}</a>
          ))}
          <WalletButton />
        </nav>
      </header>
      <main>{page}</main>
      <Footer />
    </>
  );
}
