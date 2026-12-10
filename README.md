# Map-Poster

Map-Poster is a browser-based studio for designing and exporting map posters. Frame a flat street map or an angled 3D view with buildings and optional terrain elevation, then choose a layout, colour theme and print size.

## Run locally

Use Node.js 22.12 or later and pnpm.

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Vite. The app uses React, TypeScript and CSS Modules.

## Design and export a poster

1. Choose a bundled city or search for a place. Pan and zoom to frame the area you want.
2. Choose a theme and layout, customise the title and coordinates, and select a paper size and orientation. Sizes include A3, A4, 300 × 400 mm and 300 × 300 mm.
3. Open **Export** to download a PNG, SVG or PDF. PNG exports use 300 dpi by default, with a 600 dpi option for flat maps. SVG and PDF exports support converting lettering to outlines.

Copy the studio URL to share your poster settings. Open **Cache** in the studio header to inspect or clear map and terrain tiles stored in your browser.

## Map data and credits

The app bundles street maps for London, New York, Paris, Sydney and Tokyo and a place index derived from GeoNames. Live map and building tiles come from OpenFreeMap and use OpenStreetMap data and the OpenMapTiles schema. Photon provides additional place search results, and Mapzen Terrain Tiles provide elevation data. Live services need an internet connection when the requested data is unavailable locally.

Set `VITE_PHOTON_ENDPOINT` in `.env.local` to use a different Photon API endpoint.

The export dialog provides a printable map credit label and, when terrain is used, a terrain credit file. See the [map data attribution](public/maps/ATTRIBUTION.txt) and [terrain data credits](src/assets/terrain-credits.txt) for details.

## Development checks

```sh
pnpm check
pnpm typecheck
pnpm build
```

The production build goes to `dist/`. When serving it on a static host, configure an HTML fallback for `/cache` so the cache manager can be opened directly.

## Licence

The application code is released under the [MIT licence](LICENSE). Map data and bundled fonts have their own terms. See the [map data attribution](public/maps/ATTRIBUTION.txt), [terrain data credits](src/assets/terrain-credits.txt) and [IM Fell English font licence](public/fonts/im-fell-english/OFL.txt).
