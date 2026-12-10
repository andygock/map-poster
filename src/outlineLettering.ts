const svgNamespace = "http://www.w3.org/2000/svg";
const samplesPerUnit = 16;
const coverageThreshold = 127.5;

const layoutProperties = [
  "alignment-baseline",
  "baseline-shift",
  "direction",
  "dominant-baseline",
  "font-family",
  "font-feature-settings",
  "font-kerning",
  "font-optical-sizing",
  "font-size",
  "font-size-adjust",
  "font-stretch",
  "font-style",
  "font-synthesis",
  "font-variant",
  "font-variation-settings",
  "font-weight",
  "letter-spacing",
  "text-anchor",
  "text-orientation",
  "text-rendering",
  "text-transform",
  "unicode-bidi",
  "white-space",
  "word-spacing",
  "writing-mode",
];

type Point = readonly [number, number];

// Marching-squares edge pairs, clockwise from the top. Cases 5 and 10 use
// the interpolated saddle to decide which corners are connected.
const edgePairs = [
  [],
  [0, 3],
  [0, 1],
  [1, 3],
  [1, 2],
  [],
  [0, 2],
  [2, 3],
  [2, 3],
  [0, 2],
  [],
  [1, 2],
  [1, 3],
  [0, 1],
  [0, 3],
  [],
];

function simplify(points: Point[], tolerance: number) {
  const keep = new Uint8Array(points.length);
  const last = points.length - 1;
  keep[0] = keep[last] = 1;
  const pending: [number, number][] = [[0, last]];
  let range = pending.pop();
  while (range) {
    const [start, end] = range;
    const [x, y] = points[start];
    const dx = points[end][0] - x;
    const dy = points[end][1] - y;
    const lengthSquared = dx * dx + dy * dy;
    let furthest = start;
    let maximumDistanceSquared = tolerance * tolerance;
    for (let i = start + 1; i < end; i++) {
      const offsetX = points[i][0] - x;
      const offsetY = points[i][1] - y;
      const t = lengthSquared
        ? Math.max(
            0,
            Math.min(1, (offsetX * dx + offsetY * dy) / lengthSquared),
          )
        : 0;
      const distanceSquared = (offsetX - t * dx) ** 2 + (offsetY - t * dy) ** 2;
      if (distanceSquared > maximumDistanceSquared) {
        furthest = i;
        maximumDistanceSquared = distanceSquared;
      }
    }
    if (furthest !== start) {
      keep[furthest] = 1;
      pending.push([start, furthest], [furthest, end]);
    }
    range = pending.pop();
  }
  return points.filter((_, index) => index < last && keep[index]);
}

function traceMask(image: ImageData, x: number, y: number, scale: number) {
  const { data, width, height } = image;
  const coverage = (pixel: number) => data[pixel * 4 + 3] - coverageThreshold;
  const graph = new Map<number, number[]>();
  const addNeighbour = (edge: number, neighbour: number) => {
    const adjacent = graph.get(edge);
    if (adjacent) adjacent.push(neighbour);
    else graph.set(edge, [neighbour]);
  };
  for (let row = 0; row < height - 1; row++) {
    for (let column = 0; column < width - 1; column++) {
      const pixel = row * width + column;
      const a = coverage(pixel);
      const b = coverage(pixel + 1);
      const c = coverage(pixel + width + 1);
      const d = coverage(pixel + width);
      const pattern =
        Number(a > 0) +
        2 * Number(b > 0) +
        4 * Number(c > 0) +
        8 * Number(d > 0);
      if (pattern === 0 || pattern === 15) continue;
      // Each grid edge has one ID shared by the two cells it borders.
      const edges = [
        2 * pixel,
        2 * pixel + 3,
        2 * (pixel + width),
        2 * pixel + 1,
      ];
      const pairs =
        pattern === 5 || pattern === 10
          ? a * c >= b * d
            ? [0, 1, 2, 3]
            : [0, 3, 1, 2]
          : edgePairs[pattern];
      for (let i = 0; i < pairs.length; i += 2) {
        const first = edges[pairs[i]];
        const second = edges[pairs[i + 1]];
        addNeighbour(first, second);
        addNeighbour(second, first);
      }
    }
  }

  function pointAt(edge: number): Point {
    const vertical = edge % 2 === 1;
    const pixel = Math.floor(edge / 2);
    const start = coverage(pixel);
    const end = coverage(pixel + (vertical ? width : 1));
    const offset = start / (start - end);
    return [
      x + ((pixel % width) + 0.5 + (vertical ? 0 : offset)) / scale,
      y + (Math.floor(pixel / width) + 0.5 + (vertical ? offset : 0)) / scale,
    ];
  }

  const paths: string[] = [];
  for (const start of graph.keys()) {
    const points: Point[] = [];
    let edge = start;
    let previous = -1;
    do {
      points.push(pointAt(edge));
      const adjacent = graph.get(edge);
      graph.delete(edge);
      const next = adjacent?.find((neighbour) => neighbour !== previous);
      if (next === undefined) break;
      previous = edge;
      edge = next;
    } while (edge !== start);
    if (edge === start && points.length >= 3) {
      points.push(points[0]);
      const vertices = simplify(points, 0.025);
      if (vertices.length >= 3) {
        paths.push(
          `M${vertices.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L")}Z`,
        );
      }
    }
  }
  return paths.join("");
}

function letteringMask(source: SVGTextElement) {
  const bounds = source.getBBox();
  if (!bounds.width || !bounds.height) return;
  const document = source.ownerDocument;
  const style = getComputedStyle(source);
  // SVG text bounds describe glyph cells. Leave room for overhanging ink and
  // combining marks when finding the real outline.
  const padding = Math.max(2, Number.parseFloat(style.fontSize));
  const x = bounds.x - padding;
  const y = bounds.y - padding;
  const width = bounds.width + 2 * padding;
  const height = bounds.height + 2 * padding;
  // Cap the backing canvas for wide lettering while keeping subpixel detail
  // in the poster's 600-unit coordinate system.
  const scale = Math.min(
    samplesPerUnit,
    8191 / Math.max(width, height),
    Math.sqrt(4_000_000 / (width * height)),
  );
  const columns = Math.ceil(width * scale);
  const rows = Math.ceil(height * scale);
  const mask = document.createElementNS(svgNamespace, "svg");
  mask.setAttribute("width", String(columns));
  mask.setAttribute("height", String(rows));
  mask.setAttribute("viewBox", `${x} ${y} ${columns / scale} ${rows / scale}`);
  const language = source.closest("[lang]")?.getAttribute("lang");
  if (language) {
    mask.setAttributeNS(
      "http://www.w3.org/XML/1998/namespace",
      "xml:lang",
      language,
    );
  }
  const text = source.cloneNode(true) as SVGTextElement;
  text.removeAttribute("transform");
  text.removeAttribute("style");
  for (const property of layoutProperties)
    text.style.setProperty(property, style.getPropertyValue(property));
  text.style.fill = "black";
  text.style.fillOpacity = "1";
  text.style.opacity = "1";
  text.style.stroke = "none";
  mask.append(text);
  return { document, mask, x, y, scale, columns, rows };
}

async function maskPath({
  document,
  mask,
  x,
  y,
  scale,
  columns,
  rows,
}: NonNullable<ReturnType<typeof letteringMask>>) {
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(mask)], {
      type: "image/svg+xml",
    }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = columns;
    canvas.height = rows;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to trace poster lettering");
    ctx.drawImage(image, 0, 0);
    return traceMask(ctx.getImageData(0, 0, columns, rows), x, y, scale);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function outlineLettering(
  printable: SVGSVGElement,
  original: SVGSVGElement,
  include?: (text: SVGTextElement) => boolean,
  prepareMask?: (svg: SVGSVGElement) => Promise<void>,
): Promise<void> {
  const sourceTexts = original.querySelectorAll("text");
  const pending = Array.from(
    printable.querySelectorAll("text"),
    (text, index) => {
      const source = sourceTexts[index];
      if (include?.(source) === false) return null;
      // Render a complete SVG text run at high resolution. Keeping the browser
      // responsible for layout preserves native fallback, spacing and shaping.
      return { text, mask: letteringMask(source) };
    },
  );
  for (const entry of pending) {
    if (!entry) continue;
    const { text, mask } = entry;
    if (mask) await prepareMask?.(mask.mask);
    const d = mask ? await maskPath(mask) : "";
    if (!d) {
      text.remove();
      continue;
    }
    const path = printable.ownerDocument.createElementNS(svgNamespace, "path");
    for (const attribute of ["fill", "fill-opacity", "opacity", "transform"]) {
      const value = text.getAttribute(attribute);
      if (value !== null) path.setAttribute(attribute, value);
    }
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("d", d);
    text.replaceWith(path);
  }
}
