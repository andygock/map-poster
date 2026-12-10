import type { TilePosition } from "./tileSource";

interface TerrainVertex {
  x: number;
  y: number;
  elevation: number;
  depth: number;
}

interface TerrainPatch {
  depth: number;
  d: string;
  colour: string;
}

const sunUp = Math.SQRT1_2;
const shadeSteps = 16;

function shadePalette(base: string) {
  const hex = base.slice(1);
  const rgb = Number.parseInt(
    hex.length === 3 ? hex.replace(/./g, (channel) => channel.repeat(2)) : hex,
    16,
  );
  return Array.from({ length: 2 * shadeSteps + 1 }, (_, index) => {
    if (index === shadeSteps) return base;
    const shade = (index - shadeSteps) / shadeSteps;
    const weight = shade < 0 ? -shade * 0.48 : shade * 0.62;
    const target = shade < 0 ? 0 : 255;
    const channels = [16, 8, 0].map((shift) => {
      const channel = (rgb >> shift) & 255;
      return Math.round(channel + (target - channel) * weight)
        .toString(16)
        .padStart(2, "0");
    });
    return `#${channels.join("")}`;
  });
}

function shadeIndex(east: number, south: number) {
  // East and south slope components are in metres per metre. The north-west
  // sun lights the upward surface normal independently of the artwork bearing.
  const light = (sunUp + 0.5 * (east + south)) / Math.hypot(east, south, 1);
  const delta = light - sunUp;
  const shade = delta < 0 ? Math.max(-1, delta / sunUp) : delta / (1 - sunUp);
  return shadeSteps + Math.round(shade * shadeSteps);
}

function turning(a: TerrainVertex, b: TerrainVertex, c: TerrainVertex) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function terrainSurface(
  position: TilePosition,
  divisions: number,
  sample: (x: number, y: number) => TerrainVertex,
  metresPerTile: number,
  baseColour: string,
  viewport: { top: number; bottom: number; width: number },
): TerrainPatch[] {
  const patches: TerrainPatch[] = [];
  const colours = shadePalette(baseColour);
  const metresPerCell = metresPerTile / divisions;
  const sampleRow = (row: number) =>
    Array.from({ length: divisions + 1 }, (_, column) => {
      const { x, y, elevation, depth } = sample(
        column / divisions,
        row / divisions,
      );
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        elevation,
        depth,
      };
    });

  const add = (colour: string, points: TerrainVertex[]) => {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    let depth = 0;
    for (const point of points) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
      depth += point.depth;
    }
    if (
      right <= 0 ||
      left >= viewport.width ||
      bottom <= viewport.top ||
      top >= viewport.bottom
    )
      return;

    patches.push({
      depth: depth / points.length,
      d: `M${points.map(({ x, y }) => `${x} ${y}`).join(" ")}Z`,
      colour,
    });
  };

  let north = sampleRow(0);
  for (let row = 0; row < divisions; row++) {
    const south = sampleRow(row + 1);
    for (let column = 0; column < divisions; column++) {
      const nw = north[column];
      const ne = north[column + 1];
      const sw = south[column];
      const se = south[column + 1];
      const eastTop = (ne.elevation - nw.elevation) / metresPerCell;
      const eastBottom = (se.elevation - sw.elevation) / metresPerCell;
      const southLeft = (sw.elevation - nw.elevation) / metresPerCell;
      const southRight = (se.elevation - ne.elevation) / metresPerCell;

      // Alternate the diagonal across the map to avoid a directional bias in
      // the mesh. Keep the triangles separate where the projected surface folds.
      const even =
        ((position.x + position.y) * divisions + column + row) % 2 === 0;
      const first = even ? [nw, ne, se] : [nw, ne, sw];
      const second = even ? [nw, se, sw] : [ne, se, sw];
      const firstColour =
        colours[shadeIndex(eastTop, even ? southRight : southLeft)];
      const secondColour =
        colours[shadeIndex(eastBottom, even ? southLeft : southRight)];
      const firstArea = turning(first[0], first[1], first[2]);
      const secondArea = turning(second[0], second[1], second[2]);
      if (firstColour === secondColour && firstArea * secondArea > 0) {
        add(firstColour, [nw, ne, se, sw]);
      } else {
        if (firstArea !== 0) add(firstColour, first);
        if (secondArea !== 0) add(secondColour, second);
      }
    }
    north = south;
  }
  return patches;
}
