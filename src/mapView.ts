import { type City, mapWidthMetres } from "./maps";

const circumference = 40_075_016.686;
export const minimumZoom = 0.1;
export const maximumZoom = 8;
export const homeView = { x: 0, y: 0, zoom: 1 };
export type MapView = typeof homeView;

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
