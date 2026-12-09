import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type {
  City,
  MapGeometry,
  MapWorkerReply,
  MapWorkerRequest,
} from "./maps";

interface Point {
  x: number;
  y: number;
}

interface TilePosition extends Point {
  zoom: number;
}

type MapLayer = keyof MapGeometry;

const tileEndpoint = "https://tiles.openfreemap.org/planet/latest";
const paleRoads = new Set(["minor", "service", "track", "pedestrian"]);
const majorRoads = new Set([
  "motorway",
  "trunk",
  "primary",
  "secondary",
  "tertiary",
]);
const greenLanduse = new Set([
  "cemetery",
  "grass",
  "pitch",
  "playground",
  "recreation_ground",
  "village_green",
]);
const greenLandcover = new Set(["grass", "wood", "scrub"]);

function category(
  layer: string,
  properties: Record<string, string | number | boolean>,
): MapLayer | undefined {
  const label = String(properties.class ?? "");
  if (layer === "water") return "water";
  if (layer === "park") return "parks";
  if (layer === "landuse" && greenLanduse.has(label)) return "parks";
  if (layer === "landcover" && greenLandcover.has(label)) return "parks";
  if (layer === "transportation" && properties.brunnel !== "tunnel") {
    if (majorRoads.has(label)) return "mainRoads";
    if (
      paleRoads.has(label) ||
      (label === "path" && properties.subclass === "pedestrian")
    ) {
      return "minorRoads";
    }
  }
}

function clipRing(points: Point[], extent: number) {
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

async function fetchTile(position: TilePosition) {
  const { zoom, x, y } = position;
  const size = 2 ** zoom;
  const wrappedX = ((x % size) + size) % size;
  const url = `${tileEndpoint}/${zoom}/${wrappedX}/${y}.pbf`;
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error("Map data is temporarily unavailable.");

  let bytes = new Uint8Array(await response.arrayBuffer());
  // Fetch ordinarily decodes Content-Encoding, but some tile mirrors serve
  // compressed files without the header.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return new VectorTile(new PbfReader(bytes));
}

function frameFor(city: City, widthMetres: number) {
  // Lower the vector tile zoom as the requested area expands.
  const latitude = (Math.max(-85, Math.min(85, city.lat)) * Math.PI) / 180;
  const projectedWidth = Math.min(
    1,
    widthMetres / (40_075_016.686 * Math.cos(latitude)),
  );
  const zoom = Math.min(14, Math.floor(Math.log2(4 / projectedWidth)));
  const size = 2 ** zoom;
  const width = projectedWidth * size;
  const height = width * 0.8;
  const centreX = ((city.lon + 180) / 360) * size;
  const centreY = ((1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2) * size;
  const left = centreX - width / 2;
  const top = centreY - height / 2;
  return { left, top, right: left + width, bottom: top + height, width, zoom };
}

type Frame = ReturnType<typeof frameFor>;

function addTile(
  output: Record<MapLayer, string[]>,
  tile: VectorTile,
  position: TilePosition,
  frame: Frame,
) {
  const scale = 1000 / frame.width;
  for (const [name, layer] of Object.entries(tile.layers)) {
    if (
      !["water", "park", "landuse", "landcover", "transportation"].includes(
        name,
      )
    )
      continue;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const group = category(name, feature.properties);
      const filled = group === "water" || group === "parks";
      if (!group || feature.type !== (filled ? 3 : 2)) continue;

      const extent = feature.extent;
      const [xmin, ymin, xmax, ymax] = feature.bbox();
      if (
        position.x + xmax / extent < frame.left ||
        position.x + xmin / extent > frame.right ||
        position.y + ymax / extent < frame.top ||
        position.y + ymin / extent > frame.bottom
      )
        continue;

      for (const line of feature.loadGeometry()) {
        const points = filled ? clipRing(line, extent) : line;
        if (points.length < (filled ? 3 : 2)) continue;
        const segments = points.map(({ x, y }) => {
          const projectedX = (position.x + x / extent - frame.left) * scale;
          const projectedY = (position.y + y / extent - frame.top) * scale;
          return `${Math.round(projectedX * 10) / 10} ${Math.round(projectedY * 10) / 10}`;
        });
        output[group].push(`M${segments.join(" ")}${filled ? "Z" : ""}`);
      }
    }
  }
}

export async function fetchMap(
  city: City,
  widthMetres: number,
  report?: (completed: number, total: number) => void,
): Promise<MapGeometry> {
  const frame = frameFor(city, widthMetres);
  const positions: TilePosition[] = [];
  for (let x = Math.floor(frame.left); x < frame.right; x++) {
    for (
      let y = Math.max(0, Math.floor(frame.top));
      y < Math.min(frame.bottom, 2 ** frame.zoom);
      y++
    ) {
      positions.push({ x, y, zoom: frame.zoom });
    }
  }

  const output = {
    water: [],
    parks: [],
    minorRoads: [],
    mainRoads: [],
  } satisfies Record<MapLayer, string[]>;
  report?.(0, positions.length);
  let completed = 0;
  for (let index = 0; index < positions.length; index += 4) {
    const batch = positions.slice(index, index + 4);
    const results = await Promise.allSettled(
      batch.map(async (position) => {
        addTile(output, await fetchTile(position), position, frame);
        completed++;
        report?.(completed, positions.length);
      }),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
  }
  return {
    water: output.water.join(""),
    parks: output.parks.join(""),
    minorRoads: output.minorRoads.join(""),
    mainRoads: output.mainRoads.join(""),
  };
}

const context = self as unknown as {
  onmessage: (event: MessageEvent<MapWorkerRequest>) => void;
  postMessage: (reply: MapWorkerReply) => void;
};

context.onmessage = async ({ data: { city, widthMetres } }) => {
  try {
    const data = await fetchMap(city, widthMetres, (completed, total) => {
      context.postMessage({ progress: { completed, total } });
    });
    context.postMessage({ data });
  } catch (error) {
    context.postMessage({
      error:
        error instanceof Error ? error.message : "The map could not be loaded.",
    });
  }
};
