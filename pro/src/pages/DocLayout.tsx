import { useEffect, type ReactNode } from "react";

export interface DocSection { id: string; title: string; body: ReactNode }

/**
 * A long-form page with a sticky table of contents. Routes are hash-based (#/spec/settlement), so the
 * section id rides in the route and is scrolled to on load.
 */
export function DocLayout({ eyebrow, title, lede, sections, active, base, numbered = true }: {
  eyebrow: string;
  title: string;
  lede: ReactNode;
  sections: DocSection[];
  active?: string;
  base: string;
  numbered?: boolean;
}) {
  useEffect(() => {
    if (!active) return;
    const el = document.getElementById(active);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
  }, [active]);
  return (
    <div className="wrap page">
      <div className="page-head">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
      </div>
      <div className="doc">
        <nav className="doc__toc" aria-label="Contents">
          <p className="label" style={{ marginBottom: 10 }}>Contents</p>
          <ol>
            {sections.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${base}/${s.id}`}
                  onClick={(e) => {
                    // Update the address without re-rendering the page from the top.
                    e.preventDefault();
                    history.replaceState(null, "", `#${base}/${s.id}`);
                    document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  {numbered ? `${i + 1}. ` : ""}{s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="doc__body">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id}>
              <h2>{numbered && <span className="secnum">{String(i + 1).padStart(2, "0")}</span>}{s.title}</h2>
              {s.body}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
