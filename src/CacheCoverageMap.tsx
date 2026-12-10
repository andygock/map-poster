import { type PointerEvent, useEffect, useRef, useState } from "react";
import {
  type GeoBounds,
  type LocatedTile,
  latitudeAtTileRow,
  type PlaceReference,
  type TileCoverage,
} from "./cacheGeography";
import styles from "./cacheManager.module.css";
import { type CoverageSelection, coverageStack } from "./cacheSelection";
import { renderCachedTilePreview, tilePreviewSize } from "./cacheTilePreview";

const worldLabels = new Set([
  "Buenos Aires",
  "Cape Town",
  "Cairo",
  "Delhi",
  "London",
  "Mexico City",
  "New York City",
  "Singapore",
  "Sydney",
  "Tokyo",
]);

function canvasPoint(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
  };
}

export function CacheCoverageMap({
  places,
  tiles,
  bounds,
  showPreviews,
  selected,
  selection,
  onSelect,
  onZoom,
  onPan,
}: {
  places: PlaceReference[];
  tiles: LocatedTile[];
  bounds: GeoBounds;
  showPreviews: boolean;
  selected?: LocatedTile;
  selection?: CoverageSelection;
  onSelect: (selection: CoverageSelection) => void;
  onZoom: (anchor: { x: number; y: number }, factor: number) => void;
  onPan: (delta: { x: number; y: number }) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number }>(null);
  const panPoint = useRef<{ clientX: number; clientY: number }>(null);
  const [panning, setPanning] = useState(false);
  const [draft, setDraft] = useState<CoverageSelection>();
  const selectedKey =
    selected && `${selected.tile.id}:${selected.tile.savedAt}`;
  const [previewStatus, setPreviewStatus] = useState<{
    key: string;
    caption: string;
  }>();
  const [coverageStatus, setCoverageStatus] = useState<{
    bounds: GeoBounds;
    tiles: LocatedTile[];
    caption: string;
  }>();

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const onWheel = (event: WheelEvent) => {
      if (start.current || panPoint.current || event.ctrlKey || !event.deltaY)
        return;
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? target.clientHeight
            : 1;
      const offset = Math.max(-180, Math.min(180, event.deltaY * unit));
      onZoom(
        canvasPoint(target, event.clientX, event.clientY),
        Math.exp(offset * 0.0025),
      );
    };
    target.addEventListener("wheel", onWheel, { passive: false });
    return () => target.removeEventListener("wheel", onWheel);
  }, [onZoom]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { width, height } = context.canvas;
    const span = bounds.east - bounds.west;
    const centre = (bounds.east + bounds.west) / 2;
    const x = (longitude: number) => ((longitude - bounds.west) / span) * width;
    const y = (latitude: number) =>
      ((bounds.north - latitude) / (bounds.north - bounds.south)) * height;
    const longitudeNearCentre = (longitude: number) =>
      longitude + 360 * Math.round((centre - longitude) / 360);

    function paintBackdrop() {
      if (!context) return;
      context.setLineDash([]);
      context.fillStyle = "#f5f6f6";
      context.fillRect(0, 0, width, height);
      const interval =
        [0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 10, 30].find(
          (step) => span / step <= 12,
        ) ?? 30;
      context.strokeStyle = "#daddde";
      context.lineWidth = 1;
      context.beginPath();
      for (
        let lon = Math.ceil(bounds.west / interval) * interval;
        lon < bounds.east;
        lon += interval
      ) {
        context.moveTo(x(lon), 0);
        context.lineTo(x(lon), height);
      }
      for (
        let lat = Math.ceil(bounds.south / interval) * interval;
        lat < bounds.north;
        lat += interval
      ) {
        context.moveTo(0, y(lat));
        context.lineTo(width, y(lat));
      }
      context.stroke();

      context.fillStyle = "#b7bec0";
      for (const [, lat, lon, , population] of places) {
        const px = x(longitudeNearCentre(lon));
        const py = y(lat);
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        const dot = population >= 500_000 ? 3 : 1.4;
        context.fillRect(px, py, dot, dot);
      }
      context.fillStyle = "#5d6668";
      context.font = "15px sans-serif";
      if (span === 360) {
        for (const [name, lat, lon] of places) {
          if (worldLabels.has(name))
            context.fillText(name, x(longitudeNearCentre(lon)) + 5, y(lat) - 5);
        }
      }
      const label = (angle: number, positive: string, negative: string) =>
        angle === 0
          ? "0°"
          : `${Math.abs(Number(angle.toFixed(3)))}° ${angle > 0 ? positive : negative}`;
      for (
        let lon = Math.ceil(bounds.west / interval) * interval;
        lon < bounds.east - interval * 0.35;
        lon += interval
      ) {
        context.fillText(
          label(lon - 360 * Math.floor((lon + 180) / 360), "E", "W"),
          x(lon) + 5,
          height - 8,
        );
      }
      for (
        let lat = Math.ceil(bounds.south / interval) * interval;
        lat < bounds.north;
        lat += interval
      ) {
        if (y(lat) < height - 22)
          context.fillText(label(lat, "N", "S"), 6, y(lat) + 15);
      }
    }

    function tileRects(coverage: TileCoverage, minimum = 0) {
      const shift = longitudeNearCentre(coverage.lon) - coverage.lon;
      const rectWidth = Math.max(minimum, x(coverage.east) - x(coverage.west));
      const rectHeight = Math.max(
        minimum,
        y(coverage.south) - y(coverage.north),
      );
      const px = x(coverage.lon + shift) - rectWidth / 2;
      const py = (y(coverage.north) + y(coverage.south) - rectHeight) / 2;
      if (py >= height || py + rectHeight <= 0) return [];
      return [-360, 0, 360]
        .map((offset) => ({
          x: px + (offset / span) * width,
          y: py,
          width: rectWidth,
          height: rectHeight,
        }))
        .filter((rect) => rect.x < width && rect.x + rect.width > 0);
    }

    function paintTile({ tile, coverage }: LocatedTile, highlight = false) {
      if (!context) return;
      context.lineWidth = highlight ? 3 : 1.5;
      const terrain = tile.section === "terrain";
      context.fillStyle = terrain ? "#d9e0e2" : "#c2cbce";
      context.strokeStyle = highlight
        ? "#111111"
        : terrain
          ? "#4d636a"
          : "#263337";
      context.setLineDash(terrain && !highlight ? [4, 2] : []);
      for (const rect of tileRects(coverage, 4)) {
        if (!showPreviews)
          context.fillRect(rect.x, rect.y, rect.width, rect.height);
        context.strokeRect(rect.x, rect.y, rect.width, rect.height);
      }
    }

    paintBackdrop();
    const stack = coverageStack(tiles, selected);
    for (const entry of stack) paintTile(entry, entry === selected);
    if (!showPreviews) return;

    const controller = new AbortController();
    const candidates: {
      entry: LocatedTile;
      rects: ReturnType<typeof tileRects>;
      size: number;
    }[] = [];
    const ordered = selected ? [selected] : [...stack].reverse();
    for (const entry of ordered) {
      const rects = tileRects(entry.coverage).filter(
        (rect) => selected || Math.min(rect.width, rect.height) >= 24,
      );
      if (!rects.length) continue;
      const size = tilePreviewSize(
        Math.max(...rects.map((rect) => Math.max(rect.width, rect.height))),
      );
      candidates.push({ entry, rects, size });
    }
    candidates.reverse();
    if (!candidates.length) return;

    const rendered = new Map<
      LocatedTile,
      { rects: ReturnType<typeof tileRects>; image: HTMLCanvasElement }
    >();

    function paintRenderedTiles() {
      if (!context || !rendered.size) return;
      paintBackdrop();
      for (const entry of stack) {
        const preview = rendered.get(entry);
        if (!preview) {
          paintTile(entry);
          continue;
        }
        const zoom = entry.coverage.zoom;
        const row = Number(entry.tile.coordinates.split("/")[2]);
        for (const rect of preview.rects) {
          if (zoom >= 8) {
            context.drawImage(
              preview.image,
              rect.x,
              rect.y,
              rect.width,
              rect.height,
            );
          } else {
            // Wide Mercator tiles need latitude bands to align with the geographic map.
            for (let start = 0; start < preview.image.height; start += 8) {
              const end = Math.min(start + 8, preview.image.height);
              const top = y(
                latitudeAtTileRow(
                  row + start / preview.image.height,
                  2 ** zoom,
                ),
              );
              const bottom = y(
                latitudeAtTileRow(row + end / preview.image.height, 2 ** zoom),
              );
              context.drawImage(
                preview.image,
                0,
                start,
                preview.image.width,
                end - start,
                rect.x,
                top,
                rect.width,
                bottom - top,
              );
            }
          }
          context.strokeStyle = "#263337";
          context.lineWidth = selected ? 3 : 1;
          context.setLineDash([]);
          context.strokeRect(rect.x, rect.y, rect.width, rect.height);
        }
      }
    }

    async function paintPreviews() {
      if (!selectedKey)
        setCoverageStatus({
          bounds,
          tiles,
          caption: "Reading tile previews from cache…",
        });
      for (let index = 0; index < candidates.length; index += 4) {
        controller.signal.throwIfAborted();
        const previews = await Promise.allSettled(
          candidates.slice(index, index + 4).map(async (candidate) => ({
            ...candidate,
            preview: await renderCachedTilePreview(
              candidate.entry.tile,
              controller.signal,
              candidate.size,
            ),
          })),
        );
        controller.signal.throwIfAborted();
        for (const result of previews) {
          if (result.status === "rejected" || !result.value.preview) {
            if (selectedKey)
              setPreviewStatus({
                key: selectedKey,
                caption:
                  result.status === "rejected"
                    ? "Could not preview this saved tile."
                    : "This tile is no longer saved.",
              });
            continue;
          }
          const { entry, rects, preview } = result.value;
          if (selectedKey)
            setPreviewStatus({ key: selectedKey, caption: preview.caption });
          rendered.set(entry, { rects, image: preview.image });
        }
        // Show early results, then repaint periodically in the original layer order.
        const completed = Math.min(index + 4, candidates.length);
        if (index % 16 === 0 || completed === candidates.length) {
          paintRenderedTiles();
          if (!selectedKey) {
            const caption =
              completed < candidates.length
                ? `Reading tile previews from cache · ${completed} / ${candidates.length}`
                : `${rendered.size} / ${candidates.length} tile previews shown from cache`;
            setCoverageStatus({ bounds, tiles, caption });
          }
        }
      }
    }
    const timer = setTimeout(() => {
      void paintPreviews().catch(() => {
        if (selectedKey && !controller.signal.aborted)
          setPreviewStatus({
            key: selectedKey,
            caption: "Could not preview this saved tile.",
          });
      });
    }, 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [bounds, places, tiles, showPreviews, selected, selectedKey]);

  function selectionTo(event: PointerEvent<HTMLCanvasElement>) {
    if (!start.current) return undefined;
    const { x, y } = canvasPoint(
      event.currentTarget,
      event.clientX,
      event.clientY,
    );
    const { x: originX, y: originY } = start.current;
    const minimum = 0.003;
    return {
      left: Math.max(0, Math.min(x, originX - minimum)),
      top: Math.max(0, Math.min(y, originY - minimum)),
      right: Math.min(1, Math.max(x, originX + minimum)),
      bottom: Math.min(1, Math.max(y, originY + minimum)),
    };
  }

  function cancelDrag() {
    start.current = null;
    panPoint.current = null;
    setPanning(false);
    setDraft(undefined);
  }

  const rectangle = draft ?? selection;

  return (
    <>
      <div className={styles.mapSurface}>
        <canvas
          ref={canvas}
          width={1200}
          height={600}
          className={
            panning ? `${styles.map} ${styles.mapPanning}` : styles.map
          }
          role="img"
          aria-label={
            selected
              ? `Cached tile ${selected.tile.coordinates} near ${selected.area}`
              : `Geographic coverage of ${tiles.length} matching cached tiles`
          }
          onPointerDown={(event) => {
            if (!event.isPrimary || (event.button !== 0 && event.button !== 1))
              return;
            event.currentTarget.setPointerCapture(event.pointerId);
            if (event.button === 1) {
              event.preventDefault();
              panPoint.current = {
                clientX: event.clientX,
                clientY: event.clientY,
              };
              setPanning(true);
              return;
            }
            start.current = canvasPoint(
              event.currentTarget,
              event.clientX,
              event.clientY,
            );
            setDraft(selectionTo(event));
          }}
          onPointerMove={(event) => {
            if (!event.isPrimary) return;
            const last = panPoint.current;
            if (last) {
              const dx = event.clientX - last.clientX;
              const dy = event.clientY - last.clientY;
              panPoint.current = {
                clientX: event.clientX,
                clientY: event.clientY,
              };
              if (dx || dy)
                onPan({
                  x: dx / event.currentTarget.clientWidth,
                  y: dy / event.currentTarget.clientHeight,
                });
              return;
            }
            if (start.current) setDraft(selectionTo(event));
          }}
          onPointerUp={(event) => {
            if (!event.isPrimary) return;
            const next = selectionTo(event);
            cancelDrag();
            if (next) onSelect(next);
          }}
          onLostPointerCapture={cancelDrag}
          onMouseDown={(event) => {
            if (event.button === 1) event.preventDefault();
          }}
          onAuxClick={(event) => {
            if (event.button === 1) event.preventDefault();
          }}
        />
        {rectangle && (
          <div
            className={styles.mapSelection}
            style={{
              left: `${rectangle.left * 100}%`,
              top: `${rectangle.top * 100}%`,
              width: `${(rectangle.right - rectangle.left) * 100}%`,
              height: `${(rectangle.bottom - rectangle.top) * 100}%`,
            }}
          />
        )}
      </div>
      {selectedKey ? (
        <p className={styles.mapCaption} role="status">
          {previewStatus?.key === selectedKey
            ? previewStatus.caption
            : "Reading tile from cache…"}
        </p>
      ) : showPreviews &&
        coverageStatus?.bounds === bounds &&
        coverageStatus.tiles === tiles ? (
        <p className={styles.mapCaption} role="status">
          {coverageStatus.caption}
        </p>
      ) : null}
    </>
  );
}
