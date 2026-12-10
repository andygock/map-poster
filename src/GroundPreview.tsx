import { memo, useEffect, useMemo, useState } from "react";
import { startActivity } from "./ActivityStatus";
import type { GroundTileReply, GroundTileRequest } from "./groundWorker";
import type { TileSource } from "./mapProgress";
import type { City } from "./maps";
import { isTwoColourTheme, type Theme } from "./palette";
import {
  distanceZoom,
  horizonStops,
  reliefFraming,
  reliefProjection,
} from "./reliefProjection";
import type { Camera } from "./useBuildingView";

let nextId = 0;
type ReportPreview = (id: number, source?: TileSource | "checking") => void;

const GroundTile = memo(function GroundTile({
  worker,
  theme,
  zoom,
  x,
  y,
  left,
  top,
  report,
}: {
  worker: Worker;
  theme: Theme;
  zoom: number;
  x: number;
  y: number;
  left: number;
  top: number;
  report: ReportPreview;
}) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const id = ++nextId;
    let imageUrl: string | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const request = () => {
      report(id, "checking");
      worker.postMessage({
        id,
        theme,
        position: { zoom, x, y },
      } satisfies GroundTileRequest);
    };
    function receive({ data }: MessageEvent<GroundTileReply>) {
      if (data.id !== id) return;
      if ("source" in data) {
        report(id, data.source);
        return;
      }
      report(id);
      if (!data.blob) {
        retry = setTimeout(request, 5000);
        return;
      }
      imageUrl = URL.createObjectURL(data.blob);
      setUrl(imageUrl);
    }
    const failure = () => report(id);
    setUrl(undefined);
    worker.addEventListener("message", receive);
    worker.addEventListener("error", failure);
    request();
    return () => {
      worker.removeEventListener("message", receive);
      worker.removeEventListener("error", failure);
      worker.postMessage({ id, abort: true } satisfies GroundTileRequest);
      clearTimeout(retry);
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      report(id);
    };
  }, [worker, theme, zoom, x, y, report]);
  return url ? (
    <image href={url} x={left} y={top} width="1" height="1" />
  ) : null;
});

export function GroundPreview({
  centre,
  camera,
  widthMetres,
  height,
  theme,
}: {
  centre: City;
  camera: Camera;
  widthMetres: number;
  height: number;
  theme: Theme;
}) {
  const [worker, setWorker] = useState<Worker>();
  const report = useMemo<ReportPreview>(() => {
    const pending = new Map<number, TileSource | "checking">();
    let task: ReturnType<typeof startActivity> | undefined;
    return (id, source) => {
      if (source) pending.set(id, source);
      else if (!pending.delete(id)) return;

      if (!pending.size) {
        task?.finish();
        task = undefined;
        return;
      }
      const sources = [...pending.values()];
      const remote = sources.filter((value) => value === "network").length;
      const cached = sources.filter((value) => value === "cache").length;
      const title = remote
        ? "Downloading ground preview"
        : cached
          ? "Reading ground preview from cache"
          : "Checking ground preview cache";
      const detail =
        [cached ? `${cached} cached` : "", remote ? `${remote} remote` : ""]
          .filter(Boolean)
          .join(" · ") || "Finding tiles";
      if (task) task.update(detail, title);
      else task = startActivity(title, detail, -1);
    };
  }, []);
  useEffect(() => {
    const renderer = new Worker(new URL("./groundWorker.ts", import.meta.url), {
      type: "module",
    });
    setWorker(renderer);
    return () => renderer.terminate();
  }, []);
  const latitude = (Math.max(-85, Math.min(85, centre.lat)) * Math.PI) / 180;
  const circumference = 40_075_016.686 * Math.cos(latitude);
  const { east, south, ground } = reliefProjection(
    camera.bearing,
    camera.pitch,
  );
  const { originY, horizon, skyline, distantGround, distantOriginY } =
    reliefFraming(height, ground);
  const tileMetres = camera.pitch > 70 ? Math.max(950, widthMetres / 2) : 950;
  const zoom = Math.min(14, Math.floor(Math.log2(circumference / tileMetres)));
  function strip(
    top: number,
    bottom: number,
    targetY: number,
    ground: number,
    zoom: number,
  ) {
    const count = 2 ** zoom;
    const x = ((centre.lon + 180) / 360) * count;
    const y = ((1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2) * count;
    const originX = Math.floor(x),
      originY = Math.floor(y);
    const scale = ((circumference / count) * 1000) / widthMetres;
    const groundHeight = bottom - top;
    const depthOffset = ((bottom + top) / 2 - targetY) / (ground * scale);
    const midX = x - south * depthOffset,
      midY = y + east * depthOffset;
    // Invert the tilted viewport to find the north-up tiles its four corners span.
    const halfX =
      (Math.abs(east) * 1000 + (Math.abs(south) * groundHeight) / ground) /
      (2 * scale);
    const halfY =
      (Math.abs(south) * 1000 + (Math.abs(east) * groundHeight) / ground) /
      (2 * scale);
    const tileRadius = (Math.abs(east) + Math.abs(south)) / 2;
    const tiles = [];
    if (worker) {
      for (
        let ty = Math.max(0, Math.floor(midY - halfY));
        ty <= Math.min(count - 1, Math.floor(midY + halfY));
        ty++
      ) {
        for (
          let tx = Math.floor(midX - halfX);
          tx <= Math.floor(midX + halfX);
          tx++
        ) {
          // The bounding rectangle includes off-screen tiles near a diagonal bearing.
          const dx = tx + 0.5 - midX,
            dy = ty + 0.5 - midY;
          if (
            Math.abs(east * dx + south * dy) > 500 / scale + tileRadius ||
            Math.abs(east * dy - south * dx) >
              groundHeight / (2 * scale * ground) + tileRadius
          )
            continue;
          tiles.push(
            <GroundTile
              key={`${zoom}/${tx}/${ty}`}
              worker={worker}
              theme={theme}
              zoom={zoom}
              x={tx}
              y={ty}
              left={tx - originX}
              top={ty - originY}
              report={report}
            />,
          );
        }
      }
    }
    return (
      <svg
        aria-hidden="true"
        overflow="hidden"
        y={top}
        width="1000"
        height={groundHeight}
        viewBox={`0 ${top} 1000 ${groundHeight}`}
      >
        <g
          transform={`translate(500 ${targetY}) matrix(${east * scale} ${-south * scale * ground} ${south * scale} ${east * scale * ground} 0 0) translate(${originX - x} ${originY - y})`}
        >
          {tiles}
        </g>
      </svg>
    );
  }
  return (
    <g data-ground-preview="">
      {horizon > 0 && (
        <>
          <rect width="1000" height={skyline} fill={theme.paper} />
          {strip(
            skyline,
            horizon,
            distantOriginY,
            distantGround,
            distanceZoom(zoom, circumference, widthMetres),
          )}
        </>
      )}
      {strip(horizon, height, originY, ground, zoom)}
      {horizon > 0 && !isTwoColourTheme(theme) && (
        <>
          <defs>
            <linearGradient id="preview-atmosphere" x2="0" y2="1">
              {horizonStops(height, horizon, skyline).map(
                ({ name, y, sky, opacity }) => (
                  <stop
                    key={name}
                    offset={y}
                    stopColor={sky ? theme.ink : theme.paper}
                    stopOpacity={opacity}
                  />
                ),
              )}
            </linearGradient>
          </defs>
          <rect width="1000" height={height} fill="url(#preview-atmosphere)" />
        </>
      )}
    </g>
  );
}
