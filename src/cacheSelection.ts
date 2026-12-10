import type { GeoBounds, LocatedTile } from "./cacheGeography";

export interface CoverageSelection {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const wholeCoverage: CoverageSelection = {
  left: 0,
  top: 0,
  right: 1,
  bottom: 1,
};

export function coverageStack(tiles: LocatedTile[], selected?: LocatedTile) {
  const layers = new Map<string, LocatedTile>();
  for (const entry of tiles) {
    const address = entry.tile.coordinates;
    if (!layers.has(address) || entry.tile.section === "vector") {
      layers.set(address, entry);
    }
  }
  if (selected) layers.delete(selected.tile.coordinates);
  const stack = [...layers.values()].sort(
    (a, b) => a.coverage.zoom - b.coverage.zoom,
  );
  if (selected) stack.push(selected);
  return stack;
}

function intersectionArea(selection: GeoBounds, tile: GeoBounds) {
  const height =
    Math.min(selection.north, tile.north) -
    Math.max(selection.south, tile.south);
  if (height <= 0) return 0;
  const shift =
    360 *
    Math.round((selection.west + selection.east - tile.west - tile.east) / 720);
  let width = 0;
  for (const offset of [shift - 360, shift, shift + 360]) {
    width += Math.max(
      0,
      Math.min(selection.east, tile.east + offset) -
        Math.max(selection.west, tile.west + offset),
    );
  }
  return height * width;
}

function* ancestors(address: string) {
  let [zoom, x, y] = address.split("/").map(Number);
  while (zoom > 0) {
    zoom--;
    x = Math.floor(x / 2);
    y = Math.floor(y / 2);
    yield `${zoom}/${x}/${y}`;
  }
}

export function selectCoverageTiles(
  area: CoverageSelection,
  bounds: GeoBounds,
  visible: LocatedTile[],
  cached: LocatedTile[],
  selected?: LocatedTile,
) {
  const width = bounds.east - bounds.west;
  const height = bounds.north - bounds.south;
  const region = {
    west: bounds.west + area.left * width,
    east: bounds.west + area.right * width,
    north: bounds.north - area.top * height,
    south: bounds.north - area.bottom * height,
  };
  let occludedRegion: GeoBounds | undefined;
  const top = [];
  if (selected) {
    const shift =
      360 *
      Math.round(
        (region.west +
          region.east -
          selected.coverage.west -
          selected.coverage.east) /
          720,
      );
    occludedRegion = {
      west: Math.max(region.west, selected.coverage.west + shift),
      east: Math.min(region.east, selected.coverage.east + shift),
      north: Math.min(region.north, selected.coverage.north),
      south: Math.max(region.south, selected.coverage.south),
    };
    if (
      occludedRegion.west < occludedRegion.east &&
      occludedRegion.south < occludedRegion.north
    ) {
      top.push(selected.tile);
    } else {
      occludedRegion = undefined;
    }
  }

  // XYZ tiles are nested or disjoint. Account for already covered area once per ancestor.
  const covered = new Map<string, number>();
  for (const { tile, coverage } of coverageStack(visible, selected).reverse()) {
    if (tile.coordinates === selected?.tile.coordinates) continue;
    const overlap = intersectionArea(region, coverage);
    const exposed =
      overlap -
      (occludedRegion ? intersectionArea(occludedRegion, coverage) : 0);
    const remaining = exposed - (covered.get(tile.coordinates) ?? 0);
    if (remaining <= overlap * 1e-10) continue;
    top.push(tile);
    for (const parent of ancestors(tile.coordinates)) {
      covered.set(parent, (covered.get(parent) ?? 0) + remaining);
    }
  }

  const topAddresses = new Set(top.map((tile) => tile.coordinates));
  const parents = new Set<string>();
  for (const address of topAddresses) {
    for (const parent of ancestors(address)) parents.add(parent);
  }
  const cascade = cached
    .filter(({ tile, coverage }) => {
      const address = tile.coordinates;
      if (topAddresses.has(address)) return true;
      if (!intersectionArea(region, coverage)) return false;
      if (parents.has(address)) return true;
      for (const parent of ancestors(address)) {
        if (topAddresses.has(parent)) return true;
      }
      return false;
    })
    .map(({ tile }) => tile);
  return { top, cascade };
}
