import { Database, X } from "lucide-react";
import { useRef, useState } from "react";
import styles from "./studio.module.css";
import {
  type CachedTile,
  clearCachedTiles,
  listCachedTiles,
  type TileCacheSection,
  tileCacheSections,
} from "./tileCache";

const pageSize = 25;
const number = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("en-AU", {
  dateStyle: "medium",
  timeStyle: "short",
});
const coordinate = new Intl.NumberFormat("en-AU", {
  maximumFractionDigits: 5,
  useGrouping: false,
});

function storageSize(bytes: number) {
  if (bytes < 1_000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${number.format(bytes / 1_000)} kB`;
  if (bytes < 1_000_000_000) return `${number.format(bytes / 1_000_000)} MB`;
  return `${number.format(bytes / 1_000_000_000)} GB`;
}

function inventory(tiles: CachedTile[]) {
  const bytes = tiles.reduce((total, tile) => total + tile.bytes, 0);
  return `${number.format(tiles.length)} ${tiles.length === 1 ? "tile" : "tiles"} · ${storageSize(bytes)}`;
}

function tileBounds(address: string) {
  const [zoom, x, y] = address.split("/").map(Number);
  const size = 2 ** zoom;
  const longitude = (column: number) => (column / size) * 360 - 180;
  const latitude = (row: number) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / size))) * 180) / Math.PI;
  return {
    north: latitude(y),
    south: latitude(y + 1),
    west: longitude(x),
    east: longitude(x + 1),
  };
}

function CacheSection({
  section,
  tiles,
  busy,
  onClear,
  onRemove,
}: {
  section: TileCacheSection;
  tiles: CachedTile[];
  busy: boolean;
  onClear: () => void;
  onRemove: (tile: CachedTile) => void;
}) {
  const [page, setPage] = useState(0);
  const [selectedZoom, setSelectedZoom] = useState("");
  const zoomCounts = new Map<string, number>();
  for (const tile of tiles) {
    const zoom = tile.coordinates.split("/")[0];
    zoomCounts.set(zoom, (zoomCounts.get(zoom) ?? 0) + 1);
  }
  const levels = [...zoomCounts.keys()].sort((a, b) => Number(a) - Number(b));
  const zoom = zoomCounts.has(selectedZoom) ? selectedZoom : "";
  const visible = zoom
    ? tiles.filter((tile) => tile.coordinates.startsWith(`${zoom}/`))
    : tiles;
  const pageCount = Math.ceil(visible.length / pageSize);
  const current = Math.max(0, Math.min(page, pageCount - 1));
  return (
    <details className={styles.cacheSection}>
      <summary>
        <strong>{tileCacheSections[section]}</strong>
        <span className={styles.cacheSectionSize}>{inventory(tiles)}</span>
      </summary>
      <p>
        {section === "vector"
          ? "OpenFreeMap · Mapbox Vector Tile (.pbf) · Shared by roads, 2D maps and 3D buildings."
          : "Mapzen elevation · Terrarium PNG · 256 × 256 samples per tile."}
      </p>
      {tiles.length > 0 && (
        <>
          <div className={styles.cacheActions}>
            <label className={styles.cacheFilter}>
              Tile zoom
              <select
                value={zoom}
                onChange={(event) => {
                  setSelectedZoom(event.currentTarget.value);
                  setPage(0);
                }}
              >
                <option value="">All levels</option>
                {levels.map((level) => (
                  <option key={level} value={level}>
                    {level} ({number.format(zoomCounts.get(level) ?? 0)})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={styles.cacheButton}
              disabled={busy}
              onClick={onClear}
            >
              Clear section
            </button>
          </div>
          <table className={styles.cacheTable}>
            <thead>
              <tr>
                <th scope="col">Tile and location</th>
                <th scope="col">Size</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {visible
                .slice(current * pageSize, (current + 1) * pageSize)
                .map((tile) => {
                  const { north, south, west, east } = tileBounds(
                    tile.coordinates,
                  );
                  return (
                    <tr key={tile.id}>
                      <td>
                        <details>
                          <summary>{tile.coordinates}</summary>
                          <time dateTime={new Date(tile.savedAt).toISOString()}>
                            Saved {date.format(tile.savedAt)}
                          </time>
                          <small>
                            Latitude {coordinate.format(south)}° to{" "}
                            {coordinate.format(north)}°
                          </small>
                          <small>
                            Longitude {coordinate.format(west)}° to{" "}
                            {coordinate.format(east)}°
                          </small>
                        </details>
                        <small>
                          Centre {coordinate.format((north + south) / 2)}°,{" "}
                          {coordinate.format((west + east) / 2)}°
                        </small>
                      </td>
                      <td>{storageSize(tile.bytes)}</td>
                      <td>
                        <button
                          type="button"
                          className={styles.cacheButton}
                          disabled={busy}
                          aria-label={`Remove ${tileCacheSections[section].toLowerCase()} tile ${tile.coordinates}`}
                          onClick={() => onRemove(tile)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {pageCount > 1 && (
            <div className={styles.cacheActions}>
              <button
                type="button"
                className={styles.cacheButton}
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </button>
              <span>
                Page {current + 1} of {pageCount}
              </span>
              <button
                type="button"
                className={styles.cacheButton}
                disabled={current + 1 === pageCount}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}

export function CacheManager() {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [tiles, setTiles] = useState<CachedTile[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<TileCacheSection | "all">();

  async function refresh(removal?: {
    section?: TileCacheSection;
    id?: string;
  }) {
    setBusy(true);
    setNotice("");
    try {
      if (removal) await clearCachedTiles(removal.section, removal.id);
    } catch {
      setNotice("Could not clear saved tiles. Please try again.");
      setBusy(false);
      return;
    }
    try {
      const entries = await listCachedTiles();
      setTiles(entries.sort((a, b) => b.savedAt - a.savedAt));
      if (removal) setNotice("Saved tiles removed.");
    } catch {
      setTiles(undefined);
      setNotice("Could not read browser storage. Try refreshing the list.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.cacheTrigger}
        aria-label="Manage cached data"
        aria-haspopup="dialog"
        title="Manage cached data"
        onClick={() => {
          dialog.current?.showModal();
          if (!busy) void refresh();
        }}
      >
        <Database size={16} />
        <span>Cache</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="cache-heading"
        className={`${styles.dialog} ${styles.cacheDialog}`}
        onClose={() => setConfirmation(undefined)}
      >
        <div className={styles.dialogHead}>
          <h2 id="cache-heading">Cached data</h2>
          <button
            type="button"
            aria-label="Close cache manager"
            ref={closeButton}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p>Downloaded tiles are saved in this browser for later visits.</p>
        {confirmation ? (
          <>
            <p>
              {confirmation === "all"
                ? "Clear all saved tiles?"
                : `Clear all saved tiles in ${tileCacheSections[confirmation]}?`}
            </p>
            <div className={styles.cacheActions}>
              <button
                type="button"
                className={styles.cacheButton}
                ref={(button) => button?.focus()}
                onClick={() => {
                  setConfirmation(undefined);
                  closeButton.current?.focus();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.cacheButton}
                onClick={() => {
                  setConfirmation(undefined);
                  closeButton.current?.focus();
                  void refresh(
                    confirmation === "all" ? {} : { section: confirmation },
                  );
                }}
              >
                Clear tiles
              </button>
            </div>
          </>
        ) : null}
        <div hidden={!!confirmation}>
          <div className={styles.cacheActions}>
            <strong>{tiles ? inventory(tiles) : "Browser storage"}</strong>
            <button
              type="button"
              className={styles.cacheButton}
              disabled={busy}
              onClick={() => void refresh()}
            >
              Refresh
            </button>
            <button
              type="button"
              className={styles.cacheButton}
              disabled={busy || !tiles?.length}
              onClick={() => setConfirmation("all")}
            >
              Clear all
            </button>
          </div>
          <div className={styles.cacheStatus} role="status">
            {busy ? "Updating cache…" : notice}
          </div>
          {tiles &&
            (Object.keys(tileCacheSections) as TileCacheSection[]).map(
              (section) => (
                <CacheSection
                  key={section}
                  section={section}
                  tiles={tiles.filter((tile) => tile.section === section)}
                  busy={busy}
                  onClear={() => setConfirmation(section)}
                  onRemove={({ id }) => void refresh({ section, id })}
                />
              ),
            )}
        </div>
      </dialog>
    </>
  );
}
