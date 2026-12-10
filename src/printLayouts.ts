import { cartoucheCentre, centreCartouche } from "./cartouchePosition";

export const layoutDetails = {
  Headpiece: "Show header rule",
  Cartouche: "Show label border",
  "Survey sheet": "Show registration marks",
} as const;

export type PrintLayout = keyof typeof layoutDetails;
export const printLayouts = Object.keys(layoutDetails) as PrintLayout[];
export function isPrintLayout(name: string): name is PrintLayout {
  return Object.hasOwn(layoutDetails, name);
}

export type MapBox = { x: number; y: number; width: number; height: number };
export type Lettering = {
  x: number;
  y: number;
  width: number;
  size: number;
  align: "start" | "middle";
};

export function printDesign(
  name: PrintLayout,
  h: number,
  position = centreCartouche,
): { box: MapBox; lettering: Lettering } {
  const s = Math.min(1, h / 600);
  switch (name) {
    case "Headpiece":
      return {
        box: { x: 0, y: 106 * s, width: 600, height: h - 106 * s },
        lettering: {
          x: 300,
          y: 55 * s,
          width: 600 - 60 * s,
          size: 44 * s,
          align: "middle",
        },
      };
    case "Cartouche":
      return {
        box: { x: 0, y: 0, width: 600, height: h },
        lettering: {
          ...cartoucheCentre(h, position),
          width: 336,
          size: 43 * s,
          align: "middle",
        },
      };
    case "Survey sheet":
      return {
        box: { x: 0, y: 0, width: 600, height: h - 92 * s },
        lettering: {
          x: 30 * s,
          y: h - 48 * s,
          width: 440,
          size: 33 * s,
          align: "start",
        },
      };
  }
}
