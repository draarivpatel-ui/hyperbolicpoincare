'use strict';

/* HyperbolicPoincare exact Poincare disk geometry engine.
   Dual export: browser global window.HyperbolicPoincareEngine and CommonJS. */
(function attachHyperbolicPoincareEngine(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.HyperbolicPoincareEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildHyperbolicPoincareEngine() {
  const TAU = Math.PI * 2;
  const SCHEMA = 'hyperbolicpoincare-workspace';
  const VERSION = 1;
  const CENTER_MERGE_TOLERANCE = 1e-7;
  const DISK_EPSILON = 1e-12;
  const SVG_XMLNS_ENTITY = '&#x68;ttp://www.w3.org/2000/svg';
  const MAX_TILE_CAP = 400;
  const MAX_DEPTH = 8;

  const PALETTES = Object.freeze({
    escherInk: Object.freeze({
      label: 'Escher Ink',
      background: '#101827',
      disk: '#f5ead2',
      evenFill: '#f2c66d',
      oddFill: '#2c3e70',
      evenStroke: '#4f310b',
      oddStroke: '#d8e2ff',
      boundary: '#f7d774',
      dual: '#e75a6c',
      coxeter: '#36c6bd',
      text: '#182033',
      depth: ['#f2c66d', '#e78f54', '#c95563', '#72519a', '#2c3e70', '#27807c']
    }),
    ivoryPrint: Object.freeze({
      label: 'Ivory Print',
      background: '#f4efe3',
      disk: '#fffaf0',
      evenFill: '#e9b949',
      oddFill: '#284b63',
      evenStroke: '#4b3410',
      oddStroke: '#102a43',
      boundary: '#1f2933',
      dual: '#b23a48',
      coxeter: '#0f8b8d',
      text: '#1f2933',
      depth: ['#e9b949', '#d98841', '#ba5c68', '#6d5a9b', '#284b63', '#2a7f7a']
    }),
    bolzaBlue: Object.freeze({
      label: 'Bolza Blue',
      background: '#071426',
      disk: '#eaf4ff',
      evenFill: '#77b7f2',
      oddFill: '#173f6f',
      evenStroke: '#08243f',
      oddStroke: '#c7e6ff',
      boundary: '#9fd4ff',
      dual: '#ffb84d',
      coxeter: '#ff6f91',
      text: '#10243c',
      depth: ['#77b7f2', '#559bd9', '#3f7db8', '#315f91', '#24476f', '#173f6f']
    }),
    kleinQuartic: Object.freeze({
      label: 'Klein Quartic',
      background: '#180d24',
      disk: '#f7ecff',
      evenFill: '#b985e8',
      oddFill: '#351f5d',
      evenStroke: '#2c1748',
      oddStroke: '#ecd8ff',
      boundary: '#f0c75e',
      dual: '#58d68d',
      coxeter: '#ff8f56',
      text: '#241231',
      depth: ['#b985e8', '#9b67d4', '#7d51b7', '#624092', '#493272', '#351f5d']
    }),
    copperplate: Object.freeze({
      label: 'Copperplate',
      background: '#f7f1e8',
      disk: '#fffdf8',
      evenFill: '#c56b45',
      oddFill: '#f0d2a8',
      evenStroke: '#572b1b',
      oddStroke: '#7a4b21',
      boundary: '#2f2a26',
      dual: '#256d85',
      coxeter: '#6a8f3c',
      text: '#2f2a26',
      depth: ['#f0d2a8', '#e7ad79', '#d98859', '#c96d48', '#a8563e', '#814335']
    })
  });

  const PRESETS = Object.freeze([
    Object.freeze({
      id: 'heptagonal-honeycomb-73',
      title: '{7, 3} Heptagonal Honeycomb',
      p: 7,
      q: 3,
      maxDepth: 3,
      tileCap: 220,
      palette: 'escherInk',
      showDual: false,
      showCoxeter: false,
      description: 'Classic minimal hyperbolic regular tiling with three heptagons at every vertex.'
    }),
    Object.freeze({
      id: 'pentagonal-vertex-square-grid-45',
      title: '{4, 5} Pentagonal-Vertex Square Grid',
      p: 4,
      q: 5,
      maxDepth: 4,
      tileCap: 260,
      palette: 'ivoryPrint',
      showDual: false,
      showCoxeter: false,
      description: 'Clean two color checkerboard of squares meeting five at every vertex.'
    }),
    Object.freeze({
      id: 'circle-limit-iv-64',
      title: '{6, 4} Circle Limit IV Motif',
      p: 6,
      q: 4,
      maxDepth: 3,
      tileCap: 240,
      palette: 'copperplate',
      showDual: false,
      showCoxeter: false,
      description: 'Hexagonal tiles meeting four at a vertex with alternating parity shading.'
    }),
    Object.freeze({
      id: 'hurwitz-triangle-37',
      title: '{3, 7} Hurwitz Triangle Tessellation',
      p: 3,
      q: 7,
      maxDepth: 4,
      tileCap: 300,
      palette: 'kleinQuartic',
      showDual: false,
      showCoxeter: true,
      description: 'Maximal symmetry (2, 3, 7) triangular lattice associated with the Klein quartic.'
    }),
    Object.freeze({
      id: 'dual-pentagonal-starburst-54',
      title: '{5, 4} Dual Pentagonal Starburst',
      p: 5,
      q: 4,
      maxDepth: 4,
      tileCap: 280,
      palette: 'bolzaBlue',
      showDual: true,
      showCoxeter: false,
      description: 'Pentagonal starburst with its dual {4, 5} geodesic web visible.'
    }),
    Object.freeze({
      id: 'octagonal-bolza-83',
      title: '{8, 3} Octagonal Bolza Surface Tiling',
      p: 8,
      q: 3,
      maxDepth: 3,
      tileCap: 240,
      palette: 'bolzaBlue',
      showDual: true,
      showCoxeter: false,
      description: 'Classic genus two fundamental octagon tiling of the hyperbolic plane.'
    })
  ]);

  function point(x, y) {
    return { x, y };
  }

  function cx(x, y) {
    return point(x, y);
  }

  function add(a, b) {
    return point(a.x + b.x, a.y + b.y);
  }

  function sub(a, b) {
    return point(a.x - b.x, a.y - b.y);
  }

  function mul(a, b) {
    return point(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
  }

  function divC(a, b) {
    const denominator = abs2(b);
    if (denominator < 1e-30) throw new Error('complex division by a near zero value');
    return point((a.x * b.x + a.y * b.y) / denominator, (a.y * b.x - a.x * b.y) / denominator);
  }

  function conj(a) {
    return point(a.x, -a.y);
  }

  function scale(a, scalar) {
    return point(a.x * scalar, a.y * scalar);
  }

  function abs2(a) {
    return a.x * a.x + a.y * a.y;
  }

  function absC(a) {
    return Math.hypot(a.x, a.y);
  }

  function expi(theta) {
    return point(Math.cos(theta), Math.sin(theta));
  }

  function cross(a, b) {
    return a.x * b.y - a.y * b.x;
  }

  function dot(a, b) {
    return a.x * b.x + a.y * b.y;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function copyPoint(z) {
    return point(z.x, z.y);
  }

  function isFinitePoint(z) {
    return z && Number.isFinite(z.x) && Number.isFinite(z.y);
  }

  function assertPoint(z, name) {
    if (!isFinitePoint(z)) throw new Error(`${name} must be a finite point with x and y`);
  }

  function assertInsideDisk(z, name) {
    assertPoint(z, name);
    if (abs2(z) >= 1) {
      throw new Error(`${name} must lie strictly inside the Poincare unit disk`);
    }
  }

  function normalizeInteger(value, name, min, max) {
    const number = Number(value);
    if (!Number.isInteger(number)) throw new Error(`${name} must be an integer`);
    if (number < min || number > max) throw new Error(`${name} must be between ${min} and ${max}`);
    return number;
  }

  function classifySchlafli(pInput, qInput) {
    const p = Number(pInput);
    const q = Number(qInput);
    if (!Number.isInteger(p) || !Number.isInteger(q)) {
      return {
        valid: false,
        classification: 'nonintegral',
        p,
        q,
        product: NaN,
        message: 'p and q must both be integers'
      };
    }
    if (p < 3 || q < 3) {
      return {
        valid: false,
        classification: 'invalid-small-polygon',
        p,
        q,
        product: NaN,
        message: 'p and q must both be at least 3'
      };
    }
    const product = (p - 2) * (q - 2);
    let classification = 'hyperbolic';
    let valid = true;
    let message = 'strict hyperbolic tessellation';
    if (product === 4) {
      classification = 'euclidean';
      valid = false;
      message = 'Euclidean boundary case: angles tile flat Euclidean space';
    } else if (product < 4) {
      classification = 'spherical';
      valid = false;
      message = 'spherical positive curvature case: not a hyperbolic tessellation';
    }
    return { valid, classification, p, q, product, message };
  }

  function validateSchlafli(p, q) {
    const diagnostic = classifySchlafli(p, q);
    if (!diagnostic.valid) {
      const error = new Error(`Schlafli symbol {${p}, ${q}} rejected as ${diagnostic.classification}: ${diagnostic.message}; strict hyperbolic requires (p - 2)(q - 2) > 4`);
      error.diagnostic = diagnostic;
      throw error;
    }
    return diagnostic;
  }

  function acosh(value) {
    return Math.log(value + Math.sqrt(Math.max(0, value * value - 1)));
  }

  function asinh(value) {
    return Math.log(value + Math.sqrt(value * value + 1));
  }

  function fundamentalGeometry(pInput, qInput) {
    validateSchlafli(pInput, qInput);
    const p = Number(pInput);
    const q = Number(qInput);
    const angleCenter = Math.PI / p;
    const angleVertex = Math.PI / q;
    const coshCircumradius = (Math.cos(angleCenter) * Math.cos(angleVertex)) / (Math.sin(angleCenter) * Math.sin(angleVertex));
    const hyperbolicCircumradius = acosh(coshCircumradius);
    const radiusFromFormula = Math.sqrt(Math.cos(angleCenter + angleVertex) / Math.cos(angleCenter - angleVertex));
    const radiusFromDistance = Math.tanh(hyperbolicCircumradius / 2);
    const euclideanCircumradius = radiusFromFormula;
    const interiorAngle = TAU / q;
    const angleSum = p * interiorAngle;
    const euclideanAngleSum = (p - 2) * Math.PI;
    const area = euclideanAngleSum - angleSum;
    const sideLength = 2 * asinh(Math.sinh(hyperbolicCircumradius) * Math.sin(Math.PI / p));
    return {
      p,
      q,
      schlafli: `{${p}, ${q}}`,
      interiorAngle,
      angleSum,
      euclideanAngleSum,
      gaussBonnetArea: area,
      area,
      curvature: -1,
      coshCircumradius,
      hyperbolicCircumradius,
      euclideanCircumradius,
      radiusFromDistance,
      radiusFormulaResidual: Math.abs(radiusFromFormula - radiusFromDistance),
      hyperbolicSideLength: sideLength,
      angularDefectPerVertex: ((p - 2) * Math.PI) / p - interiorAngle
    };
  }

  function centralVertices(geometry, rotation) {
    const vertices = [];
    const offset = Number.isFinite(rotation) ? rotation : 0;
    for (let k = 0; k < geometry.p; k += 1) {
      vertices.push(scale(expi(offset + (TAU * k) / geometry.p), geometry.euclideanCircumradius));
    }
    return vertices;
  }

  function hyperbolicDistance(z1, z2) {
    assertInsideDisk(z1, 'first hyperbolic point');
    assertInsideDisk(z2, 'second hyperbolic point');
    const numerator = sub(z1, z2);
    const denominator = sub(point(1, 0), mul(conj(z1), z2));
    const ratio = absC(numerator) / Math.max(absC(denominator), 1e-300);
    const clamped = Math.min(ratio, 1 - 4 * Number.EPSILON);
    return 2 * Math.atanh(clamped);
  }

  function hyperbolicPolar(z) {
    assertInsideDisk(z, 'hyperbolic polar point');
    const radius = absC(z);
    return {
      rho: 2 * Math.atanh(radius),
      theta: Math.atan2(z.y, z.x),
      euclideanRadius: radius
    };
  }

  function solveGeodesic(z1, z2) {
    assertInsideDisk(z1, 'first geodesic endpoint');
    assertInsideDisk(z2, 'second geodesic endpoint');
    const separation = absC(sub(z1, z2));
    if (separation < 1e-13) throw new Error('a geodesic needs two distinct endpoints');
    const determinant = cross(z1, z2);
    const scaleTolerance = 1e-13 * Math.max(absC(z1) * absC(z2), 1e-15);
    if (Math.abs(determinant) <= scaleTolerance) {
      let angle;
      if (absC(z1) >= absC(z2) && absC(z1) > 1e-14) {
        angle = Math.atan2(z1.y, z1.x);
      } else {
        angle = Math.atan2(z2.y, z2.x);
      }
      return {
        type: 'diameter',
        angle,
        start: copyPoint(z1),
        end: copyPoint(z2),
        orthogonalityError: 0
      };
    }

    const d1 = (abs2(z1) + 1) / 2;
    const d2 = (abs2(z2) + 1) / 2;
    const linearDeterminant = z1.x * z2.y - z2.x * z1.y;
    const centerX = (d1 * z2.y - d2 * z1.y) / linearDeterminant;
    const centerY = (z1.x * d2 - z2.x * d1) / linearDeterminant;
    const center = point(centerX, centerY);
    const radius = absC(sub(z1, center));
    const residual1 = 2 * dot(z1, center) - abs2(z1) - 1;
    const residual2 = 2 * dot(z2, center) - abs2(z2) - 1;
    const orthogonalityError = Math.abs(residual1) >= Math.abs(residual2) ? residual1 : residual2;
    return {
      type: 'circle',
      center,
      radius,
      start: copyPoint(z1),
      end: copyPoint(z2),
      orthogonalityError
    };
  }

  function reflectAcrossGeodesic(z, geodesic) {
    assertInsideDisk(z, 'reflection input');
    if (!geodesic || (geodesic.type !== 'circle' && geodesic.type !== 'diameter')) {
      throw new Error('reflectAcrossGeodesic needs a solved circle or diameter geodesic');
    }
    if (geodesic.type === 'diameter') {
      return mul(expi(2 * geodesic.angle), conj(z));
    }
    const offset = sub(z, geodesic.center);
    const denominator = abs2(offset);
    if (denominator < 1e-30) throw new Error('cannot invert the geodesic circle center');
    return add(geodesic.center, scale(offset, (geodesic.radius * geodesic.radius) / denominator));
  }

  function mobiusTransform(z, a, theta) {
    assertInsideDisk(z, 'Mobius input point');
    assertInsideDisk(a, 'Mobius translation parameter');
    const angle = Number.isFinite(theta) ? theta : 0;
    const numerator = add(z, a);
    const denominator = add(point(1, 0), mul(conj(a), z));
    return mul(expi(angle), divC(numerator, denominator));
  }

  function inverseMobiusTransform(w, a, theta) {
    assertInsideDisk(w, 'inverse Mobius input point');
    assertInsideDisk(a, 'Mobius translation parameter');
    const angle = Number.isFinite(theta) ? theta : 0;
    const unrotated = mul(expi(-angle), w);
    const numerator = sub(unrotated, a);
    const denominator = sub(point(1, 0), mul(conj(a), unrotated));
    return divC(numerator, denominator);
  }

  function composeTranslationParameters(a, b) {
    assertInsideDisk(a, 'first translation parameter');
    assertInsideDisk(b, 'second translation parameter');
    return divC(add(a, b), add(point(1, 0), mul(b, conj(a))));
  }

  function mobiusMatrixNormalized(a, theta) {
    assertInsideDisk(a, 'Mobius matrix parameter');
    const angle = Number.isFinite(theta) ? theta : 0;
    const phase = expi(angle / 2);
    return {
      alpha: phase,
      beta: mul(phase, a),
      theta: angle,
      a: copyPoint(a)
    };
  }

  function hyperbolicMidpoint(z1, z2) {
    assertInsideDisk(z1, 'first midpoint endpoint');
    assertInsideDisk(z2, 'second midpoint endpoint');
    if (absC(sub(z1, z2)) < 1e-15) return copyPoint(z1);
    const translated = divC(sub(z2, z1), sub(point(1, 0), mul(conj(z1), z2)));
    const translatedRadius = absC(translated);
    if (translatedRadius < 1e-15) return copyPoint(z1);
    const fullDistance = 2 * Math.atanh(Math.min(translatedRadius, 1 - 4 * Number.EPSILON));
    const halfEuclideanRadius = Math.tanh(fullDistance / 4);
    const halfwayTranslated = scale(translated, halfEuclideanRadius / translatedRadius);
    return divC(add(halfwayTranslated, z1), add(point(1, 0), mul(conj(z1), halfwayTranslated)));
  }

  function normalizeAnglePositive(angle) {
    let value = angle % TAU;
    if (value < 0) value += TAU;
    return value;
  }

  function minorArcAngles(center, start, end) {
    const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
    const endAngle = Math.atan2(end.y - center.y, end.x - center.x);
    const positiveDelta = normalizeAnglePositive(endAngle - startAngle);
    if (positiveDelta <= Math.PI) {
      return { startAngle, endAngle, delta: positiveDelta, direction: 1 };
    }
    return { startAngle, endAngle, delta: positiveDelta - TAU, direction: -1 };
  }

  function sampleGeodesic(z1, z2, stepsInput) {
    const geodesic = solveGeodesic(z1, z2);
    const steps = Math.max(2, Math.min(128, Math.round(Number(stepsInput) || 16)));
    const samples = [];
    if (geodesic.type === 'diameter') {
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        samples.push(point(z1.x + (z2.x - z1.x) * t, z1.y + (z2.y - z1.y) * t));
      }
      return samples;
    }
    const arc = minorArcAngles(geodesic.center, z1, z2);
    for (let i = 0; i <= steps; i += 1) {
      const angle = arc.startAngle + arc.delta * (i / steps);
      samples.push(point(
        geodesic.center.x + geodesic.radius * Math.cos(angle),
        geodesic.center.y + geodesic.radius * Math.sin(angle)
      ));
    }
    return samples;
  }

  function geodesicTangentAt(geodesic, at, toward) {
    let tangent;
    if (geodesic.type === 'diameter') {
      tangent = expi(geodesic.angle);
    } else {
      const radial = sub(at, geodesic.center);
      tangent = point(-radial.y, radial.x);
    }
    const chord = sub(toward, at);
    if (dot(tangent, chord) < 0) tangent = scale(tangent, -1);
    const length = Math.hypot(tangent.x, tangent.y);
    return point(tangent.x / length, tangent.y / length);
  }

  function interiorAngles(vertices) {
    const angles = [];
    const count = vertices.length;
    for (let i = 0; i < count; i += 1) {
      const previous = vertices[(i - 1 + count) % count];
      const at = vertices[i];
      const next = vertices[(i + 1) % count];
      const tangentPrevious = geodesicTangentAt(solveGeodesic(at, previous), at, previous);
      const tangentNext = geodesicTangentAt(solveGeodesic(at, next), at, next);
      const cosine = clamp(dot(tangentPrevious, tangentNext), -1, 1);
      angles.push(Math.acos(cosine));
    }
    return angles;
  }

  function shoelaceArea(points) {
    let twice = 0;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      twice += a.x * b.y - b.x * a.y;
    }
    return Math.abs(twice) / 2;
  }

  function euclideanAreaGeodesicPolygon(vertices, samplesPerEdge) {
    const samples = [];
    const steps = Math.max(4, Math.min(64, Math.round(Number(samplesPerEdge) || 16)));
    for (let i = 0; i < vertices.length; i += 1) {
      const next = vertices[(i + 1) % vertices.length];
      const edgeSamples = sampleGeodesic(vertices[i], next, steps);
      for (let j = 0; j < edgeSamples.length - 1; j += 1) samples.push(edgeSamples[j]);
    }
    return shoelaceArea(samples);
  }

  function makeEdge(vertices, index) {
    const start = vertices[index];
    const end = vertices[(index + 1) % vertices.length];
    const solved = solveGeodesic(start, end);
    solved.index = index;
    solved.midpoint = hyperbolicMidpoint(start, end);
    solved.hyperbolicLength = hyperbolicDistance(start, end);
    return solved;
  }

  function makeTile(vertices, center, depth, parity, reflectionPath, index, geometry) {
    const copiedVertices = vertices.map(copyPoint);
    const copiedCenter = copyPoint(center);
    assertInsideDisk(copiedCenter, 'tile centroid');
    const edges = [];
    const sideLengths = [];
    for (let i = 0; i < copiedVertices.length; i += 1) {
      const edge = makeEdge(copiedVertices, i);
      edges.push(edge);
      sideLengths.push(edge.hyperbolicLength);
    }
    const angles = interiorAngles(copiedVertices);
    const polar = hyperbolicPolar(copiedCenter);
    return {
      id: `tile-${index}`,
      index,
      depth,
      generation: depth,
      parity,
      chirality: parity === 0 ? 'even' : 'odd',
      reflectionCount: reflectionPath.length,
      reflectionPath: reflectionPath.slice(),
      center: copiedCenter,
      centroidHyperbolic: polar,
      vertices: copiedVertices,
      edges,
      sideLengths,
      interiorAngles: angles,
      interiorAngleMean: angles.reduce((sum, value) => sum + value, 0) / angles.length,
      interiorAngleExact: geometry.interiorAngle,
      hyperbolicArea: geometry.gaussBonnetArea,
      euclideanArea: euclideanAreaGeodesicPolygon(copiedVertices, 16),
      maxVertexRadius: Math.max(...copiedVertices.map(absC))
    };
  }

  function centerMatches(a, b, tolerance) {
    return hyperbolicDistance(a, b) <= tolerance;
  }

  function buildDualEdges(tiles, p) {
    const dualEdges = [];
    const seenPairs = new Set();
    let sequence = 0;
    for (const tile of tiles) {
      for (let edgeIndex = 0; edgeIndex < p; edgeIndex += 1) {
        const reflectedCenter = reflectAcrossGeodesic(tile.center, tile.edges[edgeIndex]);
        let neighbor = null;
        for (const candidate of tiles) {
          if (candidate.index === tile.index) continue;
          if (centerMatches(reflectedCenter, candidate.center, CENTER_MERGE_TOLERANCE * 40)) {
            neighbor = candidate;
            break;
          }
        }
        if (!neighbor) continue;
        const low = Math.min(tile.index, neighbor.index);
        const high = Math.max(tile.index, neighbor.index);
        const pairKey = `${low}:${high}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const geodesic = solveGeodesic(tile.center, neighbor.center);
        dualEdges.push({
          id: `dual-${sequence}`,
          index: sequence,
          tileIds: [tile.id, neighbor.id],
          tileIndices: [tile.index, neighbor.index],
          sharedEdge: {
            tileId: tile.id,
            edgeIndex,
            start: copyPoint(tile.edges[edgeIndex].start),
            end: copyPoint(tile.edges[edgeIndex].end)
          },
          start: copyPoint(tile.center),
          end: copyPoint(neighbor.center),
          geodesic,
          hyperbolicLength: hyperbolicDistance(tile.center, neighbor.center)
        });
        sequence += 1;
      }
    }
    return dualEdges;
  }

  function buildCoxeterTriangles(tile) {
    const triangles = [];
    for (let edgeIndex = 0; edgeIndex < tile.vertices.length; edgeIndex += 1) {
      const start = tile.vertices[edgeIndex];
      const end = tile.vertices[(edgeIndex + 1) % tile.vertices.length];
      const midpoint = tile.edges[edgeIndex].midpoint;
      const pair = [
        { role: 'center-vertex-midpoint', vertex: start, orientation: 'retrograde' },
        { role: 'center-midpoint-vertex', vertex: end, orientation: 'direct' }
      ];
      for (const part of pair) {
        triangles.push({
          id: `${tile.id}-coxeter-${triangles.length}`,
          tileId: tile.id,
          tileIndex: tile.index,
          edgeIndex,
          role: part.role,
          orientation: part.orientation,
          parity: tile.parity,
          vertices: [copyPoint(tile.center), copyPoint(part.vertex), copyPoint(midpoint)],
          center: copyPoint(tile.center),
          vertex: copyPoint(part.vertex),
          edgeMidpoint: copyPoint(midpoint),
          angles: {
            center: Math.PI / tile.vertices.length,
            vertex: tile.interiorAngleExact / 2,
            edgeMidpoint: Math.PI / 2
          }
        });
      }
    }
    return triangles;
  }

  function summarizeRings(tiles, maxDepth, truncated) {
    const rings = [];
    const maxObservedDepth = tiles.reduce((max, tile) => Math.max(max, tile.depth), 0);
    const centralArea = tiles.length ? tiles[0].euclideanArea : 0;
    for (let depth = 0; depth <= Math.max(maxDepth, maxObservedDepth); depth += 1) {
      const ringTiles = tiles.filter((tile) => tile.depth === depth);
      if (!ringTiles.length && depth > maxObservedDepth) continue;
      const count = ringTiles.length;
      const meanEuclideanArea = count ? ringTiles.reduce((sum, tile) => sum + tile.euclideanArea, 0) / count : 0;
      const meanCenterRho = count ? ringTiles.reduce((sum, tile) => sum + tile.centroidHyperbolic.rho, 0) / count : 0;
      const maxVertexRadius = count ? Math.max(...ringTiles.map((tile) => tile.maxVertexRadius)) : 0;
      rings.push({
        depth,
        generation: depth,
        count,
        cumulativeCount: tiles.filter((tile) => tile.depth <= depth).length,
        meanEuclideanArea,
        normalizedEuclideanArea: centralArea ? meanEuclideanArea / centralArea : 0,
        hyperbolicAreaPerTile: tiles.length ? tiles[0].hyperbolicArea : 0,
        meanCenterRho,
        maxVertexRadius,
        boundaryGap: 1 - maxVertexRadius,
        truncated: truncated && depth >= maxObservedDepth
      });
    }
    for (let i = 0; i < rings.length; i += 1) {
      rings[i].growthRatio = i > 0 && rings[i - 1].count ? rings[i].count / rings[i - 1].count : rings[i].count;
    }
    return rings;
  }

  function normalizePaletteName(value) {
    if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(PALETTES, value)) return value;
    return 'escherInk';
  }

  function normalizeConfig(input) {
    const source = input && typeof input === 'object' ? input : {};
    const p = normalizeInteger(source.p === undefined ? 7 : source.p, 'p', 3, 24);
    const q = normalizeInteger(source.q === undefined ? 3 : source.q, 'q', 3, 24);
    validateSchlafli(p, q);
    const maxDepth = normalizeInteger(source.maxDepth === undefined ? 3 : source.maxDepth, 'maxDepth', 0, MAX_DEPTH);
    const tileCap = normalizeInteger(source.tileCap === undefined ? 220 : source.tileCap, 'tileCap', 1, MAX_TILE_CAP);
    const widthMm = Number(source.widthMm === undefined ? 210 : source.widthMm);
    if (!Number.isFinite(widthMm) || widthMm < 40 || widthMm > 1000) throw new Error('widthMm must be a finite width between 40 and 1000 mm');
    const marginMm = Number(source.marginMm === undefined ? 8 : source.marginMm);
    if (!Number.isFinite(marginMm) || marginMm < 0 || marginMm > widthMm / 4) throw new Error('marginMm must be finite and less than one quarter of widthMm');
    const rotation = Number(source.rotation === undefined ? 0 : source.rotation);
    if (!Number.isFinite(rotation)) throw new Error('rotation must be finite');
    const colorMode = ['parity', 'depth', 'monochrome'].includes(source.colorMode) ? source.colorMode : 'parity';
    return {
      p,
      q,
      maxDepth,
      tileCap,
      palette: normalizePaletteName(source.palette),
      colorMode,
      showDual: Boolean(source.showDual),
      showCoxeter: Boolean(source.showCoxeter),
      widthMm,
      marginMm,
      rotation
    };
  }

  function generateTessellation(configInput) {
    const config = normalizeConfig(configInput);
    const geometry = fundamentalGeometry(config.p, config.q);
    const central = centralVertices(geometry, config.rotation);
    const tiles = [makeTile(central, point(0, 0), 0, 0, [], 0, geometry)];
    const centers = [copyPoint(tiles[0].center)];
    const queue = [0];
    let queueHead = 0;
    let duplicateCentersRejected = 0;
    let reflectionAttempts = 0;
    let truncated = false;

    while (queueHead < queue.length) {
      const tileIndex = queue[queueHead];
      queueHead += 1;
      const tile = tiles[tileIndex];
      if (tile.depth >= config.maxDepth) continue;
      for (let edgeIndex = 0; edgeIndex < config.p; edgeIndex += 1) {
        reflectionAttempts += 1;
        const geodesic = tile.edges[edgeIndex];
        const reflectedVertices = tile.vertices.map((vertex) => reflectAcrossGeodesic(vertex, geodesic));
        const reflectedCenter = reflectAcrossGeodesic(tile.center, geodesic);
        let duplicate = false;
        for (const center of centers) {
          if (centerMatches(reflectedCenter, center, CENTER_MERGE_TOLERANCE)) {
            duplicate = true;
            break;
          }
        }
        if (duplicate) {
          duplicateCentersRejected += 1;
          continue;
        }
        if (tiles.length >= config.tileCap) {
          truncated = true;
          continue;
        }
        const nextIndex = tiles.length;
        const nextPath = tile.reflectionPath.concat(edgeIndex);
        const nextTile = makeTile(
          reflectedVertices,
          reflectedCenter,
          tile.depth + 1,
          (tile.parity + 1) % 2,
          nextPath,
          nextIndex,
          geometry
        );
        tiles.push(nextTile);
        centers.push(copyPoint(reflectedCenter));
        queue.push(nextIndex);
      }
    }
    if (tiles.length >= config.tileCap) truncated = truncated || queue.some((index) => tiles[index].depth < config.maxDepth);

    const dualEdges = buildDualEdges(tiles, config.p);
    const coxeterTriangles = [];
    if (config.showCoxeter) {
      for (const tile of tiles) coxeterTriangles.push(...buildCoxeterTriangles(tile));
    }
    const ringStats = summarizeRings(tiles, config.maxDepth, truncated);
    const totalInteriorAngle = geometry.angleSum;
    const telemetry = {
      tileCount: tiles.length,
      truncated,
      reflectionAttempts,
      duplicateCentersRejected,
      ringStats,
      exponentialGrowthRatioMax: Math.max(...ringStats.map((ring) => ring.growthRatio || 0)),
      centralEuclideanArea: tiles[0].euclideanArea,
      boundaryMinimumGap: Math.min(...ringStats.map((ring) => ring.boundaryGap)),
      gaussBonnet: {
        curvature: geometry.curvature,
        interiorAngleSum: totalInteriorAngle,
        flatPolygonAngleSum: geometry.euclideanAngleSum,
        defect: geometry.gaussBonnetArea,
        area: geometry.gaussBonnetArea,
        identity: 'area = (p - 2)pi - 2pi p / q for curvature -1'
      }
    };

    return {
      schema: SCHEMA,
      version: VERSION,
      kind: 'tessellation',
      config,
      geometry,
      tiles,
      dualEdges,
      coxeterTriangles,
      ringStats,
      telemetry
    };
  }

  function generateWorkspace(configInput) {
    const tessellation = generateTessellation(configInput);
    tessellation.kind = 'workspace';
    return tessellation;
  }

  function getPreset(id) {
    const preset = PRESETS.find((candidate) => candidate.id === id);
    if (!preset) throw new Error(`unknown preset id: ${id}`);
    return preset;
  }

  function canonicalize(value) {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === 'object') {
      const result = {};
      for (const key of Object.keys(value).sort()) {
        if (value[key] !== undefined) result[key] = canonicalize(value[key]);
      }
      return result;
    }
    return value;
  }

  function serializeWorkspace(workspace) {
    return `${JSON.stringify(canonicalize(workspace), null, 2)}\n`;
  }

  function parseWorkspace(input) {
    let value = input;
    if (typeof input === 'string') {
      try {
        value = JSON.parse(input);
      } catch (error) {
        throw new Error(`workspace JSON is not parseable: ${error.message}`);
      }
    }
    if (!value || typeof value !== 'object') throw new Error('workspace must be an object or JSON object string');
    if (value.schema !== SCHEMA) throw new Error(`workspace schema must be ${SCHEMA}`);
    if (value.version !== VERSION) throw new Error(`workspace version must be ${VERSION}`);
    if (!Array.isArray(value.tiles) || !value.tiles.length) throw new Error('workspace must contain at least one tile');
    if (!Array.isArray(value.ringStats)) throw new Error('workspace must contain ringStats');
    if (!value.geometry || !value.config) throw new Error('workspace must contain geometry and config');
    normalizeConfig(value.config);
    return canonicalize(value);
  }

  function formatNumber(value, digitsInput) {
    const digits = digitsInput === undefined ? 8 : digitsInput;
    if (!Number.isFinite(value)) throw new Error('cannot format a non-finite number');
    let text = value.toFixed(digits);
    if (text.includes('.')) {
      text = text.replace(/0+$/u, '').replace(/\.$/u, '');
    }
    return text === '-0' ? '0' : text;
  }

  function escapeXml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function csvEscape(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/u.test(text)) text = `'${text}`;
    if (/[",\r\n]/u.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function csvRow(values) {
    return values.map(csvEscape).join(',');
  }

  function svgPoint(z) {
    return point(z.x, -z.y);
  }

  function svgCoordinates(z) {
    const transformed = svgPoint(z);
    return `${formatNumber(transformed.x, 8)} ${formatNumber(transformed.y, 8)}`;
  }

  function svgArcFlags(geodesic) {
    if (geodesic.type !== 'circle') return null;
    const start = svgPoint(geodesic.start);
    const end = svgPoint(geodesic.end);
    const center = svgPoint(geodesic.center);
    const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
    const endAngle = Math.atan2(end.y - center.y, end.x - center.x);
    const positiveDelta = normalizeAnglePositive(endAngle - startAngle);
    if (positiveDelta <= Math.PI) return { largeArc: 0, sweep: 1 };
    return { largeArc: 0, sweep: 0 };
  }

  function svgSegmentCommand(geodesic) {
    const end = svgCoordinates(geodesic.end);
    if (geodesic.type === 'diameter') return `L${end}`;
    const flags = svgArcFlags(geodesic);
    const radius = formatNumber(geodesic.radius, 8);
    return `A${radius} ${radius} 0 ${flags.largeArc} ${flags.sweep} ${end}`;
  }

  function svgTilePath(tile) {
    const first = svgCoordinates(tile.vertices[0]);
    const pieces = [`M${first}`];
    for (const edge of tile.edges) pieces.push(svgSegmentCommand(edge));
    pieces.push('Z');
    return pieces.join(' ');
  }

  function svgOpenGeodesicPath(start, end) {
    const geodesic = solveGeodesic(start, end);
    return `M${svgCoordinates(start)} ${svgSegmentCommand(geodesic)}`;
  }

  function tileFill(tile, palette, colorMode) {
    if (colorMode === 'monochrome') return tile.parity === 0 ? palette.disk : palette.evenFill;
    if (colorMode === 'depth') return palette.depth[tile.depth % palette.depth.length];
    return tile.parity === 0 ? palette.evenFill : palette.oddFill;
  }

  function exportSVG(workspaceInput) {
    const workspace = parseWorkspace(workspaceInput);
    const config = normalizeConfig(workspace.config);
    const palette = PALETTES[config.palette];
    const widthMm = config.widthMm;
    const widthPx = (widthMm / 25.4) * 96;
    const marginUnits = Math.max(0.012, config.marginMm / widthMm);
    const min = -1 - marginUnits;
    const size = 2 + marginUnits * 2;
    const lines = [];
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    lines.push(`<svg xmlns="${SVG_XMLNS_ENTITY}" version="1.1" width="${formatNumber(widthMm, 3)}mm" height="${formatNumber(widthMm, 3)}mm" viewBox="${formatNumber(min, 8)} ${formatNumber(min, 8)} ${formatNumber(size, 8)} ${formatNumber(size, 8)}" data-width-px="${formatNumber(widthPx, 3)}" data-height-px="${formatNumber(widthPx, 3)}" data-schema="${SCHEMA}">`);
    lines.push(`<title>HyperbolicPoincare ${escapeXml(workspace.geometry.schlafli)} tessellation</title>`);
    lines.push(`<desc>Offline exact Poincare disk vector export with ${workspace.tiles.length} tiles, Gauss-Bonnet area ${formatNumber(workspace.geometry.gaussBonnetArea, 10)} per tile.</desc>`);
    lines.push('<defs>');
    lines.push('<clipPath id="poincare-unit-clip"><circle cx="0" cy="0" r="1"/></clipPath>');
    lines.push('</defs>');
    lines.push(`<rect id="page-background" x="${formatNumber(min, 8)}" y="${formatNumber(min, 8)}" width="${formatNumber(size, 8)}" height="${formatNumber(size, 8)}" fill="${palette.background}"/>`);
    lines.push(`<circle id="poincare-disk-paper" cx="0" cy="0" r="1" fill="${palette.disk}"/>`);
    lines.push('<g id="tessellation-layers" clip-path="url(#poincare-unit-clip)">');
    for (const parity of [0, 1]) {
      const parityName = parity === 0 ? 'even' : 'odd';
      lines.push(`<g id="parity-${parityName}" data-parity="${parity}" stroke-linejoin="round">`);
      for (const tile of workspace.tiles.filter((candidate) => candidate.parity === parity)) {
        const fill = tileFill(tile, palette, config.colorMode);
        const stroke = parity === 0 ? palette.evenStroke : palette.oddStroke;
        lines.push(`<path id="svg-${tile.id}" data-depth="${tile.depth}" data-parity="${tile.parity}" data-hyperbolic-area="${formatNumber(tile.hyperbolicArea, 10)}" d="${svgTilePath(tile)}" fill="${fill}" fill-opacity="0.9" stroke="${stroke}" stroke-width="0.0045"/>`);
      }
      lines.push('</g>');
    }
    if (config.showCoxeter && workspace.coxeterTriangles.length) {
      lines.push(`<g id="coxeter-triangle-subdivision" fill="none" stroke="${palette.coxeter}" stroke-width="0.0018" stroke-opacity="0.58">`);
      for (const triangle of workspace.coxeterTriangles) {
        lines.push(`<path id="svg-${triangle.id}" data-tile="${triangle.tileId}" d="${svgOpenGeodesicPath(triangle.center, triangle.vertex)} ${svgSegmentCommand(solveGeodesic(triangle.vertex, triangle.edgeMidpoint))} ${svgSegmentCommand(solveGeodesic(triangle.edgeMidpoint, triangle.center))}"/>`);
      }
      lines.push('</g>');
    }
    if (config.showDual && workspace.dualEdges.length) {
      lines.push(`<g id="dual-${config.q}-${config.p}-geodesic-web" fill="none" stroke="${palette.dual}" stroke-width="0.003" stroke-opacity="0.78">`);
      for (const edge of workspace.dualEdges) {
        lines.push(`<path id="svg-${edge.id}" data-tiles="${edge.tileIds.join(' ')}" d="${svgOpenGeodesicPath(edge.start, edge.end)}"/>`);
      }
      lines.push('</g>');
    }
    lines.push('</g>');
    lines.push(`<circle id="poincare-boundary" cx="0" cy="0" r="1" fill="none" stroke="${palette.boundary}" stroke-width="0.006"/>`);
    lines.push(`<metadata>p ${config.p}, q ${config.q}, tiles ${workspace.tiles.length}, side ${formatNumber(workspace.geometry.hyperbolicSideLength, 10)}, area ${formatNumber(workspace.geometry.gaussBonnetArea, 10)}, width ${formatNumber(widthMm, 3)} mm, pixels ${formatNumber(widthPx, 3)}.</metadata>`);
    lines.push('</svg>');
    return `${lines.join('\n')}\n`;
  }

  function exportCSV(workspaceInput) {
    const workspace = parseWorkspace(workspaceInput);
    const rows = [];
    rows.push(csvRow(['section', 'key', 'value', 'units', 'detail']));
    rows.push(csvRow(['summary', 'schema', workspace.schema, '', 'deterministic workspace']));
    rows.push(csvRow(['summary', 'schlafli', workspace.geometry.schlafli, '', `p ${workspace.config.p}, q ${workspace.config.q}`]));
    rows.push(csvRow(['summary', 'tile_count', workspace.tiles.length, 'tiles', workspace.telemetry.truncated ? 'truncated at cap' : 'complete through configured depth']));
    rows.push(csvRow(['summary', 'hyperbolic_area_per_tile', formatNumber(workspace.geometry.gaussBonnetArea, 12), 'hyperbolic square units', 'Gauss-Bonnet exact area']));
    rows.push(csvRow(['summary', 'hyperbolic_side_length', formatNumber(workspace.geometry.hyperbolicSideLength, 12), 'hyperbolic units', 'regular tile side']));
    rows.push(csvRow(['summary', 'euclidean_circumradius', formatNumber(workspace.geometry.euclideanCircumradius, 12), 'unit disk radii', 'Poincare Euclidean radius']));
    rows.push(csvRow(['summary', 'hyperbolic_circumradius', formatNumber(workspace.geometry.hyperbolicCircumradius, 12), 'hyperbolic units', 'center to vertex']));
    rows.push(csvRow(['ring', 'depth', 'new_tiles', 'cumulative', 'mean_euclidean_area', 'normalized_area', 'growth_ratio', 'boundary_gap']));
    for (const ring of workspace.ringStats) {
      rows.push(csvRow([
        'ring',
        ring.depth,
        ring.count,
        ring.cumulativeCount,
        formatNumber(ring.meanEuclideanArea, 10),
        formatNumber(ring.normalizedEuclideanArea, 10),
        formatNumber(ring.growthRatio, 10),
        formatNumber(ring.boundaryGap, 10)
      ]));
    }
    rows.push(csvRow(['tile', 'id', 'depth', 'parity', 'center_x', 'center_y', 'rho', 'theta', 'hyperbolic_area', 'euclidean_area', 'max_vertex_radius']));
    for (const tile of workspace.tiles) {
      rows.push(csvRow([
        'tile',
        tile.id,
        tile.depth,
        tile.parity,
        formatNumber(tile.center.x, 10),
        formatNumber(tile.center.y, 10),
        formatNumber(tile.centroidHyperbolic.rho, 10),
        formatNumber(tile.centroidHyperbolic.theta, 10),
        formatNumber(tile.hyperbolicArea, 10),
        formatNumber(tile.euclideanArea, 10),
        formatNumber(tile.maxVertexRadius, 10)
      ]));
    }
    rows.push(csvRow(['vertex', 'tile_id', 'vertex_index', 'x', 'y', 'edge_type', 'edge_radius', 'edge_length']));
    for (const tile of workspace.tiles) {
      for (let i = 0; i < tile.vertices.length; i += 1) {
        const edge = tile.edges[i];
        rows.push(csvRow([
          'vertex',
          tile.id,
          i,
          formatNumber(tile.vertices[i].x, 10),
          formatNumber(tile.vertices[i].y, 10),
          edge.type,
          edge.type === 'circle' ? formatNumber(edge.radius, 10) : 'diameter',
          formatNumber(edge.hyperbolicLength, 10)
        ]));
      }
    }
    rows.push(csvRow(['dual', 'id', 'first_tile', 'second_tile', 'length']));
    for (const edge of workspace.dualEdges) {
      rows.push(csvRow(['dual', edge.id, edge.tileIds[0], edge.tileIds[1], formatNumber(edge.hyperbolicLength, 10)]));
    }
    return `${rows.join('\n')}\n`;
  }

  function exportMarkdown(workspaceInput) {
    const workspace = parseWorkspace(workspaceInput);
    const geometry = workspace.geometry;
    const config = normalizeConfig(workspace.config);
    const lines = [];
    lines.push('# HyperbolicPoincare geometry and print brief');
    lines.push('');
    lines.push(`- Schlafli symbol: ${geometry.schlafli}`);
    lines.push(`- Curated tile count: ${workspace.tiles.length}`);
    lines.push(`- Maximum reflection generation: ${config.maxDepth}`);
    lines.push(`- Tile cap: ${config.tileCap}`);
    lines.push(`- Interior angle at every vertex: ${formatNumber(geometry.interiorAngle, 12)} radians`);
    lines.push(`- Angle sum per tile: ${formatNumber(geometry.angleSum, 12)} radians`);
    lines.push(`- Flat polygon comparison sum: ${formatNumber(geometry.euclideanAngleSum, 12)} radians`);
    lines.push(`- Exact Gauss-Bonnet hyperbolic area: ${formatNumber(geometry.gaussBonnetArea, 12)}`);
    lines.push(`- Exact hyperbolic side length: ${formatNumber(geometry.hyperbolicSideLength, 12)}`);
    lines.push(`- Poincare Euclidean circumradius: ${formatNumber(geometry.euclideanCircumradius, 12)}`);
    lines.push(`- Hyperbolic circumradius: ${formatNumber(geometry.hyperbolicCircumradius, 12)}`);
    lines.push('');
    lines.push('## Exact formulas');
    lines.push('');
    lines.push('The central polygon uses cosh(d) = cot(pi / p) cot(pi / q). Its Euclidean radius in the unit disk is sqrt(cos(pi / p + pi / q) / cos(pi / p - pi / q)). Every geodesic edge is either a diameter or a circle orthogonal to the boundary, so its center and radius satisfy |c|^2 - R^2 = 1.');
    lines.push('');
    lines.push('## Growth telemetry');
    lines.push('');
    lines.push('| Ring | New tiles | Cumulative tiles | Mean Euclidean area | Normalized area | Boundary gap |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const ring of workspace.ringStats) {
      lines.push(`| ${ring.depth} | ${ring.count} | ${ring.cumulativeCount} | ${formatNumber(ring.meanEuclideanArea, 8)} | ${formatNumber(ring.normalizedEuclideanArea, 8)} | ${formatNumber(ring.boundaryGap, 8)} |`);
    }
    lines.push('');
    lines.push('## Print setup');
    lines.push('');
    lines.push(`- Vector plate size: ${formatNumber(config.widthMm, 2)} mm square`);
    lines.push(`- Suggested margin: ${formatNumber(config.marginMm, 2)} mm`);
    lines.push('- SVG uses elliptical arc commands for geodesic sides and clips every layer to the unit circle.');
    lines.push('- Parity layers are separated so even and odd tiles can be cut, scored, or printed independently.');
    if (config.showDual) lines.push(`- The dual {${config.q}, ${config.p}} geodesic web is included as a separate SVG layer.`);
    if (config.showCoxeter) lines.push('- Coxeter triangle subdivision is included as a separate SVG layer.');
    lines.push('');
    lines.push('HyperbolicPoincare is offline first. This brief and every measured value were generated locally.');
    return `${lines.join('\n')}\n`;
  }

  return Object.freeze({
    TAU,
    SCHEMA,
    VERSION,
    WORKSPACE_SCHEMA: SCHEMA,
    WORKSPACE_VERSION: VERSION,
    CENTER_MERGE_TOLERANCE,
    MAX_TILE_CAP,
    MAX_DEPTH,
    PALETTES,
    PRESETS,
    point,
    cx,
    add,
    sub,
    mul,
    divC,
    conj,
    scale,
    abs2,
    absC,
    expi,
    cross,
    dot,
    classifySchlafli,
    validateSchlafli,
    fundamentalGeometry,
    centralVertices,
    hyperbolicDistance,
    hyperbolicPolar,
    solveGeodesic,
    reflectAcrossGeodesic,
    mobiusTransform,
    inverseMobiusTransform,
    composeTranslationParameters,
    mobiusMatrixNormalized,
    hyperbolicMidpoint,
    sampleGeodesic,
    geodesicTangentAt,
    interiorAngles,
    euclideanAreaGeodesicPolygon,
    buildCoxeterTriangles,
    normalizeConfig,
    generateTessellation,
    generateWorkspace,
    createWorkspace: generateWorkspace,
    getPreset,
    serializeWorkspace,
    parseWorkspace,
    exportSVG,
    exportCSV,
    exportMarkdown,
    csvEscape,
    formatNumber,
    escapeXml
  });
});
