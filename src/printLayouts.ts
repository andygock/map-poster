import { cartoucheCentre, centreCartouche } from "./cartouchePosition";

export const printLayouts = [
  "Headpiece",
  "Cartouche",
  "Fade",
  "Plaque",
] as const;
export type PrintLayout = (typeof printLayouts)[number];
export function isPrintLayout(name: string): name is PrintLayout {
  return printLayouts.some((layout) => layout === name);
}

export type MapBox = { x: number; y: number; width: number; height: number };
export type Lettering = {
  x: number;
  y: number;
  width: number;
  size: number;
};

export function printDesign(
  name: PrintLayout,
  h: number,
  position = centreCartouche,
  showCoordinates = true,
  showMapBorder = false,
): { box: MapBox; lettering: Lettering } {
  const s = Math.min(1, h / 600);
  const frameInset = showMapBorder ? 20 * s : 0;
  switch (name) {
    case "Headpiece":
      return {
        box: {
          x: frameInset,
          y: 106 * s,
          width: 600 - 2 * frameInset,
          height: h - 106 * s - frameInset,
        },
        lettering: {
          x: 300,
          y: 55 * s,
          width: 600 - 60 * s,
          size: 44 * s,
        },
      };
    case "Cartouche":
      return {
        box: {
          x: frameInset,
          y: frameInset,
          width: 600 - 2 * frameInset,
          height: h - 2 * frameInset,
        },
        lettering: {
          ...cartoucheCentre(h, position),
          width: 336,
          size: 43 * s,
        },
      };
    case "Fade": {
      const inset = 27 * s;
      // Extend the map fade up to the title when there is no coordinate line.
      const captionReserve = (showCoordinates ? 175 : 147) * s;
      return {
        box: {
          x: inset,
          y: inset,
          width: 600 - 2 * inset,
          height: h - captionReserve,
        },
        lettering: {
          x: 300,
          y: h - 91 * s,
          width: 600 - 112 * s,
          size: 39 * s,
        },
      };
    }
    case "Plaque": {
      const inset = 20 * s;
      return {
        box: {
          x: inset,
          y: inset,
          width: 600 - 2 * inset,
          height: h - 2 * inset,
        },
        // The plaque overlaps the map and sits one more inset from its edge.
        lettering: { x: 300, y: h - 106 * s, width: 228 * s, size: 19 * s },
      };
    }
  }
}
