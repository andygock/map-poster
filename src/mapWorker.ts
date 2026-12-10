import type { VectorTile } from "@mapbox/vector-tile";
import { type ReportLoadProgress, trackTiles } from "./mapProgress";
import type {
  City,
  MapGeometry,
  MapWorkerReply,
  MapWorkerRequest,
  RoadFrame,
} from "./maps";
import {
  clipLine,
  clipRing,
  fetchTile,
  hasCachedVectorTiles,
  readCachedVectorTile,
  type TilePosition,
} from "./tileSource";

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
  if (layer === "boundary" && Number(properties.admin_level) === 2)
    return "boundaries";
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
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    x: 0,
    y: 0,
    width: 1000,
    zoom,
  };
}

type Frame = ReturnType<typeof frameFor>;

function tileBounds(frame: Frame) {
  return {
    left: Math.floor(frame.left),
    right: Math.ceil(frame.right),
    top: Math.max(0, Math.floor(frame.top)),
    bottom: Math.min(2 ** frame.zoom, Math.ceil(frame.bottom)),
  };
}

function detailedFrame(roads: RoadFrame): Frame {
  // Use the finest source tiles that fit the request budget. Suburban and
  // regional prints can need hundreds of tiles even after cropping to the page.
  for (let zoom = 14; ; zoom--) {
    const size = 2 ** zoom;
    const frame = {
      ...roads,
      left: roads.left * size,
      right: roads.right * size,
      top: roads.top * size,
      bottom: roads.bottom * size,
      zoom,
    };
    const bounds = tileBounds(frame);
    const tileCount =
      (bounds.right - bounds.left) * Math.max(0, bounds.bottom - bounds.top);
    if (tileCount <= 384 || zoom === 0) return frame;
  }
}

function addTile(
  output: Record<MapLayer, string[]>,
  tile: VectorTile,
  position: TilePosition,
  frame: Frame,
  roadsOnly: boolean,
) {
  const scale = frame.width / (frame.right - frame.left);
  const precision = roadsOnly ? 100 : 10;
  for (const [name, layer] of Object.entries(tile.layers)) {
    if (roadsOnly && name !== "transportation") continue;
    if (
      !(name === "building" && frame.zoom === 14) &&
      ![
        "boundary",
        "water",
        "park",
        "landuse",
        "landcover",
        "transportation",
      ].includes(name)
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

      const lines = feature.loadGeometry();
      const paths = filled
        ? lines.map((line) => clipRing(line, extent))
        : group === "boundaries"
          ? lines.flatMap((line) => clipLine(line, extent))
          : lines;
      for (const points of paths) {
        if (points.length < (filled ? 3 : 2)) continue;
        const segments = points.map(({ x, y }) => {
          const projectedX =
            frame.x + (position.x + x / extent - frame.left) * scale;
          const projectedY =
            frame.y + (position.y + y / extent - frame.top) * scale;
          return `${Math.round(projectedX * precision) / precision} ${Math.round(projectedY * precision) / precision}`;
        });
        output[group].push(`M${segments.join(" ")}${filled ? "Z" : ""}`);
      }
    }
  }
}

async function fetchMap(
  request: MapWorkerRequest,
  report?: ReportLoadProgress,
): Promise<MapGeometry | null> {
  const roadsOnly = "roads" in request;
  const cacheOnly = roadsOnly && request.cacheOnly;
  const frame = roadsOnly
    ? detailedFrame(request.roads)
    : frameFor(request.city, request.widthMetres);
  const bounds = tileBounds(frame);
  const positions: TilePosition[] = [];
  for (let x = bounds.left; x < bounds.right; x++) {
    for (let y = bounds.top; y < bounds.bottom; y++) {
      positions.push({ x, y, zoom: frame.zoom });
    }
  }
  if (cacheOnly) {
    report?.({ phase: "checking" });
    if (!(await hasCachedVectorTiles(positions).catch(() => false)))
      return null;
  }
  const track = trackTiles(
    roadsOnly ? "road" : "map",
    positions.length,
    report,
  );

  const output = {
    boundaries: [],
    footprints: [],
    water: [],
    parks: [],
    minorRoads: [],
    mainRoads: [],
  } satisfies Record<MapLayer, string[]>;
  for (let index = 0; index < positions.length; index += 4) {
    const batch = positions.slice(index, index + 4);
    const results = await Promise.allSettled(
      batch.map((position) =>
        track(async (source) => {
          // A cache-only request must stay local even if a tile is removed after the check.
          const tile = cacheOnly
            ? await readCachedVectorTile(position, source)
            : await fetchTile(position, undefined, source);
          addTile(output, tile, position, frame, roadsOnly);
        }),
      ),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
  }
  report?.({ phase: "drawing" });
  return {
    boundaries: output.boundaries.join(""),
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

context.onmessage = async ({ data: request }) => {
  try {
    const data = await fetchMap(request, (progress) => {
      context.postMessage({ progress });
    });
    context.postMessage({ data });
  } catch (error) {
    context.postMessage({
      error:
        error instanceof Error ? error.message : "The map could not be loaded.",
    });
  }
};
