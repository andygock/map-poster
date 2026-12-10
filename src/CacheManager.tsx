import {
  ArrowLeft,
  Database,
  Image,
  Minus,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { useSearch } from "wouter/use-browser-location";
import { CacheCoverageMap } from "./CacheCoverageMap";
import {
  coordinateLabel,
  describeCache,
  fitCoverage,
  type GeoBounds,
  loadPlaceReference,
  minimumCoverageSpan,
  type PlaceReference,
  panCoverage,
  worldBounds,
  zoomCoverage,
} from "./cacheGeography";
import styles from "./cacheManager.module.css";
import {
  type CoverageSelection,
  selectCoverageTiles,
  wholeCoverage,
} from "./cacheSelection";
import {
  type CachedTile,
  type CacheRemoval,
  clearCachedTiles,
  listCachedTiles,
  type TileCacheSection,
  tileCacheSections,
} from "./tileCache";

const sections = ["vector", "terrain"] as const;
const storageUnits = ["B", "kB", "MB", "GB", "TB"] as const;
const number = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

function storageSize(bytes: number) {
  let amount = bytes;
  let unit = 0;
  // Promote values that would round to 1,000 at the displayed precision.
  while (amount >= 999.95 && unit < storageUnits.length - 1) {
    amount /= 1_000;
    unit++;
  }
  return `${number.format(amount)} ${storageUnits[unit]}`;
}

function tileCount(count: number) {
  return `${number.format(count)} ${count === 1 ? "tile" : "tiles"}`;
}

function summarise(tiles: CachedTile[]) {
  return `${tileCount(tiles.length)} · ${storageSize(storedBytes(tiles))}`;
}

function storedBytes(tiles: CachedTile[]) {
  return tiles.reduce((sum, tile) => sum + tile.bytes, 0);
}

export function CacheManager() {
  const search = useSearch();
  const [tiles, setTiles] = useState<CachedTile[]>([]);
  const [places, setPlaces] = useState<PlaceReference[]>([]);
  const [placeError, setPlaceError] = useState(false);
  const [busy, setBusy] = useState(true);
  const [removing, setRemoving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [section, setSection] = useState<TileCacheSection | "all">("all");
  const [level, setLevel] = useState("");
  const [area, setArea] = useState("");
  const [fit, setFit] = useState(false);
  const [viewportBounds, setViewportBounds] = useState<GeoBounds>();
  const [selectedId, setSelectedId] = useState("");
  const [coverageSelection, setCoverageSelection] =
    useState<CoverageSelection>();
  const [cascade, setCascade] = useState(false);

  const refresh = useCallback(async (scope?: CacheRemoval) => {
    setBusy(true);
    setRemoving(!!scope);
    setNotice("");
    try {
      if (scope) await clearCachedTiles(scope);
      setCoverageSelection(undefined);
    } catch {
      setNotice("Could not remove the selected tiles. Try again.");
      setBusy(false);
      return;
    }
    setRemoving(false);
    try {
      const records = await listCachedTiles();
      setTiles(records.sort((a, b) => b.savedAt - a.savedAt));
      setLoadError(false);
      if (scope) setNotice("Cached tiles removed.");
    } catch {
      setLoadError(true);
      setNotice("Could not read browser storage. Try refreshing.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const title = document.title;
    document.title = "Tile cache · Atlas Press";
    void refresh();
    void loadPlaceReference(controller.signal)
      .then((reference) => {
        if (!controller.signal.aborted) setPlaces(reference);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlaceError(true);
      });
    return () => {
      controller.abort();
      document.title = title;
    };
  }, [refresh]);

  const located = useMemo(() => describeCache(tiles, places), [tiles, places]);
  const sourceTiles = useMemo(
    () =>
      located.filter(
        (entry) => section === "all" || entry.tile.section === section,
      ),
    [located, section],
  );
  const levels = new Map<number, CachedTile[]>();
  for (const { coverage, tile } of sourceTiles) {
    const entries = levels.get(coverage.zoom);
    if (entries) entries.push(tile);
    else levels.set(coverage.zoom, [tile]);
  }
  if (level && !levels.has(Number(level))) levels.set(Number(level), []);
  const atLevel = useMemo(
    () =>
      sourceTiles.filter(
        ({ coverage }) => !level || coverage.zoom === Number(level),
      ),
    [sourceTiles, level],
  );
  const areas = new Map<string, { count: number; bytes: number }>();
  for (const entry of atLevel) {
    const current = areas.get(entry.area) ?? { count: 0, bytes: 0 };
    current.count++;
    current.bytes += entry.tile.bytes;
    areas.set(entry.area, current);
  }
  const locations = [...areas].sort(
    ([a, first], [b, second]) =>
      second.count - first.count || a.localeCompare(b, "en-AU"),
  );
  const matches = useMemo(
    () => (area ? atLevel.filter((entry) => entry.area === area) : atLevel),
    [atLevel, area],
  );
  const selected = matches.find(({ tile }) => selectedId === tile.id);
  const baseBounds = useMemo(
    () => (fit ? fitCoverage(selected ? [selected] : matches) : worldBounds),
    [fit, selected, matches],
  );
  const bounds = viewportBounds ?? baseBounds;
  const longitudeSpan = bounds.east - bounds.west;
  const zoomMap = useCallback(
    (anchor: { x: number; y: number }, factor: number) => {
      setViewportBounds((current) => {
        const previous = current ?? baseBounds;
        const next = zoomCoverage(previous, anchor, factor);
        return next === previous ? current : next;
      });
      setCoverageSelection(undefined);
    },
    [baseBounds],
  );
  const panMap = useCallback(
    (delta: { x: number; y: number }) => {
      setViewportBounds((current) => {
        const previous = current ?? baseBounds;
        const next = panCoverage(previous, delta);
        return next === previous ? current : next;
      });
      setCoverageSelection(undefined);
    },
    [baseBounds],
  );
  const picked =
    coverageSelection &&
    selectCoverageTiles(coverageSelection, bounds, matches, located, selected);
  const forRemoval = cascade ? picked?.cascade : picked?.top;
  const previewTile = picked?.top.length === 1 ? picked.top[0] : undefined;
  const canClear = !busy && !loadError;

  function resetMapView() {
    setSelectedId("");
    setCoverageSelection(undefined);
    setViewportBounds(undefined);
  }

  function changeSection(next: typeof section) {
    setSection(next);
    resetMapView();
  }

  function changeLevel(next: string) {
    setLevel(next);
    resetMapView();
  }

  function changeArea(next: string) {
    setArea(next);
    setFit(!!next);
    resetMapView();
  }

  return (
    <>
      <header className={styles.header}>
        <Link
          href={`/${search}`}
          className={styles.back}
          onClick={() => window.scrollTo(0, 0)}
        >
          <ArrowLeft size={16} /> Back to studio
        </Link>
        <span>Atlas Press</span>
      </header>
      <main className={styles.main}>
        <div className={styles.pageTitle}>
          <div>
            <h1>Tile cache</h1>
            <p>
              Browse map, building and elevation tiles saved in this browser.
            </p>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void refresh()}
            >
              <RefreshCw size={15} /> Refresh
            </button>
            {section !== "all" && (
              <button
                type="button"
                disabled={!canClear || !sourceTiles.length}
                onClick={() => void refresh({ section })}
              >
                Clear section
              </button>
            )}
            <button
              type="button"
              disabled={!canClear || !tiles.length}
              onClick={() => void refresh({ all: true })}
            >
              Clear all
            </button>
          </div>
        </div>
        <div className={styles.status} role="status">
          {busy
            ? removing
              ? "Removing saved tiles…"
              : "Reading saved tiles…"
            : notice}
        </div>
        <section className={styles.sources} aria-label="Tile sources">
          {(["all", ...sections] as const).map((source) => {
            const records =
              source === "all"
                ? tiles
                : tiles.filter((tile) => tile.section === source);
            return (
              <button
                type="button"
                key={source}
                aria-pressed={source === section}
                onClick={() => changeSection(source)}
              >
                <strong>
                  {source === "all" ? "All tiles" : tileCacheSections[source]}
                </strong>
                <span>{summarise(records)}</span>
              </button>
            );
          })}
        </section>
        <div className={styles.workspace}>
          <section
            id="cache-coverage"
            className={styles.panel}
            aria-labelledby="cache-coverage-heading"
          >
            <div className={styles.panelHeader}>
              <div>
                <h2 id="cache-coverage-heading" tabIndex={-1}>
                  Geographic coverage
                </h2>
                <p>{selected ? selected.area : tileCount(matches.length)}</p>
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  aria-pressed={!fit && !viewportBounds}
                  onClick={() => {
                    setFit(false);
                    setSelectedId("");
                    setCoverageSelection(undefined);
                    setViewportBounds(undefined);
                  }}
                >
                  World
                </button>
                <button
                  type="button"
                  aria-pressed={fit && !selected && !viewportBounds}
                  disabled={!matches.length}
                  onClick={() => {
                    setFit(true);
                    setSelectedId("");
                    setCoverageSelection(undefined);
                    setViewportBounds(undefined);
                  }}
                >
                  Fit results
                </button>
                <button
                  type="button"
                  aria-label="Zoom coverage map out"
                  disabled={longitudeSpan >= 360}
                  onClick={() => zoomMap({ x: 0.5, y: 0.5 }, 1.5)}
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Zoom coverage map in"
                  disabled={longitudeSpan <= minimumCoverageSpan * 1.000001}
                  onClick={() => zoomMap({ x: 0.5, y: 0.5 }, 1 / 1.5)}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
            <CacheCoverageMap
              places={places}
              tiles={matches}
              bounds={bounds}
              showPreviews={fit || !!viewportBounds}
              selected={selected}
              selection={coverageSelection}
              onSelect={setCoverageSelection}
              onZoom={zoomMap}
              onPan={panMap}
            />
            <div className={styles.mapSelectionActions}>
              <p role="status">
                {picked
                  ? `${tileCount(forRemoval?.length ?? 0)} selected · ${storageSize(storedBytes(forRemoval ?? []))}`
                  : "Scroll to zoom. Middle-drag to pan. Drag to select tiles."}
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={!matches.length}
                  onClick={() => setCoverageSelection(wholeCoverage)}
                >
                  Select view
                </button>
                {picked && (
                  <>
                    {previewTile && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(previewTile.id);
                          setFit(true);
                          setViewportBounds(undefined);
                          setCoverageSelection(undefined);
                        }}
                      >
                        <Image size={14} /> Preview tile
                      </button>
                    )}
                    <label className={styles.cascade}>
                      <input
                        type="checkbox"
                        checked={cascade}
                        onChange={(event) =>
                          setCascade(event.currentTarget.checked)
                        }
                      />
                      Include overlapping tiles underneath
                    </label>
                    <button
                      type="button"
                      onClick={() => setCoverageSelection(undefined)}
                    >
                      Clear selection
                    </button>
                    <button
                      type="button"
                      disabled={!canClear || !forRemoval?.length}
                      onClick={() =>
                        forRemoval?.length &&
                        void refresh({ tiles: forRemoval })
                      }
                    >
                      Delete selected
                    </button>
                  </>
                )}
              </div>
              {picked && cascade && (
                <p>
                  Includes overlapping tiles from other sources or zoom levels,
                  even when filtered out.
                </p>
              )}
            </div>
            {selected && (
              <p className={styles.mapCaption}>
                Tile {selected.tile.coordinates} · South-west{" "}
                {coordinateLabel(
                  selected.coverage.south,
                  selected.coverage.west,
                  5,
                )}
                {" · North-east "}
                {coordinateLabel(
                  selected.coverage.north,
                  selected.coverage.east,
                  5,
                )}
              </p>
            )}
            <p className={styles.legend}>
              <span>
                <i /> Maps and buildings
              </span>
              <span>
                <i /> Terrain elevation
              </span>
              <span>
                <i /> GeoNames reference places
              </span>
            </p>
            {placeError && (
              <p className={styles.message}>
                Place names are unavailable. Tile coordinates and coverage are
                still shown.
              </p>
            )}
          </section>
          <div className={styles.sidePanels}>
            <section
              className={styles.panel}
              aria-labelledby="cache-levels-heading"
            >
              <div className={styles.panelHeader}>
                <div>
                  <h2 id="cache-levels-heading">Stored zoom levels</h2>
                  <p>Higher levels cover smaller areas in finer detail.</p>
                </div>
              </div>
              {levels.size ? (
                <div className={styles.levels}>
                  <button
                    type="button"
                    aria-pressed={!level}
                    onClick={() => changeLevel("")}
                  >
                    <strong>All levels</strong>
                    <span>{tileCount(sourceTiles.length)}</span>
                  </button>
                  {[...levels]
                    .sort(([a], [b]) => a - b)
                    .map(([zoom, records]) => (
                      <button
                        type="button"
                        key={zoom}
                        aria-pressed={level === String(zoom)}
                        onClick={() => changeLevel(String(zoom))}
                      >
                        <strong>Level {zoom}</strong>
                        <span>{summarise(records)}</span>
                      </button>
                    ))}
                </div>
              ) : (
                <p className={styles.message}>
                  {busy
                    ? "Reading zoom levels…"
                    : "No zoom levels in this selection."}
                </p>
              )}
            </section>
            {(locations.length > 0 || area) && (
              <section
                className={styles.panel}
                aria-labelledby="cache-locations-heading"
              >
                <div className={styles.panelHeader}>
                  <div>
                    <h2 id="cache-locations-heading">Cached locations</h2>
                    <p>Choose a location to see its coverage.</p>
                  </div>
                </div>
                <div className={styles.levels}>
                  {area && (
                    <button type="button" onClick={() => changeArea("")}>
                      All locations
                    </button>
                  )}
                  {locations.map(([name, { count, bytes }]) => (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={area === name}
                      onClick={() => changeArea(area === name ? "" : name)}
                    >
                      <strong>{name}</strong>
                      <span>
                        {tileCount(count)} · {storageSize(bytes)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
        <footer className={styles.footer}>
          <Database size={14} /> Tile bounds show the cached area. Nearby place
          names are approximate.{" "}
          <a href={`${import.meta.env.BASE_URL}maps/ATTRIBUTION.txt`}>
            Place data credits
          </a>
        </footer>
      </main>
    </>
  );
}
