import { useEffect, useRef, useState } from "react";
import { useApp } from "../chain/AppData";
import { RESTRICTED_NOTE, useRestricted } from "../lib/geo";
import { shortHex } from "../lib/format";
import { useTheme } from "../lib/theme";
import { BrandMark, CopyButton, useExplorer } from "./ui";

export const NAV = [
  ["/", "Overview"],
  ["/markets", "Markets"],
  ["/integrations", "Integrations"],
  ["/spec", "Specification"],
  ["/research", "Research"],
] as const;

export const GITHUB = "https://github.com/hardnessmarket";

/** One line of facts about what the visitor is looking at: network, data source, audit status, region. */
export function StatusBar() {
  const { mode, chain, error } = useApp();
  const restricted = useRestricted();
  const rpc = chain?.rpcUrls.default.http[0]?.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return (
    <div className="statusbar" role="status">
      <div className="wrap">
        {mode === "live" && <span className="statusbar__item"><span className="dot dot--live" />Live · {chain?.name ?? "Sepolia"} testnet</span>}
        {mode === "loading" && <span className="statusbar__item"><span className="dot" />Reading {chain?.name ?? "chain"}…</span>}
        {mode === "sample" && <span className="statusbar__item statusbar__item--warn"><span className="dot" />Sample data · prices, seeds and history are not from the chain</span>}
        {mode === "error" && <span className="statusbar__item statusbar__item--bad"><span className="dot" />Chain unreachable{rpc ? ` (${rpc})` : ""}</span>}
        {mode === "live" && rpc && <span className="statusbar__item faint">RPC {rpc}</span>}
        <span className="statusbar__item statusbar__item--warn">Contracts unaudited</span>
        {mode === "live" && error && <span className="statusbar__item statusbar__item--warn">{error}</span>}
        <span className="statusbar__spacer" />
        {restricted && <span className="statusbar__item statusbar__item--bad">{RESTRICTED_NOTE} Browsing is available.</span>}
      </div>
    </div>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button className="icon-btn" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`${theme === "dark" ? "Light" : "Dark"} theme`}>
      {theme === "dark" ? (
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden><circle cx="8" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3" stroke="currentColor" strokeWidth="1.3" /></svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden><path d="M13.5 10A6 6 0 0 1 6 2.5a6 6 0 1 0 7.5 7.5z" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
      )}
    </button>
  );
}

function WalletButton() {
  const { mode, wallet, chain, connect, switchChain, disconnect } = useApp();
  const explorer = useExplorer();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (mode !== "live") return null;
  if (!wallet) return <button className="btn btn--sm" onClick={connect}>Connect</button>;
  if (chain && wallet.chainId !== chain.id) return <button className="btn btn--sm btn--ghost" onClick={switchChain} style={{ color: "var(--bad)" }}>Wrong network</button>;
  return (
    <div className="wallet" ref={ref}>
      <button className="btn btn--sm btn--ghost mono" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{shortHex(wallet.address)}</button>
      {open && (
        <div className="wallet__menu">
          <div className="label">Connected · {chain?.name}</div>
          <div className="hex"><code>{wallet.address}</code><CopyButton text={wallet.address} what="address" /></div>
          {explorer && <a href={`${explorer}/address/${wallet.address}`} target="_blank" rel="noreferrer" className="ext">View on Etherscan ↗</a>}
          <button className="btn btn--ghost btn--sm" onClick={() => { disconnect(); setOpen(false); }}>Disconnect</button>
        </div>
      )}
    </div>
  );
}

export function Header({ route }: { route: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [route]);
  const current = (href: string) => (href === "/" ? route === "/" : route === href || route.startsWith(href + "/") || (href === "/markets" && route.startsWith("/market/")));
  return (
    <header className="header">
      <div className="wrap">
        <a className="brand" href="#/" aria-label="Hardnessmarket overview">
          <BrandMark className="brand__mark" />
          <span className="brand__name">Hardnessmarket</span>
        </a>
        <nav className={`nav ${open ? "is-open" : ""}`} aria-label="Primary">
          {NAV.map(([href, label]) => (
            <a key={href} href={`#${href}`} aria-current={current(href) ? "page" : undefined}>{label}</a>
          ))}
        </nav>
        <div className="header__tools">
          <WalletButton />
          <ThemeToggle />
          <button className="icon-btn menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden><path d={open ? "M3 3l10 10M13 3L3 13" : "M2 4h12M2 8h12M2 12h12"} stroke="currentColor" strokeWidth="1.3" /></svg>
          </button>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer__grid">
          <div>
            <a className="brand" href="#/"><BrandMark className="brand__mark" /><span className="brand__name">Hardnessmarket</span></a>
            <p style={{ marginTop: 14, maxWidth: "42ch" }}>
              Markets on cryptographic hardness assumptions, settled onchain by verifying a proof of the break.
            </p>
            <p className="xs faint">Live on Sepolia testnet only. The contracts have not been audited.</p>
          </div>
          <div>
            <h4>Product</h4>
            <ul>
              <li><a href="#/markets">Markets</a></li>
              <li><a href="#/integrations">Integrations</a></li>
              <li><a href="#/research">Research and roadmap</a></li>
            </ul>
          </div>
          <div>
            <h4>Reference</h4>
            <ul>
              <li><a href="#/spec">Specification</a></li>
              <li><a href="#/spec/addresses">Deployed addresses</a></li>
              <li><a href="#/spec/risks">Risks</a></li>
            </ul>
          </div>
          <div>
            <h4>Source</h4>
            <ul>
              <li><a href={GITHUB} target="_blank" rel="noreferrer">GitHub ↗</a></li>
              <li><a href={`${GITHUB}/protocol`} target="_blank" rel="noreferrer">Protocol contracts ↗</a></li>
              <li><a href={`${GITHUB}/app`} target="_blank" rel="noreferrer">Web app ↗</a></li>
            </ul>
          </div>
        </div>
        <div className="footer__legal">
          <span>Not available in the United States or sanctioned regions.</span>
          <span><a href="#/terms">Terms</a> · <a href="#/privacy">Privacy</a></span>
        </div>
      </div>
    </footer>
  );
}
