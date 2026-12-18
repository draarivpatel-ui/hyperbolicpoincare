/* HyperbolicPoincare offline browser studio. Classic script wrapped in one IIFE. */
(function hyperbolicPoincareStudio() {
  'use strict';

  const engine = window.HyperbolicPoincareEngine;
  if (!engine) throw new Error('HyperbolicPoincare engine failed to load');

  const STORAGE_KEY = 'hyperbolicpoincare.workspace.v1';
  const AUTOSAVE_DELAY = 180;
  const MAX_PAN_RADIUS = 0.82;
  const POINTER_HIT_SAMPLES = 7;

  const state = {
    presetId: 'heptagonal-honeycomb-73',
    p: 7,
    q: 3,
    maxDepth: 3,
    tileCap: 220,
    palette: 'escherInk',
    colorMode: 'parity',
    showDual: false,
    showCoxeter: false,
    rotation: 0,
    pan: { x: 0, y: 0 },
    selectedTileIndex: 0,
    theme: 'dark'
  };

  const els = {};
  const canvasGeometry = new WeakMap();
  let workspace = null;
  let autosaveTimer = 0;
  let rebuildTimer = 0;
  let renderFrame = 0;
  let dragSession = null;
  let paletteCache = null;
  let serviceWorkerReady = false;
  const printMediaQuery = window.matchMedia ? window.matchMedia('print') : null;

  function byId(id) {
    return document.getElementById(id);
  }

  function collectElements() {
    [
      'offlineState', 'themeToggle', 'artworkTitle', 'tileBadge', 'areaBadge',
      'diskCanvas', 'telemetryCanvas', 'resetView', 'rotationSlider', 'rotationOut',
      'panReadout', 'metricTile', 'metricParity', 'metricDepth', 'metricRho',
      'metricSide', 'metricArea', 'presetSelect', 'pInput', 'qInput', 'constraintNote',
      'depthInput', 'depthOut', 'tileCapInput', 'tileCapOut', 'paletteSelect',
      'colorModeSelect', 'showDual', 'showCoxeter', 'exportSvg', 'exportCsv',
      'exportMarkdown', 'exportJson', 'importJson', 'importFile', 'printStudio',
      'statusMessage'
    ].forEach((id) => {
      els[id] = byId(id);
    });
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatFixed(value, digits) {
    if (!Number.isFinite(value)) return 'not finite';
    return value.toFixed(digits);
  }

  function formatComplex(z) {
    const sign = z.y < 0 ? '-' : '+';
    return `${formatFixed(z.x, 3)} ${sign} ${formatFixed(Math.abs(z.y), 3)}i`;
  }

  function setStatus(message, isError) {
    els.statusMessage.textContent = message;
    els.statusMessage.classList.toggle('is-error', Boolean(isError));
  }

  function cssPalette() {
    const printMode = Boolean(printMediaQuery && printMediaQuery.matches);
    if (paletteCache && paletteCache.printMode === printMode) return paletteCache;
    const styles = getComputedStyle(document.documentElement);
    function read(name, fallback) {
      const value = styles.getPropertyValue(name).trim();
      return value || fallback;
    }
    paletteCache = {
      background: read('--canvas-bg', '#101827'),
      grid: read('--grid-line', 'rgba(165, 188, 214, 0.15)'),
      text: read('--text', '#f4efe2'),
      muted: read('--muted', '#b8c0ce'),
      surface: read('--surface-strong', '#1a2840'),
      count: read('--count-line', '#e9bc55'),
      euclidean: read('--euclidean-line', '#68c7c2'),
      hyperbolic: read('--hyperbolic-line', '#f07f67'),
      dual: read('--dual-line', '#e75a6c'),
      danger: read('--danger', '#ff8a7a'),
      printMode
    };
    return paletteCache;
  }

  function resizeCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const pixelWidth = Math.round(cssWidth * dpr);
    const pixelHeight = Math.round(cssHeight * dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const geometry = { ctx, cssWidth, cssHeight, dpr };
    canvasGeometry.set(canvas, geometry);
    return geometry;
  }

  function resizeAndRender() {
    renderDisk();
    renderTelemetry();
  }

  function scheduleRender() {
    if (renderFrame) return;
    renderFrame = window.requestAnimationFrame(() => {
      renderFrame = 0;
      renderDisk();
    });
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    els.themeToggle.textContent = state.theme === 'dark' ? 'Light theme' : 'Dark theme';
    els.themeToggle.setAttribute('aria-pressed', state.theme === 'dark' ? 'true' : 'false');
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute('content', state.theme === 'dark' ? '#101827' : '#eee9dc');
    paletteCache = null;
  }

  function currentConfig() {
    return {
      p: state.p,
      q: state.q,
      maxDepth: state.maxDepth,
      tileCap: state.tileCap,
      palette: state.palette,
      colorMode: state.colorMode,
      showDual: state.showDual,
      showCoxeter: state.showCoxeter,
      rotation: 0,
      widthMm: 210,
      marginMm: 8
    };
  }

  function appStateSnapshot() {
    return {
      schema: 'hyperbolicpoincare-app-state',
      version: 1,
      presetId: state.presetId,
      p: state.p,
      q: state.q,
      maxDepth: state.maxDepth,
      tileCap: state.tileCap,
      palette: state.palette,
      colorMode: state.colorMode,
      showDual: state.showDual,
      showCoxeter: state.showCoxeter,
      rotation: state.rotation,
      pan: { x: state.pan.x, y: state.pan.y },
      selectedTileIndex: state.selectedTileIndex,
      theme: state.theme
    };
  }

  function persistWorkspaceNow() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appStateSnapshot()));
    } catch (error) {
      setStatus(`Autosave skipped. ${error.message}`, true);
    }
  }

  function scheduleAutosave() {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(persistWorkspaceNow, AUTOSAVE_DELAY);
  }

  function flushAutosave() {
    window.clearTimeout(autosaveTimer);
    persistWorkspaceNow();
  }

  function populateControls() {
    const custom = document.createElement('option');
    custom.value = 'custom';
    custom.textContent = 'Custom Schläfli symbol';
    els.presetSelect.appendChild(custom);
    for (const preset of engine.PRESETS) {
      const option = document.createElement('option');
      option.value = preset.id;
      option.textContent = preset.title;
      els.presetSelect.appendChild(option);
    }
    for (const [key, palette] of Object.entries(engine.PALETTES)) {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = palette.label;
      els.paletteSelect.appendChild(option);
    }
  }

  function updateConstraintNote() {
    const diagnostic = engine.classifySchlafli(Number(els.pInput.value), Number(els.qInput.value));
    const valid = diagnostic.valid;
    els.constraintNote.classList.toggle('is-error', !valid);
    if (valid) {
      els.constraintNote.textContent = `(p - 2)(q - 2) = ${diagnostic.product}, so the tessellation is hyperbolic.`;
    } else {
      els.constraintNote.textContent = `${diagnostic.classification}: (p - 2)(q - 2) must be greater than 4.`;
    }
    return valid;
  }

  function syncControls() {
    els.presetSelect.value = state.presetId;
    if (els.presetSelect.value !== state.presetId) {
      state.presetId = 'custom';
      els.presetSelect.value = 'custom';
    }
    els.pInput.value = String(state.p);
    els.qInput.value = String(state.q);
    els.depthInput.value = String(state.maxDepth);
    els.depthOut.value = String(state.maxDepth);
    els.tileCapInput.value = String(state.tileCap);
    els.tileCapOut.value = String(state.tileCap);
    els.paletteSelect.value = state.palette;
    els.colorModeSelect.value = state.colorMode;
    els.showDual.checked = state.showDual;
    els.showCoxeter.checked = state.showCoxeter;
    els.rotationSlider.value = String(Math.round(state.rotation * 100));
    els.rotationOut.value = `${formatFixed(state.rotation, 3)} rad`;
    els.panReadout.textContent = formatComplex(state.pan);
    updateConstraintNote();
  }

  function selectedTile() {
    if (!workspace || !workspace.tiles.length) return null;
    const index = clamp(state.selectedTileIndex, 0, workspace.tiles.length - 1);
    return workspace.tiles[index] || workspace.tiles[0];
  }

  function updateMeasurements() {
    if (!workspace) return;
    const tile = selectedTile();
    const geometry = workspace.geometry;
    els.artworkTitle.textContent = `${geometry.schlafli} Poincare tessellation`;
    els.tileBadge.textContent = `${workspace.tiles.length} tiles`;
    els.areaBadge.textContent = `area ${formatFixed(geometry.gaussBonnetArea, 5)}`;
    if (!tile) return;
    els.metricTile.textContent = tile.id;
    els.metricParity.textContent = tile.parity === 0 ? 'even' : 'odd';
    els.metricDepth.textContent = String(tile.depth);
    els.metricRho.textContent = formatFixed(tile.centroidHyperbolic.rho, 5);
    els.metricSide.textContent = formatFixed(geometry.hyperbolicSideLength, 6);
    els.metricArea.textContent = formatFixed(geometry.gaussBonnetArea, 6);
  }

  function rebuildWorkspaceNow(message) {
    try {
      const config = currentConfig();
      engine.normalizeConfig(config);
      workspace = engine.generateWorkspace(config);
      state.selectedTileIndex = clamp(state.selectedTileIndex, 0, workspace.tiles.length - 1);
      updateMeasurements();
      renderDisk();
      renderTelemetry();
      scheduleAutosave();
      setStatus(message || `Generated ${workspace.tiles.length} exact reflection tiles locally.`, false);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  function scheduleRebuild(message) {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => rebuildWorkspaceNow(message), 90);
  }

  function readNumericControls() {
    state.p = Number(els.pInput.value);
    state.q = Number(els.qInput.value);
    state.maxDepth = Number(els.depthInput.value);
    state.tileCap = Number(els.tileCapInput.value);
    state.palette = els.paletteSelect.value;
    state.colorMode = els.colorModeSelect.value;
    state.showDual = els.showDual.checked;
    state.showCoxeter = els.showCoxeter.checked;
    state.presetId = 'custom';
    syncControls();
  }

  function applyPreset(presetId) {
    const preset = engine.getPreset(presetId);
    state.presetId = preset.id;
    state.p = preset.p;
    state.q = preset.q;
    state.maxDepth = preset.maxDepth;
    state.tileCap = preset.tileCap;
    state.palette = preset.palette;
    state.showDual = preset.showDual;
    state.showCoxeter = preset.showCoxeter;
    state.colorMode = 'parity';
    state.selectedTileIndex = 0;
    syncControls();
    rebuildWorkspaceNow(`${preset.title} loaded.`);
  }

  function applyWorkspace(workspaceObject) {
    const parsed = engine.parseWorkspace(workspaceObject);
    const config = engine.normalizeConfig(parsed.config);
    state.p = config.p;
    state.q = config.q;
    state.maxDepth = config.maxDepth;
    state.tileCap = config.tileCap;
    state.palette = config.palette;
    state.colorMode = config.colorMode;
    state.showDual = config.showDual;
    state.showCoxeter = config.showCoxeter;
    const matching = engine.PRESETS.find((preset) => (
      preset.p === state.p &&
      preset.q === state.q &&
      preset.maxDepth === state.maxDepth &&
      preset.tileCap === state.tileCap &&
      preset.palette === state.palette &&
      preset.showDual === state.showDual &&
      preset.showCoxeter === state.showCoxeter
    ));
    state.presetId = matching ? matching.id : 'custom';
    state.selectedTileIndex = 0;
    syncControls();
    rebuildWorkspaceNow('Imported workspace JSON and regenerated its deterministic tessellation.');
  }

  function restoreWorkspace() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return false;
      const parsed = JSON.parse(saved);
      if (!parsed || parsed.schema !== 'hyperbolicpoincare-app-state' || parsed.version !== 1) return false;
      state.presetId = typeof parsed.presetId === 'string' ? parsed.presetId : 'custom';
      state.p = Number(parsed.p);
      state.q = Number(parsed.q);
      state.maxDepth = Number(parsed.maxDepth);
      state.tileCap = Number(parsed.tileCap);
      state.palette = typeof parsed.palette === 'string' ? parsed.palette : 'escherInk';
      state.colorMode = typeof parsed.colorMode === 'string' ? parsed.colorMode : 'parity';
      state.showDual = Boolean(parsed.showDual);
      state.showCoxeter = Boolean(parsed.showCoxeter);
      state.rotation = Number.isFinite(Number(parsed.rotation)) ? Number(parsed.rotation) : 0;
      state.pan = parsed.pan && Number.isFinite(parsed.pan.x) && Number.isFinite(parsed.pan.y)
        ? { x: clamp(parsed.pan.x, -MAX_PAN_RADIUS, MAX_PAN_RADIUS), y: clamp(parsed.pan.y, -MAX_PAN_RADIUS, MAX_PAN_RADIUS) }
        : { x: 0, y: 0 };
      clampPan();
      state.selectedTileIndex = Number.isInteger(parsed.selectedTileIndex) ? parsed.selectedTileIndex : 0;
      state.theme = parsed.theme === 'light' ? 'light' : 'dark';
      return true;
    } catch (error) {
      return false;
    }
  }

  function transformedPoint(z) {
    const transformed = engine.mobiusTransform(z, state.pan, state.rotation);
    const radius = engine.absC(transformed);
    if (radius >= 1) {
      return engine.scale(transformed, (1 - 1e-12) / radius);
    }
    return transformed;
  }

  function screenTransform(width, height) {
    const radius = Math.min(width, height) * 0.465;
    return {
      radius,
      centerX: width / 2,
      centerY: height / 2,
      point(z) {
        return {
          x: width / 2 + z.x * radius,
          y: height / 2 - z.y * radius
        };
      }
    };
  }

  function positiveAngleDelta(end, start) {
    let value = (end - start) % (Math.PI * 2);
    if (value < 0) value += Math.PI * 2;
    return value;
  }

  function traceCanvasGeodesic(ctx, z1, z2, transform) {
    const geodesic = engine.solveGeodesic(z1, z2);
    const end = transform.point(z2);
    if (geodesic.type === 'diameter') {
      ctx.lineTo(end.x, end.y);
      return;
    }
    const center = transform.point(geodesic.center);
    const start = transform.point(z1);
    const radius = geodesic.radius * transform.radius;
    const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
    const endAngle = Math.atan2(end.y - center.y, end.x - center.x);
    const positiveDelta = positiveAngleDelta(endAngle, startAngle);
    const anticlockwise = positiveDelta > Math.PI;
    ctx.arc(center.x, center.y, radius, startAngle, endAngle, anticlockwise);
  }

  function traceTilePath(ctx, vertices, transform) {
    const first = transform.point(vertices[0]);
    ctx.moveTo(first.x, first.y);
    for (let i = 0; i < vertices.length; i += 1) {
      traceCanvasGeodesic(ctx, vertices[i], vertices[(i + 1) % vertices.length], transform);
    }
    ctx.closePath();
  }

  function tileFill(tile, palette) {
    if (state.colorMode === 'monochrome') return tile.parity === 0 ? '#f4efe2' : '#d0c3a4';
    if (state.colorMode === 'depth') return palette.depth[tile.depth % palette.depth.length];
    return tile.parity === 0 ? palette.evenFill : palette.oddFill;
  }

  function drawLineGeodesic(ctx, start, end, transform, strokeStyle, width) {
    const first = transform.point(start);
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    traceCanvasGeodesic(ctx, start, end, transform);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function renderDisk() {
    if (!workspace || !els.diskCanvas) return;
    const geometry = resizeCanvas(els.diskCanvas);
    const ctx = geometry.ctx;
    const width = geometry.cssWidth;
    const height = geometry.cssHeight;
    const colors = cssPalette();
    const artPalette = engine.PALETTES[state.palette] || engine.PALETTES.escherInk;
    const transform = screenTransform(width, height);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    for (const radiusFactor of [0.25, 0.5, 0.75]) {
      ctx.beginPath();
      ctx.arc(transform.centerX, transform.centerY, transform.radius * radiusFactor, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(transform.centerX, transform.centerY);
      ctx.lineTo(transform.centerX + Math.cos(angle) * transform.radius, transform.centerY + Math.sin(angle) * transform.radius);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(transform.centerX, transform.centerY, transform.radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = artPalette.disk;
    ctx.fillRect(transform.centerX - transform.radius, transform.centerY - transform.radius, transform.radius * 2, transform.radius * 2);

    const transformedTiles = workspace.tiles.map((tile) => ({
      tile,
      vertices: tile.vertices.map(transformedPoint),
      center: transformedPoint(tile.center)
    }));

    for (const item of transformedTiles) {
      const tile = item.tile;
      ctx.beginPath();
      traceTilePath(ctx, item.vertices, transform);
      ctx.fillStyle = tileFill(tile, artPalette);
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tile.parity === 0 ? artPalette.evenStroke : artPalette.oddStroke;
      ctx.lineWidth = Math.max(0.65, transform.radius * 0.004);
      ctx.stroke();
    }

    if (state.showCoxeter && workspace.coxeterTriangles.length) {
      ctx.strokeStyle = artPalette.coxeter;
      ctx.lineWidth = Math.max(0.45, transform.radius * 0.0018);
      ctx.globalAlpha = 0.54;
      for (const triangle of workspace.coxeterTriangles) {
        const center = transformedPoint(triangle.center);
        const vertex = transformedPoint(triangle.vertex);
        const midpoint = transformedPoint(triangle.edgeMidpoint);
        drawLineGeodesic(ctx, center, vertex, transform, artPalette.coxeter, ctx.lineWidth);
        drawLineGeodesic(ctx, vertex, midpoint, transform, artPalette.coxeter, ctx.lineWidth);
        drawLineGeodesic(ctx, midpoint, center, transform, artPalette.coxeter, ctx.lineWidth);
      }
      ctx.globalAlpha = 1;
    }

    if (state.showDual && workspace.dualEdges.length) {
      for (const edge of workspace.dualEdges) {
        drawLineGeodesic(
          ctx,
          transformedPoint(edge.start),
          transformedPoint(edge.end),
          transform,
          artPalette.dual,
          Math.max(0.8, transform.radius * 0.003)
        );
      }
    }

    const selected = selectedTile();
    if (selected) {
      const selectedVertices = selected.vertices.map(transformedPoint);
      ctx.beginPath();
      traceTilePath(ctx, selectedVertices, transform);
      ctx.strokeStyle = colors.hyperbolic;
      ctx.lineWidth = Math.max(1.8, transform.radius * 0.008);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(transform.centerX, transform.centerY, transform.radius, 0, Math.PI * 2);
    ctx.strokeStyle = artPalette.boundary;
    ctx.lineWidth = Math.max(1.4, transform.radius * 0.006);
    ctx.stroke();

    const origin = transform.point(transformedPoint({ x: 0, y: 0 }));
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = colors.hyperbolic;
    ctx.fill();
  }

  function drawText(ctx, text, x, y, color, size, align) {
    ctx.fillStyle = color;
    ctx.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
  }

  function chartFrame(ctx, x, y, width, height, title, colors) {
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, width, height);
    drawText(ctx, title, x, y - 8, colors.text, 12, 'left');
  }

  function renderTelemetry() {
    if (!workspace || !els.telemetryCanvas) return;
    const geometry = resizeCanvas(els.telemetryCanvas);
    const ctx = geometry.ctx;
    const width = geometry.cssWidth;
    const height = geometry.cssHeight;
    const colors = cssPalette();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);

    const padLeft = width < 560 ? 44 : 58;
    const padRight = 18;
    const padTop = 28;
    const gap = 22;
    const panelCount = 3;
    const panelHeight = Math.max(62, (height - padTop - gap * (panelCount - 1) - 18) / panelCount);
    const panelWidth = width - padLeft - padRight;
    const rings = workspace.ringStats.filter((ring) => ring.count > 0);
    if (!rings.length) return;

    const growthY = padTop;
    chartFrame(ctx, padLeft, growthY, panelWidth, panelHeight, 'Tile count by reflection ring, logarithmic scale', colors);
    const maxDepth = Math.max(...rings.map((ring) => ring.depth), 1);
    const logMax = Math.log10(Math.max(...rings.map((ring) => ring.count)) + 1);
    function growthPoint(ring) {
      return {
        x: padLeft + (ring.depth / maxDepth) * panelWidth,
        y: growthY + panelHeight - (Math.log10(ring.count + 1) / logMax) * panelHeight
      };
    }
    ctx.beginPath();
    rings.forEach((ring, index) => {
      const p = growthPoint(ring);
      if (index === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = colors.count;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    for (const ring of rings) {
      const p = growthPoint(ring);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = colors.count;
      ctx.fill();
      drawText(ctx, String(ring.count), p.x + 5, p.y - 5, colors.muted, 10, 'left');
    }

    const areaY = growthY + panelHeight + gap;
    chartFrame(ctx, padLeft, areaY, panelWidth, panelHeight, 'Area decay toward boundary versus constant hyperbolic area', colors);
    const radiusMin = 0;
    const radiusMax = Math.max(...rings.map((ring) => ring.maxVertexRadius), 1e-6);
    function areaPoint(ring) {
      return {
        x: padLeft + ((ring.maxVertexRadius - radiusMin) / Math.max(radiusMax - radiusMin, 1e-9)) * panelWidth,
        y: areaY + panelHeight - clamp(ring.normalizedEuclideanArea, 0, 1.05) * panelHeight
      };
    }
    ctx.beginPath();
    rings.forEach((ring, index) => {
      const p = areaPoint(ring);
      if (index === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = colors.euclidean;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    for (const ring of rings) {
      const p = areaPoint(ring);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = colors.euclidean;
      ctx.fill();
    }
    const hyperbolicY = areaY;
    ctx.beginPath();
    ctx.moveTo(padLeft, hyperbolicY);
    ctx.lineTo(padLeft + panelWidth, hyperbolicY);
    ctx.strokeStyle = colors.hyperbolic;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawText(ctx, 'constant hyperbolic area', padLeft + 8, hyperbolicY + 15, colors.hyperbolic, 10, 'left');
    drawText(ctx, 'boundary radius', padLeft + panelWidth - 88, areaY + panelHeight + 15, colors.muted, 10, 'left');

    const gaussY = areaY + panelHeight + gap;
    chartFrame(ctx, padLeft, gaussY, panelWidth, panelHeight, 'Gauss-Bonnet curvature breakdown', colors);
    const geometryFacts = workspace.geometry;
    const maxAngle = geometryFacts.euclideanAngleSum;
    const barWidth = Math.min(110, panelWidth / 5);
    const bars = [
      { label: 'flat sum', value: geometryFacts.euclideanAngleSum, color: colors.muted },
      { label: 'actual sum', value: geometryFacts.angleSum, color: colors.euclidean },
      { label: 'defect area', value: geometryFacts.gaussBonnetArea, color: colors.hyperbolic }
    ];
    bars.forEach((bar, index) => {
      const x = padLeft + 18 + index * (barWidth + 24);
      const barHeight = (bar.value / maxAngle) * (panelHeight - 10);
      const y = gaussY + panelHeight - barHeight;
      ctx.fillStyle = bar.color;
      ctx.fillRect(x, y, barWidth, barHeight);
      drawText(ctx, bar.label, x, gaussY + panelHeight + 15, colors.muted, 10, 'left');
      drawText(ctx, formatFixed(bar.value, 3), x, y - 5, colors.text, 10, 'left');
    });
    const formulaX = padLeft + 18 + 3 * (barWidth + 24);
    drawText(ctx, `K = ${geometryFacts.curvature}`, formulaX, gaussY + panelHeight * 0.38, colors.text, 12, 'left');
    drawText(ctx, 'area = angle defect', formulaX, gaussY + panelHeight * 0.62, colors.muted, 10, 'left');
  }

  function pointInPolygon(pointValue, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
      const a = polygon[i];
      const b = polygon[j];
      const crosses = (a.y > pointValue.y) !== (b.y > pointValue.y);
      if (crosses) {
        const xAtY = ((b.x - a.x) * (pointValue.y - a.y)) / (b.y - a.y) + a.x;
        if (pointValue.x < xAtY) inside = !inside;
      }
    }
    return inside;
  }

  function transformedTileSamples(tile) {
    const transformedVertices = tile.vertices.map(transformedPoint);
    const polygon = [];
    for (let i = 0; i < transformedVertices.length; i += 1) {
      const start = transformedVertices[i];
      const end = transformedVertices[(i + 1) % transformedVertices.length];
      const samples = engine.sampleGeodesic(start, end, POINTER_HIT_SAMPLES);
      for (let j = 0; j < samples.length - 1; j += 1) polygon.push(samples[j]);
    }
    return polygon;
  }

  function findTileAt(diskPoint) {
    if (!workspace) return null;
    let nearest = null;
    let nearestDistance = Infinity;
    for (const tile of workspace.tiles) {
      const center = transformedPoint(tile.center);
      const centerDistance = Math.hypot(center.x - diskPoint.x, center.y - diskPoint.y);
      if (centerDistance < nearestDistance) {
        nearestDistance = centerDistance;
        nearest = tile;
      }
      const polygon = transformedTileSamples(tile);
      if (pointInPolygon(diskPoint, polygon)) return tile;
    }
    return nearestDistance < 0.08 ? nearest : null;
  }

  function diskPointFromEvent(event) {
    const rect = els.diskCanvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const transform = screenTransform(width, height);
    const x = ((event.clientX - rect.left) - transform.centerX) / transform.radius;
    const y = -((event.clientY - rect.top) - transform.centerY) / transform.radius;
    return { x, y };
  }

  function inspectAtEvent(event) {
    const diskPoint = diskPointFromEvent(event);
    if (engine.abs2(diskPoint) >= 1) return;
    const tile = findTileAt(diskPoint);
    if (tile && tile.index !== state.selectedTileIndex) {
      state.selectedTileIndex = tile.index;
      updateMeasurements();
      scheduleRender();
      scheduleAutosave();
    }
  }

  function clampPan() {
    const radius = engine.absC(state.pan);
    if (radius > MAX_PAN_RADIUS) {
      state.pan = engine.scale(state.pan, MAX_PAN_RADIUS / radius);
    }
    if (!Number.isFinite(state.pan.x) || !Number.isFinite(state.pan.y)) {
      state.pan = { x: 0, y: 0 };
    }
  }

  function updatePanFromDrag(event) {
    if (!dragSession) return;
    const current = diskPointFromEvent(event);
    const delta = {
      x: current.x - dragSession.startDisk.x,
      y: current.y - dragSession.startDisk.y
    };
    const unrotated = engine.mul(delta, engine.expi(-dragSession.startRotation));
    const dampening = Math.max(0.18, 1 - engine.abs2(dragSession.startPan));
    const step = engine.scale(unrotated, dampening * 0.72);
    state.pan = engine.composeTranslationParameters(dragSession.startPan, step);
    clampPan();
    els.panReadout.textContent = formatComplex(state.pan);
    scheduleRender();
  }

  function panByKeyboardStep(xDirection, yDirection, largeStep) {
    const magnitude = largeStep ? 0.12 : 0.045;
    const screenStep = { x: xDirection * magnitude, y: yDirection * magnitude };
    const unrotated = engine.mul(screenStep, engine.expi(-state.rotation));
    const dampening = Math.max(0.18, 1 - engine.abs2(state.pan));
    const step = engine.scale(unrotated, dampening * 0.72);
    state.pan = engine.composeTranslationParameters(state.pan, step);
    clampPan();
    els.panReadout.textContent = formatComplex(state.pan);
    renderDisk();
    scheduleAutosave();
  }

  function cycleInspectedTile(direction) {
    if (!workspace || !workspace.tiles.length) return;
    state.selectedTileIndex = (state.selectedTileIndex + direction + workspace.tiles.length) % workspace.tiles.length;
    updateMeasurements();
    renderDisk();
    scheduleAutosave();
    const tile = selectedTile();
    setStatus(`Inspecting ${tile.id}, generation ${tile.depth}, ${tile.chirality} parity.`, false);
  }

  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const diskPoint = diskPointFromEvent(event);
    if (engine.abs2(diskPoint) >= 1) return;
    dragSession = {
      pointerId: event.pointerId,
      startDisk: diskPoint,
      startPan: { x: state.pan.x, y: state.pan.y },
      startRotation: state.rotation
    };
    els.diskCanvas.classList.add('is-dragging');
    els.diskCanvas.setPointerCapture(event.pointerId);
    inspectAtEvent(event);
  }

  function onPointerMove(event) {
    if (dragSession && event.pointerId === dragSession.pointerId) {
      updatePanFromDrag(event);
    } else {
      inspectAtEvent(event);
    }
  }

  function endPointerDrag(event) {
    if (!dragSession || event.pointerId !== dragSession.pointerId) return;
    dragSession = null;
    els.diskCanvas.classList.remove('is-dragging');
    scheduleAutosave();
  }

  function downloadText(filename, text, mimeType) {
    const blob = new Blob([text], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function exportBaseName() {
    return `hyperbolicpoincare-p${state.p}-q${state.q}-d${state.maxDepth}`;
  }

  function exportFile(kind) {
    if (!workspace) return;
    flushAutosave();
    const base = exportBaseName();
    try {
      if (kind === 'svg') {
        downloadText(`${base}.svg`, engine.exportSVG(workspace), 'image/svg+xml;charset=utf-8');
      } else if (kind === 'csv') {
        downloadText(`${base}.csv`, engine.exportCSV(workspace), 'text/csv;charset=utf-8');
      } else if (kind === 'markdown') {
        downloadText(`${base}.md`, engine.exportMarkdown(workspace), 'text/markdown;charset=utf-8');
      } else if (kind === 'json') {
        downloadText(`${base}.json`, engine.serializeWorkspace(workspace), 'application/json;charset=utf-8');
      }
      setStatus(`${kind.toUpperCase()} export generated locally.`, false);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  function handleImportFile(file) {
    if (!file) return;
    file.text().then((text) => {
      applyWorkspace(text);
    }).catch((error) => {
      setStatus(`Import failed. ${error.message}`, true);
    });
  }

  function updateOnlineState(registrationReady) {
    if (!els.offlineState) return;
    const online = navigator.onLine !== false;
    if (registrationReady) {
      els.offlineState.textContent = online ? 'Offline shell ready' : 'Offline mode active';
    } else {
      els.offlineState.textContent = online ? 'Local engine' : 'Local offline engine';
    }
    els.offlineState.classList.toggle('is-ready', Boolean(registrationReady));
  }

  function installOfflineShell() {
    const secureLocalProtocol = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    if (!secureLocalProtocol) {
      updateOnlineState(false);
      return;
    }
    if (!document.querySelector('link[rel="manifest"]')) {
      const manifest = document.createElement('link');
      manifest.rel = 'manifest';
      manifest.href = 'manifest.webmanifest';
      document.head.appendChild(manifest);
    }
    if (!('serviceWorker' in navigator)) {
      updateOnlineState(false);
      return;
    }
    navigator.serviceWorker.register('sw.js').then(() => {
      serviceWorkerReady = true;
      updateOnlineState(true);
    }).catch(() => {
      serviceWorkerReady = false;
      updateOnlineState(false);
    });
  }

  function bindEvents() {
    els.themeToggle.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      resizeAndRender();
      scheduleAutosave();
    });

    els.presetSelect.addEventListener('change', () => {
      if (els.presetSelect.value !== 'custom') applyPreset(els.presetSelect.value);
    });

    for (const control of [els.pInput, els.qInput]) {
      control.addEventListener('input', () => {
        readNumericControls();
        if (updateConstraintNote()) scheduleRebuild('Regenerating tessellation.');
        else setStatus('This Schläfli symbol is Euclidean or spherical, so the hyperbolic engine kept the last valid tessellation.', true);
      });
    }

    for (const control of [els.depthInput, els.tileCapInput]) {
      control.addEventListener('input', () => {
        readNumericControls();
        scheduleRebuild('Regenerating tessellation.');
      });
    }

    for (const control of [els.paletteSelect, els.colorModeSelect, els.showDual, els.showCoxeter]) {
      control.addEventListener('change', () => {
        readNumericControls();
        rebuildWorkspaceNow('Style updated.');
      });
    }

    document.querySelectorAll('.stepper-button').forEach((button) => {
      button.addEventListener('click', () => {
        const target = byId(button.dataset.stepTarget);
        if (!target) return;
        const next = clamp(Number(target.value) + Number(button.dataset.step), Number(target.min), Number(target.max));
        target.value = String(next);
        target.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });

    els.rotationSlider.addEventListener('input', () => {
      state.rotation = Number(els.rotationSlider.value) / 100;
      els.rotationOut.value = `${formatFixed(state.rotation, 3)} rad`;
      scheduleRender();
      scheduleAutosave();
    });

    els.resetView.addEventListener('click', () => {
      state.rotation = 0;
      state.pan = { x: 0, y: 0 };
      syncControls();
      renderDisk();
      scheduleAutosave();
      setStatus('Mobius pan and rotation reset.', false);
    });

    els.diskCanvas.addEventListener('pointerdown', onPointerDown);
    els.diskCanvas.addEventListener('pointermove', onPointerMove);
    els.diskCanvas.addEventListener('pointerup', endPointerDrag);
    els.diskCanvas.addEventListener('pointercancel', endPointerDrag);
    els.diskCanvas.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const panDirections = {
        w: [0, 1],
        a: [-1, 0],
        s: [0, -1],
        d: [1, 0]
      };
      if (Object.prototype.hasOwnProperty.call(panDirections, key)) {
        event.preventDefault();
        const directions = panDirections[key];
        panByKeyboardStep(directions[0], directions[1], event.shiftKey);
      } else if (event.key === ',' || event.key === '.') {
        event.preventDefault();
        cycleInspectedTile(event.key === ',' ? -1 : 1);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        state.rotation += event.key === 'ArrowLeft' ? -0.035 : 0.035;
        syncControls();
        renderDisk();
        scheduleAutosave();
      } else if (event.key === 'Home') {
        event.preventDefault();
        state.rotation = 0;
        state.pan = { x: 0, y: 0 };
        syncControls();
        renderDisk();
        scheduleAutosave();
      }
    });

    els.exportSvg.addEventListener('click', () => exportFile('svg'));
    els.exportCsv.addEventListener('click', () => exportFile('csv'));
    els.exportMarkdown.addEventListener('click', () => exportFile('markdown'));
    els.exportJson.addEventListener('click', () => exportFile('json'));
    els.importJson.addEventListener('click', () => els.importFile.click());
    els.importFile.addEventListener('change', () => {
      handleImportFile(els.importFile.files && els.importFile.files[0]);
      els.importFile.value = '';
    });
    els.printStudio.addEventListener('click', () => {
      flushAutosave();
      renderDisk();
      renderTelemetry();
      window.print();
    });

    window.addEventListener('resize', resizeAndRender);
    window.addEventListener('online', () => updateOnlineState(serviceWorkerReady));
    window.addEventListener('offline', () => updateOnlineState(serviceWorkerReady));
    window.addEventListener('beforeunload', flushAutosave);
    if (printMediaQuery && printMediaQuery.addEventListener) {
      printMediaQuery.addEventListener('change', () => {
        paletteCache = null;
        resizeAndRender();
      });
    }
  }

  function initialize() {
    collectElements();
    populateControls();
    const restored = restoreWorkspace();
    applyTheme();
    syncControls();
    bindEvents();
    installOfflineShell();
    rebuildWorkspaceNow(restored ? 'Restored the autosaved local workspace.' : 'Generated the default {7, 3} tessellation.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
