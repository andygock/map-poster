import { type Ref, useEffect, useMemo, useState } from "react";
import terrainCredits from "../public/terrain-credits.txt?raw";
import { antiqueFamily, waitForAntiqueFont } from "./antiqueFont";
import {
  type MapBox,
  mainRoadWidth,
  minorRoadWidth,
  type Template,
} from "./artwork";
import antiquePaper from "./assets/antique-paper.png";
import type { CartouchePosition } from "./cartouchePosition";
import { FadedMapFinish } from "./FadedMapFinish";
import { GroundPreview } from "./GroundPreview";
import { HistoricStreets, isHistoricTheme } from "./historicStyles";
import type { City, MapGeometry } from "./maps";
import { isPlateTheme, PlateMap, PlateReliefOverlay } from "./PlateMap";
import { PrintLettering } from "./PrintLettering";
import { PrintmakingMap } from "./PrintmakingMap";
import type { Theme } from "./palette";
import { isPrintLayout, printDesign } from "./printLayouts";
import { SketchMap, SketchReliefOverlay } from "./SketchMap";
import type { Camera } from "./useBuildingView";

export function coordinates(c: City) {
  return [
    `${Math.abs(c.lat).toFixed(4)}° ${c.lat >= 0 ? "N" : "S"}`,
    `${Math.abs(c.lon).toFixed(4)}° ${c.lon >= 0 ? "E" : "W"}`,
  ];
}

function Streets({
  data,
  t,
  inkScale,
}: {
  data: MapGeometry;
  t: Theme;
  inkScale: number;
}) {
  if (isPlateTheme(t.name))
    return <PlateMap data={data} t={t} inkScale={inkScale} />;
  if (isHistoricTheme(t.name))
    return <HistoricStreets data={data} t={t} inkScale={inkScale} />;
  if (t.finish) return <PrintmakingMap data={data} t={t} inkScale={inkScale} />;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={data.parks} fill={t.parks} />
      <path d={data.water} fill={t.water} />
      {data.footprints && (
        <path d={data.footprints} fill={t.ink} opacity=".14" />
      )}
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

type Props = {
  template: Template;
  cartouchePosition: CartouchePosition;
  showHeaderRule: boolean;
  showMapBorder: boolean;
  showCoordinates: boolean;
  box: MapBox;
  raster?: string;
  inkScale: number;
  relief?: string;
  terrainScale: number;
  camera: Camera;
  reliefWidth: number;
  angled: boolean;
  caption: string;
  city: City;
  data?: MapGeometry;
  t: Theme;
  w: number;
  h: number;
  centre: City;
  viewBox: string;
  svgRef: Ref<SVGSVGElement>;
};

export function Poster({
  box,
  template,
  cartouchePosition,
  showHeaderRule,
  showMapBorder,
  showCoordinates,
  raster,
  inkScale,
  relief,
  terrainScale,
  camera,
  reliefWidth,
  angled,
  caption,
  city,
  data,
  t,
  w,
  h,
  centre,
  viewBox,
  svgRef,
}: Props) {
  const height = (600 * h) / w,
    mapHeight = box.height,
    mapWidth = box.width,
    mapTop = box.y;
  const letteringScale = Math.min(1, height / 600);
  const borderGap = 5 * letteringScale;
  const citylineBottom = height - (showMapBorder ? 21 * letteringScale : 0);
  const [lat, lon] = coordinates(centre);
  const design = isPrintLayout(template)
    ? printDesign(template, height, cartouchePosition)
    : undefined;
  const faded = template === "Fade";
  const title = faded ? caption.toLocaleUpperCase() : caption;
  const location = faded
    ? (city.region || city.country).toLocaleUpperCase()
    : [city.country, lat, lon].filter(Boolean).join("  ·  ");
  const sketch = t.name === "Antique sketch";
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    if (sketch && !fontReady)
      void waitForAntiqueFont()
        .then(() => setFontReady(true))
        .catch(() => {});
  }, [sketch, fontReady]);
  const serif = sketch ? antiqueFamily : "Georgia,serif";
  const measureSerif = sketch && !fontReady ? "Georgia,serif" : serif;
  const [captionWidth, locationWidth] = useMemo(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return [Math.max(1, title.length), Math.max(1, location.length)];
    ctx.font = `italic 100px ${measureSerif}`;
    const italic = faded ? 0 : ctx.measureText(title).width;
    ctx.font = `100px ${measureSerif}`;
    return [
      Math.max(1, italic, ctx.measureText(title).width) / 100,
      Math.max(1, ctx.measureText(location).width) / 100,
    ];
  }, [title, location, measureSerif, faded]);
  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 600 ${height}`}
      width={`${w}mm`}
      height={`${h}mm`}
      role="img"
      aria-label={`${city.city} ${angled ? "3D " : ""}map poster in ${t.name}`}
    >
      <title>{[city.city, city.country].filter(Boolean).join(", ")}</title>
      <metadata>
        Map data © OpenStreetMap contributors
        (https://www.openstreetmap.org/copyright), © OpenMapTiles, OpenFreeMap.
        {angled &&
          terrainScale > 0 &&
          ` Terrain scale ${terrainScale}×. ${terrainCredits}`}
      </metadata>
      <rect width="600" height={height} fill={t.paper} />
      <g>
        <rect
          x={box.x}
          y={mapTop}
          width={mapWidth}
          height={mapHeight}
          fill={t.land}
        />
        {angled ? (
          <svg
            aria-hidden="true"
            x={box.x}
            y={mapTop}
            width={mapWidth}
            height={mapHeight}
            viewBox={`0 0 1000 ${(1000 * mapHeight) / mapWidth}`}
          >
            <GroundPreview
              centre={centre}
              camera={camera}
              widthMetres={reliefWidth}
              height={(1000 * mapHeight) / mapWidth}
              theme={t}
            />
            {relief && (
              <image
                data-relief-image=""
                href={relief}
                width="1000"
                height={(1000 * mapHeight) / mapWidth}
              />
            )}
            {sketch && (
              <SketchReliefOverlay height={(1000 * mapHeight) / mapWidth} />
            )}
            {t.name === "Blueprint" && (
              <PlateReliefOverlay
                t={t}
                height={(1000 * mapHeight) / mapWidth}
              />
            )}
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            x={box.x}
            y={mapTop}
            width={mapWidth}
            height={mapHeight}
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid slice"
          >
            <g
              data-vector-map=""
              display={raster && !sketch ? "none" : undefined}
            >
              {data &&
                (sketch ? (
                  <SketchMap data={data} theme={t} inkScale={inkScale} />
                ) : (
                  <Streets data={data} t={t} inkScale={inkScale} />
                ))}
            </g>
            {raster && !sketch && (
              <image
                data-preview-image=""
                href={raster}
                width="1000"
                height="800"
              />
            )}
          </svg>
        )}
      </g>
      {faded && <FadedMapFinish box={box} height={height} theme={t} />}
      {showMapBorder && (
        <g fill="none" stroke={t.ink}>
          <rect
            x={box.x - borderGap}
            y={box.y - borderGap}
            width={box.width + 2 * borderGap}
            height={box.height + 2 * borderGap}
            strokeWidth={0.85 * letteringScale}
          />
          <rect
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.height}
            strokeWidth={0.7 * letteringScale}
          />
        </g>
      )}
      {design && isPrintLayout(template) && (
        <PrintLettering
          fontFamily={serif}
          layout={template}
          design={design}
          height={height}
          showHeaderRule={showHeaderRule}
          theme={t}
          caption={title}
          location={location}
          coordinates={faded && showCoordinates ? `${lat} / ${lon}` : undefined}
          captionWidth={captionWidth}
          locationWidth={locationWidth}
        />
      )}
      {template === "Cityline" && (
        <g
          fontFamily={sketch ? antiqueFamily : "Arial,Helvetica,sans-serif"}
          textAnchor="middle"
          fill={t.ink}
        >
          <text
            x="300"
            y={citylineBottom - 43 * letteringScale}
            fontSize={Math.min(
              31 * letteringScale,
              680 / Math.max(1, Array.from(caption).length),
            )}
            fontWeight={sketch ? 400 : 600}
            letterSpacing=".19em"
          >
            {caption.toLocaleUpperCase()}
          </text>
          <text
            x="300"
            y={citylineBottom - 21 * letteringScale}
            fontSize={11.5 * letteringScale}
            letterSpacing=".08em"
          >
            {city.country.toLocaleUpperCase()}
          </text>
        </g>
      )}
      {(sketch || t.name === "Parchment") && (
        <image
          data-paper-texture=""
          href={antiquePaper}
          width="600"
          height={height}
          preserveAspectRatio="none"
          pointerEvents="none"
        />
      )}
    </svg>
  );
}
