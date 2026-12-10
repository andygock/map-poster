import type { Theme } from "./palette";

import {
  isPrintLayout,
  type MapBox,
  printDesign,
  printLayouts,
} from "./printLayouts";

export type { MapBox } from "./printLayouts";

export const templates = ["Map only", "Cityline", ...printLayouts] as const;
export type Template = (typeof templates)[number];
export const minorRoadWidth = 0.48;
export const mainRoadWidth = 0.92;

export function streetInk(theme: Theme, scale: number) {
  const estuary = theme.name === "Estuary";
  return {
    minor: minorRoadWidth * scale * (estuary ? 1.25 : 1),
    main: mainRoadWidth * scale * (estuary ? 1.9 : 1),
    boundary: 1.55 * scale,
    boundaryDash: [7 * scale, 4 * scale],
    shoreline: 1.8 * scale,
  };
}

export function defaultMapBorder(template: Template) {
  return template === "Cityline" || template === "Fade";
}

export function defaultCoordinates(template: Template) {
  return template !== "Cityline";
}

/** All coordinates are on a 600-unit sheet. Use the same crop for input, drawing and export. */
export function artworkBox(
  height: number,
  template: Template,
  showMapBorder = defaultMapBorder(template),
  showCoordinates = defaultCoordinates(template),
): MapBox {
  if (isPrintLayout(template))
    return printDesign(
      template,
      height,
      undefined,
      showCoordinates,
      showMapBorder,
    ).box;
  const s = Math.min(1, height / 600);
  const inset = showMapBorder ? 46 * s : 0;
  // The framed Cityline uses the former Gallery crop, with a caption area below.
  const bottom =
    template === "Cityline"
      ? ((showMapBorder ? 111 : 88) + (showCoordinates ? 16 : 0)) * s
      : inset;
  return {
    x: inset,
    y: inset,
    width: 600 - 2 * inset,
    height: height - inset - bottom,
  };
}
const citylineCarbon: Theme = {
  name: "Carbon",
  paper: "#ffffff",
  ink: "#111111",
  land: "#f9f9f8",
  water: "#bdbdbb",
  parks: "#ececeb",
  minor: "#a0a09e",
  main: "#282827",
};
export function printPalette(theme: Theme, template: Template): Theme {
  return theme.name === "Carbon" && template === "Cityline"
    ? citylineCarbon
    : theme;
}
