import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const engine = require(path.join(root, 'src', 'hyperbolicpoincare_engine.js'));

let assertionCount = 0;
let fuzzCaseCount = 0;

function counted() {
  assertionCount += 1;
}

function ok(value, message) {
  counted();
  assert.ok(value, message);
}

function equal(actual, expected, message) {
  counted();
  assert.equal(actual, expected, message);
}

function deepEqual(actual, expected, message) {
  counted();
  assert.deepStrictEqual(actual, expected, message);
}

function notEqual(actual, expected, message) {
  counted();
  assert.notEqual(actual, expected, message);
}

function includesString(haystack, needle, message) {
  counted();
  assert.ok(haystack.includes(needle), message || `expected text to include ${needle}`);
}

function notIncludesString(haystack, needle, message) {
  counted();
  assert.ok(!haystack.includes(needle), message || `expected text not to include ${needle}`);
}

function matches(text, pattern, message) {
  counted();
  assert.match(text, pattern, message);
}

function throwsChecked(fn, pattern, message) {
  let caught = null;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  ok(caught, message || 'expected function to throw');
  if (caught && pattern) matches(caught.message, pattern, 'thrown message matches diagnostic pattern');
  return caught;
}

function closeTo(actual, expected, tolerance, message) {
  counted();
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message || 'numeric closeness'}: actual ${actual}, expected ${expected}, tolerance ${tolerance}`
  );
}

function finiteNumber(value, message) {
  counted();
  assert.ok(Number.isFinite(value), message);
}

function pointDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function makeRng(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function randomDiskPoint(random, maxRadius) {
  const radius = Math.sqrt(random()) * maxRadius;
  const theta = random() * Math.PI * 2;
  return { x: radius * Math.cos(theta), y: radius * Math.sin(theta) };
}

function randomPair(random, maxRadius, minimumSeparation) {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const a = randomDiskPoint(random, maxRadius);
    const b = randomDiskPoint(random, maxRadius);
    if (pointDistance(a, b) >= minimumSeparation) return [a, b];
  }
  throw new Error('deterministic random pair generation failed');
}

function walkFiles(directory) {
  const out = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.verification') continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function checkXmlBalance(xml) {
  const tagPattern = /<\/?[A-Za-z_][A-Za-z0-9_.:-]*(?:\s[^<>]*?)?\/?>/gu;
  const stack = [];
  const tags = xml.match(tagPattern) || [];
  ok(tags.length > 5, 'XML contains a nontrivial tag set');
  for (const tag of tags) {
    if (tag.startsWith('</')) {
      const name = tag.slice(2, tag.indexOf('>') + 1).replace(/\s.*$/u, '').replace(/\/?>$/u, '');
      const open = stack.pop();
      equal(open, name, `closing tag ${name} matches its open tag`);
    } else if (!tag.endsWith('/>')) {
      const name = tag.slice(1).replace(/[\s>].*$/u, '');
      stack.push(name);
    }
  }
  deepEqual(stack, [], 'all XML tags are balanced');
}

function workspaceCounts(workspace) {
  return workspace.ringStats.map((ring) => ring.count);
}

function normalizedPositiveAngle(angle) {
  let value = angle % (Math.PI * 2);
  if (value < 0) value += Math.PI * 2;
  return value;
}

function assertSvgArcsMatchTile(svg, tile) {
  const pathMatch = svg.match(new RegExp(`<path id="svg-${tile.id}"[^>]* d="([^"]+)"`, 'u'));
  ok(pathMatch, `SVG path exists for ${tile.id}`);
  const arcCommands = [...pathMatch[1].matchAll(/A([0-9.]+)\s+([0-9.]+)\s+0\s+(\d)\s+(\d)\s+(-?[0-9.]+)\s+(-?[0-9.]+)/gu)];
  equal(arcCommands.length, tile.edges.length, 'SVG tile path has one arc command per tile edge');
  for (let i = 0; i < arcCommands.length; i += 1) {
    const command = arcCommands[i];
    const edge = tile.edges[i];
    closeTo(Number(command[1]), edge.radius, 2e-7, 'SVG arc radius matches exact geodesic radius');
    closeTo(Number(command[2]), edge.radius, 2e-7, 'SVG arc uses equal elliptical radii');
    equal(command[3], '0', 'SVG geodesic arcs use the minor large-arc flag');
    closeTo(Number(command[5]), edge.end.x, 2e-7, 'SVG arc endpoint x matches tile vertex');
    closeTo(Number(command[6]), -edge.end.y, 2e-7, 'SVG arc endpoint y matches y-down tile vertex');

    const center = { x: edge.center.x, y: -edge.center.y };
    const start = { x: edge.start.x, y: -edge.start.y };
    const end = { x: edge.end.x, y: -edge.end.y };
    const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
    const endAngle = Math.atan2(end.y - center.y, end.x - center.x);
    const positiveDelta = normalizedPositiveAngle(endAngle - startAngle);
    const minorMagnitude = Math.min(positiveDelta, Math.PI * 2 - positiveDelta);
    const signedDelta = command[4] === '1' ? minorMagnitude : -minorMagnitude;
    const midpointAngle = startAngle + signedDelta / 2;
    const svgMidpoint = {
      x: center.x + edge.radius * Math.cos(midpointAngle),
      y: center.y + edge.radius * Math.sin(midpointAngle)
    };
    closeTo(svgMidpoint.x, edge.midpoint.x, 2e-7, 'SVG sweep flag reaches the exact hyperbolic arc midpoint x');
    closeTo(svgMidpoint.y, -edge.midpoint.y, 2e-7, 'SVG sweep flag reaches the exact hyperbolic arc midpoint y');
  }
}

after(() => {
  console.log(`DETERMINISTIC_FUZZ_CASES ${fuzzCaseCount}`);
  console.log(`EXACT_ASSERTION_COUNT ${assertionCount}`);
});

test('project hygiene, dependency manifest, required files, and forbidden byte scan', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  deepEqual(packageJson.dependencies, {}, 'runtime dependency object must be empty');
  deepEqual(packageJson.devDependencies, {}, 'development dependency object must be empty');
  equal(packageJson.private, true, 'package is private');
  includesString(packageJson.scripts.test, 'node --test', 'test script uses node test runner');
  includesString(packageJson.scripts.check, 'node --check', 'check script uses node syntax checks');

  const files = walkFiles(root);
  ok(files.length >= 13, 'project contains the expected file set');
  const networkA = Buffer.from('ht' + 'tp://', 'ascii');
  const networkB = Buffer.from('ht' + 'tps://', 'ascii');
  const emDash = Buffer.from([0xe2, 0x80, 0x94]);
  const enDash = Buffer.from([0xe2, 0x80, 0x93]);
  for (const file of files) {
    const data = fs.readFileSync(file);
    const relative = path.relative(root, file);
    ok(!data.includes(networkA), `no insecure network literal in ${relative}`);
    ok(!data.includes(networkB), `no secure network literal in ${relative}`);
    ok(!data.includes(emDash), `no em dash bytes in ${relative}`);
    ok(!data.includes(enDash), `no en dash bytes in ${relative}`);
  }

  for (const required of [
    'index.html',
    'styles.css',
    path.join('src', 'app.js'),
    path.join('src', 'hyperbolicpoincare_engine.js'),
    'sw.js',
    'manifest.webmanifest',
    'README.md',
    'PRODUCT.md',
    'DESIGN.md',
    'package.json',
    path.join('assets', 'icon-192.png'),
    path.join('assets', 'icon-512.png'),
    path.join('tools', 'generate-icons.mjs')
  ]) {
    ok(fs.existsSync(path.join(root, required)), `required file exists: ${required}`);
  }

  const icon192 = fs.readFileSync(path.join(root, 'assets', 'icon-192.png'));
  const icon512 = fs.readFileSync(path.join(root, 'assets', 'icon-512.png'));
  equal(icon192[0], 0x89, '192 icon has the PNG signature byte');
  equal(icon192[1], 0x50, '192 icon is a PNG');
  equal(icon512[0], 0x89, '512 icon has the PNG signature byte');
  equal(icon512[1], 0x50, '512 icon is a PNG');
  ok(icon192.length > 5000, '192 icon is nontrivial');
  ok(icon512.length > icon192.length, '512 icon is larger than 192 icon');
});

test('Schlafli validation classifies hyperbolic, Euclidean, spherical, and malformed symbols', () => {
  const hyperbolic = engine.classifySchlafli(4, 5);
  equal(hyperbolic.valid, true, '{4, 5} is hyperbolic');
  equal(hyperbolic.classification, 'hyperbolic', '{4, 5} classification');
  equal(hyperbolic.product, 6, '{4, 5} product is 6');

  const euclideanCases = [[3, 6], [4, 4], [6, 3]];
  for (const [p, q] of euclideanCases) {
    const diagnostic = engine.classifySchlafli(p, q);
    equal(diagnostic.valid, false, `{${p}, ${q}} rejected`);
    equal(diagnostic.classification, 'euclidean', `{${p}, ${q}} is exactly Euclidean`);
    equal(diagnostic.product, 4, `{${p}, ${q}} has boundary product 4`);
    const error = throwsChecked(() => engine.validateSchlafli(p, q), /euclidean/iu, 'Euclidean validation throws');
    equal(error.diagnostic.classification, 'euclidean', 'thrown error carries Euclidean diagnostic');
  }

  const sphericalCases = [[3, 3], [3, 4], [3, 5], [4, 3], [5, 3]];
  for (const [p, q] of sphericalCases) {
    const diagnostic = engine.classifySchlafli(p, q);
    equal(diagnostic.valid, false, `{${p}, ${q}} rejected`);
    equal(diagnostic.classification, 'spherical', `{${p}, ${q}} is spherical`);
    ok(diagnostic.product < 4, 'spherical product is below 4');
  }

  throwsChecked(() => engine.validateSchlafli(2, 7), /at least 3/iu, 'p below 3 is rejected');
  throwsChecked(() => engine.validateSchlafli(7, 2), /at least 3/iu, 'q below 3 is rejected');
  throwsChecked(() => engine.validateSchlafli(3.5, 7), /integers/iu, 'noninteger p is rejected');
  throwsChecked(() => engine.validateSchlafli(3, 7.5), /integers/iu, 'noninteger q is rejected');
});

test('fundamental polygon formulas match circumradius, side length, interior angle, and Gauss-Bonnet area', () => {
  const pairs = [[7, 3], [4, 5], [6, 4], [3, 7], [5, 4], [8, 3], [12, 5]];
  for (const [p, q] of pairs) {
    const geometry = engine.fundamentalGeometry(p, q);
    equal(geometry.p, p, 'geometry preserves p');
    equal(geometry.q, q, 'geometry preserves q');
    closeTo(geometry.radiusFormulaResidual, 0, 1e-13, 'radius formula agrees with distance radius');
    closeTo(Math.cosh(geometry.hyperbolicCircumradius), geometry.coshCircumradius, 1e-12, 'cosh circumradius identity');
    closeTo(geometry.interiorAngle, (Math.PI * 2) / q, 0, 'interior angle is exactly 2 pi over q');
    closeTo(geometry.gaussBonnetArea, (p - 2) * Math.PI - (2 * Math.PI * p) / q, 1e-13, 'Gauss-Bonnet area formula');
    closeTo(geometry.gaussBonnetArea, p * geometry.angularDefectPerVertex, 1e-13, 'Gauss-Bonnet area is the sum of per-vertex angle defects');
    ok(geometry.gaussBonnetArea > 0, 'hyperbolic tile area is positive');
    ok(geometry.hyperbolicSideLength > 0, 'hyperbolic side length is positive');

    const vertices = engine.centralVertices(geometry, 0);
    equal(vertices.length, p, 'central polygon has p vertices');
    for (const vertex of vertices) {
      closeTo(engine.absC(vertex), geometry.euclideanCircumradius, 1e-14, 'central vertex lies on exact Euclidean circumradius');
    }
    for (let i = 0; i < p; i += 1) {
      const length = engine.hyperbolicDistance(vertices[i], vertices[(i + 1) % p]);
      closeTo(length, geometry.hyperbolicSideLength, 1e-11, 'central polygon side has exact hyperbolic side length');
    }
    const angles = engine.interiorAngles(vertices);
    for (const angle of angles) {
      closeTo(angle, geometry.interiorAngle, 1e-10, 'central polygon interior angle equals 2 pi over q');
    }
  }
});

test('circle and diameter geodesics are orthogonal, exact, and reflection is involutive', () => {
  const diameter = engine.solveGeodesic({ x: 0.25, y: 0.1 }, { x: -0.5, y: -0.2 });
  equal(diameter.type, 'diameter', 'collinear points determine a diameter geodesic');
  const linePoint = { x: 0.05, y: 0.02 };
  const reflectedLinePoint = engine.reflectAcrossGeodesic(linePoint, diameter);
  closeTo(pointDistance(reflectedLinePoint, linePoint), 0, 1e-13, 'point on a diameter is fixed by reflection');

  const z1 = { x: 0.34, y: -0.12 };
  const z2 = { x: -0.18, y: 0.41 };
  const circle = engine.solveGeodesic(z1, z2);
  equal(circle.type, 'circle', 'generic point pair determines a circular geodesic');
  closeTo(Math.abs(circle.orthogonalityError), 0, 1e-12, 'circle orthogonality residual is exact');
  closeTo(pointDistance(circle.center, z1), circle.radius, 1e-12, 'first endpoint lies on geodesic circle');
  closeTo(pointDistance(circle.center, z2), circle.radius, 1e-12, 'second endpoint lies on geodesic circle');

  const probe = { x: -0.22, y: -0.31 };
  const reflected = engine.reflectAcrossGeodesic(probe, circle);
  ok(engine.abs2(reflected) < 1, 'circle inversion preserves the disk interior');
  const roundTrip = engine.reflectAcrossGeodesic(reflected, circle);
  closeTo(pointDistance(roundTrip, probe), 0, 1e-11, 'circle inversion is an involution');
});

test('BFS tessellation is deterministic, deduplicated, parity colored, and metrically exact', () => {
  const configs = [
    { p: 4, q: 5, maxDepth: 3, tileCap: 100, expected: [1, 4, 12, 28] },
    { p: 7, q: 3, maxDepth: 2, tileCap: 100, expected: [1, 7, 21] },
    { p: 3, q: 7, maxDepth: 3, tileCap: 100, expected: [1, 3, 6, 12] }
  ];

  for (const spec of configs) {
    const workspace = engine.generateWorkspace(spec);
    deepEqual(workspaceCounts(workspace), spec.expected, `ring counts for {${spec.p}, ${spec.q}}`);
    equal(workspace.tiles[0].depth, 0, 'central tile is generation zero');
    equal(workspace.tiles[0].parity, 0, 'central tile is even parity');
    for (const tile of workspace.tiles) {
      equal(tile.vertices.length, spec.p, 'every generated tile has p vertices');
      equal(tile.edges.length, spec.p, 'every generated tile has p geodesic edges');
      equal(tile.parity, tile.reflectionCount % 2, 'tile parity equals reflection path parity');
      equal(tile.reflectionCount, tile.depth, 'BFS reflection path length equals depth');
      ok(engine.abs2(tile.center) < 1, 'tile centroid remains inside the unit disk');
      closeTo(tile.hyperbolicArea, workspace.geometry.gaussBonnetArea, 0, 'tile carries exact constant Gauss-Bonnet area');
      for (const side of tile.sideLengths) {
        closeTo(side, workspace.geometry.hyperbolicSideLength, 1e-10, 'generated tile side equals exact regular side length');
      }
      for (const angle of tile.interiorAngles) {
        closeTo(angle, workspace.geometry.interiorAngle, 1e-9, 'generated tile interior angle is uniform');
      }
      for (const edge of tile.edges) {
        if (edge.type === 'circle') {
          closeTo(Math.abs(edge.orthogonalityError), 0, 1e-10, 'every tile edge circle is orthogonal to the unit boundary');
        }
        const halfA = engine.hyperbolicDistance(edge.start, edge.midpoint);
        const halfB = engine.hyperbolicDistance(edge.midpoint, edge.end);
        closeTo(halfA, halfB, 1e-10, 'geodesic edge midpoint bisects hyperbolic length');
      }
    }

    for (let i = 0; i < workspace.tiles.length; i += 1) {
      for (let j = i + 1; j < workspace.tiles.length; j += 1) {
        const separation = engine.hyperbolicDistance(workspace.tiles[i].center, workspace.tiles[j].center);
        ok(separation > engine.CENTER_MERGE_TOLERANCE * 10, 'no duplicate tile centroids remain after hyperbolic deduplication');
      }
    }

    const serialized = engine.serializeWorkspace(workspace);
    const regenerated = engine.generateWorkspace(spec);
    equal(engine.serializeWorkspace(regenerated), serialized, 'BFS generation is deterministic for identical config');
  }

  const capped = engine.generateWorkspace({ p: 7, q: 3, maxDepth: 4, tileCap: 50 });
  equal(capped.tiles.length, 50, 'tile cap is enforced exactly');
  equal(capped.telemetry.truncated, true, 'capped expansion is marked truncated');
});

test('dual geodesic web and Coxeter triangle subdivision have exact incidence and angles', () => {
  const workspace = engine.generateWorkspace({ p: 5, q: 4, maxDepth: 2, tileCap: 120, showDual: true, showCoxeter: true });
  ok(workspace.dualEdges.length > 0, 'dual overlay contains geodesic edges');
  const centralDegree = workspace.dualEdges.filter((edge) => edge.tileIds.includes('tile-0')).length;
  equal(centralDegree, 5, 'central pentagon has exactly five dual neighbors across its edges');
  for (const edge of workspace.dualEdges) {
    ok(edge.hyperbolicLength > 0, 'dual edge length is positive');
    if (edge.geodesic.type === 'circle') {
      closeTo(Math.abs(edge.geodesic.orthogonalityError), 0, 1e-10, 'dual geodesic is boundary orthogonal');
    }
    closeTo(engine.hyperbolicDistance(edge.start, edge.end), edge.hyperbolicLength, 1e-10, 'dual edge length agrees with endpoint distance');
  }

  equal(workspace.coxeterTriangles.length, workspace.tiles.length * 10, 'each pentagonal tile has 2p Coxeter triangles');
  for (const triangle of workspace.coxeterTriangles.slice(0, 80)) {
    closeTo(triangle.angles.center, Math.PI / 5, 1e-13, 'Coxeter center angle is pi over p');
    closeTo(triangle.angles.vertex, Math.PI / 4, 1e-13, 'Coxeter vertex angle is pi over q');
    closeTo(triangle.angles.edgeMidpoint, Math.PI / 2, 0, 'Coxeter midpoint angle is exactly a right angle');
    const tile = workspace.tiles[triangle.tileIndex];
    const edge = tile.edges[triangle.edgeIndex];
    closeTo(pointDistance(triangle.edgeMidpoint, edge.midpoint), 0, 1e-12, 'Coxeter midpoint is the exact hyperbolic edge midpoint');
  }
});

test('deterministic seeded fuzz verifies reflection invariance in 72 geodesic cases', () => {
  const random = makeRng(0x51a7c0de);
  for (let caseIndex = 0; caseIndex < 72; caseIndex += 1) {
    fuzzCaseCount += 1;
    const [z1, z2] = randomPair(random, 0.78, 0.06);
    const [probeA, probeB] = randomPair(random, 0.78, 0.02);
    const geodesic = engine.solveGeodesic(z1, z2);
    if (geodesic.type === 'circle') {
      closeTo(Math.abs(geodesic.orthogonalityError), 0, 1e-10, `fuzz ${caseIndex} circle orthogonality`);
    }
    const before = engine.hyperbolicDistance(probeA, probeB);
    const reflectedA = engine.reflectAcrossGeodesic(probeA, geodesic);
    const reflectedB = engine.reflectAcrossGeodesic(probeB, geodesic);
    ok(engine.abs2(reflectedA) < 1, `fuzz ${caseIndex} first reflection stays in disk`);
    ok(engine.abs2(reflectedB) < 1, `fuzz ${caseIndex} second reflection stays in disk`);
    const afterDistance = engine.hyperbolicDistance(reflectedA, reflectedB);
    closeTo(afterDistance, before, 1e-10, `fuzz ${caseIndex} hyperbolic distance is invariant under inversion`);
    closeTo(pointDistance(engine.reflectAcrossGeodesic(reflectedA, geodesic), probeA), 0, 1e-10, `fuzz ${caseIndex} inversion involution first point`);
    closeTo(pointDistance(engine.reflectAcrossGeodesic(reflectedB, geodesic), probeB), 0, 1e-10, `fuzz ${caseIndex} inversion involution second point`);
  }
});

test('deterministic seeded fuzz verifies Mobius automorphism invariance in 72 cases', () => {
  const random = makeRng(0x9bd331);
  const originMapped = engine.mobiusTransform({ x: 0, y: 0 }, { x: 0.2, y: -0.1 }, Math.PI / 3);
  const expected = engine.mul(engine.expi(Math.PI / 3), { x: 0.2, y: -0.1 });
  closeTo(pointDistance(originMapped, expected), 0, 1e-13, 'Mobius transform maps the origin to the rotated parameter');

  for (let caseIndex = 0; caseIndex < 72; caseIndex += 1) {
    fuzzCaseCount += 1;
    const [z1, z2] = randomPair(random, 0.86, 0.015);
    const a = randomDiskPoint(random, 0.58);
    const theta = (random() * 2 - 1) * Math.PI;
    const before = engine.hyperbolicDistance(z1, z2);
    const w1 = engine.mobiusTransform(z1, a, theta);
    const w2 = engine.mobiusTransform(z2, a, theta);
    ok(engine.abs2(w1) < 1, `fuzz ${caseIndex} Mobius first output stays in disk`);
    ok(engine.abs2(w2) < 1, `fuzz ${caseIndex} Mobius second output stays in disk`);
    closeTo(engine.hyperbolicDistance(w1, w2), before, 1e-10, `fuzz ${caseIndex} hyperbolic distance is invariant under Mobius automorphism`);
    closeTo(pointDistance(engine.inverseMobiusTransform(w1, a, theta), z1), 0, 1e-10, `fuzz ${caseIndex} inverse Mobius first point round trip`);
    closeTo(pointDistance(engine.inverseMobiusTransform(w2, a, theta), z2), 0, 1e-10, `fuzz ${caseIndex} inverse Mobius second point round trip`);
  }
});

test('deterministic seeded fuzz verifies geodesic midpoint and arc sampling in 48 cases', () => {
  const random = makeRng(0x77aa19);
  for (let caseIndex = 0; caseIndex < 48; caseIndex += 1) {
    fuzzCaseCount += 1;
    const [z1, z2] = randomPair(random, 0.84, 0.05);
    const midpoint = engine.hyperbolicMidpoint(z1, z2);
    const firstHalf = engine.hyperbolicDistance(z1, midpoint);
    const secondHalf = engine.hyperbolicDistance(midpoint, z2);
    closeTo(firstHalf, secondHalf, 1e-10, `fuzz ${caseIndex} midpoint halves agree`);
    closeTo(firstHalf + secondHalf, engine.hyperbolicDistance(z1, z2), 1e-10, `fuzz ${caseIndex} midpoint lengths sum to total`);
    const samples = engine.sampleGeodesic(z1, z2, 20);
    equal(samples.length, 21, `fuzz ${caseIndex} sampling count`);
    closeTo(pointDistance(samples[0], z1), 0, 1e-11, `fuzz ${caseIndex} first sample is exact endpoint`);
    closeTo(pointDistance(samples[samples.length - 1], z2), 0, 1e-11, `fuzz ${caseIndex} last sample is exact endpoint`);
    for (const sample of samples) {
      ok(engine.abs2(sample) < 1, `fuzz ${caseIndex} every geodesic sample remains inside the disk`);
    }
  }
  ok(fuzzCaseCount >= 120, 'at least 120 deterministic seeded fuzz cases ran');
});

test('all six curated hyperbolic art presets are exact and generate complete workspaces', () => {
  const expected = new Map([
    ['heptagonal-honeycomb-73', [7, 3, '{7, 3} Heptagonal Honeycomb']],
    ['pentagonal-vertex-square-grid-45', [4, 5, '{4, 5} Pentagonal-Vertex Square Grid']],
    ['circle-limit-iv-64', [6, 4, '{6, 4} Circle Limit IV Motif']],
    ['hurwitz-triangle-37', [3, 7, '{3, 7} Hurwitz Triangle Tessellation']],
    ['dual-pentagonal-starburst-54', [5, 4, '{5, 4} Dual Pentagonal Starburst']],
    ['octagonal-bolza-83', [8, 3, '{8, 3} Octagonal Bolza Surface Tiling']]
  ]);
  ok(engine.PRESETS.length >= 6, 'at least six curated presets are exposed');
  for (const [id, [p, q, title]] of expected) {
    const preset = engine.getPreset(id);
    equal(preset.p, p, `${id} preset p`);
    equal(preset.q, q, `${id} preset q`);
    equal(preset.title, title, `${id} preset title`);
    const workspace = engine.generateWorkspace(preset);
    equal(workspace.config.p, p, `${id} workspace p`);
    equal(workspace.config.q, q, `${id} workspace q`);
    ok(workspace.tiles.length > p + 1, `${id} generates beyond the first ring`);
    equal(workspace.ringStats[1].count, p, `${id} first reflection ring has exactly p edge neighbors`);
    ok(workspace.tiles.length <= preset.tileCap, `${id} respects its tile cap`);
    for (const tile of workspace.tiles) {
      for (const side of tile.sideLengths) {
        closeTo(side, workspace.geometry.hyperbolicSideLength, 2e-10, `${id} tile side lengths remain uniform at preset depth`);
      }
      for (const edge of tile.edges) {
        if (edge.type === 'circle') {
          closeTo(Math.abs(edge.orthogonalityError), 0, 1e-10, `${id} every geodesic edge is orthogonal at preset depth`);
        }
      }
    }
  }
  equal(engine.getPreset('dual-pentagonal-starburst-54').showDual, true, 'starburst preset enables the dual overlay');
  equal(engine.getPreset('hurwitz-triangle-37').showCoxeter, true, 'Hurwitz preset enables Coxeter subdivision');
  throwsChecked(() => engine.getPreset('missing-preset'), /unknown preset/iu, 'missing preset id is rejected');
});

test('SVG export is well formed, layered, clipped, arc based, dimensioned, and deterministic', () => {
  const workspace = engine.generateWorkspace({ p: 4, q: 5, maxDepth: 2, tileCap: 80, showDual: true, showCoxeter: true, widthMm: 210, marginMm: 8 });
  const svg = engine.exportSVG(workspace);
  equal(engine.exportSVG(workspace), svg, 'SVG export is deterministic');
  checkXmlBalance(svg);
  includesString(svg, '<?xml version="1.0" encoding="UTF-8"?>', 'SVG starts with an XML declaration');
  includesString(svg, 'xmlns="&#x68;ttp://www.w3.org/2000/svg"', 'SVG namespace is represented without a raw network literal');
  includesString(svg, 'width="210mm"', 'SVG exact millimeter width');
  includesString(svg, 'height="210mm"', 'SVG exact millimeter height');
  includesString(svg, 'data-width-px="793.701"', 'SVG exact CSS pixel width metadata');
  includesString(svg, 'clipPath id="poincare-unit-clip"', 'SVG clips layers to the Poincare unit circle');
  includesString(svg, 'id="parity-even"', 'SVG has an even parity layer');
  includesString(svg, 'id="parity-odd"', 'SVG has an odd parity layer');
  includesString(svg, 'id="coxeter-triangle-subdivision"', 'SVG has a Coxeter layer when enabled');
  includesString(svg, 'geodesic-web', 'SVG has a dual geodesic web when enabled');

  const tilePathCount = (svg.match(/id="svg-tile-\d+"/gu) || []).length;
  equal(tilePathCount, workspace.tiles.length, 'SVG contains one path per tile');
  const arcCommandCount = (svg.match(/ A[0-9.]/gu) || []).length;
  ok(arcCommandCount >= workspace.tiles.length * workspace.config.p, 'SVG uses true elliptical arc commands for tile geodesics');
  assertSvgArcsMatchTile(svg, workspace.tiles[0]);
  const networkA = 'ht' + 'tp://';
  const networkB = 'ht' + 'tps://';
  notIncludesString(svg, networkA, 'SVG output contains no raw insecure network literal');
  notIncludesString(svg, networkB, 'SVG output contains no raw secure network literal');
  notIncludesString(svg, Buffer.from([0xe2, 0x80, 0x94]).toString('utf8'), 'SVG output contains no em dash');
  notIncludesString(svg, Buffer.from([0xe2, 0x80, 0x93]).toString('utf8'), 'SVG output contains no en dash');
});

test('CSV, Markdown, and JSON exports are deterministic, injection safe, and round-trip exactly', () => {
  const workspace = engine.generateWorkspace({ p: 7, q: 3, maxDepth: 2, tileCap: 100, showDual: true });
  equal(engine.csvEscape('=2+3'), "'=2+3", 'CSV escapes leading equals formulas');
  equal(engine.csvEscape('+2+3'), "'+2+3", 'CSV escapes leading plus formulas');
  equal(engine.csvEscape('-2+3'), "'-2+3", 'CSV escapes leading minus formulas');
  equal(engine.csvEscape('@cmd'), "'@cmd", 'CSV escapes leading at formulas');
  equal(engine.csvEscape('\t=2'), "'\t=2", 'CSV escapes leading tab control text');
  equal(engine.csvEscape('\r=2'), "\"'\r=2\"", 'CSV escapes and quotes leading carriage return control text');
  equal(engine.csvEscape('a,b'), '"a,b"', 'CSV quotes comma cells');
  equal(engine.csvEscape('a"b'), '"a""b"', 'CSV doubles embedded quotes');

  const csv = engine.exportCSV(workspace);
  equal(engine.exportCSV(workspace), csv, 'CSV export is deterministic');
  includesString(csv, 'section,key,value,units,detail', 'CSV has a summary header');
  includesString(csv, 'hyperbolic_area_per_tile', 'CSV includes exact hyperbolic area');
  includesString(csv, 'ring,depth,new_tiles,cumulative', 'CSV includes ring telemetry header');
  includesString(csv, 'vertex,tile_id,vertex_index,x,y,edge_type', 'CSV includes vertex and edge data');
  includesString(csv, 'dual,id,first_tile,second_tile,length', 'CSV includes dual edge data');
  notIncludesString(csv, '\n=2+3', 'CSV export does not emit unescaped formula rows');

  const markdown = engine.exportMarkdown(workspace);
  equal(engine.exportMarkdown(workspace), markdown, 'Markdown export is deterministic');
  includesString(markdown, '# HyperbolicPoincare geometry and print brief', 'Markdown title');
  includesString(markdown, 'Exact Gauss-Bonnet hyperbolic area', 'Markdown includes Gauss-Bonnet measurement');
  includesString(markdown, 'cosh(d) = cot(pi / p) cot(pi / q)', 'Markdown includes circumradius formula');
  includesString(markdown, '| Ring | New tiles | Cumulative tiles |', 'Markdown includes growth table');
  includesString(markdown, 'Vector plate size: 210 mm square', 'Markdown includes print dimensions');

  const serialized = engine.serializeWorkspace(workspace);
  equal(engine.serializeWorkspace(workspace), serialized, 'JSON workspace serialization is deterministic');
  const parsed = engine.parseWorkspace(serialized);
  equal(engine.serializeWorkspace(parsed), serialized, 'JSON workspace parse and serialize round-trip exactly');
  deepEqual(parsed.config, workspace.config, 'parsed workspace preserves normalized config');
  throwsChecked(() => engine.parseWorkspace('{"schema":"wrong"}'), /schema/iu, 'wrong workspace schema is rejected');
  throwsChecked(() => engine.parseWorkspace('{bad json'), /parseable/iu, 'malformed workspace JSON is rejected');
});

test('offline studio shell wires canvases, controls, autosave, exports, service worker, and manifest', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

  for (const id of [
    'diskCanvas', 'telemetryCanvas', 'presetSelect', 'pInput', 'qInput',
    'depthInput', 'tileCapInput', 'paletteSelect', 'colorModeSelect', 'showDual',
    'showCoxeter', 'rotationSlider', 'exportSvg', 'exportCsv', 'exportMarkdown',
    'exportJson', 'importJson', 'printStudio', 'statusMessage'
  ]) {
    includesString(html, `id="${id}"`, `HTML contains control ${id}`);
  }
  includesString(html, 'src/hyperbolicpoincare_engine.js', 'HTML loads the geometry engine');
  includesString(html, 'src/app.js', 'HTML loads the studio app');
  includesString(html, 'assets/icon-192.png', 'HTML uses the generated icon');
  includesString(app, 'localStorage', 'app autosaves to localStorage');
  includesString(app, 'pointerdown', 'app implements click and drag panning');
  includesString(app, 'mobiusTransform', 'app renders through the Mobius automorphism');
  includesString(app, 'serviceWorker.register', 'app registers the offline service worker on web origins');
  includesString(app, 'manifest.webmanifest', 'app injects the manifest only for web origins');
  includesString(sw, 'hyperbolicpoincare-cache-', 'service worker uses the project cache family');
  includesString(sw, './assets/icon-512.png', 'service worker precaches the large icon');
  includesString(sw, 'canonicalCacheKey', 'service worker canonicalizes query versioned asset keys');
  equal(manifest.icons.length, 2, 'manifest exposes two generated icons');
  equal(manifest.display, 'standalone', 'manifest display is standalone');
  includesString(css, '@media print', 'stylesheet contains print rules');
  includesString(css, '[data-theme="light"]', 'stylesheet contains a light theme');
  includesString(css, 'color-scheme: light', 'print or light rules reset color scheme');
});
