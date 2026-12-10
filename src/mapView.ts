import { type City, mapWidthMetres, type RoadFrame } from "./maps";

const circumference = 40_075_016.686;
export const minimumZoom = 0.1;
export const maximumZoom = 8;
export const homeView = { x: 0, y: 0, zoom: 1 };
export type MapView = typeof homeView;
export type MapRect = { x: number; y: number; width: number; height: number };

export function groundCircumference(latitude: number) {
  return circumference * Math.cos((latitude * Math.PI) / 180);
}

export function viewportZoomLevel(
  viewportPixels: number,
  groundWidth: number,
  latitude: number,
) {
  // At zoom zero the projected world is 256 CSS pixels wide.
  return Math.log2(
    (viewportPixels * groundCircumference(latitude)) / (256 * groundWidth),
  );
}

/** Camera offsets use the same Mercator units as the original 1000-wide city map. */
export function mapProjection(city: City) {
  const baseWidth = mapWidthMetres(city);
  const latitude = (city.lat * Math.PI) / 180;
  const unit = baseWidth / (circumference * Math.cos(latitude) * 1000);
  const originY = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2;
  return { baseWidth, latitude, unit, originY };
}

export function limitPanY(y: number, originY: number, unit: number) {
  return Math.max(
    (0.002 - originY) / unit,
    Math.min((0.998 - originY) / unit, y),
  );
}

export function printRoadFrame(
  city: City,
  view: MapView,
  map: MapRect,
  aspect: number,
): RoadFrame {
  const { originY, unit } = mapProjection(city);
  // Match the poster's centred SVG slice so portrait prints do not fetch roads
  // across the full preview width. Keep the original coordinates for the inks.
  const width = Math.min(map.width, map.height * aspect);
  const height = width / aspect;
  const worldPerUnit = (1000 * unit) / (view.zoom * map.width);
  const centreX = ((city.lon + 180) / 360 + view.x * unit) % 1;
  const centreY = originY + view.y * unit;
  return {
    left: centreX - (width * worldPerUnit) / 2,
    right: centreX + (width * worldPerUnit) / 2,
    top: centreY - (height * worldPerUnit) / 2,
    bottom: centreY + (height * worldPerUnit) / 2,
    x: map.x + (map.width - width) / 2,
    y: map.y + (map.height - height) / 2,
    width,
  };
}
