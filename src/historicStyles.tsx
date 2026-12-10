import { mainRoadWidth, minorRoadWidth } from "./artwork";
import type { MapGeometry } from "./maps";

import type { Theme } from "./palette";

export function isHistoricTheme(name: string) {
  return name === "Figure Ground" || name === "Insurance Atlas";
}

export function HistoricStreets({
  data,
  t,
  inkScale,
}: {
  data: MapGeometry;
  t: Theme;
  inkScale: number;
}) {
  if (t.name === "Insurance Atlas") {
    return (
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d={data.parks} fill={t.parks} />
        <path d={data.water} fill={t.water} />
        {data.footprints && (
          <path
            d={data.footprints}
            fill={t.footprint}
            stroke={t.ink}
            strokeWidth={0.3 * inkScale}
          />
        )}
        <g fill="none">
          <path
            d={data.minorRoads}
            stroke={t.ink}
            strokeWidth={(minorRoadWidth + 0.28) * inkScale}
          />
          <path
            d={data.mainRoads}
            stroke={t.ink}
            strokeWidth={(mainRoadWidth + 0.34) * inkScale}
          />
          <path
            d={data.minorRoads}
            stroke={t.minor}
            strokeWidth={minorRoadWidth * inkScale}
          />
          <path
            d={data.mainRoads}
            stroke={t.main}
            strokeWidth={mainRoadWidth * inkScale}
          />
        </g>
      </g>
    );
  }

  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {data.footprints && <rect width="1000" height="800" fill={t.paper} />}
      <path d={data.parks} fill={t.parks} />
      <path d={data.water} fill={t.water} />
      {data.footprints && <path d={data.footprints} fill={t.ink} />}
      <path
        d={data.minorRoads}
        fill="none"
        stroke={t.minor}
        strokeWidth={minorRoadWidth * inkScale}
      />
      <path
        d={data.mainRoads}
        fill="none"
        stroke={t.main}
        strokeWidth={mainRoadWidth * inkScale}
      />
    </g>
  );
}
