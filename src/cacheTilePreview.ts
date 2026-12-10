import type { VectorTile } from "@mapbox/vector-tile";
import { decodeTerrainTile, tilePixels } from "./terrainElevation";
import { type CachedTile, readCachedTilePayload } from "./tileCache";
import { decodeVectorTile } from "./tileSource";

const mapLayers = [
  { name: "landcover", fill: "#d9e1cc" },
  { name: "landuse", fill: "#dfe2d2" },
  { name: "park", fill: "#c6d7b9" },
  { name: "water", fill: "#9abcc9", stroke: "#83a7b7" },
  { name: "waterway", stroke: "#83a7b7" },
  { name: "building", fill: "#797069" },
  { name: "transportation", stroke: "#514c43" },
] as const;
const elevationLabel = new Intl.NumberFormat("en-AU", {
  maximumFractionDigits: 0,
});

function drawVectorTile(context: CanvasRenderingContext2D, tile: VectorTile) {
  context.fillStyle = "#f2eee5";
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.lineWidth = 0.8;
  context.lineCap = "round";
  context.lineJoin = "round";
  let drawn = false;

  for (const style of mapLayers) {
    const layer = tile.layers[style.name];
    if (!layer) continue;
    const scale = context.canvas.width / layer.extent;
    for (let index = 0; index < layer.length; index++) {
      const feature = layer.feature(index);
      const fill =
        feature.type === 3 && "fill" in style ? style.fill : undefined;
      const stroke =
        feature.type === 2 && "stroke" in style ? style.stroke : undefined;
      if (!fill && !stroke) continue;
      context.beginPath();
      for (const line of feature.loadGeometry()) {
        if (!line.length) continue;
        context.moveTo(line[0].x * scale, line[0].y * scale);
        for (let point = 1; point < line.length; point++) {
          context.lineTo(line[point].x * scale, line[point].y * scale);
        }
        if (fill) context.closePath();
      }
      if (fill) {
        context.fillStyle = fill;
        context.fill("evenodd");
      } else if (stroke) {
        context.strokeStyle = stroke;
        context.stroke();
      }
      drawn = true;
    }
  }
  return drawn
    ? "Map preview · Roads, buildings, water and green space where available"
    : "No drawable map features in this tile.";
}

function drawElevation(
  context: CanvasRenderingContext2D,
  elevations: Float32Array,
) {
  let lowest = Infinity;
  let highest = -Infinity;
  for (const metres of elevations) {
    lowest = Math.min(lowest, metres);
    highest = Math.max(highest, metres);
  }
  const image = context.createImageData(tilePixels, tilePixels);
  const range = Math.max(1, highest - lowest);
  for (let y = 0; y < tilePixels; y++) {
    for (let x = 0; x < tilePixels; x++) {
      const pixel = y * tilePixels + x;
      const value = elevations[pixel];
      const west = x > 0 ? elevations[pixel - 1] : value;
      const north = y > 0 ? elevations[pixel - tilePixels] : value;
      const relief = Math.tanh((value - west + (value - north)) / 30) * 32;
      const light = 122 + ((value - lowest) / range) * 105 - relief;
      const offset = pixel * 4;
      image.data[offset] = light - 12;
      image.data[offset + 1] = light;
      image.data[offset + 2] = light - 7;
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return `Shaded elevation · ${elevationLabel.format(lowest)} to ${elevationLabel.format(highest)} m`;
}

export async function renderCachedTilePreview(
  { id, section }: CachedTile,
  signal: AbortSignal,
  size = tilePixels,
) {
  signal.throwIfAborted();
  const payload = await readCachedTilePayload(id);
  signal.throwIfAborted();
  if (!payload) return undefined;

  const image = document.createElement("canvas");
  image.width = size;
  image.height = size;
  const context = image.getContext("2d");
  if (!context) throw new Error("Could not create a tile preview.");

  if (section === "vector") {
    const tile = await decodeVectorTile(payload);
    signal.throwIfAborted();
    return { image, caption: drawVectorTile(context, tile) };
  }
  const elevations = await decodeTerrainTile(payload, signal);
  signal.throwIfAborted();
  if (size === tilePixels)
    return { image, caption: drawElevation(context, elevations) };

  const fullSize = document.createElement("canvas");
  fullSize.width = tilePixels;
  fullSize.height = tilePixels;
  const fullContext = fullSize.getContext("2d");
  if (!fullContext) throw new Error("Could not create an elevation preview.");
  const caption = drawElevation(fullContext, elevations);
  context.drawImage(fullSize, 0, 0, size, size);
  return { image, caption };
}

export function tilePreviewSize(pixels: number) {
  return Math.min(tilePixels, Math.max(32, Math.ceil(pixels)));
}
