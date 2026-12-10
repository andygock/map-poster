import { type Ref, useEffect, useMemo, useState } from "react";
import terrainCredits from "../public/terrain-credits.txt?raw";
import { antiqueFamily, waitForAntiqueFont } from "./antiqueFont";
import {
  type MapBox,
  mainRoadWidth,
  minorRoadWidth,
  printMargin,
  type Template,
} from "./artwork";
import antiquePaper from "./assets/antique-paper.png";
import type { CartouchePosition } from "./cartouchePosition";
import { GroundPreview } from "./GroundPreview";
import { HistoricStreets, isHistoricTheme } from "./historicStyles";
import type { City, MapGeometry } from "./maps";
import { isPlateTheme, PlateMap, PlateReliefOverlay } from "./PlateMap";
import { PrintLettering } from "./PrintLettering";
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
  detail: boolean;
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
  detail,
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
  const right = 600 / letteringScale - printMargin;
  const [lat, lon] = coordinates(centre);
  const design = isPrintLayout(template)
    ? printDesign(template, height, cartouchePosition)
    : undefined;
  const location = [city.country, lat, lon].filter(Boolean).join("  ·  ");
  const sketch = t.name === "Antique sketch";
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    if (sketch && !fontReady)
      void waitForAntiqueFont()
        .then(() => setFontReady(true))
        .catch(() => {});
  }, [sketch, fontReady]);
  const serif = sketch ? antiqueFamily : "Georgia,serif";
  const titleFamily = sketch ? antiqueFamily : "Baskerville, Georgia, serif";
  const measureSerif = sketch && !fontReady ? "Georgia,serif" : serif;
  const measureTitle = sketch && !fontReady ? "Georgia,serif" : titleFamily;
  const [captionWidth, locationWidth] = useMemo(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx)
      return [Math.max(1, caption.length), Math.max(1, location.length)];
    ctx.font = `italic 100px ${measureSerif}`;
    const italic = ctx.measureText(caption).width;
    ctx.font = `100px ${measureSerif}`;
    return [
      Math.max(1, italic, ctx.measureText(caption).width) / 100,
      Math.max(1, ctx.measureText(location).width) / 100,
    ];
  }, [caption, location, measureSerif]);
  // Reserve the right-hand column for coordinates, even for wide or non-Latin titles.
  const titleSize = useMemo(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return 48;
    ctx.font = `76px ${measureTitle}`;
    return Math.min(
      76,
      (76 * 397) / Math.max(1, ctx.measureText(caption).width),
    );
  }, [caption, measureTitle]);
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
      <defs>
        <linearGradient
          id="paper-transition"
          x1="0"
          y1="0"
          x2="0"
          y2="1"
          gradientUnits="objectBoundingBox"
        >
          <stop offset="0" stopColor={t.paper} stopOpacity="0" />
          <stop offset=".55" stopColor={t.paper} stopOpacity=".46" />
          <stop offset=".97" stopColor={t.paper} />
        </linearGradient>
      </defs>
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
      {design && isPrintLayout(template) && (
        <PrintLettering
          fontFamily={serif}
          layout={template}
          design={design}
          height={height}
          detail={detail}
          theme={t}
          caption={caption}
          location={location}
          captionWidth={captionWidth}
          locationWidth={locationWidth}
        />
      )}
      {template === "Editorial" && (
        <>
          {" "}
          <rect
            x="0"
            y={mapHeight - 108 * letteringScale}
            width="600"
            height={108 * letteringScale + 1}
            fill="url(#paper-transition)"
          />
          <g
            fill={t.ink}
            transform={`translate(0 ${height * (1 - letteringScale)}) scale(${letteringScale})`}
          >
            <text
              x={printMargin}
              y={height - 139}
              fontFamily={serif}
              fontSize="11.2"
              letterSpacing="2.8"
            >
              {city.country.toLocaleUpperCase()}
            </text>
            <text
              x={printMargin - 2}
              y={height - 62}
              fontFamily={titleFamily}
              fontSize={titleSize}
              letterSpacing="-.045em"
            >
              {caption}
            </text>
            <g
              fontFamily={sketch ? antiqueFamily : "monospace"}
              fontSize="8.6"
              letterSpacing="1.25"
              textAnchor="end"
            >
              <text x={right} y={height - 76}>
                {lat}
              </text>
              <text x={right} y={height - 62}>
                {lon}
              </text>
            </g>
            <path
              d={`M${printMargin} ${height - 45}H${right}`}
              stroke={t.ink}
              strokeWidth=".7"
            />
            <text
              x={printMargin}
              y={height - 27}
              fontFamily={serif}
              fontSize="8.4"
              fontStyle="italic"
            >
              {angled ? "Architectural relief" : "Street plan"}
            </text>
          </g>
        </>
      )}
      {template === "Cityline" && (
        <g
          fontFamily={sketch ? antiqueFamily : "Arial,Helvetica,sans-serif"}
          textAnchor="middle"
          fill={t.ink}
        >
          <text
            x="300"
            y={height - 43 * letteringScale}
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
            y={height - 21 * letteringScale}
            fontSize={11.5 * letteringScale}
            letterSpacing=".08em"
          >
            {city.country.toLocaleUpperCase()}
          </text>
        </g>
      )}
      {template === "Masthead" && (
        <g fill={t.ink} transform={`scale(${letteringScale})`}>
          <text
            x={printMargin}
            y="34"
            fontFamily={serif}
            letterSpacing="2.6"
            fontSize="10.5"
          >
            {city.country.toLocaleUpperCase()}
          </text>
          <text
            x={printMargin - 2}
            y="107"
            fontFamily={serif}
            fontSize={titleSize}
            letterSpacing="-.04em"
          >
            {caption}
          </text>
          <g
            textAnchor="end"
            fontFamily={sketch ? antiqueFamily : "monospace"}
            fontSize="9"
            letterSpacing="1"
          >
            <text x={right} y="91">
              {lat}
            </text>
            <text x={right} y="107">
              {lon}
            </text>
          </g>
          <path
            d={`M${printMargin} 126H${right}`}
            stroke={t.ink}
            strokeWidth=".65"
          />
        </g>
      )}
      {sketch && (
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
