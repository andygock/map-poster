import { artworkBox, printPalette } from "./artwork";
import { isPrintLayout, layoutDetails } from "./printLayouts";
import { setPrintResolution } from "./printResolution";
import { maximumReliefPitch, reliefPan } from "./reliefProjection";
import {
  homeCamera,
  narrowestRelief,
  reliefHomeWidth,
  useBuildingView,
  widestRelief,
} from "./useBuildingView";
import "@fontsource-variable/inter/wght.css";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  Crosshair,
  Globe2,
  Hand,
  Minus,
  Orbit,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Scan,
  X,
} from "lucide-react";
import { type SetStateAction, useCallback, useRef, useState } from "react";
import { ActivityStatus, startActivity } from "./ActivityStatus";
import { CityPicker } from "./CityPicker";
import { MapGestures } from "./MapGestures";
import { mapWidthMetres } from "./maps";
import { homeView, type MapView, maximumZoom, minimumZoom } from "./mapView";
import { coordinates, Poster } from "./Poster";
import { formats, themes } from "./palette";
import { defaultPoster, maximumTitleLength } from "./posterConfig";
import styles from "./studio.module.css";
import { TemplatePicker } from "./TemplatePicker";
import { useMapFrame } from "./useMapFrame";
import { usePosterConfig } from "./usePosterConfig";
import { useRasterProof } from "./useRasterProof";

export default function App() {
  const [dragging, setDragging] = useState(false);
  const { config, setConfig, setField } = usePosterConfig(dragging);
  const {
    city,
    theme,
    format,
    template,
    disabledDetails,
    landscape,
    camera,
    orbiting,
    angled,
    wireframe,
    reliefWidth,
    view,
    caption,
    filetype,
  } = config;
  const setView = useCallback(
    (next: SetStateAction<MapView>) => setField("view", next),
    [setField],
  );
  const frame = useMapFrame(city, view, setView, dragging, !angled);
  const data = frame.geometry,
    zoom = frame.zoom;
  const [busy, setBusy] = useState(false),
    [exportError, setExportError] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const t = printPalette(themes[theme], template),
    stock = formats[format],
    size = landscape ? { ...stock, w: stock.h, h: stock.w } : stock;
  const orientation =
    size.w === size.h ? "Square" : size.w > size.h ? "Landscape" : "Portrait";
  const detail =
    !isPrintLayout(template) || !disabledDetails.includes(template);
  const box = artworkBox((600 * size.h) / size.w, template, detail);
  // Convert sheet-space ink widths into the currently loaded geometry's units.
  // Increase separation gently at street level, where fewer roads share the sheet.
  const closeDetail = Math.max(1, zoom ** 0.24);
  const inkScale =
    closeDetail *
    Math.min(
      frame.geometryWidth / box.width,
      (frame.geometryWidth * 0.8) / box.height,
    );
  const raster = useRasterProof(angled ? undefined : data, t, inkScale);
  const aspect = box.width / box.height;
  const buildings = useBuildingView(
    angled,
    frame.centre,
    reliefWidth,
    aspect,
    t,
    wireframe,
    camera,
    dragging,
  );
  const ready = angled ? buildings.ready : frame.ready;
  const zoomRelief = useCallback(
    (factor: number) =>
      setField("reliefWidth", (v) =>
        Math.max(narrowestRelief, Math.min(widestRelief, v / factor)),
      ),
    [setField],
  );
  const zoomBy = angled ? zoomRelief : frame.zoomBy;
  function pan(dx: number, dy: number) {
    if (!angled) {
      frame.pan(dx, dy);
      return;
    }
    const ratio =
      ((reliefWidth / mapWidthMetres(city)) *
        zoom *
        Math.cos((city.lat * Math.PI) / 180)) /
      Math.cos((frame.centre.lat * Math.PI) / 180);
    const ground = reliefPan(dx, dy, camera.bearing, camera.pitch);
    frame.pan(ground.x * ratio, ground.y * ratio);
  }
  function orbit(dx: number, dy: number) {
    setField("camera", (v) => ({
      bearing: (((v.bearing + dx * 0.31) % 360) + 360) % 360,
      pitch: Math.max(15, Math.min(maximumReliefPitch, v.pitch + dy * 0.21)),
    }));
  }
  function fit() {
    setConfig((current) => ({
      ...current,
      view: homeView,
      reliefWidth: reliefHomeWidth,
      camera: homeCamera,
    }));
  }

  const reset = () => {
    setConfig((current) => ({ ...defaultPoster, filetype: current.filetype }));
  };
  async function download() {
    if (!svgRef.current || !ready) return;
    setBusy(true);
    setExportError(false);
    const task = startActivity(
      "Exporting poster",
      `${filetype} · ${size.name}`,
    );
    let source = "";
    try {
      const printable = svgRef.current.cloneNode(true) as SVGSVGElement;
      printable.querySelector("[data-preview-image]")?.remove();
      printable.querySelector("[data-ground-preview]")?.remove();
      printable.querySelector("[data-vector-map]")?.removeAttribute("display");
      if (angled && buildings.svg) {
        const reliefNode = printable.querySelector("[data-relief-image]");
        const art = new DOMParser().parseFromString(
          buildings.svg,
          "image/svg+xml",
        ).documentElement;
        art.setAttribute("width", "1000");
        art.setAttribute("height", String(1000 / aspect));
        reliefNode?.replaceWith(art);
      }
      const blob = new Blob(
        [new XMLSerializer().serializeToString(printable)],
        { type: "image/svg+xml;charset=utf-8" },
      );
      source = URL.createObjectURL(blob);
      let output = blob;
      if (filetype === "PNG") {
        const img = new Image();
        img.src = source;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = Math.round((size.w / 25.4) * 300);
        canvas.height = Math.round((size.h / 25.4) * 300);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw Error();
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        task.update(`${canvas.width} × ${canvas.height} px`);
        output = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/png"),
        );
        output = await setPrintResolution(output);
      }
      const url = URL.createObjectURL(output);
      const link = document.createElement("a");
      link.href = url;
      const slug =
        city.city
          .toLocaleLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, "-")
          .replace(/^-|-$/g, "") || "map";
      link.download = `${slug}${angled ? "-3d" : ""}-${t.name.toLowerCase()}-${template.toLowerCase()}-${size.name}${orientation === "Landscape" ? "-landscape" : ""}.${filetype.toLowerCase()}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      task.finish("Export ready", `${filetype} · ${size.name}`);
      dialog.current?.close();
    } catch {
      task.finish("Export failed", filetype);
      setExportError(true);
    } finally {
      if (source) URL.revokeObjectURL(source);
      setBusy(false);
    }
  }
  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img src="/atlas.svg" alt="" />
          Atlas Press
        </div>
        <span className={styles.brandSub}>Map poster studio</span>
        <button
          type="button"
          className={styles.export}
          disabled={!ready}
          onClick={() => {
            setExportError(false);
            dialog.current?.showModal();
          }}
        >
          <ArrowDownToLine size={16} />
          Export poster
        </button>
      </header>
      <main className={styles.layout}>
        <aside className={styles.sidebar}>
          <div className={styles.settingsHead}>
            <h1>Poster settings</h1>
            <button
              type="button"
              onClick={reset}
              title="Reset poster settings"
              aria-label="Reset poster settings"
            >
              <RotateCcw size={16} />
            </button>
          </div>
          <section>
            <h2>
              <i>01</i>Location
            </h2>
            <CityPicker
              city={city}
              onChange={(next) =>
                setConfig((current) => ({
                  ...current,
                  city: next,
                  caption: "",
                  view: homeView,
                  reliefWidth: reliefHomeWidth,
                  camera: homeCamera,
                }))
              }
            />
            <div className={styles.coords}>
              <Crosshair size={12} />
              {coordinates(frame.centre).join("  ·  ")}
            </div>
          </section>
          <section>
            <h2>
              <i>02</i>Colour theme
            </h2>
            <div className={styles.themes}>
              {themes.map((v, i) => (
                <button
                  type="button"
                  className={styles.theme}
                  aria-pressed={i === theme}
                  key={v.name}
                  onClick={() => setField("theme", i)}
                >
                  <span className={styles.tile} style={{ background: v.land }}>
                    <svg
                      viewBox="0 0 120 70"
                      preserveAspectRatio="xMidYMid slice"
                      aria-hidden="true"
                    >
                      <g
                        transform="rotate(-21 60 35)"
                        fill="none"
                        stroke={v.minor}
                        strokeWidth="1.3"
                      >
                        <path
                          d={Array.from(
                            { length: 13 },
                            (_, j) =>
                              `M${j * 13 - 22} -30v130 M-35 ${j * 12 - 30}h200`,
                          ).join(" ")}
                        />
                      </g>
                      <path
                        d="M-12 73C17 75 23 23 55 33S81 6 130 0"
                        stroke={v.water}
                        strokeWidth="13"
                        fill="none"
                      />
                      <path
                        d="M-4 10 39 30 77 48 126 56 M51 -10 69 23 99 80 M18 86 54 42 72 25 126 13"
                        stroke={v.main}
                        strokeWidth="2.5"
                        fill="none"
                      />
                    </svg>
                    {i === theme && (
                      <b>
                        <Check size={10} strokeWidth={3} />
                      </b>
                    )}
                  </span>
                  {v.name}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>
              <i>03</i>Poster layout
            </h2>
            <TemplatePicker
              value={template}
              onChange={(next) => setField("template", next)}
            />
            {isPrintLayout(template) && (
              <label className={styles.layoutDetail}>
                <input
                  type="checkbox"
                  checked={detail}
                  onChange={({ currentTarget }) => {
                    const enabled = currentTarget.checked;
                    setField("disabledDetails", (current) =>
                      enabled
                        ? current.filter((name) => name !== template)
                        : [...current, template],
                    );
                  }}
                />
                {layoutDetails[template]}
              </label>
            )}
          </section>
          <section>
            <h2>
              <i>04</i>Print format
            </h2>
            <div className={styles.sizeSelect}>
              <select
                aria-label="Print format"
                value={format}
                onChange={(e) => setField("format", Number(e.target.value))}
              >
                {formats.map((f, i) => (
                  <option value={i} key={f.name}>
                    {f.name}　·　{landscape ? f.h : f.w} ×{" "}
                    {landscape ? f.w : f.h} mm
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </div>
            {stock.w !== stock.h && (
              <fieldset className={styles.choice}>
                <legend>Paper orientation</legend>
                <button
                  type="button"
                  aria-pressed={!landscape}
                  onClick={() => setField("landscape", false)}
                >
                  <RectangleVertical size={14} />
                  Portrait
                </button>
                <button
                  type="button"
                  aria-pressed={landscape}
                  onClick={() => setField("landscape", true)}
                >
                  <RectangleHorizontal size={14} />
                  Landscape
                </button>
              </fieldset>
            )}
          </section>
          <details className={styles.lettering}>
            <summary>
              Poster lettering <ChevronDown size={14} />
            </summary>
            <label>
              Title
              <input
                maxLength={maximumTitleLength}
                placeholder={city.city}
                value={caption}
                onChange={(e) => setField("caption", e.target.value)}
              />
            </label>
          </details>
          <div className={styles.source}>
            <Globe2 size={15} />
            <div>
              Map data by{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap
              </a>
              <small>© contributors · OpenMapTiles · OpenFreeMap</small>
              <small>
                Place names from{" "}
                <a
                  href="https://www.geonames.org/"
                  target="_blank"
                  rel="noreferrer"
                >
                  GeoNames
                </a>
              </small>
            </div>
          </div>
        </aside>
        <div className={styles.workspace}>
          <div className={styles.previewHead}>
            <fieldset className={styles.mode}>
              <legend>Map view</legend>
              <button
                type="button"
                aria-pressed={!angled}
                onClick={() => setField("angled", false)}
              >
                2D
              </button>
              <button
                type="button"
                aria-pressed={angled}
                onClick={() => setField("angled", true)}
              >
                3D
              </button>
            </fieldset>
            {angled && (
              <label className={styles.wireframe}>
                <input
                  type="checkbox"
                  checked={wireframe}
                  onChange={(event) =>
                    setField("wireframe", event.currentTarget.checked)
                  }
                />
                Wireframe
              </label>
            )}
            <span>
              {size.name} <em>/</em> {orientation}
            </span>
          </div>
          <div className={styles.stage}>
            {data || angled ? (
              <div
                className={styles.paper}
                style={{
                  aspectRatio: `${size.w}/${size.h}`,
                  width: `min(100%, var(--height) * ${size.w / size.h})`,
                }}
              >
                <Poster
                  template={template}
                  detail={detail}
                  box={box}
                  angled={angled}
                  relief={buildings.image}
                  camera={camera}
                  reliefWidth={reliefWidth}
                  inkScale={inkScale}
                  raster={dragging ? raster : undefined}
                  caption={caption.trim() || city.city}
                  city={city}
                  data={data}
                  t={t}
                  w={size.w}
                  h={size.h}
                  viewBox={frame.viewBox}
                  centre={frame.centre}
                  svgRef={svgRef}
                />
                <MapGestures
                  box={box}
                  angled={angled}
                  orbit={orbit}
                  orbiting={angled && orbiting}
                  pan={pan}
                  zoomBy={zoomBy}
                  setDragging={setDragging}
                  height={(600 * size.h) / size.w}
                />
              </div>
            ) : (
              <div role="status">
                {frame.failed ? (
                  <button type="button" onClick={frame.retry}>
                    Map unavailable · Retry
                  </button>
                ) : (
                  "Loading map…"
                )}
              </div>
            )}
          </div>
          {angled && (buildings.empty || buildings.error) && (
            <div className={styles.coverage} role="status">
              {buildings.error || "No 3D buildings mapped in this view."}{" "}
              {buildings.error && (
                <button type="button" onClick={buildings.retry}>
                  Retry
                </button>
              )}
              <button type="button" onClick={() => setField("angled", false)}>
                View in 2D
              </button>
            </div>
          )}
          {!angled && data && frame.failed && (
            <button
              type="button"
              className={styles.frameRetry}
              onClick={frame.retry}
            >
              Retry map loading
            </button>
          )}
          <div className={styles.toolbarRow}>
            <span className={styles.hint}>
              {angled && orbiting ? <Orbit size={12} /> : <Hand size={12} />}
              {angled && orbiting
                ? "Drag to orbit · Shift-drag to pan"
                : "Drag to pan"}
            </span>
            <div className={styles.tools}>
              <button
                type="button"
                disabled={
                  angled ? reliefWidth >= widestRelief : zoom <= minimumZoom
                }
                aria-label="Zoom map out"
                onClick={() => zoomBy(0.8)}
              >
                <Minus size={14} />
              </button>
              <output>
                {angled
                  ? `${Math.round(reliefWidth)} m`
                  : `${Math.round(zoom * 100)}%`}
              </output>
              <button
                type="button"
                disabled={
                  angled ? reliefWidth <= narrowestRelief : zoom >= maximumZoom
                }
                aria-label="Zoom map in"
                onClick={() => zoomBy(1.25)}
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                aria-label="Fit map to poster"
                title="Fit map to poster"
                onClick={fit}
              >
                <Scan size={15} />
              </button>
            </div>
          </div>
        </div>
      </main>
      <ActivityStatus />
      <dialog aria-label="Export poster" ref={dialog} className={styles.dialog}>
        {busy && <ActivityStatus />}
        <div className={styles.dialogHead}>
          <h2>Export poster</h2>
          <button
            type="button"
            aria-label="Close export"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p>
          {city.city} · {template} · {size.name} · {orientation}
        </p>
        <label>
          File format
          <select
            value={filetype}
            onChange={(e) => setField("filetype", e.target.value)}
          >
            <option value="PNG">PNG image</option>
            <option value="SVG">SVG vector</option>
          </select>
        </label>
        <small>
          {filetype === "PNG"
            ? `${Math.round((size.w / 25.4) * 300)} × ${Math.round((size.h / 25.4) * 300)} px`
            : `${size.w} × ${size.h} mm · Scalable vector`}
        </small>
        <a
          className={styles.creditLink}
          download="Atlas Press - map credit label.svg"
          href={`${import.meta.env.BASE_URL}credit-label.svg`}
        >
          Download map credit label
        </a>
        {exportError && <p role="alert">Export failed. Please try again.</p>}
        <button
          type="button"
          className={styles.export}
          disabled={busy}
          onClick={download}
        >
          <ArrowDownToLine size={16} />
          {busy ? "Preparing…" : `Download ${filetype}`}
        </button>
      </dialog>
    </div>
  );
}
