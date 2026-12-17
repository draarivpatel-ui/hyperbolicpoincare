# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML, CSS, and browser JavaScript with a zero-dependency CommonJS and browser-global geometry engine. The brief explicitly requires a standalone offline implementation with no npm packages.

## Users

InnovArt 2027 judges, students, educators, and print or vector-art users exploring hyperbolic geometry. The primary job is to inspect a mathematically exact `{p, q}` tessellation interactively and export trustworthy vector or tabular artifacts locally.

## Product Purpose

HyperbolicPoincare makes hyperbolic tessellation geometry tangible. It combines exact computation, Escher Circle-Limit style parity art, Möbius panning, growth telemetry, and fabrication-oriented exports in one offline page. Success means the geometry is mathematically verifiable and the studio remains useful without a network.

## Positioning

Unlike a static tessellation picture, this product exposes the isometries, curvature accounting, reflection parity, dual web, Coxeter subdivision, and deterministic workspace data behind the artwork.

## Constraints

- Zero runtime and development dependencies.
- Offline-first operation and local-only data storage.
- Strict hyperbolic validation `(p - 2)(q - 2) > 4`.
- No external URLs in shipped source.
- SVG output must use true elliptical arc geodesic commands clipped to the unit circle.
- Accessible light and dark themes plus a clean print presentation.
