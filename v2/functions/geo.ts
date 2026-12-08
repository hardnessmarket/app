// Cloudflare Pages function at /geo: tells the hosted site (hardness.market) whether the visitor is somewhere trading
// is restricted: the United States and its territories, or comprehensively sanctioned countries and regions. The app
// shows a banner and turns trading off when it is. It runs only on Cloudflare Pages, so builds of the open-source app
// served anywhere else get no /geo answer and are unaffected.

// The United States and its territories.
const US = ["US", "PR", "GU", "VI", "AS", "MP", "UM"];
// Comprehensively sanctioned countries: Cuba, Iran, North Korea, Syria.
const SANCTIONED = ["CU", "IR", "KP", "SY"];
const BLOCKED = new Set([...US, ...SANCTIONED]);
// Sanctioned regions of Ukraine, by ISO 3166-2 code: Crimea, Sevastopol, Donetsk, Luhansk. Cloudflare may report them
// under UA or RU, so match the region code under either.
const BLOCKED_REGIONS = new Set(["43", "40", "14", "09"]);

interface Ctx {
  request: Request & { cf?: { country?: string; regionCode?: string } };
}

export const onRequest = async ({ request }: Ctx): Promise<Response> => {
  const country = (request.cf?.country ?? request.headers.get("cf-ipcountry") ?? "").toUpperCase();
  const region = (request.cf?.regionCode ?? "").toUpperCase();
  const restricted = BLOCKED.has(country) || ((country === "UA" || country === "RU") && BLOCKED_REGIONS.has(region));
  return Response.json({ restricted }, { headers: { "cache-control": "no-store" } });
};
