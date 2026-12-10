import { useMemo } from "react";
import { minorRoadWidth } from "./artwork";
import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

const mapWidth = 1000;
const mapHeight = 800;

export function isPlateTheme(name: string) {
  return name === "Blueprint";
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

type PlateProps = {
  data: MapGeometry;
  t: Theme;
  inkScale: number;
};

export function PlateMap({ data, t, inkScale }: PlateProps) {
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
