import { useEffect, useState } from "react";

/**
 * Whether trading is turned off for this visitor. The hosted site answers at /geo (functions/geo.ts on Cloudflare
 * Pages); anywhere else there's no JSON answer there, so nothing is restricted. In development, add ?geo=restricted
 * to the URL to preview the restricted view.
 */
const check: Promise<boolean> =
  import.meta.env.DEV && new URLSearchParams(location.search).get("geo") === "restricted"
    ? Promise.resolve(true)
    : fetch("/geo", { cache: "no-store" })
        .then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : null))
        .then((d) => d?.restricted === true)
        .catch(() => false);

let known: boolean | undefined;
check.then((r) => (known = r));

export function useRestricted() {
  const [restricted, setRestricted] = useState(known ?? false);
  useEffect(() => { check.then(setRestricted); }, []);
  return restricted;
}

export const RESTRICTED_NOTE = "Trading isn't available in your region.";
