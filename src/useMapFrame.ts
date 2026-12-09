import { useCallback, useEffect, useMemo, useState } from "react";
import { startActivity } from "./ActivityStatus";
import { type City, loadMap, type MapGeometry, mapWidthMetres } from "./maps";

const circumference = 40_075_016.686;
export const minimumZoom = 0.1;
export const maximumZoom = 8;
const homeView = { x: 0, y: 0, zoom: 1 };
type View = typeof homeView;
type Frame = { x: number; y: number; scale: number };
type Loaded = Frame & { id: string; geometry: MapGeometry };

/** Camera offsets use the same Mercator units as the original 1000-wide city map. */
export function useMapFrame(city: City, enabled = true) {
  const [view, setView] = useState<View>(homeView);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dragging, setDragging] = useState(false);
  const baseWidth = mapWidthMetres(city);
  const latitude = (city.lat * Math.PI) / 180;
  const unit = baseWidth / (circumference * Math.cos(latitude) * 1000);
  const originY = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2;
  const frame = loaded?.id === city.id ? loaded : null;
  const target = useMemo(() => {
    const scale = 1 / view.zoom;
    if (
      frame &&
      Math.abs(view.x - frame.x) + 500 * scale <= 500 * frame.scale + 0.001 &&
      Math.abs(view.y - frame.y) + 400 * scale <= 400 * frame.scale + 0.001 &&
      frame.scale <= scale * 2.6
    )
      return null;
    if (
      Math.abs(view.x) + 500 * scale <= 500.001 &&
      Math.abs(view.y) + 400 * scale <= 400.001 &&
      scale >= 0.38
    )
      return homeView;
    // Fetch a margin around the viewport so small drags reuse the same geometry.
    return { x: view.x, y: view.y, zoom: view.zoom / 1.45 };
  }, [view, frame]);
  const centreAt = useCallback(
    (x: number, y: number) => ({
      lat:
        (Math.atan(Math.sinh(Math.PI * (1 - 2 * (originY + y * unit)))) * 180) /
        Math.PI,
      lon: ((((city.lon + x * unit * 360 + 540) % 360) + 360) % 360) - 180,
    }),
    [city.lon, originY, unit],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: an explicit retry reissues the current frame.
  useEffect(() => {
    setFailed(false);
    if (!enabled || !target || dragging) return;
    const ac = new AbortController();
    const task = startActivity("Loading map", city.city);
    const timer = setTimeout(
      async () => {
        const centre = centreAt(target.x, target.y);
        try {
          const original = target === homeView;
          const geometry = await loadMap(
            original ? city : { ...city, ...centre },
            ac.signal,
            original
              ? undefined
              : (baseWidth * Math.cos((centre.lat * Math.PI) / 180)) /
                  Math.cos(latitude) /
                  target.zoom,
            (done, total) => task.update(`${done} / ${total} tiles`),
          );
          task.finish("Map ready", city.city);
          if (!ac.signal.aborted)
            setLoaded({
              id: city.id,
              x: target.x,
              y: target.y,
              scale: 1 / target.zoom,
              geometry,
            });
        } catch {
          if (!ac.signal.aborted) {
            task.finish("Map unavailable", "Retry to load this area");
            setFailed(true);
          }
        }
      },
      target === homeView ? 0 : 240,
    );
    return () => {
      clearTimeout(timer);
      ac.abort();
      task.finish();
    };
  }, [city, baseWidth, latitude, centreAt, target, dragging, attempt, enabled]);
  const pan = useCallback(
    (dx: number, dy: number) => {
      setView((v) => ({
        ...v,
        x: v.x + dx / v.zoom,
        y: Math.max(
          (0.002 - originY) / unit,
          Math.min((0.998 - originY) / unit, v.y + dy / v.zoom),
        ),
      }));
    },
    [originY, unit],
  );
  const zoomBy = useCallback(
    (factor: number) =>
      setView((v) => ({
        ...v,
        zoom: Math.min(maximumZoom, Math.max(minimumZoom, v.zoom * factor)),
      })),
    [],
  );
  const scale = frame?.scale ?? 1;
  const width = 1000 / (view.zoom * scale),
    height = width * 0.8;
  const x = 500 + (view.x - (frame?.x ?? 0)) / scale - width / 2,
    y = 400 + (view.y - (frame?.y ?? 0)) / scale - height / 2;
  return {
    geometryWidth: width,
    viewBox: `${x} ${y} ${width} ${height}`,
    centre: { ...city, ...centreAt(view.x, view.y) },
    zoom: view.zoom,
    geometry: frame?.geometry,
    ready: !!frame && !target,
    failed,
    dragging,
    pan,
    zoomBy,
    setDragging,
    reset: () => setView(homeView),
    retry: () => setAttempt((v) => v + 1),
  };
}
