export const layoutDetails = {
  Meridian: "Show compass ticks",
  Portico: "Show arch outline",
  Triptych: "Use wide gutters",
  Spine: "Show binding rule",
  Postcard: "Show postage stamp",
  Pennant: "Use deep point",
  Filmstrip: "Show sprocket holes",
  Ticket: "Show tear line",
  Faultline: "Use steep diagonal",
  Cartouche: "Show label border",
  Terrace: "Use tall steps",
  Honeycomb: "Show inset outline",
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
  angle: number;
};

// The path is local to the map box. Split panels expose one continuous map
// through several windows so streets retain their alignment across the gutters.
export function printDesign(name: PrintLayout, h: number, detail: boolean) {
  const s = Math.min(1, h / 600);
  const inset = 32 * s;
  let box: MapBox = {
    x: inset,
    y: inset,
    width: 600 - 2 * inset,
    height: h - 154 * s,
  };
  let lettering: Lettering = {
    x: 300,
    y: h - 67 * s,
    width: 520,
    size: 48 * s,
    align: "middle",
    angle: 0,
  };
  let path: string | undefined;
  switch (name) {
    case "Meridian": {
      const d = Math.min(600 - 96 * s, h - 176 * s);
      box = { x: (600 - d) / 2, y: (h - 112 * s - d) / 2, width: d, height: d };
      const r = d / 2;
      path = `M0 ${r}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 -${d} 0Z`;
      break;
    }
    case "Portico": {
      const r = Math.min(box.width / 2, box.height * 0.64);
      path = `M0 ${box.height}V${r}A${box.width / 2} ${r} 0 0 1 ${box.width} ${r}V${box.height}Z`;
      break;
    }
    case "Triptych": {
      box = {
        x: inset,
        y: 112 * s,
        width: 600 - 2 * inset,
        height: h - 146 * s,
      };
      const gap = (detail ? 15 : 5) * s;
      const panel = (box.width - 2 * gap) / 3;
      path = [0, 1, 2]
        .map((i) => `M${i * (panel + gap)} 0h${panel}v${box.height}h-${panel}Z`)
        .join(" ");
      lettering = { ...lettering, x: inset, y: 58 * s, align: "start" };
      break;
    }
    case "Spine":
      box = { x: 106 * s, y: 0, width: 600 - 106 * s, height: h };
      lettering = {
        ...lettering,
        x: 51 * s,
        y: h / 2,
        width: h - 48 * s,
        angle: -90,
      };
      break;
    case "Postcard":
      box = { x: inset, y: inset, width: 318, height: h - 2 * inset };
      lettering = {
        ...lettering,
        x: 376,
        y: h * 0.56,
        width: 198,
        size: 34 * s,
        align: "start",
      };
      break;
    case "Pennant": {
      box = { x: 76 * s, y: 0, width: 600 - 152 * s, height: h - 112 * s };
      const shoulder = box.height - (detail ? 100 : 45) * s;
      path = `M0 0H${box.width}V${shoulder}L${box.width / 2} ${box.height}L0 ${shoulder}Z`;
      break;
    }
    case "Filmstrip":
      box = { x: 0, y: 78 * s, width: 600, height: h - 196 * s };
      lettering = { ...lettering, y: h - 46 * s, size: 32 * s };
      break;
    case "Ticket": {
      box = { x: inset, y: inset, width: 600 - 2 * inset, height: h - 168 * s };
      const r = 17 * s,
        mid = box.height / 2;
      path = `M0 0H${box.width}V${mid - r}a${r} ${r} 0 0 0 0 ${2 * r}V${box.height}H0V${mid + r}a${r} ${r} 0 0 0 0 -${2 * r}Z`;
      lettering = { ...lettering, x: inset, align: "start" };
      break;
    }
    case "Faultline":
      box = { x: 0, y: 0, width: 600, height: h - 61 * s };
      path = `M0 0H600V${box.height}L0 ${box.height - (detail ? 145 : 76) * s}Z`;
      lettering = {
        ...lettering,
        x: inset,
        width: 315,
        size: 41 * s,
        y: h - 46 * s,
        align: "start",
      };
      break;
    case "Cartouche":
      box = { x: 0, y: 0, width: 600, height: h };
      lettering = { ...lettering, y: h / 2, width: 336, size: 43 * s };
      break;
    case "Terrace": {
      box = { x: 0, y: 0, width: 600, height: h - 38 * s };
      const step = (detail ? 56 : 36) * s;
      path = `M0 0H600V${box.height}H450v-${step}H300v-${step}H150v-${step}H0Z`;
      lettering = {
        ...lettering,
        x: inset,
        width: 248,
        y: h - 65 * s,
        align: "start",
      };
      break;
    }
    case "Honeycomb": {
      box = {
        x: inset,
        y: 105 * s,
        width: 600 - 2 * inset,
        height: h - 138 * s,
      };
      const cut = box.width * 0.18;
      path = `M${cut} 0H${box.width - cut}L${box.width} ${box.height / 2}L${box.width - cut} ${box.height}H${cut}L0 ${box.height / 2}Z`;
      lettering = { ...lettering, y: 52 * s };
      break;
    }
  }
  return { box, path, lettering };
}
