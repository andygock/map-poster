import { mainRoadWidth, minorRoadWidth } from "./artwork";
import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

let paths: Record<keyof MapGeometry, Path2D> | undefined;
self.onmessage = async ({
  data,
}: {
  data: {
    geometry?: MapGeometry;
    theme: Theme;
    inkScale: number;
    version: number;
  };
}) => {
  const { geometry, theme, version, inkScale } = data;
  if (geometry)
    paths = {
      footprints: new Path2D(geometry.footprints ?? ""),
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
  ctx.fillStyle = theme.ink;
  ctx.globalAlpha = 0.14;
  ctx.fill(paths.footprints);
  ctx.globalAlpha = 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = theme.minor;
  ctx.lineWidth = minorRoadWidth * inkScale;
  ctx.stroke(paths.minorRoads);
  ctx.strokeStyle = theme.main;
  ctx.lineWidth = mainRoadWidth * inkScale;
  ctx.stroke(paths.mainRoads);
  self.postMessage({
    version,
    blob: await surface.convertToBlob({ type: "image/png" }),
  });
};
