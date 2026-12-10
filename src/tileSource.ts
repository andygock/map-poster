import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { ReportTileSource } from "./mapProgress";
import {
  hasCachedTilePayloads,
  loadCachedTile,
  readCachedTilePayload,
} from "./tileCache";

interface Point {
  x: number;
  y: number;
}

export interface TilePosition extends Point {
  zoom: number;
}

const tileEndpoint = "https://tiles.openfreemap.org/planet/latest";

function tileCoordinates({ zoom, x, y }: TilePosition) {
  const size = 2 ** zoom;
  const wrappedX = ((x % size) + size) % size;
  return `${zoom}/${wrappedX}/${y}`;
}

export function hasCachedVectorTiles(positions: TilePosition[]) {
  return hasCachedTilePayloads("vector", positions.map(tileCoordinates));
}

export async function readCachedVectorTile(
  position: TilePosition,
  reportSource?: ReportTileSource,
) {
  reportSource?.("cache");
  const payload = await readCachedTilePayload(
    `vector:${tileCoordinates(position)}`,
  );
  if (!payload) throw new Error("A cached road tile is no longer available.");
  return decodeVectorTile(payload);
}

export async function fetchTile(
  position: TilePosition,
  signal?: AbortSignal,
  reportSource?: ReportTileSource,
) {
  const coordinates = tileCoordinates(position);
  return loadCachedTile(
    "vector",
    coordinates,
    async () => {
      const timeout = AbortSignal.timeout(12_000);
      const response = await fetch(`${tileEndpoint}/${coordinates}.pbf`, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (!response.ok) throw new Error("Map data is temporarily unavailable.");
      return response.blob();
    },
    decodeVectorTile,
    signal,
    reportSource,
  );
}

export async function decodeVectorTile(blob: Blob) {
  let bytes = new Uint8Array(await blob.arrayBuffer());
  // Fetch ordinarily decodes Content-Encoding, but some tile mirrors serve
  // compressed files without the header.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return new VectorTile(new PbfReader(bytes));
}

function tileEdges(extent: number) {
  return [
    ["x", 0, 1],
    ["x", extent, -1],
    ["y", 0, 1],
    ["y", extent, -1],
  ] as const;
}

export function clipRing(points: Point[], extent: number) {
  // Vector tiles overlap at their edges. Clip fills to the tile itself so
  // adjoining polygons can share a boundary without one ring filling a hole.
  for (const [axis, boundary, direction] of tileEdges(extent)) {
    const result: Point[] = [];
    const other = axis === "x" ? "y" : "x";
    const inside = (point: Point) => (point[axis] - boundary) * direction >= 0;
    let previous = points.at(-1);
    for (const point of points) {
      if (previous && inside(previous) !== inside(point)) {
        const fraction =
          (boundary - previous[axis]) / (point[axis] - previous[axis]);
        const intersection = { ...previous };
        intersection[axis] = boundary;
        intersection[other] += (point[other] - previous[other]) * fraction;
        result.push(intersection);
      }
      if (inside(point)) result.push(point);
      previous = point;
    }
    points = result;
  }
  return points;
}

export function clipLine(points: Point[], extent: number) {
  let lines = [points];
  // Buffered copies of a border can have different dash phases. Clip each
  // tile's copy to its own bounds before applying the stroke.
  for (const [axis, boundary, direction] of tileEdges(extent)) {
    const other = axis === "x" ? "y" : "x";
    const inside = (point: Point) => (point[axis] - boundary) * direction >= 0;
    const clipped: Point[][] = [];
    for (const line of lines) {
      let run: Point[] = [];
      let previous: Point | undefined;
      for (const point of line) {
        const keep = inside(point);
        if (previous && inside(previous) !== keep) {
          const fraction =
            (boundary - previous[axis]) / (point[axis] - previous[axis]);
          run.push({
            ...previous,
            [axis]: boundary,
            [other]:
              previous[other] + fraction * (point[other] - previous[other]),
          });
          if (!keep) {
            clipped.push(run);
            run = [];
          }
        }
        if (keep) run.push(point);
        previous = point;
      }
      if (run.length > 1) clipped.push(run);
    }
    lines = clipped;
  }
  return lines;
}
