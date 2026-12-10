import {
  type ReportLoadProgress,
  type ReportTileSource,
  trackTiles,
} from "./mapProgress";
import { loadCachedTile } from "./tileCache";
import type { TilePosition } from "./tileSource";

export type TerrainElevation = (worldX: number, worldY: number) => number;

const endpoint = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
export const tilePixels = 256;
const maximumZoom = 14;
const tileBudget = 64;
const batchSize = 6;
const cacheSize = 128;
const cache = new Map<string, Float32Array>();

function wrap(value: number, size: number) {
  return ((value % size) + size) % size;
}

function tileKey(zoom: number, x: number, y: number) {
  return `${zoom}/${x}/${y}`;
}

function coverage(positions: TilePosition[]) {
  if (!positions.length) throw new Error("No terrain area was selected.");

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let highestZoom = 0;
  for (const { x, y, zoom } of positions) {
    const scale = 2 ** zoom;
    left = Math.min(left, x / scale);
    top = Math.min(top, y / scale);
    right = Math.max(right, (x + 1) / scale);
    bottom = Math.max(bottom, (y + 1) / scale);
    highestZoom = Math.max(highestZoom, zoom);
  }

  // One zoom across the full extent keeps interpolation continuous between
  // areas whose vector tile detail differs. Include adjacent edge pixels.
  const halo = 0.5 / tilePixels;
  for (let zoom = Math.min(highestZoom, maximumZoom); zoom >= 0; zoom--) {
    const size = 2 ** zoom;
    const x = Math.floor(left * size - halo);
    const y = Math.max(0, Math.floor(top * size - halo));
    const columns = Math.min(size, Math.floor(right * size + halo) - x + 1);
    const rows = Math.min(size - 1, Math.floor(bottom * size + halo)) - y + 1;
    if (columns * rows <= tileBudget) return { x, y, columns, rows, zoom };
  }
  throw new Error("Terrain data could not cover the selected area.");
}

async function loadTile(
  key: string,
  signal: AbortSignal,
  reportSource?: ReportTileSource,
) {
  signal.throwIfAborted();
  const cached = cache.get(key);
  if (cached) {
    reportSource?.("cache");
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }

  const elevations = await loadCachedTile(
    "terrain",
    key,
    async () => {
      const response = await fetch(`${endpoint}/${key}.png`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      });
      if (!response.ok)
        throw new Error(`Terrain tile request failed (${response.status}).`);
      return response.blob();
    },
    (blob) => decodeTerrainTile(blob, signal),
    signal,
    reportSource,
  );
  if (cache.size >= cacheSize) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, elevations);
  return elevations;
}

export async function decodeTerrainTile(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  try {
    signal.throwIfAborted();
    if (bitmap.width !== tilePixels || bitmap.height !== tilePixels) {
      throw new Error("Unexpected terrain tile dimensions.");
    }
    const canvas = new OffscreenCanvas(tilePixels, tilePixels);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not read the terrain tile.");
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, tilePixels, tilePixels);
    const elevations = new Float32Array(tilePixels ** 2);
    // Terrarium stores unsigned 16.8 fixed-point metres with a 32,768 m bias.
    for (let i = 0; i < elevations.length; i++) {
      const offset = i * 4;
      if (data[offset + 3] !== 255) {
        throw new Error("Terrain tile contains missing elevations.");
      }
      elevations[i] =
        data[offset] * 256 + data[offset + 1] + data[offset + 2] / 256 - 32768;
    }
    return elevations;
  } finally {
    bitmap.close();
  }
}

export async function loadTerrainElevation(
  positions: TilePosition[],
  signal?: AbortSignal,
  report?: ReportLoadProgress,
): Promise<TerrainElevation> {
  signal?.throwIfAborted();
  const { x, y, columns, rows, zoom } = coverage(positions);
  const size = 2 ** zoom;
  const keys: string[] = [];
  for (let row = y; row < y + rows; row++) {
    for (let column = x; column < x + columns; column++) {
      keys.push(tileKey(zoom, wrap(column, size), row));
    }
  }

  const tiles = new Map<string, Float32Array>();
  const track = trackTiles("terrain", keys.length, report);
  const controller = new AbortController();
  const requestSignal = signal
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal;
  try {
    for (let index = 0; index < keys.length; index += batchSize) {
      await Promise.all(
        keys.slice(index, index + batchSize).map(async (key) => {
          tiles.set(
            key,
            await track((source) => loadTile(key, requestSignal, source)),
          );
        }),
      );
    }
  } catch (cause) {
    controller.abort();
    signal?.throwIfAborted();
    throw new Error("Terrain elevation data is temporarily unavailable.", {
      cause,
    });
  }
  signal?.throwIfAborted();

  const worldPixels = size * tilePixels;
  const readPixel = (x: number, y: number) => {
    const column = wrap(x, worldPixels);
    const row = Math.max(0, Math.min(worldPixels - 1, y));
    const key = tileKey(
      zoom,
      Math.floor(column / tilePixels),
      Math.floor(row / tilePixels),
    );
    const tile = tiles.get(key);
    if (!tile) throw new Error("Elevation is outside the loaded terrain area.");
    return tile[(row % tilePixels) * tilePixels + (column % tilePixels)];
  };

  return (worldX, worldY) => {
    // Elevations sit at pixel centres. Interpolate in the global pixel grid
    // so crossing a tile boundary also blends the pixels on either side.
    const x = worldX * worldPixels - 0.5;
    const y = worldY * worldPixels - 0.5;
    const column = Math.floor(x);
    const row = Math.floor(y);
    const east = x - column;
    const south = y - row;
    const northWest = readPixel(column, row);
    const northEast = readPixel(column + 1, row);
    const southWest = readPixel(column, row + 1);
    const southEast = readPixel(column + 1, row + 1);
    const north = northWest + (northEast - northWest) * east;
    const southEdge = southWest + (southEast - southWest) * east;
    return north + (southEdge - north) * south;
  };
}
