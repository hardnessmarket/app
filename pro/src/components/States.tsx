import { useApp } from "../chain/AppData";

/** Shown when the chain can't be read at all: says so plainly, retries in the background, and offers sample data. */
export function ChainError({ compact }: { compact?: boolean }) {
  const { error, refresh } = useApp();
  const sample = `${location.pathname}?data=sample${location.hash}`;
  return (
    <div className="notice notice--bad" role="alert" style={{ marginTop: compact ? 8 : 0 }}>
      <b>{error ?? "The markets could not be read from the chain."}</b> The page retries every 15 seconds.
      <div className="chips" style={{ marginTop: 10 }}>
        <button className="chip" onClick={() => refresh()}>Retry now</button>
        <a className="chip" href={sample}>Preview with sample data</a>
      </div>
    </div>
  );
}
