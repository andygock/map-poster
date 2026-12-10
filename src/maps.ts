export interface City {
  id: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  region?: string;
}

export interface MapGeometry {
  boundaries?: string;
  footprints?: string;
  water: string;
  parks: string;
  minorRoads: string;
  mainRoads: string;
}

export const cities: readonly City[] = [
  { id: "paris", city: "Paris", country: "France", lat: 48.8566, lon: 2.3522 },
  {
    id: "london",
    city: "London",
    country: "United Kingdom",
    lat: 51.5072,
    lon: -0.1276,
  },
  {
    id: "new-york",
    city: "New York",
    country: "United States",
    lat: 40.7306,
    lon: -73.9866,
  },
  {
    id: "sydney",
    city: "Sydney",
    country: "Australia",
    lat: -33.8688,
    lon: 151.2093,
  },
  {
    id: "tokyo",
    city: "Tokyo",
    country: "Japan",
    lat: 35.6762,
    lon: 139.695,
  },
];

const bundledWidths = new Map([
  ["paris", 12_500],
  ["london", 13_000],
  ["new-york", 14_000],
  ["sydney", 14_000],
  ["tokyo", 15_000],
]);
const savedMaps = new Map<string, MapGeometry>();

export function mapWidthMetres(city: City): number {
  return bundledWidths.get(city.id) ?? 13_000;
}

export async function loadMap(
  city: City | string,
  signal?: AbortSignal,
  widthMetres?: number,
  report?: (completed: number, total: number) => void,
): Promise<MapGeometry> {
  signal?.throwIfAborted();
  const cityId = typeof city === "string" ? city : city.id;
  const bundled = cities.find((entry) => entry.id === cityId);
  const selected = typeof city === "string" ? bundled : city;
  if (!selected) throw new Error(`Unknown map: ${cityId}`);
  const defaultWidth = mapWidthMetres(selected);
  const width = widthMetres ?? defaultWidth;
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(selected.lat) ||
    !Number.isFinite(selected.lon)
  ) {
    throw new Error("Invalid map view.");
  }
  if (
    !bundled ||
    width !== defaultWidth ||
    selected.lat !== bundled.lat ||
    selected.lon !== bundled.lon
  ) {
    return loadLiveMap(selected, width, signal, report);
  }

  const cached = savedMaps.get(cityId);
  if (cached) return cached;

  const response = await fetch(
    `${import.meta.env.BASE_URL}maps/${cityId}.json.gz`,
    { signal },
  );
  if (!response.ok) throw new Error(`Could not load map: ${cityId}`);
  const geometry = await readCompressedJson<MapGeometry>(response);
  signal?.throwIfAborted();
  savedMaps.set(cityId, geometry);

  return geometry;
}

export async function readCompressedJson<T>(response: Response): Promise<T> {
  const bytes = await response.arrayBuffer();
  const data = new Uint8Array(bytes);
  // Some hosts apply Content-Encoding to .gz assets and Fetch decompresses them.
  const json =
    data[0] === 0x1f && data[1] === 0x8b
      ? await new Response(
          new Blob([bytes])
            .stream()
            .pipeThrough(new DecompressionStream("gzip")),
        ).text()
      : new TextDecoder().decode(data);
  return JSON.parse(json) as T;
}

export type MapWorkerReply =
  | { data: MapGeometry | null }
  | { error: string }
  | { progress: { completed: number; total: number } };
export interface RoadFrame {
  left: number;
  top: number;
  right: number;
  bottom: number;
  // Destination rectangle in the existing poster map's geometry coordinates.
  x: number;
  y: number;
  width: number;
}

export type MapWorkerRequest =
  | { city: City; widthMetres: number }
  | { roads: RoadFrame; cacheOnly?: boolean };

const liveMaps = new Map<string, MapGeometry>();

async function loadLiveMap(
  city: City,
  widthMetres: number,
  signal?: AbortSignal,
  report?: (completed: number, total: number) => void,
): Promise<MapGeometry> {
  signal?.throwIfAborted();
  const key = `${city.lat},${city.lon},${widthMetres}`;
  const cached = liveMaps.get(key);
  if (cached) {
    report?.(1, 1);
    return cached;
  }

  const data = await loadFromWorker({ city, widthMetres }, signal, report);
  if (!data) throw new Error("The map could not be loaded.");
  if (liveMaps.size >= 6) {
    const oldest = liveMaps.keys().next().value;
    if (oldest !== undefined) liveMaps.delete(oldest);
  }
  liveMaps.set(key, data);
  return data;
}

export async function loadDetailedRoads(
  roads: RoadFrame,
  signal: AbortSignal,
  report?: (completed: number, total: number) => void,
) {
  const geometry = await loadFromWorker({ roads }, signal, report);
  if (!geometry) throw new Error("Detailed roads could not be loaded.");
  const { minorRoads, mainRoads } = geometry;
  return { minorRoads, mainRoads };
}

export async function loadCachedDetailedRoads(
  roads: RoadFrame,
  signal: AbortSignal,
  report?: (completed: number, total: number) => void,
) {
  const geometry = await loadFromWorker(
    { roads, cacheOnly: true },
    signal,
    report,
  );
  if (!geometry) return null;
  const { minorRoads, mainRoads } = geometry;
  return { minorRoads, mainRoads };
}

function loadFromWorker(
  request: MapWorkerRequest,
  signal?: AbortSignal,
  report?: (completed: number, total: number) => void,
): Promise<MapGeometry | null> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./mapWorker.ts", import.meta.url), {
      type: "module",
    });
    const cleanUp = () => {
      worker.terminate();
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanUp();
      reject(signal?.reason);
    };

    worker.onmessage = ({ data }: MessageEvent<MapWorkerReply>) => {
      if ("progress" in data) {
        report?.(data.progress.completed, data.progress.total);
        return;
      }
      cleanUp();
      if ("error" in data) {
        reject(new Error(data.error));
        return;
      }
      resolve(data.data);
    };
    worker.onerror = () => {
      cleanUp();
      reject(new Error("The map could not be processed."));
    };
    signal?.addEventListener("abort", abort, { once: true });
    worker.postMessage(request);
  });
}
