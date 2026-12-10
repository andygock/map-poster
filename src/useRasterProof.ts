import { useEffect, useRef, useState } from "react";
import { startActivity } from "./ActivityStatus";
import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

/** Reuse a raster proof during drags. The export always uses the original vectors. */
export function useRasterProof(
  geometry: MapGeometry | undefined,
  theme: Theme,
  inkScale: number,
) {
  const worker = useRef<Worker | null>(null),
    previous = useRef<MapGeometry | undefined>(undefined),
    version = useRef(0);
  const [proof, setProof] = useState<{
    geometry: MapGeometry;
    theme: Theme;
    url: string;
    inkScale: number;
  } | null>(null);
  useEffect(() => {
    if (typeof OffscreenCanvas === "undefined") return;
    const renderer = new Worker(
      new URL("./previewWorker.ts", import.meta.url),
      { type: "module" },
    );
    worker.current = renderer;
    return () => {
      renderer.terminate();
      worker.current = null;
      previous.current = undefined;
    };
  }, []);
  useEffect(() => {
    const renderer = worker.current;
    if (!geometry || !renderer) return;
    const task = startActivity("Rendering preview", theme.name);
    const current = ++version.current;
    renderer.onmessage = ({
      data,
    }: {
      data: { version: number; blob: Blob };
    }) => {
      if (data.version !== current) return;
      const layers =
        4 +
        Number(!!geometry.footprints) +
        Number(!!(theme.boundary && geometry.boundaries));
      task.finish("Preview ready", `${theme.name} · ${layers} map layers`);
      setProof({
        geometry,
        theme,
        inkScale,
        url: URL.createObjectURL(data.blob),
      });
    };
    renderer.onerror = () => task.finish("Preview ready", "Vector rendering");
    const timer = setTimeout(() => {
      renderer.postMessage({
        geometry: geometry === previous.current ? undefined : geometry,
        theme,
        version: current,
        inkScale,
      });
      previous.current = geometry;
    }, 85);
    return () => {
      clearTimeout(timer);
      task.finish();
      renderer.onmessage = null;
    };
  }, [geometry, theme, inkScale]);
  useEffect(
    () => () => {
      if (proof) URL.revokeObjectURL(proof.url);
    },
    [proof],
  );
  return proof?.geometry === geometry &&
    proof?.theme === theme &&
    proof.inkScale === inkScale
    ? proof.url
    : undefined;
}
