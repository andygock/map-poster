import type { jsPDF } from "jspdf";
import "./antiqueFont.css";
import { assetDataUrl } from "./exportAsset";

const family = "IM FELL English";
const svgNamespace = "http://www.w3.org/2000/svg";
const fontDirectory = `${import.meta.env.BASE_URL}fonts/im-fell-english/`;
const faces = [
  { style: "normal", filename: "IMFeENrm28P.ttf" },
  { style: "italic", filename: "IMFeENit28P.ttf" },
] as const;

export const antiqueFamily = `"${family}", serif`;

export async function waitForAntiqueFont() {
  await Promise.all(
    faces.map(({ style }) =>
      document.fonts.load(`${style} 400 16px "${family}"`),
    ),
  );
}

async function readFontFaces() {
  return Promise.all(
    faces.map(async (face) => ({
      ...face,
      data: await assetDataUrl(`${fontDirectory}${face.filename}`),
    })),
  );
}

export async function embedAntiqueFont(svg: SVGSVGElement) {
  const licenceUrl = `${fontDirectory}OFL.txt`;
  const [fontFaces, licenceResponse] = await Promise.all([
    readFontFaces(),
    fetch(licenceUrl),
  ]);
  if (!licenceResponse.ok) throw new Error(`Could not load ${licenceUrl}`);
  const metadata = svg.ownerDocument.createElementNS(svgNamespace, "metadata");
  metadata.textContent = await licenceResponse.text();
  const stylesheet = svg.ownerDocument.createElementNS(svgNamespace, "style");
  // An exported SVG can also be decoded as an image, where external fonts are blocked.
  stylesheet.textContent = fontFaces
    .map(
      ({ style, data }) =>
        `@font-face{font-family:"${family}";font-style:${style};font-weight:400;src:url("${data}") format("truetype");}`,
    )
    .join("\n");
  svg.prepend(metadata, stylesheet);
}

export async function registerAntiqueFont(pdf: jsPDF) {
  for (const { filename, style, data } of await readFontFaces()) {
    pdf.addFileToVFS(filename, data.slice(data.indexOf(",") + 1));
    pdf.addFont(filename, family, style);
  }
}
