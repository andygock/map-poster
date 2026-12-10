import { streetInk } from "./artwork";
import type { MapGeometry } from "./maps";
import { isTwoColourTheme, type Theme } from "./palette";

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
      boundaries: new Path2D(geometry.boundaries ?? ""),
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
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const strokes = streetInk(theme, inkScale);
  const twoColour = isTwoColourTheme(theme);
  ctx.fillStyle = theme.land;
  ctx.fillRect(0, 0, 1000, 800);
  ctx.fillStyle = theme.parks;
  ctx.fill(paths.parks);
  if (twoColour) {
    // Fill the joined water after stroking so overlapping water hides tile edges.
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = strokes.shoreline;
    ctx.stroke(paths.water);
  }
  ctx.fillStyle = theme.water;
  ctx.fill(paths.water);
  ctx.fillStyle = theme.footprint ?? theme.ink;
  ctx.globalAlpha = twoColour ? 1 : 0.14;
  ctx.fill(paths.footprints);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.minor;
  ctx.lineWidth = strokes.minor;
  ctx.stroke(paths.minorRoads);
  ctx.strokeStyle = theme.main;
  ctx.lineWidth = strokes.main;
  ctx.stroke(paths.mainRoads);
  if (theme.boundary) {
    ctx.strokeStyle = theme.boundary;
    ctx.lineWidth = strokes.boundary;
    ctx.setLineDash(strokes.boundaryDash);
    ctx.stroke(paths.boundaries);
  }
  self.postMessage({
    version,
    blob: await surface.convertToBlob({ type: "image/png" }),
  });
};
