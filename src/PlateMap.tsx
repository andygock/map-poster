import { useId, useMemo } from "react";
import { mainRoadWidth, minorRoadWidth } from "./artwork";
import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

const mapWidth = 1000;
const mapHeight = 800;

export function isPlateTheme(name: string) {
  return name === "Blueprint" || name === "Copperplate";
}

function gridPaths(height: number, square: number) {
  const divisions = 4;
  const step = square / divisions;
  const subdivisions: string[] = [];
  const axes: string[] = [];
  const crosses: string[] = [];
  for (let column = 1; column * step < mapWidth; column++) {
    const x = column * step;
    const major = column % divisions === 0;
    (major ? axes : subdivisions).push(`M${x} 0V${height}`);
    if (!major) continue;
    for (let y = square; y < height; y += square) {
      crosses.push(`M${x - 2.4} ${y}h4.8M${x} ${y - 2.4}v4.8`);
    }
  }
  for (let row = 1; row * step < height; row++) {
    (row % divisions === 0 ? axes : subdivisions).push(
      `M0 ${row * step}H${mapWidth}`,
    );
  }
  return {
    subdivisions: subdivisions.join(""),
    axes: axes.join(""),
    crosses: crosses.join(""),
  };
}

const blueprintGrid = gridPaths(mapHeight, 64);

function DraftingGrid({
  paths,
  ink,
  opacity = 1,
}: {
  paths: ReturnType<typeof gridPaths>;
  ink: string;
  opacity?: number;
}) {
  return (
    <g fill="none" stroke={ink} opacity={opacity}>
      <path d={paths.subdivisions} strokeWidth=".4" opacity=".22" />
      <path d={paths.axes} strokeWidth=".68" opacity=".42" />
      <path d={paths.crosses} strokeWidth=".85" opacity=".84" />
    </g>
  );
}

function hatchPath(spacing: number, run: number, inset = 0) {
  const width = mapWidth - 2 * inset;
  const height = mapHeight - 2 * inset;
  const lines: string[] = [];
  for (
    let x = Math.min(-run, 0) + spacing / 2;
    x < width - Math.min(run, 0);
    x += spacing
  ) {
    // Trim the parallel strokes to the plate before clipping them to features.
    const entryX = (0 - x) / run;
    const exitX = (width - x) / run;
    const entry = Math.max(0, Math.min(entryX, exitX));
    const exit = Math.min(1, Math.max(entryX, exitX));
    if (entry >= exit) continue;
    lines.push(
      `M${(inset + x + entry * run).toFixed(1)} ${(inset + entry * height).toFixed(1)}L${(inset + x + exit * run).toFixed(1)} ${(inset + exit * height).toFixed(1)}`,
    );
  }
  return lines.join("");
}

const parkHatch = hatchPath(6.8, 1040);
const roofHatch = hatchPath(3.2, -510);
const bankShift = { x: 6, y: -7 };
const bankInset = Math.max(Math.abs(bankShift.x), Math.abs(bankShift.y));
const bankHatch = hatchPath(3.7, -782, bankInset);

type PlateProps = {
  data: MapGeometry;
  t: Theme;
  inkScale: number;
};

function Blueprint({ data, t, inkScale }: PlateProps) {
  return (
    <g>
      <path d={data.parks} fill={t.parks} />
      <path d={data.water} fill={t.water} />
      <DraftingGrid paths={blueprintGrid} ink={t.main} />
      {data.footprints && (
        <path
          d={data.footprints}
          fill={t.water}
          fillOpacity=".58"
          stroke={t.minor}
          strokeWidth={0.32 * inkScale}
          strokeOpacity=".62"
        />
      )}
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path
          d={data.minorRoads}
          stroke={t.minor}
          strokeWidth={minorRoadWidth * inkScale}
          opacity=".89"
        />
        <path
          d={data.mainRoads}
          stroke={t.water}
          strokeWidth={2.05 * inkScale}
        />
        <path
          d={data.mainRoads}
          stroke={t.main}
          strokeWidth={1.14 * inkScale}
        />
      </g>
    </g>
  );
}

function Copperplate({ data, t, inkScale }: PlateProps) {
  const clip = useId();
  const parks = `${clip}-parks`;
  const water = `${clip}-water`;
  const buildings = `${clip}-buildings`;
  return (
    <g>
      <defs>
        {data.parks && (
          <clipPath id={parks}>
            <path d={data.parks} />
          </clipPath>
        )}
        {data.water && (
          <clipPath id={water}>
            <path d={data.water} />
          </clipPath>
        )}
        {data.footprints && (
          <clipPath id={buildings}>
            <path d={data.footprints} />
          </clipPath>
        )}
      </defs>
      {data.parks && (
        <g clipPath={`url(#${parks})`}>
          <rect width={mapWidth} height={mapHeight} fill={t.parks} />
          <path
            d={parkHatch}
            fill="none"
            stroke={t.main}
            strokeWidth=".56"
            opacity=".43"
          />
        </g>
      )}
      {data.water && (
        <g clipPath={`url(#${water})`}>
          <rect width={mapWidth} height={mapHeight} fill={t.water} />
          <rect
            x={bankInset}
            y={bankInset}
            width={mapWidth - 2 * bankInset}
            height={mapHeight - 2 * bankInset}
            fill={t.minor}
            opacity=".32"
          />
          <path
            d={bankHatch}
            fill="none"
            stroke={t.main}
            strokeWidth=".56"
            opacity=".63"
          />
          {/* Shift the joined water silhouette to expose a hatched bank on one side without outlining tile seams. */}
          <path
            d={data.water}
            transform={`translate(${bankShift.x} ${bankShift.y})`}
            fill={t.water}
          />
        </g>
      )}
      {data.footprints && (
        <g clipPath={`url(#${buildings})`}>
          <rect
            width={mapWidth}
            height={mapHeight}
            fill={t.minor}
            opacity=".29"
          />
          <path
            d={roofHatch}
            fill="none"
            stroke={t.main}
            strokeWidth=".56"
            opacity=".46"
          />
        </g>
      )}
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path
          d={data.minorRoads}
          stroke={t.minor}
          strokeWidth={minorRoadWidth * inkScale * 0.93}
        />
        <path
          d={data.mainRoads}
          stroke={t.water}
          strokeWidth={mainRoadWidth * inkScale * 1.72}
        />
        <path
          d={data.mainRoads}
          stroke={t.main}
          strokeWidth={mainRoadWidth * inkScale * 0.81}
        />
      </g>
    </g>
  );
}

export function PlateMap(props: PlateProps) {
  return props.t.name === "Blueprint" ? (
    <Blueprint {...props} />
  ) : (
    <Copperplate {...props} />
  );
}

export function PlateReliefOverlay({
  t,
  height,
}: {
  t: Theme;
  height: number;
}) {
  const paths = useMemo(() => gridPaths(height, 100), [height]);
  return t.name === "Blueprint" ? (
    <DraftingGrid paths={paths} ink={t.main} opacity={0.46} />
  ) : null;
}
