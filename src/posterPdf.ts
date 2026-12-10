import { jsPDF } from "jspdf";
import { svg2pdf } from "svg2pdf.js";
import { registerAntiqueFont } from "./antiqueFont";

export function positionPdfLettering(
  printable: SVGSVGElement,
  original: SVGSVGElement,
) {
  const source = original.querySelectorAll("text");
  printable.querySelectorAll("text").forEach((text, index) => {
    const run = source[index];
    if (!run.getNumberOfChars()) return;
    // svg2pdf honours textLength but ignores SVG letter-spacing. Anchor the
    // measured run at its actual start before applying that length.
    text.setAttribute("text-anchor", "start");
    text.setAttribute("x", String(run.getStartPositionOfChar(0).x));
    if (run.getNumberOfChars() > 1) {
      text.setAttribute("textLength", String(run.getComputedTextLength()));
    }
  });
}

export async function posterPdf(
  printable: SVGSVGElement,
  size: { w: number; h: number },
  antique: boolean,
) {
  // svg2pdf averages gradient stop opacity. Narrow alpha strips preserve the
  // poster fade and distant haze while keeping the underlying map in vectors.
  for (const fade of printable.querySelectorAll<SVGRectElement>(
    "rect[data-pdf-fade]",
  )) {
    const definition = printable.getElementById(fade.dataset.pdfFade ?? "");
    if (!definition) continue;
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to render the poster fade");
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    for (const stop of definition.querySelectorAll("stop")) {
      const alpha = Number(stop.getAttribute("stop-opacity") ?? 1);
      const colour = stop.getAttribute("stop-color");
      gradient.addColorStop(
        Number(stop.getAttribute("offset")),
        `${colour}${Math.round(alpha * 255)
          .toString(16)
          .padStart(2, "0")}`,
      );
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1, canvas.height);
    const image = printable.ownerDocument.createElementNS(
      printable.namespaceURI,
      "image",
    );
    for (const name of ["x", "y", "width", "height"])
      image.setAttribute(name, fade.getAttribute(name) ?? "0");
    image.setAttribute("preserveAspectRatio", "none");
    image.setAttribute("href", canvas.toDataURL());
    fade.replaceWith(image);
  }
  const pdf = new jsPDF({
    unit: "mm",
    format: [size.w, size.h],
    orientation: size.w > size.h ? "landscape" : "portrait",
    compress: true,
    putOnlyUsedFonts: true,
  });
  if (antique && printable.querySelector("text"))
    await registerAntiqueFont(pdf);
  pdf.setProperties({
    title: printable.querySelector("title")?.textContent || "Map poster",
    creator: "Atlas Press",
    subject: printable.querySelector("metadata")?.textContent?.trim(),
  });
  await svg2pdf(printable, pdf, { width: size.w, height: size.h });
  return pdf.output("blob");
}
