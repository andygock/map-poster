import type { ReportTileSource } from "./mapProgress";

export const tileCacheSections = {
  vector: "Maps and buildings",
  terrain: "Terrain elevation",
} as const;

export type TileCacheSection = keyof typeof tileCacheSections;

export interface CachedTile {
  id: string;
  section: TileCacheSection;
  coordinates: string;
  bytes: number;
  savedAt: number;
}

export type CacheRemoval =
  | { all: true }
  | { section: TileCacheSection }
  | { tiles: CachedTile[] };

let connection: Promise<IDBDatabase> | undefined;

function openCache() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    // The existing database name keeps previously downloaded tiles available.
    const request = indexedDB.open("atlas-press-tiles", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("tiles", { keyPath: "id" }).createIndex(
        "section",
        "section",
      );
      db.createObjectStore("payloads");
      db.createObjectStore("revisions");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      db.onclose = () => {
        connection = undefined;
      };
      resolve(db);
    };
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function resultOf<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function committed(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function listCachedTiles(): Promise<CachedTile[]> {
  const db = await openCache();
  // The manager can browse and total the cache without reading tile bodies.
  return resultOf(db.transaction("tiles").objectStore("tiles").getAll());
}

export async function readCachedTilePayload(id: string) {
  const db = await openCache();
  return resultOf<Blob | undefined>(
    db.transaction("payloads").objectStore("payloads").get(id),
  );
}

export async function hasCachedTilePayloads(
  section: TileCacheSection,
  coordinates: string[],
) {
  const db = await openCache();
  const payloads = db.transaction("payloads").objectStore("payloads");
  const keys = await Promise.all(
    [...new Set(coordinates)].map((address) =>
      resultOf(payloads.getKey(`${section}:${address}`)),
    ),
  );
  return keys.every((key) => key !== undefined);
}

export async function clearCachedTiles(removal: CacheRemoval) {
  const db = await openCache();
  const transaction = db.transaction(
    ["tiles", "payloads", "revisions"],
    "readwrite",
  );
  const done = committed(transaction);
  const tiles = transaction.objectStore("tiles");
  const payloads = transaction.objectStore("payloads");
  const revisions = transaction.objectStore("revisions");
  const remove = (key: IDBValidKey) => {
    tiles.delete(key);
    payloads.delete(key);
  };

  const affected = new Set<TileCacheSection>();
  if ("all" in removal) {
    tiles.clear();
    payloads.clear();
    for (const section of Object.keys(
      tileCacheSections,
    ) as TileCacheSection[]) {
      affected.add(section);
    }
  } else if ("tiles" in removal) {
    for (const tile of removal.tiles) {
      remove(tile.id);
      affected.add(tile.section);
    }
  } else {
    const { section } = removal;
    affected.add(section);
    const keys = tiles.index("section").getAllKeys(section);
    keys.onsuccess = () => {
      for (const key of keys.result) remove(key);
    };
  }

  // Invalidate downloads already in flight, including those in other tabs.
  for (const section of affected) {
    const current = revisions.get(section);
    current.onsuccess = () => revisions.put((current.result ?? 0) + 1, section);
  }
  await done;
}

async function readTile(section: TileCacheSection, id: string) {
  const db = await openCache();
  const transaction = db.transaction(["payloads", "revisions"]);
  const [blob, revision] = await Promise.all([
    resultOf<Blob | undefined>(transaction.objectStore("payloads").get(id)),
    resultOf<number | undefined>(
      transaction.objectStore("revisions").get(section),
    ),
  ]);
  return { blob, revision };
}

async function storeTile(tile: CachedTile, blob: Blob, revision?: number) {
  const db = await openCache();
  const transaction = db.transaction(
    ["tiles", "payloads", "revisions"],
    "readwrite",
  );
  const done = committed(transaction);
  const current = transaction.objectStore("revisions").get(tile.section);
  current.onsuccess = () => {
    if (current.result !== revision) return;
    transaction.objectStore("tiles").put(tile);
    transaction.objectStore("payloads").put(blob, tile.id);
  };
  await done;
}

export async function loadCachedTile<T>(
  section: TileCacheSection,
  coordinates: string,
  download: () => Promise<Blob>,
  decode: (blob: Blob) => Promise<T>,
  signal?: AbortSignal,
  reportSource?: ReportTileSource,
) {
  signal?.throwIfAborted();
  const id = `${section}:${coordinates}`;
  const cached = await readTile(section, id).catch(() => undefined);
  signal?.throwIfAborted();
  if (cached?.blob) {
    reportSource?.("cache");
    try {
      const decoded = await decode(cached.blob);
      signal?.throwIfAborted();
      return decoded;
    } catch {
      signal?.throwIfAborted();
    }
  }
  reportSource?.("network");
  const blob = await download();
  signal?.throwIfAborted();
  const decoded = await decode(blob);
  signal?.throwIfAborted();
  if (cached) {
    // The 2D worker is terminated after replying, so commit before it returns.
    await storeTile(
      { id, section, coordinates, bytes: blob.size, savedAt: Date.now() },
      blob,
      cached.revision,
    ).catch(() => undefined);
  }
  signal?.throwIfAborted();
  return decoded;
}
