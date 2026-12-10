import type { Theme } from "./palette";

export {
  defaultReliefPitch,
  reliefGroundY,
  reliefPan,
} from "./reliefProjection";

export interface ReliefOptions {
  lat: number;
  lon: number;
  widthMetres: number;
  heightScale: number;
  terrainScale: number;
  aspect: number;
  theme: Theme;
  wireframe: boolean;
  bearing: number;
  pitch: number;
}

export interface ReliefArtwork {
  svg: string;
  count: number;
}

export type ReliefProgress = (completed: number, total: number) => void;

export type ReliefRequest =
  | { id: number; options: ReliefOptions }
  | { id: number; abort: true };

export type ReliefReply = { id: number } & (
  | { artwork: ReliefArtwork }
  | { error: string }
  | { completed: number; total: number }
);

type Pending = {
  resolve: (artwork: ReliefArtwork) => void;
  reject: (reason: unknown) => void;
  cleanUp: () => void;
  report?: ReliefProgress;
};

const pending = new Map<number, Pending>();
let nextId = 0;
let worker: Worker | undefined;

function getWorker() {
  if (worker) return worker;
  const active = new Worker(new URL("./reliefWorker.ts", import.meta.url), {
    type: "module",
  });
  active.onmessage = ({ data }: MessageEvent<ReliefReply>) => {
    const request = pending.get(data.id);
    if (!request) return;
    if ("completed" in data) {
      request.report?.(data.completed, data.total);
      return;
    }
    request.cleanUp();
    if ("error" in data) request.reject(new Error(data.error));
    else request.resolve(data.artwork);
  };
  active.onerror = () => {
    active.terminate();
    worker = undefined;
    for (const request of pending.values()) {
      request.cleanUp();
      request.reject(new Error("The relief map could not be processed."));
    }
  };
  worker = active;
  return active;
}

export async function renderRelief(
  options: ReliefOptions,
  signal?: AbortSignal,
  onProgress?: ReliefProgress,
): Promise<ReliefArtwork> {
  signal?.throwIfAborted();
  const active = getWorker();
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const cleanUp = () => {
      pending.delete(id);
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanUp();
      active.postMessage({ id, abort: true } satisfies ReliefRequest);
      reject(signal?.reason);
    };
    pending.set(id, { resolve, reject, cleanUp, report: onProgress });
    signal?.addEventListener("abort", abort, { once: true });
    try {
      active.postMessage({ id, options } satisfies ReliefRequest);
    } catch (error) {
      cleanUp();
      reject(error);
    }
  });
}
