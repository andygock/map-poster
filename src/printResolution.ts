// The source credit travels with the image even when the print label is stored separately.
function pngSourceCredit(terrain: boolean) {
  const text = new TextEncoder().encode(
    "tEXtSource\0Map data: OpenStreetMap contributors (ODbL), openstreetmap.org/copyright. Tiles: OpenFreeMap. Schema: OpenMapTiles. Place names: GeoNames (CC BY 4.0)." +
      (terrain
        ? " Elevation: Mapzen Terrain Tiles. https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
        : ""),
  );
  const bytes = new Uint8Array(text.length + 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, text.length - 4);
  bytes.set(text, 4);
  let crc = 0xffffffff;
  for (const byte of text) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(bytes.length - 4, (crc ^ 0xffffffff) >>> 0);
  return bytes;
}
/** Canvas encoders typically write 96 dpi. Set the PNG print density to match its 300 dpi pixel dimensions. */
export async function setPrintResolution(png: Blob, terrain = false) {
  const bytes = new Uint8Array(await png.arrayBuffer());
  const view = new DataView(bytes.buffer);
  // This fixed pHYs chunk stores 11,811 pixels/metre on both axes, including its CRC.
  const density = Uint8Array.from([
    0, 0, 0, 9, 112, 72, 89, 115, 0, 0, 46, 35, 0, 0, 46, 35, 1, 120, 165, 63,
    118,
  ]);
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
