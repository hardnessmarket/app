import type { ReactNode } from "react";
import { LEGAL } from "../lib/legal";

const { entity, state, email, site, effective, repo } = LEGAL;
const Mail = () => <a href={`mailto:${email}`}>{email}</a>;

function Doc({ title, intro, sections }: { title: string; intro: ReactNode; sections: [string, ReactNode][] }) {
  return (
    <div className="wrap page">
      <div className="page-head">
        <p className="eyebrow">Legal · Effective {effective}</p>
        <h1>{title}</h1>
      </div>
      <div className="legal">
        {intro}
        {sections.map(([h, body], i) => (
          <section key={h}>
            <h2><span className="secnum">{String(i + 1).padStart(2, "0")}</span>{h}</h2>
            {body}
          </section>
        ))}
      </div>
    </div>
  );
}

export function Terms() {
  return (
    <Doc
      title="Terms of Service"
      intro={
        <p>
          These terms are an agreement between you and {entity} ("we", "us") about your use of the website at {site} and its
          subdomains (the "Site"). By using the Site you accept them. If you don't, don't use the Site. Please also read
          our <a href="#/privacy">Privacy Policy</a>.
        </p>
      }
      sections={[
        ["What the Site is", <>
          <p>
            The Site is a web interface for open-source smart contracts on Ethereum (the "Protocol"). The Protocol lets people
            trade YES and NO shares on whether a cryptographic curve will be broken before a deadline, and settles each market
            automatically when a valid proof is submitted or the deadline passes.
          </p>
          <p>
            We never hold your funds or keys. We don't match orders, set prices, act as your counterparty or decide outcomes.
            Every transaction is created in your browser and signed by your own wallet. The contracts have no admin keys, so
            nobody, including us, can pause them, change their rules, reverse transactions or move your funds.
          </p>
        </>],
        ["Who may use the Site", <>
          <p>You may use the Site only if all of the following are true:</p>
          <ul>
            <li>You are at least 18 and able to enter into a binding contract.</li>
            <li>
              You are not a US person: not a citizen or resident of the United States, not located in the United States or
              its territories (Puerto Rico, Guam, the US Virgin Islands, American Samoa, the Northern Mariana Islands and the
              US Minor Outlying Islands), and not acting for an entity organised or based there.
            </li>
            <li>
              You are not the subject of sanctions, not on any US, UN, EU or UK sanctions list, and not located in or
              ordinarily resident in a comprehensively sanctioned country or region.
            </li>
            <li>Using the Site and the Protocol is legal where you are and for you.</li>
          </ul>
          <p>
            We turn off trading on the Site for visitors in the United States and other restricted places. Don't use a VPN or any other means to get around this or any
            other restriction. We may refuse or end access to the Site for anyone, at any time, for any reason.
          </p>
        </>],
        ["Open-source code", <>
          <p>
            The Site's code and the Protocol's code are published at <a href={repo} target="_blank" rel="noreferrer">GitHub</a> under
            their open-source licences. These terms cover only the Site we host. If you run the code yourself, you are running
            your own software, and you alone are responsible for whether and how you use it under the laws that apply to you.
          </p>
        </>],
        ["Your wallet and transactions", <>
          <p>
            You are responsible for your wallet, its keys and every transaction you sign. Check each transaction before you
            approve it. Blockchain transactions are public, final and can't be undone. You pay all network fees. Some actions,
            such as providing liquidity, also involve fees set in the Protocol's pools.
          </p>
          <p>We don't charge a fee for using the Site.</p>
        </>],
        ["Risks", <>
          <p>Using the Protocol is risky, and you may lose everything you put in. In particular:</p>
          <ul>
            <li>The contracts are experimental and have not been independently audited. They may contain bugs that can't be fixed after a market launches.</li>
            <li>Share prices can move sharply, and your shares may become worthless.</li>
            <li>A proof waiting to be confirmed is public. Others can see, copy or trade against it before it lands.</li>
            <li>
              Markets depend on Ethereum, USDC and Uniswap v4. Outages, attacks, upgrades, freezes or other changes to any of
              them may affect your funds.
            </li>
            <li>Laws about prediction markets and digital assets change, and could limit your ability to use the Protocol or the Site.</li>
          </ul>
          <p>You accept these risks and are responsible for your own decisions.</p>
        </>],
        ["No advice", <>
          <p>
            Nothing on the Site is financial, investment, legal or tax advice, or a recommendation to trade. Prices show what
            traders think, not a forecast anyone stands behind. We owe you no fiduciary duty.
          </p>
        </>],
        ["What you must not do", <>
          <p>When using the Site, you must not:</p>
          <ul>
            <li>break any law, or help anyone else do so;</li>
            <li>use the Site with funds from crime, or to launder money or evade sanctions;</li>
            <li>manipulate markets, for example by wash trading or by trading on information you obtained illegally;</li>
            <li>attack, overload, scrape at scale or interfere with the Site; or</li>
            <li>hide your location or identity to get around any restriction.</li>
          </ul>
        </>],
        ["Other services", <>
          <p>
            The Site relies on services we don't control, such as your wallet, Ethereum RPC providers, block explorers and our
            hosting provider. Their terms apply to your use of them, and we aren't responsible for them.
          </p>
        </>],
        ["Our content", <>
          <p>
            The Hardnessmarket name, logo and other branding belong to us. The open-source code is covered by its own
            licences. Don't use our branding in a way that suggests we endorse you or your product.
          </p>
        </>],
        ["Disclaimers", <>
          <p>
            The Site and the Protocol are provided "as is" and "as available", without warranties of any kind, express or
            implied, including warranties of merchantability, fitness for a particular purpose, title and non-infringement.
            We don't promise that the Site will be available, accurate, secure or free of errors, or that any information on it,
            such as prices, balances or challenge points, is correct.
          </p>
        </>],
        ["Limits on our liability", <>
          <p>
            To the fullest extent the law allows, we and our members, managers, contributors and service providers are not
            liable for any indirect, incidental, special, consequential or punitive damages, or for any loss of funds, profits,
            data or goodwill, arising from your use of the Site or the Protocol. Our total liability for any claim is limited to
            US$100.
          </p>
          <p>Some places don't allow some of these limits. In those places, they apply only as far as the law allows.</p>
        </>],
        ["Indemnity", <>
          <p>
            You will defend and compensate us for any claims, losses and costs, including reasonable legal fees, that arise from
            your use of the Site, your breach of these terms or your breach of any law.
          </p>
        </>],
        ["Taxes", <><p>You are responsible for any taxes on your transactions.</p></>],
        ["Disputes", <>
          <p>
            These terms are governed by the laws of the State of {state}, without regard to its conflict-of-law rules. Before
            starting any formal dispute, email us at <Mail /> and give us 30 days to try to resolve it.
          </p>
          <p>
            If we can't, any dispute will be settled by binding individual arbitration administered by the American Arbitration
            Association under its rules, in English, with the seat in {state}. You and we each give up the right to a jury trial
            and to take part in a class action or class arbitration. Either side may still bring an individual claim in small
            claims court, or ask a court for an injunction to protect intellectual property.
          </p>
        </>],
        ["Changes", <>
          <p>
            We may update these terms. The date at the top shows when they last changed. If you keep using the Site after a
            change, you accept the new terms.
          </p>
        </>],
        ["General", <>
          <p>
            If any part of these terms can't be enforced, the rest still applies. Not enforcing a right isn't a waiver of it. You
            may not transfer your rights under these terms; we may. These terms and the Privacy Policy are the whole agreement
            between you and us about the Site.
          </p>
          <p>Questions? Email <Mail />.</p>
        </>],
      ]}
    />
  );
}

export function Privacy() {
  return (
    <Doc
      title="Privacy Policy"
      intro={
        <p>
          This policy explains what information is handled when you use {site} (the "Site"), run by {entity} ("we", "us").
          The short version: there are no accounts, cookies, analytics or ads, and we don't sell anything about you.
        </p>
      }
      sections={[
        ["What we don't collect", <>
          <p>
            We don't ask for your name, email or any other details, and we don't run analytics or tracking. We never see your
            private keys, and guesses you type into the challenge box are checked in your browser and never sent anywhere.
          </p>
        </>],
        ["What other services see", <>
          <p>The Site works by connecting your browser to a few services. Each of them receives your IP address and the requests your browser makes:</p>
          <ul>
            <li>
              <b>Our hosting provider</b> (Cloudflare) delivers the Site. It keeps standard request logs and uses your IP
              address to work out your country, which we use only to turn off trading for restricted places. We don't keep a copy.
            </li>
            <li>
              <b>An Ethereum RPC provider</b> reads market data from the blockchain. When your wallet is connected, its requests
              include your wallet address, for example to show your balance.
            </li>
            <li><b>A subgraph indexer</b>, if configured, supplies trade history.</li>
            <li><b>Your wallet</b> sees the transactions you are asked to sign.</li>
          </ul>
          <p>These providers handle data under their own privacy policies.</p>
        </>],
        ["The blockchain is public", <>
          <p>
            Every transaction you make, including your wallet address, amounts, trades and any proof you submit, is recorded
            on Ethereum for anyone to see, permanently. We can't change or delete it.
          </p>
        </>],
        ["Stored in your browser", <>
          <p>
            The Site stores a little data in your browser's local storage, such as cached trade history and whether you
            disconnected your wallet. It stays on your device, and you can clear it in your browser settings at any time.
          </p>
        </>],
        ["Emails", <>
          <p>
            If you email us, we use your address and message only to reply, and keep them only as long as needed for that or as
            the law requires.
          </p>
        </>],
        ["Your rights", <>
          <p>
            Depending on where you live, you may have rights to access, correct, delete or object to the use of your personal
            data. Since we hold almost none, there is usually little to act on, but email <Mail /> and we'll help. Where the law
            requires a legal basis, we rely on our legitimate interest in running and securing the Site and in complying with the law.
          </p>
        </>],
        ["Children", <><p>The Site isn't meant for anyone under 18, and we don't knowingly handle children's data.</p></>],
        ["Changes", <>
          <p>We may update this policy. The date at the top shows when it last changed.</p>
          <p>Questions? Email <Mail />.</p>
        </>],
      ]}
    />
  );
}
