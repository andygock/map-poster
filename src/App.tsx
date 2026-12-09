import { setPrintResolution } from "./printResolution";
import "@fontsource-variable/inter/wght.css";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  Crosshair,
  Globe2,
  Hand,
  Minus,
  Plus,
  RotateCcw,
  Scan,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { ActivityStatus, startActivity } from "./ActivityStatus";

import { CityPicker } from "./CityPicker";
import { MapGestures } from "./MapGestures";
import { cities } from "./maps";
import { coordinates, Poster } from "./Poster";
import { formats, themes } from "./palette";
import styles from "./studio.module.css";
import { maximumZoom, minimumZoom, useMapFrame } from "./useMapFrame";
import { useRasterProof } from "./useRasterProof";

export default function App() {
  const [city, setCity] = useState(cities[0]),
    [theme, setTheme] = useState(0),
    [format, setFormat] = useState(0);
  const frame = useMapFrame(city);
  const data = frame.geometry,
    zoom = frame.zoom;
  const [filetype, setFiletype] = useState("PNG"),
    [busy, setBusy] = useState(false),
    [exportError, setExportError] = useState(false);
  const [caption, setCaption] = useState("");
  const svgRef = useRef<SVGSVGElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const t = themes[theme],
    size = formats[format];
  const raster = useRasterProof(data, t);
  const reset = () => {
    setCaption("");
    setCity(cities[0]);
    setTheme(0);
    setFormat(0);
    frame.reset();
  };
  async function download() {
    if (!svgRef.current) return;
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
      printable.querySelector("[data-vector-map]")?.removeAttribute("display");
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
      link.download = `${slug}-${t.name.toLowerCase()}-${size.name}.${filetype.toLowerCase()}`;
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
          disabled={!frame.ready}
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
              onChange={(next) => {
                setCity(next);
                setCaption("");
                frame.reset();
              }}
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
                  onClick={() => setTheme(i)}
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
              <i>03</i>Print format
            </h2>
            <div className={styles.sizeSelect}>
              <select
                aria-label="Print format"
                value={format}
                onChange={(e) => setFormat(Number(e.target.value))}
              >
                {formats.map((f, i) => (
                  <option value={i} key={f.name}>
                    {f.name}　·　{f.w} × {f.h} mm
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </div>
          </section>
          <details className={styles.lettering}>
            <summary>
              Poster lettering <ChevronDown size={14} />
            </summary>
            <label>
              Title
              <input
                maxLength={50}
                placeholder={city.city}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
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
            <span>
              <span className={styles.dot} />
              Live preview
            </span>
            <span>
              {size.name} <em>/</em> {size.w === size.h ? "300 mm" : "Portrait"}
            </span>
          </div>
          <div className={styles.stage}>
            {data ? (
              <div
                className={styles.paper}
                style={{
                  aspectRatio: `${size.w}/${size.h}`,
                  width: `min(100%, var(--height) * ${size.w / size.h})`,
                }}
              >
                <Poster
                  raster={raster}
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
                  pan={frame.pan}
                  zoomBy={frame.zoomBy}
                  setDragging={frame.setDragging}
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
          {data && frame.failed && (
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
              <Hand size={12} />
              Drag to pan
            </span>
            <div className={styles.tools}>
              <button
                type="button"
                disabled={zoom <= minimumZoom}
                aria-label="Zoom map out"
                onClick={() => frame.zoomBy(0.8)}
              >
                <Minus size={14} />
              </button>
              <output>{Math.round(zoom * 100)}%</output>
              <button
                type="button"
                disabled={zoom >= maximumZoom}
                aria-label="Zoom map in"
                onClick={() => frame.zoomBy(1.25)}
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                aria-label="Fit map to poster"
                title="Fit map to poster"
                onClick={frame.reset}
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
          {city.city} · {t.name} · {size.name}
        </p>
        <label>
          File format
          <select
            value={filetype}
            onChange={(e) => setFiletype(e.target.value)}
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
