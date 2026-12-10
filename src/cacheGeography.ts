import { readCompressedJson } from "./maps";
import type { CachedTile } from "./tileCache";

export type PlaceReference = [
  name: string,
  lat: number,
  lon: number,
  countryCode: string,
  population: number,
];

export type GeoBounds = {
  north: number;
  south: number;
  west: number;
  east: number;
};
export type TileCoverage = GeoBounds & {
  zoom: number;
  lat: number;
  lon: number;
};

const countryNames = new Intl.DisplayNames("en-AU", { type: "region" });

export async function loadPlaceReference(signal: AbortSignal) {
  const source = `${import.meta.env.BASE_URL}maps/places/cache-locations.json.gz`;
  const response = await fetch(source, { signal });
  if (!response.ok)
    throw new Error("Could not read the offline place reference.");
  return readCompressedJson<PlaceReference[]>(response);
}

export function latitudeAtTileRow(row: number, size: number) {
  return (
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / size))) * 180) / Math.PI
  );
}

export function tileCoverage(address: string): TileCoverage {
  const [zoom, x, y] = address.split("/").map(Number);
  const size = 2 ** zoom;
  const longitude = (column: number) => (column / size) * 360 - 180;
  const latitude = (row: number) => latitudeAtTileRow(row, size);
  return {
    zoom,
    north: latitude(y),
    south: latitude(y + 1),
    west: longitude(x),
    east: longitude(x + 1),
    lat: latitude(y + 0.5),
    lon: longitude(x + 0.5),
  };
}

export function tileWidthKm(tile: TileCoverage) {
  return (
    ((tile.east - tile.west) / 360) *
    40_075 *
    Math.cos((tile.lat * Math.PI) / 180)
  );
}

function wrapLongitude(lon: number) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function coordinateLabel(lat: number, lon: number, digits = 2) {
  return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(digits)}° ${lon >= 0 ? "E" : "W"}`;
}

function distanceKm(
  lat: number,
  lon: number,
  otherLat: number,
  otherLon: number,
) {
  const radians = Math.PI / 180;
  const a =
    Math.sin(((otherLat - lat) * radians) / 2) ** 2 +
    Math.cos(lat * radians) *
      Math.cos(otherLat * radians) *
      Math.sin(((otherLon - lon) * radians) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function describeCache(tiles: CachedTile[], places: PlaceReference[]) {
  const buckets = new Map<string, PlaceReference[]>();
  const key = (lat: number, lon: number) =>
    `${Math.floor(lat)}:${Math.floor(wrapLongitude(lon))}`;
  for (const place of places) {
    const id = key(place[1], place[2]);
    const bucket = buckets.get(id);
    if (bucket) bucket.push(place);
    else buckets.set(id, [place]);
  }

  function describe(coverage: TileCoverage) {
    const { lat, lon } = coverage;
    const wide = tileWidthKm(coverage) > 200;
    const fallback = {
      area: coordinateLabel(
        Math.floor(lat / 10) * 10 + 5,
        Math.floor(lon / 10) * 10 + 5,
        0,
      ),
      name: wide ? "Wide-area tile" : "Outside indexed places",
      country: "",
    };
    if (wide || !places.length) return fallback;
    const lonRadius = 0.65 / Math.cos((lat * Math.PI) / 180);
    let nearest: PlaceReference | undefined;
    let best = Infinity;
    for (let y = Math.floor(lat - 0.65); y <= Math.floor(lat + 0.65); y++) {
      for (
        let x = Math.floor(lon - lonRadius);
        x <= Math.floor(lon + lonRadius);
        x++
      ) {
        for (const place of buckets.get(key(y, x)) ?? []) {
          const distance = distanceKm(lat, lon, place[1], place[2]);
          // Prefer a recognisable city when it is only a little farther away.
          const score = distance - (place[4] >= 100_000 ? 16 : 0);
          if (distance <= 65 && score < best) {
            best = score;
            nearest = place;
          }
        }
      }
    }
    if (!nearest) return fallback;
    const [name, , , code] = nearest;
    const country = /^[A-Z]{2}$/.test(code)
      ? (countryNames.of(code) ?? code)
      : code;
    return { area: `${name}, ${country}`, name: `Near ${name}`, country };
  }

  const locations = new Map<string, ReturnType<typeof describe>>();
  return tiles.map((tile) => {
    const coverage = tileCoverage(tile.coordinates);
    const location = locations.get(tile.coordinates) ?? describe(coverage);
    locations.set(tile.coordinates, location);
    return { tile, coverage, ...location };
  });
}

export type LocatedTile = ReturnType<typeof describeCache>[number];

export const worldBounds = { north: 90, south: -90, west: -180, east: 180 };

export const minimumCoverageSpan = 0.005;

export function zoomCoverage(
  bounds: GeoBounds,
  anchor: { x: number; y: number },
  factor: number,
): GeoBounds {
  const span = bounds.east - bounds.west;
  const width = Math.max(minimumCoverageSpan, Math.min(360, span * factor));
  if (width === span) return bounds;
  if (width === 360) return worldBounds;

  const unwrappedWest = bounds.west + anchor.x * (span - width);
  const west = wrapLongitude(unwrappedWest + width / 2) - width / 2;
  const height = width / 2;
  const north = Math.min(
    90,
    Math.max(-90 + height, bounds.north - anchor.y * (span / 2 - height)),
  );
  return { west, east: west + width, north, south: north - height };
}

export function panCoverage(
  bounds: GeoBounds,
  delta: { x: number; y: number },
): GeoBounds {
  const width = bounds.east - bounds.west;
  const height = bounds.north - bounds.south;
  if (!delta.x && !delta.y) return bounds;

  const west =
    wrapLongitude(bounds.west - delta.x * width + width / 2) - width / 2;
  const north = Math.min(
    90,
    Math.max(-90 + height, bounds.north + delta.y * height),
  );
  return { west, east: west + width, north, south: north - height };
}

export function fitCoverage(tiles: LocatedTile[]): GeoBounds {
  if (!tiles.length) return worldBounds;
  // Put the seam in the largest gap, so nearby tiles across the date line fit together.
  const longitudes = tiles
    .map(({ coverage }) => coverage.lon)
    .sort((a, b) => a - b);
  let seam = longitudes[0];
  let largestGap = -1;
  for (let i = 0; i < longitudes.length; i++) {
    const next =
      i + 1 < longitudes.length ? longitudes[i + 1] : longitudes[0] + 360;
    const gap = next - longitudes[i];
    if (gap > largestGap) {
      largestGap = gap;
      seam = wrapLongitude(next);
    }
  }
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { coverage } of tiles) {
    const shift = coverage.lon < seam - 1e-9 ? 360 : 0;
    west = Math.min(west, coverage.west + shift);
    east = Math.max(east, coverage.east + shift);
    south = Math.min(south, coverage.south);
    north = Math.max(north, coverage.north);
  }
  const width = Math.max(east - west, 2 * (north - south), 0.03) * 1.16;
  if (width >= 360) return worldBounds;
  const halfHeight = width / 4;
  const centreLat = Math.min(
    90 - halfHeight,
    Math.max(-90 + halfHeight, (north + south) / 2),
  );
  const centreLon = (west + east) / 2;
  return {
    north: centreLat + halfHeight,
    south: centreLat - halfHeight,
    west: centreLon - width / 2,
    east: centreLon + width / 2,
  };
}
