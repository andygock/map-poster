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
  groundUrl: string;
};
const radians = Math.PI / 180;

/** Match the old ground plane to the moving camera between worker drawings. */
function proofTransform(old: Scene, next: Scene) {
  const metres = 40_075_016.686 / 360;
  const east =
    (((old.lon - next.lon + 540) % 360) - 180) *
    metres *
    Math.cos(next.lat * radians);
  const south = (next.lat - old.lat) * metres;
  const heading = next.bearing * radians,
    turn = (next.bearing - old.bearing) * radians;
  const dx =
    ((east * Math.cos(heading) + south * Math.sin(heading)) * 1000) /
    next.widthMetres;
  const oldPitch = Math.cos(old.pitch * radians),
    newPitch = Math.cos(next.pitch * radians);
  const dy =
    ((-east * Math.sin(heading) + south * Math.cos(heading)) *
      newPitch *
      1000) /
    next.widthMetres;
  const scale = old.widthMetres / next.widthMetres;
  return `translate(${500 + dx} ${500 / next.aspect + dy}) scale(${scale}) matrix(${Math.cos(turn)} ${-Math.sin(turn) * newPitch} ${Math.sin(turn) / oldPitch} ${(Math.cos(turn) * newPitch) / oldPitch} 0 0) translate(-500 ${-500 / old.aspect})`;
}
export function useBuildingView(
  enabled: boolean,
  centre: City,
  width: number,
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
        aspect,
        theme.name,
        theme.land,
        wireframe,
        camera.bearing,
        camera.pitch,
      ].join("/"),
    }),
    [id, lat, lon, width, aspect, theme, wireframe, city, camera],
  );
  const [proof, setProof] = useState<Proof | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const finalKey = proof?.scene.key;

  // biome-ignore lint/correctness/useExhaustiveDependencies: retrying deliberately repeats the same request.
  useEffect(() => {
    if (!enabled || dragging || finalKey === scene.key) return;
    const controller = new AbortController();
    let activity: ReturnType<typeof startActivity> | undefined;
    const timer = setTimeout(async () => {
      const job = startActivity("Drawing buildings", scene.city);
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
          groundUrl: imageUrl(result.groundSvg),
        });
        setFailure(null);
        job.finish(
          result.count ? "Building view ready" : "No 3D coverage",
          result.count
            ? `${result.count.toLocaleString()} footprint parts`
            : "Try a nearby area",
        );
      } catch {
        if (!controller.signal.aborted) {
          setFailure(scene.key);
          job.finish("Building data unavailable", "Retry or select 2D");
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
        URL.revokeObjectURL(proof.groundUrl);
      }
    },
    [proof],
  );
  const active = enabled && proof?.scene.cityId === id ? proof : null;
  const moving = dragging || finalKey !== scene.key;
  const image = active
    ? {
        url: moving ? active.groundUrl : active.url,
        overscan: moving,
        height: 1000 / active.scene.aspect,
        transform: proofTransform(active.scene, scene),
      }
    : undefined;
  return {
    image,
    svg: active?.svg,
    ready: finalKey === scene.key && !!active?.count && !dragging,
    empty: finalKey === scene.key && active?.count === 0,
    error: failure === scene.key ? "Building data unavailable" : null,
    retry: () => {
      setFailure(null);
      setAttempt((n) => n + 1);
    },
  };
}
