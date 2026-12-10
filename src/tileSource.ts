import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { loadCachedTile } from "./tileCache";

interface Point {
  x: number;
  y: number;
}

export interface TilePosition extends Point {
  zoom: number;
}

const tileEndpoint = "https://tiles.openfreemap.org/planet/latest";

export async function fetchTile(
  { zoom, x, y }: TilePosition,
  signal?: AbortSignal,
) {
  const size = 2 ** zoom;
  const wrappedX = ((x % size) + size) % size;
  const coordinates = `${zoom}/${wrappedX}/${y}`;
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

export function clipRing(points: Point[], extent: number) {
  // Vector tiles overlap at their edges. Clip fills to the tile itself so
  // adjoining polygons can share a boundary without one ring filling a hole.
  const edges = [
    ["x", 0, 1],
    ["x", extent, -1],
    ["y", 0, 1],
    ["y", extent, -1],
  ] as const;
  for (const [axis, boundary, direction] of edges) {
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
