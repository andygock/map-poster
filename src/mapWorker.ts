import type { VectorTile } from "@mapbox/vector-tile";
import type {
  City,
  MapGeometry,
  MapWorkerReply,
  MapWorkerRequest,
} from "./maps";
import { clipRing, fetchTile, type TilePosition } from "./tileSource";

type MapLayer = keyof MapGeometry;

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
  if (layer === "building") return "footprints";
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
      !(name === "building" && frame.zoom === 14) &&
      !["water", "park", "landuse", "landcover", "transportation"].includes(
        name,
      )
    )
      continue;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const group = category(name, feature.properties);
      const filled =
        group === "water" || group === "parks" || group === "footprints";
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
    footprints: [],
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
    footprints: output.footprints.join(""),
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
