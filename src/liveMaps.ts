import { type City, cities, readCompressedJson } from "./maps";

type IndexedPlace = [
  id: number,
  name: string,
  lat: number,
  lon: number,
  countryCode: string,
  region: string,
  population: number,
  ...aliases: string[],
];

interface PhotonFeature {
  geometry: { type: string; coordinates: [number, number] };
  properties: {
    name?: string;
    country?: string;
    state?: string;
    county?: string;
    osm_type: string;
    osm_id: number;
  };
}

const searches = new Map<string, City[]>();
const placeBuckets = new Map<string, IndexedPlace[]>();
const placeDirectory = `${import.meta.env.BASE_URL}maps/places/`;
const countryNames = new Intl.DisplayNames("en", { type: "region" });
let bucketNames: Set<string> | undefined;
const searchEndpoint =
  import.meta.env.VITE_PHOTON_ENDPOINT || "https://photon.komoot.io/api/";

function normalise(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

async function findBucket(
  key: string,
  signal: AbortSignal,
): Promise<IndexedPlace[]> {
  const first = key.codePointAt(0);
  if (first === undefined) return [];
  const bucket = /^[a-z0-9]/.test(key)
    ? key[0]
    : `u${(first % 16).toString(16)}`;
  const cached = placeBuckets.get(bucket);
  if (cached) return cached;

  if (!bucketNames) {
    const index = await fetch(`${placeDirectory}index.json`, { signal });
    if (!index.ok) return [];
    bucketNames = new Set((await index.json()) as string[]);
  }
  if (!bucketNames.has(bucket)) return [];
  const response = await fetch(`${placeDirectory}${bucket}.json.gz`, {
    signal,
  });
  if (!response.ok) return [];
  const records = await readCompressedJson<IndexedPlace[]>(response);
  signal.throwIfAborted();

  if (placeBuckets.size >= 6) {
    const oldest = placeBuckets.keys().next().value;
    if (oldest !== undefined) placeBuckets.delete(oldest);
  }
  placeBuckets.set(bucket, records);
  return records;
}

async function searchIndex(key: string, signal: AbortSignal): Promise<City[]> {
  const records = await findBucket(key, signal);
  const exact: City[] = [];
  const qualified: City[] = [];
  const prefix: City[] = [];
  for (const [
    id,
    name,
    lat,
    lon,
    countryCode,
    region,
    ,
    ...aliases
  ] of records) {
    const names = [normalise(name), ...aliases];
    if (
      !names.some(
        (entry) => entry.startsWith(key) || key.startsWith(`${entry} `),
      )
    )
      continue;

    const country = countryNames.of(countryCode) ?? countryCode;
    const city = {
      id: `geonames-${id}`,
      city: name,
      country,
      region: region || undefined,
      lat,
      lon,
    };
    const bundled = cities.find(
      (entry) =>
        normalise(entry.city) === names[0] &&
        Math.abs(entry.lat - lat) < 0.1 &&
        Math.abs(entry.lon - lon) < 0.1,
    );
    if (names.includes(key)) {
      if (exact.length < 8) exact.push(bundled ?? city);
      continue;
    }
    const matched = names.find((entry) => key.startsWith(`${entry} `));
    if (matched) {
      const qualifiers = key.slice(matched.length + 1).split(" ");
      const abbreviation =
        countryCode === "US" ? "USA" : countryCode === "GB" ? "UK" : "";
      const area = normalise(
        `${country} ${countryCode} ${abbreviation} ${region}`,
      ).split(" ");
      if (
        qualified.length < 8 &&
        qualifiers.every((part) => area.includes(part))
      ) {
        qualified.push(bundled ?? city);
      }
    } else if (prefix.length < 8) {
      prefix.push(bundled ?? city);
    }
  }
  const unique = new Map<string, City>();
  for (const city of [...exact, ...qualified, ...prefix]) {
    if (unique.size === 8) break;
    unique.set(city.id, city);
  }
  return [...unique.values()];
}

export async function searchPlaces(
  query: string,
  signal: AbortSignal,
  reportSource?: (source: "bundled" | "memory" | "network") => void,
): Promise<City[]> {
  signal.throwIfAborted();
  const key = normalise(query);
  if (!key) return [];

  const local = cities.filter(
    (city) =>
      key === normalise(city.city) ||
      key === normalise(`${city.city} ${city.country}`),
  );
  if (local.length > 0) {
    reportSource?.("bundled");
    return local;
  }

  const cached = searches.get(key);
  if (cached) {
    reportSource?.("memory");
    return cached;
  }

  reportSource?.("bundled");
  const indexed = await searchIndex(key, signal).catch(() => {
    signal.throwIfAborted();
    return [];
  });
  if (indexed.length > 0) return indexed;

  const url = new URL(searchEndpoint, window.location.origin);
  url.searchParams.set("q", query.trim());
  url.searchParams.set("limit", "8");
  url.searchParams.set("lang", "en");
  for (const layer of ["city", "district", "locality"]) {
    url.searchParams.append("layer", layer);
  }
  reportSource?.("network");
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(18_000)]),
  });
  if (!response.ok) throw new Error("Place search is temporarily unavailable.");
  const { features } = (await response.json()) as { features: PhotonFeature[] };
  const results = new Map<string, City>();
  for (const { geometry, properties } of features) {
    const [lon, lat] = geometry.coordinates;
    const { name, country, state, county, osm_type, osm_id } = properties;
    if (
      geometry.type !== "Point" ||
      !name ||
      !country ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon)
    ) {
      continue;
    }
    const match = cities.find(
      (entry) =>
        normalise(entry.city) === normalise(name) &&
        normalise(entry.country) === normalise(country) &&
        Math.abs(entry.lat - lat) < 0.1 &&
        Math.abs(entry.lon - lon) < 0.1,
    );
    const region = [state, county].find(
      (part) => part && normalise(part) !== normalise(name),
    );
    const city = match ?? {
      id: `osm-${osm_type}-${osm_id}`,
      city: name,
      country,
      region,
      lat,
      lon,
    };
    results.set(city.id, city);
  }
  const places = [...results.values()];
  if (searches.size >= 24) {
    const oldest = searches.keys().next().value;
    if (oldest !== undefined) searches.delete(oldest);
  }
  searches.set(key, places);
  return places;
}
