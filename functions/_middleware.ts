// Cloudflare Pages middleware: blocks the hosted site (hardness.market) for visitors in the United States and its
// territories, and in comprehensively sanctioned countries and regions. It runs only on Cloudflare Pages, so builds of the open-source app served anywhere else are unaffected.
// public/_routes.json limits it to page loads; hashed files under /assets/ skip it. public/404.html stops Pages
// from serving the app for unknown paths (such as /assets/anything), which would get around the block.

// The United States and its territories.
const US = ["US", "PR", "GU", "VI", "AS", "MP", "UM"];
// Comprehensively sanctioned countries: Cuba, Iran, North Korea, Syria.
const SANCTIONED = ["CU", "IR", "KP", "SY"];
const BLOCKED = new Set([...US, ...SANCTIONED]);
// Sanctioned regions of Ukraine, by ISO 3166-2 code: Crimea, Sevastopol, Donetsk, Luhansk. Cloudflare may report them
// under UA or RU, so match the region code under either.
const BLOCKED_REGIONS = new Set(["43", "40", "14", "09"]);

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Hardnessmarket · Not available in your region</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fff7e8; color: #1b1530;
         font: 16px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 520px; margin: 24px; padding: 28px; border: 3px solid #1b1530; border-radius: 20px;
         box-shadow: 6px 6px 0 #1b1530; background: #fff; }
  h1 { margin: 0 0 10px; font-size: 1.5rem; }
  em { color: #8a5cf6; font-style: normal; }
  a { color: inherit; }
  p { margin: 8px 0; }
</style>
</head>
<body>
<main>
  <h1>hardness<em>market</em></h1>
  <p>This website isn't available in your country or region.</p>
  <p>The Hardnessmarket contracts and web app are open source on <a href="https://github.com/hardnessmarket">GitHub</a>.</p>
</main>
</body>
</html>`;

interface Ctx {
  request: Request & { cf?: { country?: string; regionCode?: string } };
  next: () => Promise<Response>;
}

export const onRequest = async ({ request, next }: Ctx): Promise<Response> => {
  const country = request.cf?.country ?? request.headers.get("cf-ipcountry") ?? "";
  const c = country.toUpperCase();
  const region = (request.cf?.regionCode ?? "").toUpperCase();
  const blocked = BLOCKED.has(c) || ((c === "UA" || c === "RU") && BLOCKED_REGIONS.has(region));
  if (!blocked) return next();
  return new Response(PAGE, {
    status: 451,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", vary: "cf-ipcountry" },
  });
};
