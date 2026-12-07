import { BrandMark } from "./BrandMark";

const GITHUB = "https://github.com/hardnessmarket";
const X_PROFILE = "https://x.com/davidtperk";
const X_HARDNESSMARKET = "https://x.com/hardnessmarket";

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const DISCLOSURES = [
  ["Not audited.", "The contracts have not been independently audited. This is experimental software: only put in what you can afford to lose."],
  ["No admin keys.", "Nobody, including the developer, can pause the contracts, change their rules or move your funds. That also means bugs can't be patched after a market launches."],
  ["Not financial advice.", "Prices show what traders think, not a forecast anyone stands behind. Nothing here is a recommendation to trade."],
  ["Public transactions.", "Everything on Ethereum is public. A proof waiting to be confirmed can be seen, copied or traded against before it lands."],
  ["Outside dependencies.", "Markets settle in USDC on Ethereum and rely on Uniswap v4. They assume USDC stays transferable and Ethereum keeps running."],
  ["Your local rules.", "Prediction markets may be restricted where you live. You're responsible for following the laws that apply to you."],
] as const;

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer__top">
        <div className="footer__brand">
          <BrandMark size={44} />
          <div>
            <b>hardness<em>market</em></b>
            <p className="small muted">The only trustless prediction market on whether widely used cryptography will be broken before a deadline. Markets settle automatically with proofs instead of trust.</p>
          </div>
        </div>
        <div className="footer__links">
          <a className="footer__link" href={X_HARDNESSMARKET} target="_blank" rel="noreferrer">
            <XIcon /> <span>Follow <b>@hardnessmarket</b></span>
          </a>
          <a className="footer__link" href={X_PROFILE} target="_blank" rel="noreferrer">
            <XIcon /> <span>Developed by <b>@davidtperk</b></span>
          </a>
          <a className="footer__link" href={GITHUB} target="_blank" rel="noreferrer">
            <GitHubIcon /> <span>Web app and protocol are <b>fully open source</b></span>
          </a>
        </div>
      </div>
      <details className="footer__disclosures" open>
        <summary>Disclosures</summary>
        <ul>
          {DISCLOSURES.map(([title, body]) => (
            <li key={title}><b>{title}</b> {body}</li>
          ))}
        </ul>
      </details>
      <p className="tiny muted footer__fine">
        This website is one way to use the Hardnessmarket contracts. They run on Ethereum without it. Lockjaw is just a padlock and cannot see the future.
      </p>
      <p className="tiny footer__legal">
        <a href="#/terms">Terms of Service</a> · <a href="#/privacy">Privacy Policy</a> · Not available in the United States
      </p>
    </footer>
  );
}
