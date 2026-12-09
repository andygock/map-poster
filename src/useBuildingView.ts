import { useEffect, useMemo, useRef, useState } from "react";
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
  draft: boolean;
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
        camera.bearing,
        camera.pitch,
      ].join("/"),
    }),
    [id, lat, lon, width, aspect, theme, city, camera],
  );
  const latest = useRef(scene);
  useEffect(() => {
    latest.current = scene;
  }, [scene]);
  const [proof, setProof] = useState<Proof | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const finalKey = proof && !proof.draft ? proof.scene.key : null;

  // At most one draft is built at a time. Intermediate pointer events coalesce while
  // it runs, and releasing the pointer cancels it in favour of the exact print view.
  useEffect(() => {
    if (!enabled || !dragging) return;
    const controller = new AbortController(),
      job = startActivity("Adjusting camera", "Interactive proof");
    let last = "",
      timer: ReturnType<typeof setTimeout>;
    async function draw() {
      const target = latest.current;
      if (target.key !== last) {
        last = target.key;
        try {
          const result = await renderRelief(
            { ...target, draft: true },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          setProof({
            scene: target,
            ...result,
            url: URL.createObjectURL(
              new Blob([result.svg], { type: "image/svg+xml" }),
            ),
            draft: true,
          });
        } catch {
          if (controller.signal.aborted) return;
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(draw, 100);
    }
    timer = setTimeout(draw, 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
      job.finish();
    };
  }, [enabled, dragging]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retrying deliberately repeats the same request.
  useEffect(() => {
    if (!enabled || dragging || finalKey === scene.key) return;
    const controller = new AbortController(),
      job = startActivity("Drawing buildings", scene.city);
    const timer = setTimeout(async () => {
      try {
        const result = await renderRelief(
          scene,
          controller.signal,
          (done, total) => job.update(`${done} / ${total} tiles`),
        );
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(
          new Blob([result.svg], { type: "image/svg+xml" }),
        );
        setProof({ scene, ...result, url, draft: false });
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
      job.finish();
    };
  }, [enabled, dragging, finalKey, scene, attempt]);
  useEffect(
    () => () => {
      if (proof) URL.revokeObjectURL(proof.url);
    },
    [proof],
  );
  const active = enabled && proof?.scene.cityId === id ? proof : null;
  const image = active
    ? {
        url: active.url,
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
