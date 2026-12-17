# Design

<!-- impeccable:design-schema 1 -->

## Mode

Operate with an Experience canvas. The interface is a precise studio tool, while the Poincaré disk itself is the visual centerpiece.

## Visual World

A printmaker's mathematical workshop after dark: warm ivory paper, copper and gold tile inks, deep blue negative space, and fine geodesic linework. The light theme is ivory print paper rather than a simple inversion.

## Tokens

- Dark ground `#0d1420`, dark panel `#152033`, light ground `#eee9dc`, light panel `#f8f3e8`.
- Accent gold `#e9bc55`, geodesic cyan `#68c7c2`, dual red `#e75a6c`.
- Radius scale 18 px panels, 13 px tool groups, 9 px controls.
- System sans serif is deliberate because the project is an offline tool and ships no external font assets.
- Numeric data uses tabular figures wherever the browser supports them.

## Composition

The unit disk owns the principal square stage. Controls live in a narrow right rail on wide screens and move below the artwork on smaller screens. Growth telemetry spans the full width beneath the studio. Exact measurements sit directly under the disk so inspection and manipulation stay in one reading group.

## Interaction

Pointer dragging applies a clamped Möbius disk automorphism. Hover or tap selection updates the live inspector. Sliders and steppers regenerate deterministically. Export actions create local files without leaving the page.

## Print

Print removes editing chrome, resets color scheme and page surfaces to light ink, keeps the tessellation and telemetry, and avoids dark page margins.
