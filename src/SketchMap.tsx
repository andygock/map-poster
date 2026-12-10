import { useMemo } from "react";
import { mainRoadWidth, minorRoadWidth } from "./artwork";
import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

function hash(value: number) {
  const n = Math.sin(value * 127.1 + 311.7) * 43_758.5453;
  return n - Math.floor(n);
}

function hatchPaths(
  width: number,
  height: number,
  spacing: number,
  cross = false,
) {
  const paths: string[] = [];
  const low = cross ? -width : 0;
  const high = cross ? height : width + height;

  for (let line = low; line <= high; line += spacing) {
    // Intersections of x+y=line (or y-x=line) with the map rectangle keep each
    // engraved stroke spanning the full area while staying printer friendly.
    const candidates = cross
      ? [
          [0, line],
          [-line, 0],
          [width, width + line],
          [height - line, height],
        ]
      : [
          [line, 0],
          [line - height, height],
          [0, line],
          [width, line - width],
        ];
    const points = candidates
      .filter(([x, y]) => x >= 0 && x <= width && y >= 0 && y <= height)
      .filter(
        ([x, y], index, all) =>
          all.findIndex(
            ([px, py]) => Math.abs(px - x) < 0.01 && Math.abs(py - y) < 0.01,
          ) === index,
      );
    if (points.length < 2) continue;

    const [start, end] = points;
    if (!start || !end) continue;
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const distance = Math.hypot(dx, dy);
    const steps = Math.max(2, Math.ceil(distance / 42));
    const nx = -dy / distance;
    const ny = dx / distance;
    const seed = Math.round(line * 10) + (cross ? 6000 : 0);
    const d = Array.from({ length: steps + 1 }, (_, index) => {
      const progress = index / steps;
      const sway = (hash(seed + index * 19) - 0.5) * 0.62;
      const x = start[0] + dx * progress + nx * sway;
      const y = start[1] + dy * progress + ny * sway;
      return `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join("");
    paths.push(d);
  }
  return paths.join("");
}

function pressurePaths(path: string, seed: number) {
  const bands = ["", "", ""];
  // Bundled geometry compresses segments with lowercase relative `l` commands;
  // live geometry also emits absolute coordinate pairs after an `M` command.
  const tokens = path.match(/[MmLlZz]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  let component = 0;
  let i = 0;
  let command = "";
  let x = 0;
  let y = 0;
  let points: Array<[number, number]> = [];

  const appendLine = () => {
    let priorBand = -1;
    for (let point = 1; point < points.length; point++) {
      const [rawX1, rawY1] = points[point - 1];
      const [rawX2, rawY2] = points[point];
      const sway1 = (hash(seed + rawX1 * 0.7 + rawY1 * 1.3) - 0.5) * 0.52;
      const sway2 = (hash(seed + rawX2 * 0.7 + rawY2 * 1.3) - 0.5) * 0.52;
      const x1 = rawX1 + sway1;
      const y1 = rawY1 - sway1 * 0.7;
      const x2 = rawX2 + sway2;
      const y2 = rawY2 - sway2 * 0.7;
      const detail = hash(seed + component * 13 + point * 5);
      const band = Math.min(2, Math.floor(detail * 3));
      const length = Math.hypot(x2 - x1, y2 - y1);
      // Tiny gaps and skips leave a dry, hand-inked edge without losing the road.
      if (length > 2.5 && hash(seed + component * 37 + point * 31) > 0.996) {
        priorBand = -1;
        continue;
      }
      const start =
        priorBand === band ? "" : `M${x1.toFixed(1)} ${y1.toFixed(1)}`;
      const end = `${x2.toFixed(1)} ${y2.toFixed(1)}`;
      if (length > 4) {
        const bend = ((detail - 0.5) * Math.min(2.2, length * 0.12)) / length;
        const cx = (x1 + x2) / 2 - (y2 - y1) * bend;
        const cy = (y1 + y2) / 2 + (x2 - x1) * bend;
        bands[band] += `${start}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${end}`;
      } else bands[band] += `${start}L${end}`;
      priorBand = band;
    }
    component++;
    points = [];
  };

  while (i < tokens.length) {
    const token = tokens[i++];
    if (/^[MmLlZz]$/.test(token)) {
      if (token.toLowerCase() === "z") {
        appendLine();
        command = "";
      } else {
        if (token.toLowerCase() === "m") appendLine();
        command = token;
      }
      continue;
    }
    if (!command || i >= tokens.length) continue;
    let nextX = Number(token);
    let nextY = Number(tokens[i++]);
    if (command === command.toLowerCase()) {
      nextX += x;
      nextY += y;
    }
    x = nextX;
    y = nextY;
    points.push([x, y]);
    if (command === "M") command = "L";
    if (command === "m") command = "l";
  }
  appendLine();
  return bands.map((d, band) => ({
    d,
    width: [0.62, 1.08, 1.56][band],
  }));
}

function grainPath(width: number, height: number, count: number) {
  let state = 845_521;
  const next = () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
  return Array.from({ length: count }, () => {
    const x = next() * width;
    const y = next() * height;
    const length = 0.35 + next() * 1.3;
    const tilt = (next() - 0.5) * 0.65;
    return `M${x.toFixed(1)} ${y.toFixed(1)}l${length.toFixed(1)} ${tilt.toFixed(1)}`;
  }).join("");
}

const parksHatch = hatchPaths(1000, 800, 10);
const waterHatch = hatchPaths(1000, 800, 9, true);
const mapGrain = grainPath(1000, 800, 480);

export function SketchMap({
  data,
  theme,
  inkScale,
}: {
  data: MapGeometry;
  theme: Theme;
  inkScale: number;
}) {
  const minorPen = useMemo(
    () => pressurePaths(data.minorRoads, 73),
    [data.minorRoads],
  );
  const mainPen = useMemo(
    () => pressurePaths(data.mainRoads, 191),
    [data.mainRoads],
  );
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <clipPath id="sketch-parks">
          <path d={data.parks} />
        </clipPath>
        <clipPath id="sketch-water">
          <path d={data.water} />
        </clipPath>
        <clipPath id="sketch-buildings">
          <path d={data.footprints ?? ""} />
        </clipPath>
      </defs>
      <path d={data.parks} fill={theme.parks} />
      <path d={data.water} fill={theme.water} />
      <path d={data.footprints ?? ""} fill={theme.paper} opacity=".6" />
      <g clipPath="url(#sketch-parks)" fill="none" stroke={theme.ink}>
        <path d={parksHatch} strokeWidth=".34" opacity=".38" />
        <path
          d={parksHatch}
          transform="translate(3 -2)"
          strokeWidth=".22"
          opacity=".32"
        />
      </g>
      <g clipPath="url(#sketch-water)" fill="none" stroke={theme.ink}>
        <path d={waterHatch} strokeWidth=".3" opacity=".34" />
      </g>
      <g clipPath="url(#sketch-buildings)" fill="none" stroke={theme.ink}>
        <path d={parksHatch} strokeWidth=".3" opacity=".4" />
      </g>
      <g fill="none">
        <path
          d={data.minorRoads}
          stroke={theme.paper}
          strokeWidth={minorRoadWidth * inkScale * 1.9}
        />
        <path
          d={data.mainRoads}
          stroke={theme.paper}
          strokeWidth={mainRoadWidth * inkScale * 1.8}
        />
        {minorPen.map(({ d, width }) => (
          <path
            key={`minor-${width}`}
            d={d}
            stroke={theme.minor}
            strokeWidth={width * minorRoadWidth * inkScale}
            opacity={width < 1 ? ".64" : ".87"}
          />
        ))}
        {mainPen.map(({ d, width }) => (
          <path
            key={`main-${width}`}
            d={d}
            stroke={theme.main}
            strokeWidth={width * mainRoadWidth * inkScale}
            opacity={width < 1 ? ".72" : ".94"}
          />
        ))}
      </g>
      <path
        d={mapGrain}
        fill="none"
        stroke={theme.ink}
        strokeWidth=".55"
        opacity=".08"
      />
    </g>
  );
}

export function SketchReliefOverlay({ height }: { height: number }) {
  const [hatches, grain] = useMemo(
    () => [hatchPaths(1000, height, 18), grainPath(1000, height, 440)],
    [height],
  );
  return (
    <g pointerEvents="none" fill="none">
      <path d={hatches} stroke="#493b2e" strokeWidth=".55" opacity=".14" />
      <path d={grain} stroke="#493b2e" strokeWidth=".55" opacity=".08" />
    </g>
  );
}
