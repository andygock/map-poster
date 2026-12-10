import type { ReportTileSource, TileSource } from "./mapProgress";
import type { Theme } from "./palette";
import { category, materials } from "./reliefGeometry";
import { fetchTile, type TilePosition } from "./tileSource";

export type GroundTileRequest =
  | { id: number; theme: Theme; position: TilePosition }
  | { id: number; abort: true };
export type GroundTileReply = { id: number } & (
  | { blob?: Blob }
  | { source: TileSource }
);
const requests = new Map<number, AbortController>();
const cache = new Map<string, Blob>();
const pixels = 1024;

async function drawTile(
  position: TilePosition,
  theme: Theme,
  signal: AbortSignal,
  reportSource: ReportTileSource,
) {
  const key = [
    position.zoom,
    position.x,
    position.y,
    theme.name,
    theme.land,
  ].join("/");
  const cached = cache.get(key);
  if (cached) {
    reportSource("cache");
    return cached;
  }
  const tile = await fetchTile(position, signal, reportSource);
  const layers = {
    parks: new Path2D(),
    water: new Path2D(),
    lanes: new Path2D(),
    streets: new Path2D(),
    arteries: new Path2D(),
  };
  for (const name of [
    "park",
    "landuse",
    "landcover",
    "water",
    "transportation",
  ]) {
    const layer = tile.layers[name];
    if (!layer) continue;
    const scale = pixels / layer.extent;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const group = category(name, feature);
      if (!group) continue;
      const path = layers[group];
      for (const ring of feature.loadGeometry()) {
        if (!ring.length) continue;
        path.moveTo(ring[0].x * scale, ring[0].y * scale);
        for (let j = 1; j < ring.length; j++)
          path.lineTo(ring[j].x * scale, ring[j].y * scale);
        if (feature.type === 3) path.closePath();
      }
    }
  }
  const canvas = new OffscreenCanvas(pixels, pixels);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Ground preview unavailable");
  const colours = materials(theme);
  ctx.fillStyle = colours.land;
  ctx.fillRect(0, 0, pixels, pixels);
  const latitude = Math.atan(
    Math.sinh(Math.PI * (1 - (2 * (position.y + 0.5)) / 2 ** position.zoom)),
  );
  const road =
    (pixels * 6 * 2 ** position.zoom) / (40_075_016.686 * Math.cos(latitude));
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = colours.parks;
  ctx.fill(layers.parks);
  if (colours.twoColour) {
    ctx.strokeStyle = colours.edge;
    ctx.lineWidth = road;
    ctx.stroke(layers.water);
  }
  ctx.fillStyle = colours.water;
  ctx.fill(layers.water);
  for (const [group, weight] of [
    ["lanes", 0.47],
    ["streets", 0.73],
    ["arteries", 1],
  ] as const) {
    ctx.strokeStyle = colours[group];
    ctx.lineWidth = road * weight;
    ctx.stroke(layers[group]);
  }
  const blob = await canvas.convertToBlob();
  signal.throwIfAborted();
  if (cache.size >= 48) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, blob);
  return blob;
}

self.onmessage = async ({ data }: MessageEvent<GroundTileRequest>) => {
  if ("abort" in data) {
    requests.get(data.id)?.abort();
    return;
  }
  const controller = new AbortController();
  requests.set(data.id, controller);
  try {
    const blob = await drawTile(
      data.position,
      data.theme,
      controller.signal,
      (source) => {
        if (!controller.signal.aborted)
          self.postMessage({ id: data.id, source } satisfies GroundTileReply);
      },
    );
    if (!controller.signal.aborted)
      self.postMessage({ id: data.id, blob } satisfies GroundTileReply);
  } catch {
    if (!controller.signal.aborted)
      self.postMessage({ id: data.id } satisfies GroundTileReply);
  } finally {
    requests.delete(data.id);
  }
};
