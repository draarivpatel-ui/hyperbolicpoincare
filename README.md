# HyperbolicPoincare

HyperbolicPoincare is a standalone, zero-dependency, offline-first web studio for exact regular hyperbolic tessellations in the Poincaré disk. It was built as an InnovArt 2027 hackathon project.

The studio renders a `{p, q}` tessellation with geodesic circle arcs, lets the viewer pan the disk with a Möbius automorphism, colors tiles by reflection parity or generation, exposes the dual `{q, p}` web and Coxeter triangles, and exports fabrication-ready SVG, CSV, Markdown, and deterministic JSON workspaces without any network service.

## Run it

Open `index.html` directly in a browser, or serve the folder with any static file server. No install step is required. The service worker activates when the folder is served over a local or secure web origin; direct file opening still runs the complete local engine.

## Verify it

```sh
npm run check
npm test
```

The test suite uses only the Node standard library. It validates the strict hyperbolic inequality, exact orthogonal circle geometry, reflection and Möbius isometry invariance, Gauss-Bonnet area, side length consistency, centroid deduplication, all curated presets, SVG structure, deterministic exports, seeded fuzz cases, and repository hygiene bytes.

Regenerate the deterministic icons if needed:

```sh
npm run icons
```

## Mathematical core

For a strict hyperbolic Schläfli symbol `{p, q}`, the central regular polygon has interior angle `2pi / q`. Its hyperbolic circumradius `d` satisfies

```text
cosh(d) = cot(pi / p) cot(pi / q)
```

and its Euclidean radius in the unit disk is

```text
r = sqrt(cos(pi / p + pi / q) / cos(pi / p - pi / q))
```

Every edge is a hyperbolic geodesic. In the Poincaré disk that geodesic is either a diameter or a circle orthogonal to the unit boundary, so circular edges satisfy `|c|^2 - R^2 = 1`. Reflection across an edge is exact circle inversion, or line reflection for a diameter. Repeated reflection generates the tessellation by deterministic breadth-first expansion with centroid deduplication in hyperbolic coordinates.

Gauss-Bonnet gives every tile the same positive hyperbolic area:

```text
A = (p - 2)pi - 2pi p / q
```

The studio also computes exact regular side lengths, hyperbolic centroids, reflection parity, ring growth telemetry, dual tile adjacency, optional `(pi/p, pi/q, pi/2)` Coxeter triangles, Euclidean area decay toward the boundary, and deterministic export measurements.

## Files

- `index.html` is the accessible offline studio shell.
- `styles.css` contains the responsive light and dark design plus print rules.
- `src/hyperbolicpoincare_engine.js` is the browser and CommonJS geometry engine.
- `src/app.js` is the interactive canvas studio.
- `sw.js` and `manifest.webmanifest` provide the offline application shell.
- `assets/icon-192.png` and `assets/icon-512.png` are generated locally.
- `tools/generate-icons.mjs` is the zero-dependency procedural icon generator.
- `tests/hyperbolicpoincare.test.mjs` is the exactness and hygiene suite.

## Privacy and networking

The project has no runtime dependencies, no external fonts, no external scripts, no analytics, and no remote API. Exports are generated in memory and downloaded locally. Workspace autosave stays in browser `localStorage`.

## AI assistance

AI coding tools wrote most of the code and tests.
