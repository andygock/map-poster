// The source credit travels with the image even when the print label is stored separately.
function pngSourceCredit(terrain: boolean) {
  const text = new TextEncoder().encode(
    "tEXtSource\0Map data: OpenStreetMap contributors (ODbL), openstreetmap.org/copyright. Tiles: OpenFreeMap. Schema: OpenMapTiles. Place names: GeoNames (CC BY 4.0)." +
      (terrain
        ? " Elevation: Mapzen Terrain Tiles. https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
        : ""),
  );
  return pngChunk(text);
}

function pngChunk(payload: Uint8Array) {
  const bytes = new Uint8Array(payload.length + 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, payload.length - 4);
  bytes.set(payload, 4);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(bytes.length - 4, (crc ^ 0xffffffff) >>> 0);
  return bytes;
}
/** Canvas encoders typically write 96 dpi. Match the metadata to the rendered print density. */
export async function setPrintResolution(
  png: Blob,
  dpi: number,
  terrain = false,
) {
  const bytes = new Uint8Array(await png.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const payload = new Uint8Array(13);
  const densityView = new DataView(payload.buffer);
  const pixelsPerMetre = Math.round(dpi / 0.0254);
  densityView.setUint32(0, 0x70485973);
  densityView.setUint32(4, pixelsPerMetre);
  densityView.setUint32(8, pixelsPerMetre);
  payload[12] = 1;
  const density = pngChunk(payload);
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = view.getUint32(offset),
      type = view.getUint32(offset + 4);
    if (type === 0x70485973 || type === 0x49444154) {
      const after = type === 0x70485973 ? offset + length + 12 : offset;
      return new Blob(
        [
          png.slice(0, offset),
          density,
          pngSourceCredit(terrain),
          png.slice(after),
        ],
        {
          type: "image/png",
        },
      );
    }
    offset += length + 12;
  }
  throw new Error("Invalid PNG image");
}
