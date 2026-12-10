import { useEffect, useMemo, useState } from "react";
import { startActivity } from "./ActivityStatus";
import type { City } from "./maps";
import type { Theme } from "./palette";
import { defaultReliefPitch, type ReliefOptions, renderRelief } from "./relief";

export const reliefHomeWidth = 950;
export const narrowestRelief = 180;
export const widestRelief = 3500;
export type Camera = { bearing: number; pitch: number };
export const homeCamera: Camera = {
  bearing: 0,
  pitch: Math.round(defaultReliefPitch),
};
type Scene = ReliefOptions & { key: string; cityId: string; city: string };
type Proof = {
  scene: Scene;
  url: string;
  svg: string;
  count: number;
};
export function useBuildingView(
  enabled: boolean,
  centre: City,
  width: number,
  heightScale: number,
  terrainScale: number,
  aspect: number,
  theme: Theme,
  wireframe: boolean,
  camera: Camera,
  dragging: boolean,
) {
  const { lat, lon, id, city } = centre;
  const scene = useMemo(
    () => ({
      lat,
      lon,
      widthMetres: width,
      heightScale,
      terrainScale,
      aspect,
      theme,
      wireframe,
      ...camera,
      city,
      cityId: id,
      key: [
        id,
        lat,
        lon,
        width,
        heightScale,
        terrainScale,
        aspect,
        theme.name,
        theme.land,
        wireframe,
        camera.bearing,
        camera.pitch,
      ].join("/"),
    }),
    [
      id,
      lat,
      lon,
      width,
      heightScale,
      terrainScale,
      aspect,
      theme,
      wireframe,
      city,
      camera,
    ],
  );
  const [proof, setProof] = useState<Proof | null>(null);
  const [failure, setFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const finalKey = proof?.scene.key;

  // biome-ignore lint/correctness/useExhaustiveDependencies: retrying deliberately repeats the same request.
  useEffect(() => {
    if (!enabled || dragging || finalKey === scene.key) return;
    const controller = new AbortController();
    let activity: ReturnType<typeof startActivity> | undefined;
    const timer = setTimeout(async () => {
      const job = startActivity(
        scene.terrainScale
          ? "Drawing terrain and buildings"
          : "Drawing buildings",
        scene.city,
      );
      activity = job;
      try {
        const result = await renderRelief(
          scene,
          controller.signal,
          (done, total) => job.update(`${done} / ${total} tiles`),
        );
        if (controller.signal.aborted) return;
        const imageUrl = (svg: string) =>
          URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        setProof({
          scene,
          svg: result.svg,
          count: result.count,
          url: imageUrl(result.svg),
        });
        setFailure(null);
        job.finish(
          scene.terrainScale
            ? "Terrain view ready"
            : result.count
              ? "Building view ready"
              : "No 3D coverage",
          result.count
            ? `${result.count.toLocaleString()} footprint parts`
            : scene.terrainScale
              ? "Terrain relief"
              : "Try a nearby area",
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          setFailure({
            key: scene.key,
            message:
              error instanceof Error &&
              error.message.startsWith("Terrain elevation")
                ? error.message
                : "Building data unavailable",
          });
          job.finish("Relief data unavailable", "Retry or select 2D");
        }
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
      activity?.finish();
    };
  }, [enabled, dragging, finalKey, scene, attempt]);
  useEffect(
    () => () => {
      if (proof) {
        URL.revokeObjectURL(proof.url);
      }
    },
    [proof],
  );
  const active = enabled && proof?.scene.cityId === id ? proof : null;
  const image =
    active && !dragging && finalKey === scene.key ? active.url : undefined;
  return {
    image,
    svg: active?.svg,
    ready:
      finalKey === scene.key &&
      !!active &&
      (terrainScale > 0 || active.count > 0) &&
      !dragging,
    empty: !terrainScale && finalKey === scene.key && active?.count === 0,
    error: failure?.key === scene.key ? failure.message : null,
    retry: () => {
      setFailure(null);
      setAttempt((n) => n + 1);
    },
  };
}
