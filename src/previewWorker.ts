import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

let paths: Record<keyof MapGeometry, Path2D> | undefined;
self.onmessage = async ({
  data,
}: {
  data: { geometry?: MapGeometry; theme: Theme; version: number };
}) => {
  const { geometry, theme, version } = data;
  if (geometry)
    paths = {
      water: new Path2D(geometry.water),
      parks: new Path2D(geometry.parks),
      mainRoads: new Path2D(geometry.mainRoads),
      minorRoads: new Path2D(geometry.minorRoads),
    };
  if (!paths) return;
  const surface = new OffscreenCanvas(1800, 1440);
  const ctx = surface.getContext("2d");
  if (!ctx) return;
  ctx.scale(1.8, 1.8);
  ctx.fillStyle = theme.land;
  ctx.fillRect(0, 0, 1000, 800);
  ctx.fillStyle = theme.parks;
  ctx.fill(paths.parks);
  ctx.fillStyle = theme.water;
  ctx.fill(paths.water);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = theme.minor;
  ctx.lineWidth = 1;
  ctx.stroke(paths.minorRoads);
  ctx.strokeStyle = theme.main;
  ctx.lineWidth = 2.6;
  ctx.stroke(paths.mainRoads);
  self.postMessage({
    version,
    blob: await surface.convertToBlob({ type: "image/png" }),
  });
};
