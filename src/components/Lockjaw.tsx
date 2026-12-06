// Lockjaw, the mascot: a padlock who is very confident in elliptic curves.
export type Mood = "smug" | "nervous" | "cracked" | "wow";

export function Lockjaw({ mood = "smug", size = 160, body = "var(--c-lemon)" }: { mood?: Mood; size?: number; body?: string }) {
  const cracked = mood === "cracked";
  return (
    <svg className={`lockjaw lockjaw--${mood}`} width={size} height={size * 1.15} viewBox="0 0 200 230" role="img" aria-label={`Lockjaw the padlock, feeling ${mood}`}>
      {/* shackle */}
      <g className="lockjaw__shackle" style={{ transform: cracked ? "translate(18px,-26px) rotate(14deg)" : undefined }}>
        <path d="M55 110 V70 a45 45 0 0 1 90 0 V110" fill="none" stroke="var(--ink)" strokeWidth="26" strokeLinecap="round" />
        <path d="M55 110 V70 a45 45 0 0 1 90 0 V110" fill="none" stroke="var(--c-steel)" strokeWidth="14" strokeLinecap="round" />
      </g>
      {/* shadow */}
      <rect x="28" y="104" width="160" height="118" rx="30" fill="var(--ink)" />
      {/* body */}
      <rect x="20" y="96" width="160" height="118" rx="30" fill={body} stroke="var(--ink)" strokeWidth="7" />
      {/* cheeks */}
      <ellipse cx="52" cy="170" rx="13" ry="8" fill="var(--c-bubblegum)" opacity="0.7" />
      <ellipse cx="148" cy="170" rx="13" ry="8" fill="var(--c-bubblegum)" opacity="0.7" />
      {/* eyes */}
      {mood === "smug" && (
        <g stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" fill="none">
          <path d="M62 146 q12 -10 24 0" />
          <path d="M114 146 q12 -10 24 0" />
        </g>
      )}
      {mood === "nervous" && (
        <g fill="var(--ink)">
          <circle className="lockjaw__eye" cx="74" cy="146" r="9" />
          <circle className="lockjaw__eye" cx="126" cy="146" r="9" />
          <path d="M160 118 q6 12 0 18 q-6 -6 0 -18z" fill="var(--c-sky)" stroke="var(--ink)" strokeWidth="3" />
        </g>
      )}
      {mood === "wow" && (
        <g fill="var(--paper)" stroke="var(--ink)" strokeWidth="6">
          <circle cx="74" cy="144" r="13" />
          <circle cx="126" cy="144" r="13" />
          <circle cx="76" cy="146" r="5" fill="var(--ink)" />
          <circle cx="128" cy="146" r="5" fill="var(--ink)" />
        </g>
      )}
      {cracked && (
        <g stroke="var(--ink)" strokeWidth="6" strokeLinecap="round">
          <path d="M64 136 l18 18 M82 136 l-18 18" />
          <path d="M118 136 l18 18 M136 136 l-18 18" />
        </g>
      )}
      {/* mouth */}
      {mood === "smug" && <path d="M84 176 q16 12 34 -2" stroke="var(--ink)" strokeWidth="7" fill="none" strokeLinecap="round" />}
      {mood === "nervous" && <path d="M82 182 l8 -6 l8 6 l8 -6 l8 6 l8 -6" stroke="var(--ink)" strokeWidth="5" fill="none" strokeLinejoin="round" strokeLinecap="round" />}
      {mood === "wow" && <ellipse cx="100" cy="182" rx="10" ry="13" fill="var(--ink)" />}
      {cracked && <path d="M82 186 q18 -14 36 0" stroke="var(--ink)" strokeWidth="7" fill="none" strokeLinecap="round" />}
      {/* keyhole */}
      <circle cx="100" cy="122" r="6" fill="var(--ink)" />
      {/* crack */}
      {cracked && <path className="lockjaw__crack" d="M100 96 l-10 26 l16 14 l-12 22 l14 18 l-8 38" stroke="var(--ink)" strokeWidth="5" fill="none" strokeLinejoin="round" />}
    </svg>
  );
}
