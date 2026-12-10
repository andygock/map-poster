import {
  classifyRings,
  type VectorTile,
  type VectorTileFeature,
} from "@mapbox/vector-tile";
import {
  type ReportLoadProgress,
  type ReportTileSource,
  trackTiles,
} from "./mapProgress";
import { isTwoColourTheme, type Theme } from "./palette";
import type { ReliefArtwork, ReliefOptions } from "./relief";
import {
  distanceZoom,
  horizonStops,
  maximumHeightScale,
  maximumReliefPitch,
  reliefFraming,
  reliefPan,
  reliefProjection,
} from "./reliefProjection";
import {
  loadTerrainElevation,
  type TerrainElevation,
} from "./terrainElevation";
import { terrainSurface } from "./terrainSurface";
import { clipRing, fetchTile, type TilePosition } from "./tileSource";

interface Point {
  x: number;
  y: number;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type GroundLayer = "parks" | "water" | "lanes" | "streets" | "arteries";
type LayerPaths = Record<GroundLayer, string[]> & {
  terrain: ReturnType<typeof terrainSurface>;
};
type Ground = (point: Point) => Point;
type Building = {
  depth: number;
  elevation: number;
  svg: string;
  raised: boolean;
};

const buildingZoom = 14;
const detailTileBudget = 48;
const width = 1000;
const sun = { east: 0.48, south: 0.43 };
const sunLength = Math.hypot(sun.east, sun.south);
const tileCache = new Map<string, VectorTile>();
const parks = new Set([
  "cemetery",
  "grass",
  "pitch",
  "playground",
  "recreation_ground",
  "scrub",
  "village_green",
  "wood",
]);
const lanes = new Set(["minor", "service", "track", "pedestrian", "path"]);
const streets = new Set(["tertiary", "secondary"]);
const arteries = new Set(["primary", "trunk", "motorway"]);

function frameFor(
  {
    lat,
    lon,
    widthMetres,
    heightScale,
    terrainScale,
    aspect,
    bearing,
    pitch,
  }: ReliefOptions,
  zoom = buildingZoom,
) {
  if (
    ![
      lat,
      lon,
      widthMetres,
      heightScale,
      terrainScale,
      aspect,
      bearing,
      pitch,
    ].every(Number.isFinite) ||
    terrainScale < 0 ||
    terrainScale > 3 ||
    heightScale < 1 ||
    heightScale > maximumHeightScale ||
    widthMetres <= 0 ||
    aspect <= 0 ||
    pitch < 0 ||
    pitch > maximumReliefPitch
  ) {
    throw new Error("Invalid relief map view.");
  }
  const radians = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  const tileCount = 2 ** zoom;
  const metresPerTile = (40_075_016.686 * Math.cos(radians)) / tileCount;
  const wrappedLon = ((((lon + 180) % 360) + 360) % 360) - 180;
  const centreX = ((wrappedLon + 180) / 360) * tileCount;
  const centreY =
    ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * tileCount;
  const height = width / aspect;
  const unitsPerMetre = width / widthMetres;
  const view = reliefProjection(bearing, pitch);
  const shadow = {
    x: view.east * sun.east + view.south * sun.south,
    y: (view.east * sun.south - view.south * sun.east) * view.ground,
  };
  return {
    ...reliefFraming(height, view.ground),
    zoom,
    tileCount,
    centreX,
    centreY,
    metresPerTile,
    height,
    unitsPerMetre,
    heightScale,
    terrainScale,
    terrain: undefined as TerrainElevation | undefined,
    view,
    shadow,
    bearing,
    pitch,
  };
}

type Frame = ReturnType<typeof frameFor>;

function positionsFor(frame: Frame, includeBuildings: boolean) {
  const {
    centreX,
    centreY,
    metresPerTile,
    unitsPerMetre,
    view,
    tileCount,
    zoom,
  } = frame;
  const margin = 15 / unitsPerMetre;
  const halfWidth = width / (2 * unitsPerMetre) + margin;
  // Nearby land outside the flat crop can become visible when projected uphill.
  const slopeMargin = frame.terrainScale
    ? Math.min(600 * frame.terrainScale * view.rise, view.ground * 1500)
    : 0;
  const far =
    (frame.horizon - frame.originY) / unitsPerMetre - margin - slopeMargin;
  const near =
    (frame.height - frame.originY) / unitsPerMetre + margin + slopeMargin;
  // Allow for roofs rising into the near edge and shadows falling into the crop.
  // Beyond 70 degrees a fixed ground-depth allowance bounds off-screen work.
  const rise = includeBuildings
    ? Math.min(view.rise * 1000 * frame.heightScale, view.ground * 2750)
    : 0;
  const shadow = includeBuildings ? 1000 * frame.heightScale : 0;
  const points = [-halfWidth, halfWidth].flatMap((x) =>
    [far, near].flatMap((y) => {
      const ground = reliefPan(x, y, frame.bearing, frame.pitch);
      return [
        ground,
        reliefPan(x, y + rise, frame.bearing, frame.pitch),
        offset(ground, -shadow * sun.east, -shadow * sun.south),
      ];
    }),
  );
  const bounds = ringBounds(points);
  const left = Math.floor(centreX + bounds.left / metresPerTile);
  const right = Math.ceil(centreX + bounds.right / metresPerTile);
  const top = Math.max(0, Math.floor(centreY + bounds.top / metresPerTile));
  const bottom = Math.min(
    tileCount,
    Math.ceil(centreY + bounds.bottom / metresPerTile),
  );
  const positions: TilePosition[] = [];
  const radius =
    ((Math.abs(view.east) + Math.abs(view.south)) * metresPerTile) / 2;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const dx = (x + 0.5 - centreX) * metresPerTile;
      const dy = (y + 0.5 - centreY) * metresPerTile;
      const across = dx * view.east + dy * view.south;
      const depth = (dy * view.east - dx * view.south) * view.ground;
      if (
        Math.abs(across) >
          halfWidth + radius + Math.abs(frame.shadow.x) * shadow ||
        depth <
          far - radius * view.ground - Math.max(0, frame.shadow.y) * shadow ||
        depth >
          near + radius * view.ground + Math.max(rise, -frame.shadow.y * shadow)
      )
        continue;
      positions.push({ x, y, zoom });
    }
  }
  return positions;
}

async function loadTile(
  position: TilePosition,
  signal?: AbortSignal,
  reportSource?: ReportTileSource,
) {
  const tileCount = 2 ** position.zoom;
  const x = ((position.x % tileCount) + tileCount) % tileCount;
  const key = `${position.zoom}/${x}/${position.y}`;
  const cached = tileCache.get(key);
  if (cached) {
    reportSource?.("cache");
    tileCache.delete(key);
    tileCache.set(key, cached);
    return cached;
  }
  const tile = await fetchTile(position, signal, reportSource);
  if (tileCache.size >= 32) {
    const oldest = tileCache.keys().next().value;
    if (oldest !== undefined) tileCache.delete(oldest);
  }
  tileCache.set(key, tile);
  return tile;
}

function groundFor(
  position: TilePosition,
  extent: number,
  frame: Frame,
): Ground {
  const unitsPerTile = frame.metresPerTile * frame.unitsPerMetre;
  const { east, south, ground } = frame.view;
  const tileX = (position.x - frame.centreX) * unitsPerTile;
  const tileY = (position.y - frame.centreY) * unitsPerTile;
  const unit = unitsPerTile / extent;
  const originX = width / 2 + east * tileX + south * tileY;
  const originY = frame.originY + (east * tileY - south * tileX) * ground;
  const xx = east * unit;
  const xy = south * unit;
  const yx = -south * unit * ground;
  const yy = east * unit * ground;
  return ({ x, y }) => ({
    x: originX + xx * x + xy * y,
    y: originY + yx * x + yy * y,
  });
}

function projectBounds({ left, top, right, bottom }: Bounds, ground: Ground) {
  const a = ground({ x: left, y: top });
  const b = ground({ x: left, y: bottom });
  const c = ground({ x: right, y: top });
  const d = ground({ x: right, y: bottom });
  return {
    left: Math.min(a.x, b.x, c.x, d.x),
    top: Math.min(a.y, b.y, c.y, d.y),
    right: Math.max(a.x, b.x, c.x, d.x),
    bottom: Math.max(a.y, b.y, c.y, d.y),
  };
}

function featureBounds(feature: VectorTileFeature, ground: Ground): Bounds {
  const [left, top, right, bottom] = feature.bbox();
  return projectBounds({ left, top, right, bottom }, ground);
}

function ringBounds(points: Point[]): Bounds {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

function intersects(bounds: Bounds, height: number) {
  return (
    bounds.left < width &&
    bounds.right > 0 &&
    bounds.top < height &&
    bounds.bottom > 0
  );
}

function number(value: number) {
  return Math.round(value * 10) / 10;
}

function path(points: Point[], close = true) {
  return `M${points.map(({ x, y }) => `${number(x)} ${number(y)}`).join(" ")}${close ? "Z" : ""}`;
}

export function category(
  layerName: string,
  feature: VectorTileFeature,
): GroundLayer | undefined {
  const label = String(feature.properties.class ?? "");
  if (feature.type === 3) {
    if (layerName === "water") return "water";
    if (
      layerName === "park" ||
      ((layerName === "landuse" || layerName === "landcover") &&
        parks.has(label))
    )
      return "parks";
  }
  if (
    layerName === "transportation" &&
    feature.type === 2 &&
    feature.properties.brunnel !== "tunnel"
  ) {
    if (arteries.has(label)) return "arteries";
    if (streets.has(label)) return "streets";
    if (lanes.has(label)) return "lanes";
  }
}

function mix(a: string, b: string, weight: number) {
  const first = Number.parseInt(a.slice(1), 16);
  const second = Number.parseInt(b.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const base = (first >> shift) & 255;
    const target = (second >> shift) & 255;
    return Math.round(base + (target - base) * weight)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

export function materials(theme: Theme) {
  const figureGround = theme.name === "Figure Ground";
  const twoColour = isTwoColourTheme(theme);
  const roof = twoColour
    ? theme.paper
    : figureGround
      ? theme.ink
      : (theme.footprint ?? mix(theme.paper, theme.land, 0.18));
  const litWall = mix(roof, theme.ink, 0.32);
  const darkWall = mix(roof, theme.ink, 0.62);
  return {
    land: figureGround ? theme.paper : theme.land,
    twoColour,
    sketch: theme.name === "Antique sketch",
    finish: theme.finish,
    roofLine: theme.wireInk ?? theme.ink,
    water: theme.water,
    parks: theme.parks,
    lanes: twoColour ? theme.minor : mix(theme.minor, theme.paper, 0.47),
    streets: twoColour ? theme.main : mix(theme.main, theme.paper, 0.68),
    arteries: twoColour ? theme.main : mix(theme.main, theme.paper, 0.54),
    roof,
    edge: twoColour ? theme.ink : mix(roof, theme.ink, 0.39),
    footprint: twoColour ? theme.ink : mix(theme.land, theme.ink, 0.19),
    shadow: twoColour ? theme.ink : mix(theme.ink, "#121621", 0.48),
    walls: twoColour
      ? [theme.ink]
      : Array.from({ length: 12 }, (_, index) =>
          mix(darkWall, litWall, index / 11),
        ),
  };
}

type Materials = ReturnType<typeof materials>;

function tileElevation(
  frame: Frame,
  position: TilePosition,
  x: number,
  y: number,
) {
  // Buffered vector features may extend beyond the downloaded outer tile.
  return (
    frame.terrain?.(
      (position.x + Math.max(0, Math.min(1, x))) / frame.tileCount,
      (position.y + Math.max(0, Math.min(1, y))) / frame.tileCount,
    ) ?? 0
  );
}

function drapeLine(points: Point[], ground: Ground, spacing: number) {
  const projected = [ground(points[0])];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const segments = Math.max(1, Math.ceil(Math.hypot(dx, dy) / spacing));
    for (let j = 1; j <= segments; j++)
      projected.push(
        ground({ x: a.x + (dx * j) / segments, y: a.y + (dy * j) / segments }),
      );
  }
  return projected;
}

function addGround(
  tile: VectorTile,
  position: TilePosition,
  frame: Frame,
  layers: LayerPaths,
  colours: Materials,
) {
  const divisions = Math.max(
    8,
    Math.min(64, Math.ceil((frame.metresPerTile * frame.unitsPerMetre) / 18)),
  );
  const rise = frame.unitsPerMetre * frame.view.rise;
  // Two-colour terrain still displaces roads and buildings without a shaded mesh.
  if (frame.terrain && !colours.twoColour) {
    const project = groundFor(position, 1, frame);
    const patches = terrainSurface(
      position,
      divisions,
      (x, y) => {
        const point = project({ x, y });
        const elevation = tileElevation(frame, position, x, y);
        return {
          x: point.x,
          y: point.y - elevation * rise,
          depth: point.y,
          elevation,
        };
      },
      frame.metresPerTile,
      colours.land,
      { width, top: frame.horizon, bottom: frame.height },
    );
    layers.terrain.push(...patches);
  }
  for (const name of [
    "park",
    "landuse",
    "landcover",
    "water",
    "transportation",
  ]) {
    const layer = tile.layers[name];
    if (!layer) continue;
    const project = groundFor(position, layer.extent, frame);
    const ground: Ground = frame.terrain
      ? (point) =>
          offset(
            project(point),
            0,
            -rise *
              tileElevation(
                frame,
                position,
                point.x / layer.extent,
                point.y / layer.extent,
              ),
          )
      : project;
    // Include strokes whose centreline lies just outside the print crop.
    const margin = 10;
    for (let index = 0; index < layer.length; index++) {
      const feature = layer.feature(index);
      const group = category(name, feature);
      if (!group) continue;
      const bounds = featureBounds(feature, ground);
      if (
        bounds.left > width + margin ||
        bounds.right < -margin ||
        (!frame.terrain &&
          (bounds.top > frame.height + margin ||
            bounds.bottom < frame.horizon - margin))
      )
        continue;
      const fill = feature.type === 3;
      for (const line of feature.loadGeometry()) {
        const points = fill ? clipRing(line, layer.extent) : line;
        if (points.length >= (fill ? 3 : 2)) {
          const projected = frame.terrain
            ? drapeLine(points, ground, layer.extent / divisions)
            : points.map(ground);
          // Keep road stroke widths on the ground plane as the camera tilts.
          if (!fill)
            for (const point of projected) point.y /= frame.view.ground;
          layers[group].push(path(projected, fill));
        }
      }
    }
  }
}

function offset(point: Point, dx: number, dy: number): Point {
  return { x: point.x + dx, y: point.y + dy };
}

type Edge = [Point, Point];

type Footprint = { rings: Point[][]; edges: Edge[]; bounds: Bounds };
type FootprintCacheEntry = {
  tile: VectorTile;
  footprints: Footprint[];
  vertices: number;
};
const footprintCache = new Map<string, FootprintCacheEntry>();
const footprintVertexBudget = 400_000;
let cachedVertices = 0;

function prepareFootprints(
  tile: VectorTile,
  key: string,
  feature: VectorTileFeature,
) {
  const cached = footprintCache.get(key);
  if (cached?.tile === tile) {
    footprintCache.delete(key);
    footprintCache.set(key, cached);
    return cached.footprints;
  }
  if (cached) {
    footprintCache.delete(key);
    cachedVertices -= cached.vertices;
  }
  const extent = feature.extent;
  const footprints: Footprint[] = [];
  let vertices = 0;
  // The source groups separate buildings of equal height in one feature.
  for (const polygon of classifyRings(feature.loadGeometry())) {
    const rings: Point[][] = [];
    const edges: Edge[] = [];
    for (const [ringIndex, ring] of polygon.entries()) {
      const withinTile = ring.every(
        ({ x, y }) => x >= 0 && x <= extent && y >= 0 && y <= extent,
      );
      const clipped = withinTile ? ring : clipRing(ring, extent);
      if (clipped.length < 3) {
        if (ringIndex === 0) break;
        continue;
      }
      rings.push(clipped);
      vertices += clipped.length;
      for (let index = 1; index < ring.length; index++) {
        const a = ring[index - 1];
        const b = ring[index];
        const edge: Edge | undefined = withinTile
          ? [a, b]
          : clipEdge(a, b, extent);
        if (edge) edges.push(edge);
      }
    }
    if (!rings.length) continue;
    const bounds = ringBounds(rings[0]);
    if (bounds.left === bounds.right || bounds.top === bounds.bottom) continue;
    vertices += edges.length * 2;
    footprints.push({ rings, edges, bounds });
  }
  if (vertices > footprintVertexBudget) return footprints;
  while (
    cachedVertices + vertices > footprintVertexBudget ||
    footprintCache.size >= 512
  ) {
    const oldest = footprintCache.entries().next().value;
    if (!oldest) break;
    footprintCache.delete(oldest[0]);
    cachedVertices -= oldest[1].vertices;
  }
  footprintCache.set(key, { tile, footprints, vertices });
  cachedVertices += vertices;
  return footprints;
}

function clipEdge(start: Point, end: Point, extent: number): Edge | undefined {
  // Clip source edges separately from roofs so tile seams do not produce walls.
  let enter = 0;
  let leave = 1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  for (const [direction, distance] of [
    [-dx, start.x],
    [dx, extent - start.x],
    [-dy, start.y],
    [dy, extent - start.y],
  ]) {
    if (direction === 0) {
      if (distance < 0) return;
    } else {
      const fraction = distance / direction;
      if (direction < 0) enter = Math.max(enter, fraction);
      else leave = Math.min(leave, fraction);
    }
  }
  if (enter >= leave) return;
  return [
    offset(start, enter * dx, enter * dy),
    offset(start, leave * dx, leave * dy),
  ];
}

function heightMetres(value: VectorTileFeature["properties"][string]) {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number)
    ? Math.max(0, number)
    : 0;
}

function shadowPath(rings: Point[][], dx: number, dy: number, start: number) {
  const shift = (point: Point) => offset(point, dx, dy);
  const strips: string[] = [];
  for (const ring of rings) {
    let a = ring[ring.length - 1];
    for (const b of ring) {
      // The down-light edges sweep the exposed strip up to the offset roof.
      if ((b.x - a.x) * dy - (b.y - a.y) * dx < 0) {
        strips.push(
          path([
            offset(b, dx * start, dy * start),
            offset(a, dx * start, dy * start),
            shift(a),
            shift(b),
          ]),
        );
      }
      a = b;
    }
  }
  return rings.map((ring) => path(ring.map(shift))).join("") + strips.join("");
}

// A pen leaves a tapered mark. Keep the two ends on the surveyed edge and
// vary pressure across its middle so adjoining roofs still meet.
function penEdge(a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return "";
  const weight = Math.min(length / 6, 0.65 + 0.26 * Math.sin(length));
  const x = (a.x + b.x) / 2,
    y = (a.y + b.y) / 2;
  const nx = (-dy / length) * weight,
    ny = (dx / length) * weight;
  return `M${number(a.x)} ${number(a.y)}Q${number(x + nx)} ${number(y + ny)} ${number(b.x)} ${number(b.y)}Q${number(x - nx * 0.65)} ${number(y - ny * 0.65)} ${number(a.x)} ${number(a.y)}Z`;
}

function buildingSvg(
  rings: Point[][],
  edges: Edge[],
  top: number,
  base: number,
  colours: Materials,
  outline: boolean,
  view: Frame["view"],
) {
  const roofs = rings.map((ring) =>
    path(ring.map((point) => offset(point, 0, -top))),
  );
  if (top === 0)
    return `<path d="${roofs.join("")}" fill="${colours.footprint}"/>`;

  const walls: { depth: number; colour: string; d: string }[] = [];
  let seams = "";
  for (const [a, b] of edges) {
    const roofA = offset(a, 0, -top);
    const roofB = offset(b, 0, -top);
    if (colours.sketch) seams += penEdge(roofA, roofB);
    else if (outline) seams += path([roofA, roofB], false);
    // Both exterior and courtyard walls face the camera on left-going edges.
    // Recover the world normal so the light remains fixed as the camera turns.
    const dx = b.x - a.x;
    // Suppress subpixel slivers when the full district is in view.
    if (dx >= (outline ? 0 : -0.35)) continue;
    const dy = (b.y - a.y) / view.ground;
    const east = view.east * dx - view.south * dy;
    const south = view.south * dx + view.east * dy;
    const shade =
      (-sun.east * south + sun.south * east) /
      (Math.hypot(east, south) * sunLength);
    const light = Math.max(0, Math.min(1, 0.55 + shade * 0.48));
    const index = Math.round(light * (colours.walls.length - 1));
    walls.push({
      depth: (a.y + b.y) / 2,
      colour: colours.walls[index],
      d: `${path([roofA, roofB], false)}V${number(b.y - base)}L${number(a.x)} ${number(a.y - base)}Z`,
    });
  }
  const sides = walls
    .sort((a, b) => a.depth - b.depth)
    .map(({ d, colour }) => `<path d="${d}" fill="${colour}"/>`)
    .join("");
  const roofEdges = colours.sketch
    ? `<path d="${seams}" fill="${colours.roofLine}" opacity=".82"/>`
    : outline
      ? roofSeams(seams, colours)
      : "";
  return `${sides}<path d="${roofs.join("")}" fill="${colours.roof}"/>${roofEdges}`;
}

function roofSeams(d: string, colours: Materials) {
  const line = `<path d="${d}" fill="none" stroke-linecap="round"`;
  switch (colours.finish) {
    case "overprint":
      return `${line} transform="translate(.8 .6)" stroke="${colours.water}" stroke-width=".9"/>${line} stroke="${colours.roofLine}" stroke-width=".75"/>`;
    case "cut":
      return `${line} stroke="${colours.roofLine}" stroke-width=".8"/>`;
    default:
      return `${line} stroke="${colours.edge}" stroke-width=".55"/>`;
  }
}

function constructionSvg(
  footprint: Footprint,
  ground: Ground,
  extent: number,
  top: number,
  base: number,
  { roofLine, sketch, twoColour }: Materials,
) {
  let roofs = "";
  let bases = "";
  let uprights = "";
  const raised = top - base > 0.5;
  for (const [start, end] of footprint.edges) {
    const a = ground(start);
    const b = ground(end);
    const roofA = offset(a, 0, -top),
      roofB = offset(b, 0, -top);
    roofs += sketch ? penEdge(roofA, roofB) : path([roofA, roofB], false);
    if (!raised) continue;
    bases += path([offset(a, 0, -base), offset(b, 0, -base)], false);
    // A tile cut is not a building corner. Extend real uprights slightly
    // beyond tall roofs to leave a draughtsperson's witness mark.
    if (start.x > 0 && start.x < extent && start.y > 0 && start.y < extent) {
      const extension = Math.min(1.8, (top - base) * 0.07);
      uprights += `M${number(a.x)} ${number(a.y - base)}V${number(a.y - top - extension)}`;
    }
  }
  const frame = raised
    ? `<path d="${bases}" stroke-dasharray="2.4 1.6" opacity="${twoColour ? 1 : 0.65}"/><path d="${uprights}"/>`
    : "";
  const roofInk = sketch
    ? `fill="${roofLine}" stroke="none"`
    : `stroke="${roofLine}" stroke-width=".75" stroke-linecap="round"`;
  return `<g fill="none" stroke="${roofLine}" stroke-width=".48">${frame}<path d="${roofs}" ${roofInk}/></g>`;
}

function addBuildings(
  tile: VectorTile,
  position: TilePosition,
  frame: Frame,
  colours: Materials,
  wireframe: boolean,
  buildings: Building[],
  shadows: string[],
) {
  const layer = tile.layers.building;
  if (!layer) return;
  const project = groundFor(position, layer.extent, frame);
  const { tileCount } = frame;
  const tileKey = `${((position.x % tileCount) + tileCount) % tileCount}/${position.y}`;
  for (let index = 0; index < layer.length; index++) {
    const feature = layer.feature(index);
    const { render_height, render_min_height, hide_3d } = feature.properties;
    if (feature.type !== 3 || [true, 1, "1", "true"].includes(hide_3d))
      continue;
    const metres = heightMetres(render_height);
    const minHeight = Math.min(metres, heightMetres(render_min_height));
    const verticalUnits = frame.unitsPerMetre * frame.heightScale;
    const size = metres * verticalUnits;
    const top = size * frame.view.rise;
    const base = minHeight * verticalUnits * frame.view.rise;
    const dx = size * frame.shadow.x;
    const dy = size * frame.shadow.y;
    const isVisible = (bounds: Bounds) =>
      intersects(
        { ...bounds, top: bounds.top - top, bottom: bounds.bottom - base },
        frame.height,
      );
    const castsShadow = (bounds: Bounds) =>
      !wireframe &&
      !colours.twoColour &&
      Math.hypot(dx, dy) >= 0.85 &&
      intersects(
        {
          left: bounds.left + Math.min(0, dx),
          right: bounds.right + Math.max(0, dx),
          top: bounds.top + Math.min(0, dy),
          bottom: bounds.bottom + Math.max(0, dy),
        },
        frame.height,
      );
    if (!frame.terrain) {
      const featureFrame = featureBounds(feature, project);
      if (frame.horizon > 0 && featureFrame.bottom < frame.horizon) continue;
      if (!isVisible(featureFrame) && !castsShadow(featureFrame)) continue;
    }

    for (const footprint of prepareFootprints(
      tile,
      `${tileKey}/${index}`,
      feature,
    )) {
      // Anchor the whole building to one sampled foundation so roofs remain level.
      const bounds2d = footprint.bounds;
      const lift =
        tileElevation(
          frame,
          position,
          (bounds2d.left + bounds2d.right) / (2 * layer.extent),
          (bounds2d.top + bounds2d.bottom) / (2 * layer.extent),
        ) *
        frame.unitsPerMetre *
        frame.view.rise;
      const ground: Ground = lift
        ? (point) => offset(project(point), 0, -lift)
        : project;
      const bounds = projectBounds(bounds2d, ground);
      if (!isVisible(bounds) && !castsShadow(bounds)) continue;
      const outer = footprint.rings[0].map(ground);
      const outlineBounds = ringBounds(outer);
      if (frame.horizon > 0 && outlineBounds.bottom + lift < frame.horizon)
        continue;
      const visible = isVisible(outlineBounds);
      const shadow = castsShadow(outlineBounds);
      if (!visible && !shadow) continue;
      const rings = [
        outer,
        ...footprint.rings.slice(1).map((ring) => ring.map(ground)),
      ];
      if (shadow) shadows.push(shadowPath(rings, dx, dy, minHeight / metres));
      if (visible) {
        buildings.push({
          // Along the same sight line, a footprint lower in camera space is closer.
          depth: outlineBounds.bottom + lift,
          elevation: metres,
          svg: wireframe
            ? constructionSvg(
                footprint,
                ground,
                layer.extent,
                top,
                base,
                colours,
              )
            : buildingSvg(
                rings,
                footprint.edges.map(([a, b]): Edge => [ground(a), ground(b)]),
                top,
                base,
                colours,
                colours.twoColour || frame.unitsPerMetre >= 0.55,
                frame.view,
              ),
          raised: top > base,
        });
      }
    }
  }
}

function groundSvg(frame: Frame, layers: LayerPaths, colours: Materials) {
  const roadWidth = Math.max(1.2, Math.min(9, frame.unitsPerMetre * 6));
  const patches = layers.terrain.sort((a, b) => a.depth - b.depth);
  const mesh = patches
    .map(
      (p) =>
        `<path d="${p.d}" fill="${p.colour}" stroke="${p.colour}" stroke-width=".26"/>`,
    )
    .join("");
  const water = layers.water.join("");
  // The water fill covers any stroke on an internal tile edge.
  const shoreline =
    colours.twoColour && water
      ? `<path d="${water}" fill="none" stroke="${colours.edge}" stroke-width="${number(roadWidth)}" stroke-linejoin="round"/>`
      : "";
  return `<rect width="${width}" height="${frame.height}" fill="${colours.land}"/>${mesh}<path d="${layers.parks.join("")}" fill="${colours.parks}"/>${shoreline}<path d="${water}" fill="${colours.water}"/><g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="scale(1 ${frame.view.ground})"><path d="${layers.lanes.join("")}" stroke="${colours.lanes}" stroke-width="${number(roadWidth * 0.47)}"/><path d="${layers.streets.join("")}" stroke="${colours.streets}" stroke-width="${number(roadWidth * 0.73)}"/><path d="${layers.arteries.join("")}" stroke="${colours.arteries}" stroke-width="${number(roadWidth)}"/></g>`;
}

function emptyLayers(): LayerPaths {
  return {
    parks: [],
    water: [],
    lanes: [],
    streets: [],
    arteries: [],
    terrain: [],
  };
}

export async function buildRelief(
  options: ReliefOptions,
  signal?: AbortSignal,
  report?: ReportLoadProgress,
): Promise<ReliefArtwork> {
  signal?.throwIfAborted();
  const frame = frameFor(options);
  let positions = positionsFor(frame, true);
  const expanded = options.terrainScale > 0 || options.heightScale > 1;
  if (positions.length > 128 && options.pitch <= 70 && !expanded) {
    throw new Error("Zoom in to load the relief map for this area.");
  }
  // Keep full-resolution buildings near the target. A coarser ground pass
  // still covers the entire visible strip when detailed tiles exceed budget.
  let groundFrame = frame;
  const separateGround =
    (options.pitch > 70 || expanded) && positions.length > detailTileBudget;
  if (separateGround) {
    const distance = (p: TilePosition) =>
      (p.x + 0.5 - frame.centreX) ** 2 + (p.y + 0.5 - frame.centreY) ** 2;
    positions.sort((a, b) => distance(a) - distance(b));
    positions.length = detailTileBudget;
    let groundTiles: TilePosition[];
    do {
      groundFrame = frameFor(options, groundFrame.zoom - 1);
      groundTiles = positionsFor(groundFrame, false);
    } while (groundTiles.length > detailTileBudget);
    positions = [...groundTiles, ...positions];
  }
  const layers = emptyLayers();
  const distanceLayers = emptyLayers();
  const farFrame = frameFor(
    options,
    distanceZoom(
      buildingZoom,
      frame.metresPerTile * frame.tileCount,
      options.widthMetres,
    ),
  );
  farFrame.height = frame.horizon;
  farFrame.horizon = frame.skyline;
  farFrame.originY = frame.distantOriginY;
  farFrame.view.ground = frame.distantGround;
  // Tile selection inverts the same vertical compression used to draw this band.
  farFrame.pitch = (Math.acos(frame.distantGround) * 180) / Math.PI;
  const nearTileCount = positions.length;
  if (frame.horizon > 0) positions.push(...positionsFor(farFrame, false));
  if (options.terrainScale) {
    const elevation = await loadTerrainElevation(positions, signal, report);
    const datum = elevation(
      frame.centreX / frame.tileCount,
      frame.centreY / frame.tileCount,
    );
    // Use one local vertical datum across the foreground and distant strip.
    const relative: TerrainElevation = (x, y) =>
      (elevation(x, y) - datum) * options.terrainScale;
    frame.terrain = groundFrame.terrain = farFrame.terrain = relative;
  }
  const colours = materials(options.theme);
  const buildings: Building[] = [];
  const shadows: string[] = [];
  const track = trackTiles("building", positions.length, report);
  for (let index = 0; index < positions.length; index += 4) {
    const batch = positions.slice(index, index + 4);
    const tiles = await Promise.all(
      batch.map((position) =>
        track((source) => loadTile(position, signal, source)),
      ),
    );
    for (const [offset, tile] of tiles.entries()) {
      // Yield between tiles so a busy worker can receive cancellation messages.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      const position = batch[offset];
      if (index + offset >= nearTileCount) {
        addGround(tile, position, farFrame, distanceLayers, colours);
        continue;
      }
      if (position.zoom === groundFrame.zoom)
        addGround(tile, position, groundFrame, layers, colours);
      if (position.zoom === buildingZoom)
        addBuildings(
          tile,
          position,
          frame,
          colours,
          options.wireframe,
          buildings,
          shadows,
        );
    }
  }

  report?.({ phase: "drawing" });
  const ground = groundSvg(frame, layers, colours);
  const softShadow = `<use href="#relief-shadow" transform="translate(${number(frame.shadow.x * 2)} ${number(frame.shadow.y * 2)})" opacity=".065"/>`;
  const shade = shadows.length
    ? `<defs><path id="relief-shadow" d="${shadows.join("")}" fill="${colours.shadow}"/></defs><use href="#relief-shadow" opacity=".18"/>${softShadow}`
    : "";
  const blocks = buildings
    .sort((a, b) => a.depth - b.depth || a.elevation - b.elevation)
    .map((building) => {
      if (colours.twoColour || frame.horizon <= 0) return building.svg;
      const distance = Math.max(
        0,
        1 - (building.depth - frame.horizon) / (0.35 * frame.height),
      );
      const haze =
        0.68 *
        Math.min(1, frame.horizon / (0.08 * frame.height)) *
        Math.min(1, distance) ** 2;
      return haze > 0.01
        ? `<g opacity="${(1 - haze).toFixed(2)}">${building.svg}</g>`
        : building.svg;
    })
    .join("");
  // Clip the two ground projections at their shared edge. Building silhouettes
  // are composited afterwards so nearby towers keep their foreground contrast.
  let surface = ground + shade;
  if (frame.horizon > 0) {
    const strip = (top: number, bottom: number, content: string) =>
      `<svg y="${top}" width="${width}" height="${bottom - top}" viewBox="0 ${top} ${width} ${bottom - top}" overflow="hidden">${content}</svg>`;
    surface =
      `<rect width="${width}" height="${frame.height}" fill="${options.theme.paper}"/>` +
      strip(
        frame.skyline,
        frame.horizon,
        groundSvg(farFrame, distanceLayers, colours),
      ) +
      strip(frame.horizon, frame.height, surface);
    if (!colours.twoColour) {
      const stops = horizonStops(frame.height, frame.horizon, frame.skyline)
        .map(
          ({ y, sky, opacity }) =>
            `<stop offset="${y}" stop-color="${sky ? options.theme.ink : options.theme.paper}" stop-opacity="${opacity}"/>`,
        )
        .join("");
      surface += `<defs><linearGradient id="relief-atmosphere" x2="0" y2="1">${stops}</linearGradient></defs><rect data-pdf-fade="relief-atmosphere" width="${width}" height="${frame.height}" fill="url(#relief-atmosphere)"/>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${frame.height}">${surface}${blocks}</svg>`;
  return {
    svg,
    count: buildings.filter(({ raised }) => raised).length,
  };
}
