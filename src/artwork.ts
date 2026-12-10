import type { Theme } from "./palette";

import {
  isPrintLayout,
  type MapBox,
  printDesign,
  printLayouts,
} from "./printLayouts";

export type { MapBox } from "./printLayouts";

export const templates = [
  "Gallery",
  "Cityline",
  "Editorial",
  "Masthead",
  ...printLayouts,
] as const;
export type Template = (typeof templates)[number];
export const printMargin = 38;
export const minorRoadWidth = 0.48;
export const mainRoadWidth = 0.92;

/** All coordinates are on a 600-unit sheet. Use the same crop for input, drawing and export. */
export function artworkBox(
  height: number,
  template: Template,
  detail = true,
): MapBox {
  if (isPrintLayout(template)) return printDesign(template, height, detail).box;
  const s = Math.min(1, height / 600);
  switch (template) {
    case "Gallery": {
      const margin = 46 * s;
      return {
        x: margin,
        y: margin,
        width: 600 - 2 * margin,
        height: height - margin - 111 * s,
      };
    }
    case "Cityline":
      return { x: 0, y: 0, width: 600, height: height - 88 * s };
    case "Masthead":
      return { x: 0, y: 139 * s, width: 600, height: height - 139 * s };
    case "Editorial":
      return { x: 0, y: 0, width: 600, height: height - 118 * s };
  }
}
const galleryCarbon: Theme = {
  name: "Carbon",
  land: "#fafafa",
  water: "#ffffff",
  parks: "#ededed",
  minor: "#818181",
  main: "#171717",
  paper: "#ffffff",
  ink: "#111111",
};
const citylineCarbon: Theme = {
  ...galleryCarbon,
  land: "#f9f9f8",
  water: "#bdbdbb",
  parks: "#ececeb",
  minor: "#a0a09e",
  main: "#282827",
};
export function printPalette(theme: Theme, template: Template): Theme {
  if (theme.name === "Carbon") {
    if (template === "Gallery") return galleryCarbon;
    if (template === "Cityline") return citylineCarbon;
  }
  return theme;
}
