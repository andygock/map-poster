export type TileSource = "cache" | "network";
export type ReportTileSource = (source: TileSource) => void;

type TileLayer = "map" | "road" | "terrain" | "building";

export type LoadProgress =
  | { phase: "bundled" | "memory" | "drawing" | "checking" }
  | {
      phase: "tiles";
      layer: TileLayer;
      total: number;
      completed: number;
      cached: number;
      remote: number;
      downloading: number;
    };

export type ReportLoadProgress = (progress: LoadProgress) => void;

export function trackTiles(
  layer: TileLayer,
  total: number,
  report?: ReportLoadProgress,
) {
  let completed = 0;
  let cached = 0;
  let remote = 0;
  let downloading = 0;
  const publish = () =>
    report?.({
      phase: "tiles",
      layer,
      total,
      completed,
      cached,
      remote,
      downloading,
    });
  publish();

  return async <T>(load: (source?: ReportTileSource) => Promise<T>) => {
    if (!report) return load();

    let source: TileSource | undefined;
    try {
      const value = await load((next) => {
        if (source === next) return;
        // A corrupt cache entry can fall back to a remote request for the same tile.
        if (source === "cache") cached--;
        if (next === "cache") cached++;
        else {
          remote++;
          downloading++;
        }
        source = next;
        publish();
      });
      completed++;
      return value;
    } finally {
      if (source === "network") downloading--;
      publish();
    }
  };
}
