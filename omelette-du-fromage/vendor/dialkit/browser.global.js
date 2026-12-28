"use strict";
var DialKit = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/vanilla/index.ts
  var vanilla_exports = {};
  __export(vanilla_exports, {
    ButtonGroup: () => mountButtonGroup,
    ColorControl: () => mountColorControl,
    ControlRenderer: () => mountControlRenderer,
    DialPad: () => mountDialPad,
    DialRoot: () => DialRoot,
    DialStore: () => DialStore,
    DialTimeline: () => DialTimeline,
    EasingVisualization: () => mountEasingVisualization,
    Folder: () => mountFolder,
    ImageControl: () => mountImageControl,
    PathControl: () => mountPathControl,
    PresetManager: () => mountPresetManager,
    SegmentedControl: () => mountSegmentedControl,
    SelectControl: () => mountSelectControl,
    Slider: () => mountSlider,
    SpringControl: () => mountSpringControl,
    SpringVisualization: () => mountSpringVisualization,
    TextControl: () => mountTextControl,
    TimelineStore: () => TimelineStore,
    Toggle: () => mountToggle,
    TransitionControl: () => mountTransitionControl,
    VersionGallery: () => mountVersionGallery,
    createDialKit: () => createDialKit,
    createDialKitController: () => createDialKitController,
    createDialRoot: () => createDialRoot,
    createDialTimeline: () => createDialTimeline,
    createDialTimelineRoot: () => createDialTimelineRoot,
    easingPresets: () => easingPresets,
    formatClock: () => formatClock,
    mountButtonGroup: () => mountButtonGroup,
    mountColorControl: () => mountColorControl,
    mountControlRenderer: () => mountControlRenderer,
    mountDialPad: () => mountDialPad,
    mountEasingVisualization: () => mountEasingVisualization,
    mountFolder: () => mountFolder,
    mountImageControl: () => mountImageControl,
    mountPathControl: () => mountPathControl,
    mountPresetManager: () => mountPresetManager,
    mountSegmentedControl: () => mountSegmentedControl,
    mountSelectControl: () => mountSelectControl,
    mountShortcutListener: () => mountShortcutListener,
    mountSlider: () => mountSlider,
    mountSpringControl: () => mountSpringControl,
    mountSpringVisualization: () => mountSpringVisualization,
    mountTextControl: () => mountTextControl,
    mountTimelineToggleButton: () => mountTimelineToggleButton,
    mountToggle: () => mountToggle,
    mountTransitionControl: () => mountTransitionControl,
    mountVersionGallery: () => mountVersionGallery,
    subscribeShortcut: () => subscribeShortcut
  });

  // src/numeric.ts
  function decimalsForStep(step, min = 0, max = 0) {
    return Math.min(100, Math.max(...[step, min, max].map((value) => {
      const [coefficient, exponent = "0"] = String(value).toLowerCase().split("e");
      return Math.max(0, (coefficient.split(".")[1]?.length ?? 0) - Number(exponent));
    })));
  }
  function cleanNumber(value) {
    return Number.isSafeInteger(value) ? value : Number(value.toPrecision(14));
  }
  function roundValue(value, step, min, max) {
    const lower = min ?? -Infinity;
    const upper = max ?? Infinity;
    const clamped = Math.max(lower, Math.min(upper, value));
    if (clamped === lower || clamped === upper || !Number.isFinite(step) || step <= 0) return clamped;
    const origin = min ?? 0;
    const snapped = origin + Math.round((clamped - origin) / step) * step;
    return Math.max(lower, Math.min(upper, cleanNumber(snapped)));
  }

  // src/value-controls.ts
  var anchors = ["top left", "top", "top right", "left", "center", "right", "bottom left", "bottom", "bottom right"];
  var valueControlFields = {
    range: ["min", "max", "step", "unit"],
    angle: ["step"],
    vector: ["labels", "min", "max", "step", "unit", "linked"],
    progress: ["duration", "loop"],
    seed: ["min", "max"],
    stepper: ["min", "max", "step", "unit"],
    anchor: []
  };
  var valueControlTypes = Object.keys(valueControlFields);
  var finite = (v) => typeof v === "number" && Number.isFinite(v);
  var at = (v, index) => Array.isArray(v) ? v[index] : v;
  var vectorLabel = (c, i) => c.labels?.[i] ?? "XYZW"[i];
  var vectorUnit = (c, i) => at(c.unit, i) ?? "";
  function bounds(c, i = 0) {
    if (c.type === "progress") return { min: 0, max: 1, step: 1e-3 };
    if (c.type === "angle") return { min: 0, max: 360, step: finite(c.step) && c.step > 0 ? c.step : 1 };
    const low = at(c.min, i), high = at(c.max, i), increment = c.type === "seed" ? 1 : at(c.step, i);
    const integer = c.type === "seed" || c.type === "stepper";
    const min = finite(low) ? low : c.type === "vector" ? -1e6 : 0;
    const max = finite(high) ? high : c.type === "vector" ? 1e6 : c.type === "seed" ? 999999 : c.type === "stepper" ? 10 : 100;
    const step = finite(increment) && increment > 0 ? increment : c.type === "vector" || c.type === "range" && max - min <= 1 ? 0.01 : 1;
    if (max <= min || !Number.isFinite(max - min) || integer && ![min, max, step, max - min].every(Number.isSafeInteger)) {
      throw new RangeError(`Invalid ${c.type} limits. Expected min < max${integer ? " and integer bounds and step" : ""}.`);
    }
    if (c.type === "vector" && !finite(low)) return { min, max, step, origin: 0 };
    return { min, max, step };
  }
  function snap(v, { min, max, step, origin }) {
    if (origin === 0) {
      if (v <= min || v >= max) return v <= min ? min : max;
      return Math.max(min, Math.min(max, roundValue(v, step)));
    }
    return roundValue(v, step, min, max);
  }
  function stepAngle(degrees, step, offset) {
    const count = Math.max(1, Math.ceil(360 / step - 1e-9));
    const index = (Math.round(degrees / step) + offset) % count;
    return (index < 0 ? index + count : index) * step;
  }
  function normalizeControl(c, v) {
    switch (c.type) {
      case "anchor":
        return anchors.find((a) => a === v);
      case "range":
      case "vector": {
        const length = c.type === "range" ? 2 : c.default?.length;
        if (!Array.isArray(v) || v.length !== length || length < 2 || length > 4) return;
        const result = [];
        for (let i = 0; i < length; i++) {
          if (!finite(v[i])) return;
          result.push(snap(v[i], bounds(c, i)));
        }
        if (c.type === "range") result.sort((a, b) => a - b);
        return result;
      }
      case "angle": {
        if (!finite(v)) return;
        const degrees = (v % 360 + 360) % 360;
        return snap(degrees, bounds(c)) % 360;
      }
      default:
        return finite(v) ? snap(v, bounds(c)) : void 0;
    }
  }
  function controlInitial(c) {
    let value = c.default;
    if (value === void 0) {
      switch (c.type) {
        case "anchor":
          return "center";
        case "range":
          return [bounds(c).min, bounds(c).max];
        default:
          value = 0;
      }
    }
    const result = normalizeControl(c, value);
    if (result === void 0) throw new TypeError(`Invalid default for ${c.type} control.`);
    return result;
  }

  // src/color.ts
  var clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
  var wrapHue = (h) => (h % 360 + 360) % 360;
  var multiply = (m, v) => m.map((row) => row.reduce((n, x, i) => n + x * v[i], 0));
  var linearize = (v) => Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * ((Math.abs(v) + 0.055) / 1.055) ** 2.4;
  var encode = (v) => Math.abs(v) <= 31308e-7 ? 12.92 * v : Math.sign(v) * (1.055 * Math.abs(v) ** (1 / 2.4) - 0.055);
  var RGB_XYZ = [[0.4123907993, 0.3575843394, 0.1804807884], [0.2126390059, 0.7151686788, 0.0721923154], [0.0193308187, 0.1191947798, 0.9505321522]];
  var P3_XYZ = [[0.4865709486, 0.2656676932, 0.1982172852], [0.2289745641, 0.6917385218, 0.0792869141], [0, 0.0451133819, 1.0439443689]];
  var XYZ_RGB = [[3.2409699419, -1.5373831776, -0.4986107603], [-0.9692436363, 1.8759675015, 0.0415550574], [0.0556300797, -0.2039769589, 1.0569715142]];
  var XYZ_P3 = [[2.4934969119, -0.9313836179, -0.4027107845], [-0.8294889696, 1.7626640603, 0.0236246858], [0.0358458302, -0.0761723893, 0.956884524]];
  function rgbToColor(rgb, a = 1, space = "srgb") {
    const xyz = multiply(space === "p3" ? P3_XYZ : RGB_XYZ, rgb.map(linearize));
    const [l, m, s] = multiply([[0.819022438, 0.3619062601, -0.1288737815], [0.0329836539, 0.9292868616, 0.0361446664], [0.0481771894, 0.2642395318, 0.6335478285]], xyz).map(Math.cbrt);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const c = Math.hypot(A, B);
    return { l: clamp(L), c: c < 1e-7 ? 0 : c, h: c < 1e-7 ? 0 : wrapHue(Math.atan2(B, A) * 180 / Math.PI), a: clamp(a) };
  }
  function colorToRgb(color, space = "srgb") {
    const a = color.c * Math.cos(color.h * Math.PI / 180);
    const b = color.c * Math.sin(color.h * Math.PI / 180);
    const lms = [
      (color.l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      (color.l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      (color.l - 0.0894841775 * a - 1.291485548 * b) ** 3
    ];
    const xyz = multiply([[1.2268798734, -0.5578149966, 0.2813910502], [-0.0405757626, 1.1122868294, -0.0717110667], [-0.0763729497, -0.421493324, 1.5869240244]], lms);
    return multiply(space === "p3" ? XYZ_P3 : XYZ_RGB, xyz).map(encode);
  }
  function inGamut(color, space = "srgb") {
    return colorToRgb(color, space).every((n) => n >= -1e-5 && n <= 1.00001);
  }
  function fitGamut(color, space = "srgb") {
    if (inGamut(color, space)) return color;
    let lo = 0;
    let hi = color.c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut({ ...color, c: mid }, space)) lo = mid;
      else hi = mid;
    }
    return { ...color, c: lo };
  }
  function maxChroma(l, h, space = "srgb") {
    if (l <= 0 || l >= 1) return 0;
    return fitGamut({ l, c: 0.5, h, a: 1 }, space).c;
  }
  function colorFormat(value) {
    return /^oklch\(/i.test(value.trim()) ? "oklch" : /^color\(display-p3\s/i.test(value.trim()) ? "p3" : "hex";
  }
  var round = (v, digits = 4) => Number(v.toFixed(digits));
  function formatColor(color, format2) {
    const alpha = color.a < 1 ? ` / ${round(color.a)}` : "";
    if (format2 === "oklch") return `oklch(${round(color.l)} ${round(color.c)} ${round(color.h, 2)}${alpha})`;
    const rgb = colorToRgb(fitGamut(color, format2 === "p3" ? "p3" : "srgb"), format2 === "p3" ? "p3" : "srgb");
    if (format2 === "p3") return `color(display-p3 ${rgb.map((n) => round(clamp(n), 5)).join(" ")}${alpha})`;
    const bytes = rgb.map((n) => Math.round(clamp(n) * 255));
    if (color.a < 1) bytes.push(Math.round(color.a * 255));
    return "#" + bytes.map((n) => n.toString(16).padStart(2, "0")).join("");
  }
  var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(%|deg|grad|rad|turn)?$/i;
  function number(value, percentScale = 1, hue = false) {
    const match2 = value.match(NUMBER);
    if (!match2) return null;
    const n = parseFloat(value);
    if (!Number.isFinite(n)) return null;
    const unit = match2[1]?.toLowerCase();
    if (hue) return unit === "rad" ? n * 180 / Math.PI : unit === "turn" ? n * 360 : unit === "grad" ? n * 0.9 : !unit || unit === "deg" ? n : null;
    return unit === "%" ? n * percentScale / 100 : !unit ? n : null;
  }
  function parseCssAngle(value) {
    const degrees = number(value, 1, true);
    if (degrees === null || !Number.isFinite(degrees) || degrees !== 0 && !/[a-z]$/i.test(value)) return null;
    return degrees;
  }
  function parseColor(value) {
    const text = value.trim().toLowerCase();
    if (text === "transparent") return { l: 0, c: 0, h: 0, a: 0 };
    if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(text)) {
      let hex = text.slice(1);
      if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
      const bytes = hex.match(/../g).map((c) => parseInt(c, 16) / 255);
      return rgbToColor(bytes.slice(0, 3), bytes[3] ?? 1);
    }
    const match2 = text.match(/^(oklch|rgb|rgba|hsl|hsla|color)\(([^()]*)\)$/);
    if (!match2) return null;
    const kind = match2[1];
    let body = match2[2].trim();
    const p3 = kind === "color";
    if (p3) {
      if (!body.startsWith("display-p3 ")) return null;
      body = body.slice(11).trim();
    }
    const legacy = body.includes(",");
    if (legacy && (p3 || kind === "oklch" || body.includes("/"))) return null;
    const parts = legacy ? body.split(",").map((x) => x.trim()) : body.split(/\s*\/\s*/);
    if (!legacy && parts.length > 2) return null;
    const channels = legacy ? parts.slice(0, 3) : parts[0].split(/\s+/);
    if (channels.length !== 3 || legacy && parts.length !== 3 && parts.length !== 4) return null;
    if (legacy && kind.startsWith("rgb") && channels.some((c) => c.endsWith("%")) && !channels.every((c) => c.endsWith("%"))) return null;
    const alphaText = legacy ? parts[3] : parts[1];
    const alpha = alphaText === void 0 ? 1 : number(alphaText);
    if (alpha === null) return null;
    if (kind === "oklch") {
      const l = number(channels[0]);
      const c = number(channels[1], 0.4);
      const h = number(channels[2], 1, true);
      return l === null || c === null || h === null ? null : { l: clamp(l), c: Math.max(0, c), h: wrapHue(h), a: clamp(alpha) };
    }
    if (kind.startsWith("hsl")) {
      const h = number(channels[0], 1, true);
      const s = number(channels[1]);
      const l = number(channels[2]);
      if (h === null || s === null || l === null || !channels[1].endsWith("%") || !channels[2].endsWith("%")) return null;
      const sat = clamp(s), light = clamp(l);
      const a = sat * Math.min(light, 1 - light);
      const f = (n) => {
        const k = (n + wrapHue(h) / 30) % 12;
        return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      };
      return rgbToColor([f(0), f(8), f(4)], alpha);
    }
    const values = channels.map((c) => number(c, p3 ? 1 : 255));
    if (values.some((n) => n === null)) return null;
    return rgbToColor(values.map((n) => p3 ? n : clamp(n / 255)), alpha, p3 ? "p3" : "srgb");
  }

  // src/gradient.ts
  var DEFAULT_GRADIENT = "linear-gradient(90deg, #2b3a67, #ffcf8b)";
  function isColorValue(value) {
    return value !== "transparent" && !!(parseColor(value) || parseGradient(value));
  }
  function acceptsFill(value, allowGradient = true) {
    if (typeof value !== "string" || /^\s*url\s*\(/i.test(value)) return false;
    return !/^\s*[\w-]*gradient\s*\(/i.test(value) || allowGradient && !!parseGradient(value);
  }
  function percentage(token) {
    if (!/^(?:\d+\.?\d*|\.\d+)%$/.test(token)) return;
    const value = parseFloat(token);
    if (value <= 100) return value;
  }
  function parseCenter(text) {
    const [a, b, extra] = text.split(" ");
    if (extra) return;
    const x = (token) => token === "left" ? 0 : token === "right" ? 100 : token === "center" ? 50 : percentage(token);
    const y = (token) => token === "top" ? 0 : token === "bottom" ? 100 : token === "center" ? 50 : percentage(token);
    if ((a === "top" || a === "bottom") && (!b || ["left", "center", "right"].includes(b))) return [x(b ?? "center"), y(a)];
    const left = x(a), top = y(b ?? "center");
    if (left !== void 0 && top !== void 0) return [left, top];
  }
  function parseGradient(value) {
    if (typeof value !== "string") return;
    const match2 = /^(linear|radial|conic)-gradient\(([\s\S]+)\)$/i.exec(value.trim());
    if (!match2) return;
    const kind = match2[1].toLowerCase();
    const body = match2[2];
    const parts = [];
    let start = 0, depth = 0;
    for (let i = 0; i < body.length; i++) {
      const char = body[i];
      if (char === "(") depth++;
      if (char === ")" && --depth < 0) return;
      if (!depth && char === ",") {
        parts.push(body.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(body.slice(start).trim());
    if (depth || !parts[0]) return;
    let angle = kind === "linear" ? 180 : 0;
    let center = [50, 50];
    let shape = "ellipse";
    const header = parts[0].toLowerCase().replace(/\s+/g, " ");
    if (kind === "linear") {
      const direction = ["to top", "to right", "to bottom", "to left"].indexOf(header);
      const degrees = direction >= 0 ? direction * 90 : parseCssAngle(header);
      if (degrees !== null) {
        angle = degrees;
        parts.shift();
      }
    } else {
      const geometry = kind === "radial" ? /^(?:(circle|ellipse)(?: |$))?(?:at (.+))?$/.exec(header) : /^(?:from (\S+)(?: |$))?(?:at (.+))?$/.exec(header);
      if (geometry) {
        if (kind === "radial" && geometry[1] === "circle") shape = "circle";
        if (kind === "conic" && geometry[1]) {
          const degrees = parseCssAngle(geometry[1]);
          if (degrees === null) return;
          angle = degrees;
        }
        if (geometry[2]) {
          const position2 = parseCenter(geometry[2]);
          if (!position2) return;
          center = position2;
        }
        parts.shift();
      }
    }
    if (parts.length < 2) return;
    if (angle < 0 || angle > 360) angle = wrapHue(angle);
    const stops = [];
    let previous = 0;
    for (const [i, part] of parts.entries()) {
      const suffix = /\s+(\S+)$/.exec(part);
      const token = suffix?.[1];
      let explicit = token && token.endsWith("%") ? percentage(token) : void 0;
      if (token && kind === "conic" && explicit === void 0) {
        const degrees = parseCssAngle(token);
        if (degrees !== null) explicit = degrees / 360 * 100;
      }
      const color = explicit === void 0 ? part : part.slice(0, suffix.index);
      if (!parseColor(color)) return;
      const position2 = explicit ?? (!i ? 0 : i === parts.length - 1 ? 100 : NaN);
      if (position2 < 0 || position2 > 100) return;
      stops.push({ color, position: position2 });
      if (i && Number.isFinite(position2)) {
        const from = stops[previous].position;
        if (position2 < from) return;
        for (let j = previous + 1; j < i; j++) {
          stops[j].position = from + (position2 - from) * (j - previous) / (i - previous);
        }
        previous = i;
      }
    }
    return { kind, angle, center, shape, stops };
  }
  function stopCSS(stops) {
    return stops.map((s) => `${s.color} ${+s.position.toFixed(4)}%`).join(", ");
  }
  function rampCSS(stops) {
    return `linear-gradient(90deg, ${stopCSS(stops)})`;
  }
  function gradientCSS({ kind, angle, center, shape, stops }) {
    const origin = `at ${center[0]}% ${center[1]}%`;
    const geometry = kind === "linear" ? `${angle}deg` : kind === "radial" ? `${shape} ${origin}` : `from ${angle}deg ${origin}`;
    return `${kind}-gradient(${geometry}, ${stopCSS(stops)})`;
  }

  // src/dial-pad.ts
  var PAD_GRID_DIVISIONS = 6;
  function padGridIntersection(x, y, width, height) {
    if (width <= 0 || height <= 0) return void 0;
    const column = Math.round(x / width * PAD_GRID_DIVISIONS);
    const row = Math.round(y / height * PAD_GRID_DIVISIONS);
    if (column < 1 || column >= PAD_GRID_DIVISIONS || row < 1 || row >= PAD_GRID_DIVISIONS) return void 0;
    const target = { x: column / PAD_GRID_DIVISIONS * width, y: row / PAD_GRID_DIVISIONS * height };
    return Math.abs(x - target.x) <= 8 && Math.abs(y - target.y) <= 8 ? target : void 0;
  }
  function resolvePadAxis(config = [0, -1, 1, 0.01]) {
    const [initial, min, max, suppliedStep] = config;
    const step = suppliedStep ?? (max - min) / 200;
    if (![initial, min, max, step, max - min].every(Number.isFinite) || max <= min || step <= 0) {
      throw new RangeError("DialPad axes need finite [default, min, max, step?] values, min < max, and a positive step.");
    }
    const axis = { default: initial, min, max, step };
    axis.default = snapPadAxis(initial, axis);
    return axis;
  }
  function snapPadAxis(value, axis) {
    if (!Number.isFinite(value)) return axis.default;
    const clamped = Math.max(axis.min, Math.min(axis.max, value));
    if (clamped === axis.min || clamped === axis.max) return clamped;
    const snapped = axis.min + Math.round((clamped - axis.min) / axis.step) * axis.step;
    return Math.max(axis.min, Math.min(axis.max, Number(snapped.toPrecision(12))));
  }
  function normalizePadValue(value, config = {}) {
    const axes = { x: resolvePadAxis(config.x), y: resolvePadAxis(config.y) };
    const input = typeof value === "object" && value !== null ? value : {};
    return {
      x: typeof input.x === "number" ? snapPadAxis(input.x, axes.x) : axes.x.default,
      y: typeof input.y === "number" ? snapPadAxis(input.y, axes.y) : axes.y.default
    };
  }
  function padValueFromPoint(x, y, config = {}) {
    const horizontal = resolvePadAxis(config.x);
    const vertical = resolvePadAxis(config.y);
    return {
      x: snapPadAxis(horizontal.min + x * (horizontal.max - horizontal.min), horizontal),
      y: snapPadAxis(vertical.max - y * (vertical.max - vertical.min), vertical)
    };
  }
  function padValueFromKey(value, key, shift, config = {}) {
    const axis = key === "ArrowLeft" || key === "ArrowRight" ? "x" : key === "ArrowUp" || key === "ArrowDown" ? "y" : void 0;
    if (!axis) return void 0;
    const range = resolvePadAxis(config[axis]);
    const direction = key === "ArrowRight" || key === "ArrowUp" ? 1 : -1;
    return { ...value, [axis]: snapPadAxis(value[axis] + direction * range.step * (shift ? 10 : 1), range) };
  }

  // src/path.ts
  function isPathConfig(value) {
    return typeof value === "object" && value !== null && "type" in value && value.type === "path";
  }
  function pathSize(spec) {
    const size = (n, fallback) => typeof n === "number" && Number.isFinite(n) && n > 0 ? n : fallback;
    return { width: size(spec.width, 270), height: size(spec.height, 134) };
  }
  function parsePath(text) {
    if (typeof text !== "string") return null;
    const token = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
    const space = /[ \t\n\r]*/y;
    let at2 = 0;
    function skip() {
      space.lastIndex = at2;
      space.exec(text);
      at2 = space.lastIndex;
    }
    function number2(allowComma) {
      skip();
      if (allowComma && text[at2] === ",") {
        at2++;
        skip();
      }
      token.lastIndex = at2;
      const match2 = token.exec(text);
      if (!match2) return NaN;
      at2 = token.lastIndex;
      return Number(match2[0]);
    }
    function pair(allowComma) {
      const x = number2(allowComma);
      const y = number2(true);
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    }
    skip();
    if (text[at2++] !== "M") return null;
    const start = pair(false);
    if (!start) return null;
    const anchors2 = [{ ...start, in: start, out: start }];
    skip();
    if (text[at2] !== "C") return null;
    while (at2 < text.length) {
      const command = text[at2] === "C";
      if (command) at2++;
      const outgoing = pair(!command);
      const incoming = pair(true);
      const end = pair(true);
      if (!outgoing || !incoming || !end) return null;
      anchors2[anchors2.length - 1].out = outgoing;
      anchors2.push({ ...end, in: incoming, out: end });
      skip();
    }
    return anchors2;
  }
  function thousandths({ x, y }) {
    return { x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) };
  }
  function toPathString(points, map = thousandths) {
    const xy = (point) => {
      const { x, y } = map(point);
      return x + " " + y;
    };
    return points.map((p, i) => i === 0 ? "M " + xy(p) : "C " + xy(points[i - 1].out) + " " + xy(p.in) + " " + xy(p)).join(" ");
  }
  function normalizePath(_spec, value) {
    return typeof value === "string" && parsePath(value) ? value : void 0;
  }
  function defaultPath(spec) {
    const initial = normalizePath(spec, spec.default);
    if (initial !== void 0) return initial;
    const { width, height } = pathSize(spec);
    const point = (x, y) => ({ x: x * width, y: y * height });
    const start = point(0.06, 0.78), end = point(0.94, 0.22);
    return toPathString([
      { ...start, in: start, out: point(0.41, 0.78) },
      { ...end, in: point(0.59, 0.22), out: end }
    ]);
  }

  // src/store/shared.ts
  function pageSingleton(name, create) {
    const registry2 = globalThis;
    const key = /* @__PURE__ */ Symbol.for(`dialkit.v3.${name}`);
    return registry2[key] ?? (registry2[key] = create());
  }
  var warned = /* @__PURE__ */ new Set();
  function warnOnce(message) {
    if (warned.has(message)) return;
    warned.add(message);
    console.warn(`[dialkit] ${message}`);
  }
  function callListeners(listeners, ...args) {
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(...args);
      } catch (error) {
        console.error("[dialkit] A subscriber threw:", error);
      }
    }
  }

  // src/store/control-registry.ts
  function hasType(value, type) {
    return typeof value === "object" && value !== null && "type" in value && value.type === type;
  }
  function isSpringConfigValue(value) {
    return hasType(value, "spring");
  }
  function isEasingConfigValue(value) {
    return hasType(value, "easing");
  }
  var SPRING_DEFAULTS = {
    stiffness: 100,
    damping: 10,
    mass: 1,
    visualDuration: 0.3,
    bounce: 0.3
  };
  function isPhysicsSpring(transition) {
    return transition.type === "spring" && (transition.stiffness !== void 0 || transition.damping !== void 0 || transition.mass !== void 0);
  }
  function transitionModeOf(transition) {
    if (transition.type === "easing") return "easing";
    return isPhysicsSpring(transition) ? "advanced" : "simple";
  }
  function isValidTransition(value) {
    const finiteOrMissing = (part) => part === void 0 || typeof part === "number" && Number.isFinite(part);
    if (isEasingConfigValue(value)) {
      return typeof value.duration === "number" && Number.isFinite(value.duration) && Array.isArray(value.ease) && value.ease.length === 4 && value.ease.every(Number.isFinite);
    }
    return isSpringConfigValue(value) && [value.stiffness, value.damping, value.mass, value.visualDuration, value.bounce].every(finiteOrMissing);
  }
  function isHexColor(value) {
    return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(value);
  }
  function formatLabel(key) {
    return key.replace(/([A-Z])/g, " $1").replace(/^./, (str) => str.toUpperCase()).trim();
  }
  function inferStep(min, max) {
    const range = max - min;
    if (range <= 1) return 0.01;
    if (range <= 10) return 0.1;
    if (range <= 100) return 1;
    return 10;
  }
  function isSliderTuple(value) {
    return Array.isArray(value) && value.length <= 4 && typeof value[0] === "number";
  }
  function inferRange(value) {
    if (value >= 0 && value <= 1) return { min: 0, max: 1, step: 0.01 };
    if (value >= 0 && value <= 10) return { min: 0, max: value * 3 || 10, step: 0.1 };
    if (value >= 0 && value <= 100) return { min: 0, max: value * 3 || 100, step: 1 };
    if (value >= 0) return { min: 0, max: value * 3 || 1e3, step: 10 };
    return { min: value * 3, max: -value * 3, step: 1 };
  }
  function sliderRange(value, report) {
    const isFinite = (part) => typeof part === "number" && Number.isFinite(part);
    const raw = typeof value === "number" ? [value] : value;
    const seed = isFinite(raw[0]) ? raw[0] : 0;
    const inferred = inferRange(seed);
    if (typeof value === "number") return { initial: seed, ...inferred };
    let min = isFinite(raw[1]) ? raw[1] : inferred.min;
    let max = isFinite(raw[2]) ? raw[2] : inferred.max;
    if (!isFinite(raw[1]) || !isFinite(raw[2])) report?.("needs a finite min and max, so its range was inferred");
    if (min > max) {
      [min, max] = [max, min];
      report?.("has min above max, so they were swapped");
    } else if (min === max) {
      max = min + 1;
      report?.(`has an empty range, so ${min}-${max} is used`);
    }
    const explicitStep = raw[3];
    const validStep = isFinite(explicitStep) && explicitStep > 0;
    if (explicitStep !== void 0 && !validStep) report?.("needs a positive step, so one was inferred");
    const initial = Math.max(min, Math.min(max, seed));
    if (initial !== seed) report?.(`has default ${seed} outside ${min}-${max}, so ${initial} is used`);
    return { initial, min, max, step: validStep ? explicitStep : inferStep(min, max) };
  }
  function firstOptionValue(options) {
    const first = options[0];
    if (first === void 0) return "";
    return typeof first === "string" ? first : first.value;
  }
  var stringOrNothing = (value) => typeof value === "string" ? value : void 0;
  var define = (definition) => definition;
  function valueControl(type) {
    return {
      type,
      fields: ["default", ...valueControlFields[type]],
      matches: (v) => hasType(v, type),
      meta: (spec) => ({ spec }),
      defaultValue: controlInitial,
      coerce(value, { spec }) {
        return spec && spec.type !== "monitor" ? normalizeControl(spec, value) : void 0;
      }
    };
  }
  var CONTROL_DEFINITIONS = [
    // A range tuple [default, min, max, step?], or a single number with an inferred range.
    define({
      type: "slider",
      matches: (value) => isSliderTuple(value) || typeof value === "number",
      meta(config, { path, shortcut }) {
        const { min, max, step } = sliderRange(config, (problem) => warnOnce(`Slider "${path}" ${problem}.`));
        return { min, max, step, shortcut };
      },
      defaultValue: (config) => sliderRange(config).initial,
      coerce(value, control) {
        if (typeof value !== "number" || !Number.isFinite(value)) return void 0;
        return roundValue(value, control.step ?? 0, control.min, control.max);
      }
    }),
    define({
      type: "toggle",
      matches: (value) => typeof value === "boolean",
      meta: (_config, { shortcut }) => ({ shortcut }),
      defaultValue: (config) => config,
      coerce: (value) => typeof value === "boolean" ? value : void 0
    }),
    define({
      type: "transition",
      matches: (value) => isSpringConfigValue(value) || isEasingConfigValue(value),
      defaultValue: (config) => config,
      coerce: (value) => isValidTransition(value) ? value : void 0
    }),
    // A button: it holds its own declaration and takes no writes.
    define({
      type: "action",
      matches: (value) => hasType(value, "action"),
      fields: ["label"],
      meta: (config, { label }) => ({ label: config.label || label }),
      defaultValue: (config) => config
    }),
    // Without an options array a `type: 'select'` object is a folder.
    define({
      type: "select",
      matches: (value) => hasType(value, "select") && "options" in value && Array.isArray(value.options),
      fields: ["options", "default"],
      meta: (config) => ({ options: config.options }),
      defaultValue: (config) => config.default ?? firstOptionValue(config.options),
      coerce(value, control) {
        if (typeof value !== "string") return void 0;
        const options = control.options ?? [];
        return options.some((option) => (typeof option === "string" ? option : option.value) === value) ? value : void 0;
      }
    }),
    define({
      type: "color",
      matches: (value) => hasType(value, "color") || hasType(value, "gradient") || typeof value === "string" && isColorValue(value),
      fields: ["default", "allowGradient"],
      meta: (config) => typeof config === "object" && config.type === "color" && config.allowGradient === false ? { allowGradient: false } : {},
      defaultValue: (config) => {
        if (typeof config === "string") return config;
        const value = config.default ?? (config.type === "gradient" ? DEFAULT_GRADIENT : "#000000");
        if (!acceptsFill(value, config.type !== "color" || config.allowGradient !== false)) {
          throw new TypeError("Invalid color or gradient default.");
        }
        return value;
      },
      coerce(value, control) {
        return acceptsFill(value, control.allowGradient) ? value : void 0;
      }
    }),
    define({
      type: "image",
      matches: (value) => hasType(value, "image"),
      fields: ["options", "default"],
      meta: (config) => ({ options: config.options }),
      defaultValue: (config) => config.default ?? firstOptionValue(config.options ?? []),
      coerce: stringOrNothing
    }),
    define({
      type: "text",
      matches: (value) => hasType(value, "text") || typeof value === "string",
      fields: ["default", "placeholder"],
      meta: (config) => typeof config === "string" ? {} : { placeholder: config.placeholder },
      defaultValue: (config) => typeof config === "string" ? config : config.default ?? "",
      coerce: stringOrNothing
    }),
    define({
      type: "path",
      matches: isPathConfig,
      fields: ["default", "width", "height", "canvas"],
      meta: (pathConfig) => ({ pathConfig }),
      defaultValue: defaultPath,
      coerce: (value, { pathConfig }) => pathConfig && normalizePath(pathConfig, value)
    }),
    ...valueControlTypes.map(valueControl),
    define({
      type: "monitor",
      matches: (v) => hasType(v, "monitor"),
      fields: ["read", "min", "max", "interval", "decimals", "unit"],
      meta: (spec) => ({ spec }),
      // Display only. The config compiler leaves this out of the value tree.
      defaultValue: () => 0
    }),
    define({
      type: "pad",
      matches: (value) => hasType(value, "pad"),
      fields: ["x", "y", "labels"],
      meta: (config) => ({ pad: config }),
      defaultValue: (config) => normalizePadValue(void 0, config),
      coerce(value, control) {
        if (!value || typeof value !== "object" || !("x" in value) || !("y" in value) || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return void 0;
        return normalizePadValue(value, control.pad);
      }
    })
  ];
  var DEFINITIONS_BY_TYPE = new Map(
    CONTROL_DEFINITIONS.map((definition) => [definition.type, definition])
  );
  function controlDefinitionFor(value) {
    if (Array.isArray(value) && !isSliderTuple(value)) return void 0;
    return CONTROL_DEFINITIONS.find((definition) => definition.matches(value));
  }
  function controlDefinition(type) {
    return DEFINITIONS_BY_TYPE.get(type);
  }
  function takesWrites(control) {
    return controlDefinition(control.type)?.coerce !== void 0;
  }
  function coerceControlValue(value, control) {
    return controlDefinition(control.type)?.coerce?.(value, control);
  }

  // src/store/values.ts
  function cloneDialValue(value) {
    if (Array.isArray(value)) return value.map(cloneDialValue);
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, cloneDialValue(nested)])
    );
  }
  function sameDialValue(previous, next) {
    if (Object.is(previous, next)) return true;
    if (typeof previous !== "object" || typeof next !== "object" || previous === null || next === null) return false;
    const previousKeys = Object.keys(previous);
    if (previousKeys.length !== Object.keys(next).length) return false;
    return previousKeys.every((key) => key in next && sameDialValue(previous[key], next[key]));
  }
  function reconcileValues(defaultValues, previousValues, controlsByPath2, previousDefaults) {
    const entries = Object.entries(defaultValues);
    for (const entry of entries) {
      const [path, defaultValue] = entry;
      entry[1] = cloneDialValue(preservedValue(
        previousValues[path],
        defaultValue,
        controlsByPath2.get(path),
        previousDefaults?.[path]
      ));
    }
    return Object.fromEntries(entries);
  }
  function reconcilePresets(presets, defaultValues, controlsByPath2, previousDefaults) {
    return presets.map((preset) => ({
      ...preset,
      values: reconcileValues(defaultValues, preset.values, controlsByPath2, previousDefaults)
    }));
  }
  function preservedValue(existingValue, defaultValue, control, previousDefault) {
    if (existingValue === void 0 || !control || sameDialValue(existingValue, defaultValue) || previousDefault !== void 0 && sameDialValue(existingValue, previousDefault)) {
      return defaultValue;
    }
    return coerceControlValue(existingValue, control) ?? defaultValue;
  }

  // src/store/changes.ts
  var revisions = /* @__PURE__ */ pageSingleton("valueRevisions", () => /* @__PURE__ */ new WeakMap());
  function publishValues(values, paths) {
    const previous = revisions.get(values);
    const sequence = (previous?.sequence ?? 0) + 1;
    const revision = {
      values,
      sequence,
      paths,
      lastEdit: paths ? sequence : previous?.lastEdit ?? 0,
      differences: paths ? previous?.differences : void 0
    };
    revisions.set(values, revision);
    return revision;
  }
  function revisionOf(values) {
    let revision = revisions.get(values);
    if (!revision) {
      revision = { values, sequence: 0, lastEdit: 0 };
      revisions.set(values, revision);
    }
    return revision;
  }
  function editedPaths(previous, next) {
    return previous.values === next.values && previous.sequence + 1 === next.sequence ? next.paths : void 0;
  }
  function overwritten(previous) {
    return revisionOf(previous.values).lastEdit > previous.sequence;
  }
  function hasChanges(revision, baseline) {
    const { values, sequence, paths } = revision;
    const index = revision.differences ?? (revision.differences = /* @__PURE__ */ new WeakMap());
    let diff = index.get(baseline);
    if (diff?.sequence === sequence) return diff.paths.size > 0;
    if (diff && paths && diff.sequence + 1 === sequence) {
      for (const path of paths) {
        if (sameDialValue(values[path], baseline[path])) diff.paths.delete(path);
        else diff.paths.add(path);
      }
      diff.sequence = sequence;
    } else {
      diff = { sequence, paths: /* @__PURE__ */ new Set() };
      for (const path of Object.keys(values)) {
        if (!sameDialValue(values[path], baseline[path])) diff.paths.add(path);
      }
      index.set(baseline, diff);
    }
    return diff.paths.size > 0;
  }

  // src/store/config.ts
  var isFolderConfig = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
  function parseConfig(config, shortcuts, currentConfig) {
    const defaultValues = {};
    const controlsByPath2 = /* @__PURE__ */ new Map();
    const visit = (config2, prefix, parents) => {
      const controls2 = [];
      for (const [key, value] of Object.entries(config2)) {
        if (key === "_collapsed") continue;
        if (key.includes(".")) {
          warnOnce(`Key "${key}" contains ".", which also separates nested paths, so it can collide with a nested key.`);
        }
        const path = prefix ? `${prefix}.${key}` : key;
        const label = formatLabel(key);
        const definition = controlDefinitionFor(value);
        if (definition) {
          const control = {
            type: definition.type,
            path,
            label,
            ...definition.meta?.(value, { path, label, shortcut: shortcuts?.[path] })
          };
          if (definition.fields && typeof value === "object" && value !== null) {
            const ignored = Object.keys(value).filter((field) => field !== "type" && !definition.fields.includes(field));
            if (ignored.length) {
              warnOnce(`"${path}" has type "${control.type}", so it is a control and ${ignored.join(", ")} ignored. Rename its "type" key if it should be a folder.`);
            }
          }
          if (control.spec?.type === "monitor" && currentConfig) {
            const keys = [...parents, key];
            control.spec = { ...control.spec, read: () => {
              let latest = currentConfig();
              for (const part of keys) latest = latest?.[part];
              return latest?.read?.() ?? NaN;
            } };
          }
          controls2.push(control);
          controlsByPath2.set(path, control);
          if (control.type !== "monitor") defaultValues[path] = cloneDialValue(definition.defaultValue(value));
        } else if (Array.isArray(value)) {
          warnOnce(`"${path}" is an array but not a [default, min, max, step?] tuple, so it was skipped.`);
        } else if (isFolderConfig(value)) {
          const defaultOpen = "_collapsed" in value ? !value._collapsed : true;
          const control = { type: "folder", path, label, defaultOpen, children: visit(value, path, [...parents, key]) };
          controls2.push(control);
          controlsByPath2.set(path, control);
        }
      }
      return controls2;
    };
    const controls = visit(config, "", []);
    return { controls, defaultValues, controlsByPath: controlsByPath2 };
  }
  function resolveDialValues(config, flatValues) {
    return resolveConfigValues(config, flatValues, "");
  }
  function resolveSnapshot(config, revision, previous) {
    const flat = revision.values;
    const paths = previous && editedPaths(previous.revision, revision);
    if (previous && paths && paths.every((path) => previous.locations.get(path))) {
      const values2 = { ...previous.values };
      for (const path of paths) {
        const keys = previous.locations.get(path);
        let before = previous.values;
        let after = values2;
        for (let i = 0; i < keys.length - 1; i++) {
          const key = keys[i];
          before = before[key];
          if (after[key] === before) after[key] = { ...before };
          after = after[key];
        }
        after[keys[keys.length - 1]] = flat[path];
      }
      return { revision, values: values2, locations: previous.locations };
    }
    const locations = previous?.locations ?? /* @__PURE__ */ new Map();
    const values = resolveConfigValues(config, flat, "", previous ? void 0 : locations);
    return { revision, values, locations };
  }
  function flattenDialValueUpdates(config, updates) {
    const values = {};
    if (typeof updates === "object" && updates !== null) {
      flattenConfigUpdates(config, updates, "", values);
    }
    return values;
  }
  function resolveConfigValues(config, flatValues, prefix, locations, parents = []) {
    const result = {};
    for (const [key, configValue] of Object.entries(config)) {
      if (key === "_collapsed") continue;
      const path = prefix ? `${prefix}.${key}` : key;
      const definition = controlDefinitionFor(configValue);
      if (definition) {
        if (definition.type === "monitor") continue;
        result[key] = flatValues[path] ?? definition.defaultValue(configValue);
        if (locations) locations.set(path, locations.has(path) ? null : [...parents, key]);
      } else if (isFolderConfig(configValue)) {
        result[key] = resolveConfigValues(configValue, flatValues, path, locations, locations ? [...parents, key] : parents);
      }
    }
    return result;
  }
  function flattenConfigUpdates(config, updates, prefix, values) {
    for (const [key, nextValue] of Object.entries(updates)) {
      if (key === "_collapsed" || !Object.prototype.hasOwnProperty.call(config, key)) continue;
      const configValue = config[key];
      if (nextValue === void 0) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      const definition = controlDefinitionFor(configValue);
      if (definition) {
        if (definition.coerce) values[path] = nextValue;
      } else if (isFolderConfig(configValue) && isFolderConfig(nextValue)) {
        flattenConfigUpdates(configValue, nextValue, path, values);
      }
    }
  }
  function configSignature(config) {
    try {
      return JSON.stringify(config);
    } catch {
      return "";
    }
  }
  function declaredControlTypes(controls) {
    return new Map([...controls].filter(([, control]) => control.type !== "folder").map(([path, control]) => [path, control.type]));
  }
  function sameDeclaration(released, controls) {
    if (!released) return false;
    const paths = [...controls].filter(([, control]) => control.type !== "folder").map(([path]) => path);
    const shared = paths.filter((path) => released.has(path));
    if (!shared.length || shared.some((path) => released.get(path) !== controls.get(path)?.type)) return false;
    return shared.length === paths.length || shared.length === released.size;
  }

  // src/store/persistence.ts
  function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function resolvePersistConfig(id, name, options) {
    const { persist } = options;
    if (!persist) return null;
    const settings = typeof persist === "object" ? persist : {};
    let key = settings.key;
    let legacyKey;
    if (!key) {
      if (options.retainOnUnmount === false) {
        warnOnce(`Panel "${name}" uses persist without an id, so it saves under its name. Pass a stable id to keep two "${name}" panels apart.`);
        key = `dialkit:${name}`;
        if (options.legacyId) legacyKey = `dialkit:${options.legacyId}`;
      } else {
        key = `dialkit:${id}`;
      }
    }
    return {
      key,
      storage: settings.storage ?? "localStorage",
      presets: settings.presets ?? true,
      legacyKey
    };
  }
  function getStorage(kind) {
    if (typeof globalThis === "undefined" || !("window" in globalThis)) {
      return null;
    }
    try {
      return kind === "sessionStorage" ? globalThis.window?.sessionStorage ?? null : globalThis.window?.localStorage ?? null;
    } catch {
      return null;
    }
  }
  function moveLegacyData(storage, config) {
    const legacyKey = config.legacyKey;
    const raw = legacyKey ? storage.getItem(legacyKey) : null;
    if (!legacyKey || !raw) return null;
    try {
      storage.setItem(config.key, raw);
      const thumbnails = storage.getItem(`${legacyKey}:thumbnails`);
      if (thumbnails) storage.setItem(`${config.key}:thumbnails`, thumbnails);
      storage.removeItem(legacyKey);
      storage.removeItem(`${legacyKey}:thumbnails`);
    } catch {
    }
    return raw;
  }
  var PanelStorage = class {
    constructor() {
      /** Storage keys holding data from a newer DialKit, which this one must not overwrite. */
      this.frozenKeys = /* @__PURE__ */ new Set();
      this.listening = false;
      // The live record is replaced on re-registration, version loads and
      // cross-tab adoption. Metadata changes always rebuild this prefix too.
      this.savedVersions = /* @__PURE__ */ new WeakMap();
    }
    /** What is saved for a panel, in a shape this version understands. Null when there is nothing usable. */
    load(config) {
      const storage = getStorage(config.storage);
      if (!storage) return null;
      try {
        const raw = storage.getItem(config.key) ?? moveLegacyData(storage, config);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!isRecord(parsed)) return null;
        if (parsed.version !== 1) {
          if (typeof parsed.version === "number" && parsed.version > 1) {
            this.frozenKeys.add(config.key);
            warnOnce(`"${config.key}" was saved by a newer DialKit, so it is being left alone and changes stay in memory.`);
          }
          return null;
        }
        const values = isRecord(parsed.values) ? parsed.values : void 0;
        const presets = config.presets && Array.isArray(parsed.presets) ? parsed.presets.filter((preset) => isRecord(preset) && typeof preset.id === "string" && typeof preset.name === "string" && isRecord(preset.values)) : [];
        return {
          version: 1,
          values,
          baseValues: config.presets && isRecord(parsed.baseValues) ? parsed.baseValues : values,
          presets,
          activePresetId: presets.some((preset) => preset.id === parsed.activePresetId) ? parsed.activePresetId : null,
          baseName: config.presets && typeof parsed.baseName === "string" ? parsed.baseName : void 0,
          defaults: isRecord(parsed.defaults) ? parsed.defaults : void 0
        };
      } catch {
        return null;
      }
    }
    save(config, panel, edit = false) {
      if (!edit) this.savedVersions.delete(panel.values);
      if (this.frozenKeys.has(config.key)) return;
      const storage = getStorage(config.storage);
      if (!storage) return;
      let prefix = this.savedVersions.get(panel.values);
      if (!prefix) {
        const state = { version: 1, defaults: panel.defaults };
        if (config.presets) {
          state.baseValues = panel.baseValues ?? panel.values;
          state.presets = panel.presets ?? [];
          state.activePresetId = panel.activePresetId ?? null;
          if (panel.baseName) state.baseName = panel.baseName;
        }
        prefix = JSON.stringify(state).slice(0, -1);
        if (!config.presets || panel.baseValues) this.savedVersions.set(panel.values, prefix);
      }
      const text = `${prefix},"values":${JSON.stringify(panel.values)}}`;
      try {
        storage.setItem(config.key, text);
      } catch {
        try {
          storage.removeItem(`${config.key}:thumbnails`);
          storage.setItem(config.key, text);
        } catch {
          this.savedVersions.delete(panel.values);
          warnOnce(`Couldn't save "${config.key}" to ${config.storage}, so recent changes only exist in memory.`);
        }
      }
    }
    /** Whether a storage event is another tab writing the slot `config` names. */
    wroteTo(event, config) {
      return event.key === config.key && event.storageArea === getStorage(config.storage);
    }
    /** Starts hearing other tabs' writes. Only the first listener is attached, and only where there is a window. */
    listenToOtherTabs(listener) {
      if (this.listening) return;
      const target = globalThis;
      if (typeof target.window?.addEventListener !== "function") return;
      this.listening = true;
      target.window.addEventListener("storage", listener);
    }
  };

  // src/store/shortcuts.ts
  function findShortcutTarget(sources, key, modifier) {
    for (const { panel, controls } of sources) {
      for (const [path, shortcut] of Object.entries(panel.shortcuts)) {
        if (!shortcut.key) continue;
        if (shortcut.key.toLowerCase() !== key.toLowerCase()) continue;
        const scMod = shortcut.modifier ?? void 0;
        if (scMod !== modifier) continue;
        const control = controls.get(path);
        if (control) {
          return { panelId: panel.id, path, control };
        }
      }
    }
    return null;
  }
  function findScrollOnlyTargets(sources) {
    const results = [];
    for (const { panel, controls } of sources) {
      for (const [path, shortcut] of Object.entries(panel.shortcuts)) {
        if ((shortcut.interaction ?? "scroll") !== "scroll-only") continue;
        const control = controls.get(path);
        if (control) {
          results.push({ panelId: panel.id, path, control, shortcut });
        }
      }
    }
    return results;
  }
  function warnShortcutConflicts(sources, id, shortcuts) {
    const panels2 = [...sources].map((source) => source.panel);
    for (const [path, shortcut] of Object.entries(shortcuts ?? {})) {
      if (!shortcut.key) continue;
      for (const panel of panels2) {
        for (const [otherPath, other] of Object.entries(panel.shortcuts)) {
          if (panel.id === id && otherPath === path) continue;
          if (other.key?.toLowerCase() === shortcut.key.toLowerCase() && other.modifier === shortcut.modifier) {
            warnOnce(`Shortcut "${shortcut.key}" is used by both "${otherPath}" and "${path}"; the first registered wins.`);
          }
        }
      }
    }
  }

  // src/store/store.ts
  var EMPTY_VALUES = Object.freeze({});
  var DialStoreClass = class {
    constructor() {
      /** All panel state, by id. */
      this.records = /* @__PURE__ */ new Map();
      /** Registered panels in registration order, which is the order shortcuts resolve in. */
      this.registered = /* @__PURE__ */ new Set();
      /** Persisting panels in the order they began to, which is the order another tab's write reaches them in. */
      this.persisting = /* @__PURE__ */ new Set();
      /** State of panels unregistered in the current task, in release order, held out of
       * sight until a re-registration takes it back or the microtask drops it. */
      this.released = /* @__PURE__ */ new Map();
      this.nextPanelOrder = 0;
      // Subscriptions are not panel state: a subscriber can arrive before its panel and
      // outlive it, so these stay keyed by id whatever happens to the record.
      this.listeners = /* @__PURE__ */ new Map();
      this.actionListeners = /* @__PURE__ */ new Map();
      this.globalListeners = /* @__PURE__ */ new Set();
      this.panelOpenListeners = /* @__PURE__ */ new Set();
      this.panelMoveListeners = /* @__PURE__ */ new Set();
      this.panelsSnapshot = [];
      this.standardPanelsSnapshot = [];
      this.timelinePanelsSnapshot = [];
      this.storage = new PanelStorage();
      /** Another tab saved this panel: show its state rather than overwrite it on our next write. */
      this.handleStorageEvent = (event) => {
        if (event.newValue === null) return;
        for (const record of this.persisting) {
          if (!record.persist || !this.storage.wroteTo(event, record.persist)) continue;
          const persisted = this.loadPersisted(record);
          if (persisted) this.adoptPersisted(record, persisted);
        }
      };
    }
    registerPanel(id, name, config, shortcuts, options = {}) {
      const { controls, controlsByPath: controlsByPath2, defaultValues } = parseConfig(config, shortcuts, options.currentConfig);
      this.restoreReleased(id, name, options, controlsByPath2);
      const record = this.record(id);
      if (record.order === void 0) record.order = this.nextPanelOrder++;
      if (record.open === void 0 && options.defaultCollapsed !== void 0) {
        record.open = !options.defaultCollapsed;
      }
      const existing = record.registration;
      if (existing && existing.panel.kind !== options.kind) {
        console.warn(
          `[dialkit] Panel id "${id}" cannot be shared by a timeline and a standard panel; the most recent registration controls where it renders.`
        );
      }
      const signature = configSignature(config);
      if (existing && existing.signature !== signature) {
        warnOnce(`Panel id "${id}" is registered with different configs; the most recent one is used. Keep their configs consistent.`);
      }
      const keyChanged = this.configureRetention(record, name, options);
      const persisted = this.loadPersisted(record);
      const moved = keyChanged ? persisted : null;
      const previous = (fromMoved, fromMemory, fromStorage) => fromMoved !== void 0 ? { state: fromMoved, defaults: moved?.defaults } : fromMemory !== void 0 ? { state: fromMemory, defaults: record.defaults } : { state: fromStorage, defaults: persisted?.defaults };
      const previousValues = previous(moved?.values, record.revision?.values, persisted?.values);
      const values = reconcileValues(defaultValues, previousValues.state ?? {}, controlsByPath2, previousValues.defaults);
      const previousBaseValues = previous(moved?.baseValues, record.baseValues, persisted?.baseValues ?? persisted?.values);
      const baseValues = reconcileValues(defaultValues, previousBaseValues.state ?? {}, controlsByPath2, previousBaseValues.defaults);
      const existingPresets = previous(moved?.presets, record.presets, persisted?.presets);
      const panel = { id, name, controls, values, shortcuts: shortcuts ?? {}, kind: options.kind };
      record.registration = {
        panel,
        controls: controlsByPath2,
        count: (existing?.count ?? 0) + 1,
        signature,
        adoptsByName: Boolean(options.adoptByName)
      };
      this.registered.add(record);
      record.revision = publishValues(values);
      record.baseValues = baseValues;
      record.defaults = defaultValues;
      if (existingPresets.state) {
        record.presets = reconcilePresets(existingPresets.state, defaultValues, controlsByPath2, existingPresets.defaults);
      }
      if (moved || record.activePresetId === void 0 && persisted?.activePresetId !== void 0) {
        record.activePresetId = persisted?.activePresetId ?? null;
      }
      if (persisted?.baseName && (moved || record.baseName === void 0)) {
        record.baseName = persisted.baseName;
      }
      warnShortcutConflicts(this.sources(), id, shortcuts);
      this.persistPanel(record);
      this.notify(id);
      this.notifyGlobal();
    }
    /** Updates a registered panel. An unregistered id stays unregistered: a late
     * update must not bring back a panel nothing is left to release. */
    updatePanel(id, name, config, shortcuts, options = {}) {
      const record = this.records.get(id);
      const registration = record?.registration;
      if (!record || !registration) return;
      const existing = registration.panel;
      const { controls, controlsByPath: controlsByPath2, defaultValues } = parseConfig(config, shortcuts ?? existing.shortcuts, options.currentConfig);
      registration.signature = configSignature(config);
      const moved = this.configureRetention(record, name, options) ? this.loadPersisted(record) : null;
      const previousDefaults = record.defaults;
      const nextValues = moved?.values ? reconcileValues(defaultValues, moved.values, controlsByPath2, moved.defaults) : reconcileValues(defaultValues, existing.values, controlsByPath2, previousDefaults);
      registration.panel = { id, name, controls, values: nextValues, shortcuts: shortcuts ?? existing.shortcuts, kind: options.kind ?? existing.kind };
      registration.controls = controlsByPath2;
      record.revision = publishValues(nextValues);
      record.baseValues = moved?.baseValues ? reconcileValues(defaultValues, moved.baseValues, controlsByPath2, moved.defaults) : reconcileValues(defaultValues, record.baseValues ?? {}, controlsByPath2, previousDefaults);
      record.defaults = defaultValues;
      record.presets = moved?.presets ? reconcilePresets(moved.presets, defaultValues, controlsByPath2, moved.defaults) : reconcilePresets(record.presets ?? [], defaultValues, controlsByPath2, previousDefaults);
      if (moved) {
        record.activePresetId = moved.activePresetId ?? null;
        if (moved.baseName) record.baseName = moved.baseName;
      }
      warnShortcutConflicts(this.sources(), id, shortcuts);
      this.persistPanel(record);
      this.notify(id);
      this.notifyGlobal();
    }
    unregisterPanel(id) {
      const record = this.records.get(id);
      const registration = record?.registration;
      if (registration && registration.count > 1) {
        registration.count--;
        return;
      }
      if (record) {
        record.registration = void 0;
        this.registered.delete(record);
      }
      if (this.listeners.get(id)?.size === 0) this.listeners.delete(id);
      if (this.actionListeners.get(id)?.size === 0) this.actionListeners.delete(id);
      if (!record?.retained) this.release(id, record, registration);
      this.notifyGlobal();
    }
    /**
     * Takes an unretained panel's record out of the store at once, as a real unmount
     * needs, but only frees it after the current task's synchronous work, so a hot
     * update keeps an id-less panel's tuning. React tears effects down and runs them
     * again with the same id (Fast Refresh, StrictMode), which takes the record back by
     * id. Solid, Svelte and Vue unmount every old instance and then mount new ones with
     * new generated ids, so their adapters pass `adoptByName`: such a registration with
     * no state of its own adopts the first panel released with the same option, name and
     * kind whose controls look like the same declaration (one's paths contain the
     * other's, shared paths keep their control type, and at least one is shared), so an
     * edit that adds or removes a control keeps the rest. Several like-named panels pair
     * up in release order. A different component of the same name (a route swap, an
     * `{#if}`/`{:else}`) declares other controls and starts fresh; React, plain JS and
     * Lit never adopt by name, since their ids survive a hot update or the page reloads.
     * Unmount and remount happen in one synchronous run, and a microtask is the
     * shortest window that spans it: a remount in a later task starts fresh, while one
     * in the same run that adopts (a Svelte `{#key}`, a list item replaced by one with
     * the same controls) carries the state over. A React `key` change gets a new id and
     * starts fresh.
     */
    release(id, record, registration) {
      const held2 = {
        name: registration?.panel.name,
        kind: registration?.panel.kind,
        controlTypes: registration?.adoptsByName ? declaredControlTypes(registration.controls) : void 0,
        record
      };
      this.records.delete(id);
      this.released.delete(id);
      this.released.set(id, held2);
      queueMicrotask(() => {
        if (this.released.get(id) === held2) this.released.delete(id);
      });
    }
    restoreReleased(id, name, options, controls) {
      let releasedId = this.released.has(id) ? id : void 0;
      const own = this.records.get(id);
      if (!releasedId && options.adoptByName && !options.retainOnUnmount && !options.persist && !own?.registration && !own?.revision) {
        for (const [otherId, released] of this.released) {
          if (released.name !== name || released.kind !== options.kind || !sameDeclaration(released.controlTypes, controls)) continue;
          releasedId = otherId;
          break;
        }
      }
      const held2 = releasedId && this.released.get(releasedId);
      if (!releasedId || !held2) return;
      this.released.delete(releasedId);
      if (held2.record) {
        const { id: _id, registration: _registration, retained: _retained, explicitId: _explicitId, ...state } = held2.record;
        const returning = Object.fromEntries(Object.entries(state).filter(([, part]) => part !== void 0));
        Object.assign(this.record(id), returning);
      }
      if (releasedId !== id) callListeners(this.panelMoveListeners, releasedId, id);
    }
    /** A panel's state was adopted under a new id (see `release`), so what is keyed by its id elsewhere can follow. */
    subscribePanelMoves(listener) {
      this.panelMoveListeners.add(listener);
      return () => {
        this.panelMoveListeners.delete(listener);
      };
    }
    /** Undefined delegates the initial state to DialRoot.defaultOpen. */
    getPanelOpen(panelId) {
      return this.records.get(panelId)?.open;
    }
    isPanelOpen(panelId) {
      return this.records.get(panelId)?.open ?? true;
    }
    togglePanelOpen(panelId) {
      this.setPanelOpen(panelId, !this.isPanelOpen(panelId));
    }
    /** Applies a host component's own default; no-op once the panel has state. */
    initPanelOpen(panelId, open) {
      const record = this.records.get(panelId);
      if (!record?.registration || record.open !== void 0) return;
      record.open = open;
      this.notify(panelId);
    }
    /** Observe open requests so a containing toolkit can reveal its requested panel. */
    subscribePanelOpen(listener) {
      this.panelOpenListeners.add(listener);
      return () => {
        this.panelOpenListeners.delete(listener);
      };
    }
    setPanelOpen(panelId, open) {
      const record = this.records.get(panelId);
      if (!record?.registration) return;
      if (record.open !== open) {
        record.open = open;
        this.notify(panelId);
      }
      callListeners(this.panelOpenListeners, panelId, open);
    }
    updateValue(panelId, path, value) {
      const registration = this.records.get(panelId)?.registration;
      if (registration && this.writeValue(registration, path, value)) this.commit(panelId, [path]);
    }
    updateValues(panelId, updates) {
      const registration = this.records.get(panelId)?.registration;
      if (!registration) return;
      const changed = [];
      for (const [path, value] of Object.entries(updates)) {
        if (this.writeValue(registration, path, value)) changed.push(path);
      }
      if (changed.length) this.commit(panelId, changed);
    }
    writeValue({ panel, controls }, path, value) {
      const control = controls.get(path);
      if (!control || !takesWrites(control) || !Object.prototype.hasOwnProperty.call(panel.values, path)) return false;
      const next = coerceControlValue(value, control);
      if (next === void 0) {
        warnOnce(`Ignored a value that doesn't fit ${control.type} control "${path}".`);
        return false;
      }
      if (sameDialValue(panel.values[path], next)) return false;
      panel.values[path] = typeof next === "object" && next === value ? cloneDialValue(next) : next;
      return true;
    }
    resetValues(panelId) {
      const record = this.records.get(panelId);
      const panel = record?.registration?.panel;
      const defaults = record?.defaults;
      if (!record || !panel || !defaults) return;
      this.writeEditsToVersion(panelId);
      panel.values = cloneDialValue(defaults);
      record.baseValues = cloneDialValue(defaults);
      record.activePresetId = null;
      this.commit(panelId);
    }
    getSpringMode(panelId, path) {
      const mode = this.getTransitionMode(panelId, path);
      if (mode === "easing") return "simple";
      return mode;
    }
    getTransitionMode(panelId, path) {
      const value = this.getPanel(panelId)?.values[path];
      return isValidTransition(value) ? transitionModeOf(value) : "simple";
    }
    getValue(panelId, path) {
      return this.getPanel(panelId)?.values[path];
    }
    getValues(panelId) {
      const revision = this.records.get(panelId)?.revision;
      if (!revision) return EMPTY_VALUES;
      return revision.snapshot ?? (revision.snapshot = { ...revision.values });
    }
    getPanels(kind) {
      if (kind === "panel") return this.standardPanelsSnapshot;
      if (kind === "timeline") return this.timelinePanelsSnapshot;
      return this.panelsSnapshot;
    }
    getPanel(id) {
      return this.records.get(id)?.registration?.panel;
    }
    subscribe(panelId, listener) {
      if (!this.listeners.has(panelId)) {
        this.listeners.set(panelId, /* @__PURE__ */ new Set());
      }
      this.listeners.get(panelId).add(listener);
      return () => {
        const listeners = this.listeners.get(panelId);
        listeners?.delete(listener);
        if (listeners?.size === 0 && !this.getPanel(panelId)) {
          this.listeners.delete(panelId);
        }
      };
    }
    subscribeGlobal(listener) {
      this.globalListeners.add(listener);
      return () => this.globalListeners.delete(listener);
    }
    subscribeActions(panelId, listener) {
      if (!this.actionListeners.has(panelId)) {
        this.actionListeners.set(panelId, /* @__PURE__ */ new Set());
      }
      this.actionListeners.get(panelId).add(listener);
      return () => {
        const listeners = this.actionListeners.get(panelId);
        listeners?.delete(listener);
        if (listeners?.size === 0 && !this.getPanel(panelId)) {
          this.actionListeners.delete(panelId);
        }
      };
    }
    triggerAction(panelId, path) {
      callListeners(this.actionListeners.get(panelId), path);
    }
    saveNewPreset(panelId) {
      const names = [this.getBaseName(panelId), ...this.getPresets(panelId).map((preset) => preset.name)];
      const highest = names.reduce((max, name) => {
        const match2 = /^(?:V|Version )(\d+)$/.exec(name);
        return match2 ? Math.max(max, Number(match2[1])) : max;
      }, 1);
      return this.savePreset(panelId, `V${highest + 1}`);
    }
    /** Edits made on the selected version go with the new one; the selected version keeps what it held. */
    savePreset(panelId, name) {
      const record = this.records.get(panelId);
      const panel = record?.registration?.panel;
      if (!record || !panel) throw new Error(`Panel ${panelId} not found`);
      const id = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const preset = {
        id,
        name: this.uniqueVersionName(panelId, name),
        values: cloneDialValue(panel.values)
      };
      record.presets = [...record.presets ?? [], preset];
      record.activePresetId = id;
      this.commit(panelId);
      return id;
    }
    loadPreset(panelId, presetId) {
      const record = this.records.get(panelId);
      const panel = record?.registration?.panel;
      if (!record || !panel) return;
      const preset = (record.presets ?? []).find((p) => p.id === presetId);
      if (!preset) return;
      this.writeEditsToVersion(panelId);
      panel.values = cloneDialValue(preset.values);
      record.activePresetId = presetId;
      this.commit(panelId);
    }
    deletePreset(panelId, presetId) {
      const record = this.records.get(panelId);
      if (!record?.presets) return;
      const index = record.presets.findIndex((p) => p.id === presetId);
      if (index < 0) return;
      const previous = record.presets[index - 1];
      record.presets = record.presets.filter((_, i) => i !== index);
      if (record.activePresetId === presetId) {
        record.activePresetId = previous?.id ?? null;
        const panel = record.registration?.panel;
        const values = previous?.values ?? record.baseValues;
        if (panel && values) panel.values = cloneDialValue(values);
      }
      this.commit(panelId);
    }
    /** Rename a saved version. A null presetId renames the base version. */
    renamePreset(panelId, presetId, name) {
      const trimmed = name.trim();
      const record = this.records.get(panelId);
      if (!trimmed || !record?.revision) return;
      if (presetId === null) {
        record.baseName = this.uniqueVersionName(panelId, trimmed, null);
      } else {
        const presets = record.presets ?? [];
        if (!presets.some((p) => p.id === presetId)) return;
        const unique = this.uniqueVersionName(panelId, trimmed, presetId);
        record.presets = presets.map((p) => p.id === presetId ? { ...p, name: unique } : p);
      }
      this.commit(panelId);
    }
    /** Where a panel's saved versions persist, if they do. */
    getPresetStorage(panelId) {
      const config = this.records.get(panelId)?.persist;
      return config?.presets ? { key: config.key, storage: config.storage } : null;
    }
    /** Display name of the base version (the values before any saved preset). */
    getBaseName(panelId) {
      return this.records.get(panelId)?.baseName ?? "V1";
    }
    getPresets(panelId) {
      return this.records.get(panelId)?.presets ?? [];
    }
    getActivePresetId(panelId) {
      return this.records.get(panelId)?.activePresetId ?? null;
    }
    clearActivePreset(panelId) {
      const record = this.record(panelId);
      const panel = record.registration?.panel;
      this.writeEditsToVersion(panelId);
      if (panel && record.baseValues) panel.values = cloneDialValue(record.baseValues);
      record.activePresetId = null;
      this.commit(panelId);
    }
    /** Whether the visible values differ from what the selected version holds. */
    hasEdits(panelId) {
      const record = this.records.get(panelId);
      const held2 = this.selectedVersionValues(panelId);
      return !!record?.registration && !!record.revision && !!held2 && hasChanges(record.revision, held2);
    }
    /** The values the panel's config declares, as last registered (or as marked by `markApplied`). Read-only. */
    getDefaults(panelId) {
      return this.records.get(panelId)?.defaults;
    }
    /** Whether the panel was declared with an `id` option, which then names its call site in source. */
    hasExplicitId(panelId) {
      return this.records.get(panelId)?.explicitId ?? false;
    }
    /**
     * Values were written into the panel's source. They become its defaults and the
     * selected version's values, so the panel reads as clean for them and the hot
     * update that follows finds every version already reconciled (its previous
     * default is the new one). Other versions keep what they hold, to switch back
     * to and apply again.
     */
    markApplied(panelId, written, version = this.getActivePresetId(panelId)) {
      const record = this.records.get(panelId);
      const controls = record?.registration?.controls;
      const defaults = record?.defaults;
      if (!record || !controls || !defaults) return;
      const applied = {};
      for (const [path, value] of Object.entries(written)) {
        if (path in defaults && controls.has(path)) applied[path] = cloneDialValue(value);
      }
      record.defaults = { ...defaults, ...applied };
      if (version !== this.getActivePresetId(panelId)) {
        this.commit(panelId);
        return;
      }
      const activeId = record.activePresetId;
      const presets = record.presets;
      if (activeId && presets?.some((preset) => preset.id === activeId)) {
        record.presets = presets.map((preset) => preset.id === activeId ? { ...preset, values: { ...preset.values, ...cloneDialValue(applied) } } : preset);
      } else if (!activeId) {
        if (record.baseValues) record.baseValues = { ...record.baseValues, ...cloneDialValue(applied) };
      }
      this.commit(panelId);
    }
    /** Make the current edits part of the selected version. Leaving a version does this too. */
    keepEdits(panelId) {
      if (this.writeEditsToVersion(panelId)) this.commit(panelId);
    }
    /** `modifier` is whatever is held; only a shortcut declaring exactly it matches. */
    resolveShortcutTarget(key, modifier) {
      return findShortcutTarget(this.sources(), key, modifier);
    }
    resolveScrollOnlyTargets() {
      return findScrollOnlyTargets(this.sources());
    }
    /** The record for an id, made empty when the store has none. */
    record(id) {
      let record = this.records.get(id);
      if (!record) {
        record = { id, retained: false, explicitId: false };
        this.records.set(id, record);
      }
      return record;
    }
    /** Registered panels with their controls, in registration order. */
    *sources() {
      for (const record of this.registered) {
        if (record.registration) yield record.registration;
      }
    }
    /** What the selected version holds. Edits stay in `panel.values` until the version is left,
     * so saving them as a new version leaves this one as it was. */
    selectedVersionValues(panelId) {
      const record = this.records.get(panelId);
      const activeId = record?.activePresetId;
      return activeId ? record?.presets?.find((preset) => preset.id === activeId)?.values : record?.baseValues;
    }
    writeEditsToVersion(panelId) {
      const panel = this.getPanel(panelId);
      const held2 = this.selectedVersionValues(panelId);
      if (!panel || !held2 || sameDialValue(panel.values, held2)) return false;
      Object.assign(held2, cloneDialValue(panel.values));
      return true;
    }
    /** Publish a change: every mutation of panel, preset, or version state ends here,
     * because subscribers learn about all of them from a new snapshot object. */
    commit(panelId, paths) {
      const record = this.records.get(panelId);
      if (record) {
        const panel = record.registration?.panel;
        if (panel) record.revision = publishValues(panel.values, paths);
        this.persistPanel(record, !!paths);
      }
      this.notify(panelId);
    }
    uniqueVersionName(panelId, name, renaming) {
      const taken = new Set(this.getPresets(panelId).filter((preset) => preset.id !== renaming).map((preset) => preset.name));
      if (renaming !== null) taken.add(this.getBaseName(panelId));
      if (!taken.has(name)) return name;
      let suffix = 2;
      while (taken.has(`${name} ${suffix}`)) suffix++;
      return `${name} ${suffix}`;
    }
    /** Reports whether the panel moved to a different storage slot. Leaving `persist`
     * out of the options keeps the current setting; passing it as undefined or false
     * removes it, which is how a host drops the option. */
    configureRetention(record, name, options) {
      const previous = record.persist;
      if (options.retainOnUnmount) record.retained = true;
      record.explicitId = Boolean(options.retainOnUnmount);
      const persistConfig = resolvePersistConfig(record.id, name, options);
      if (persistConfig) {
        record.persist = persistConfig;
        record.retained = true;
        this.persisting.add(record);
        this.storage.listenToOtherTabs(this.handleStorageEvent);
      } else if ("persist" in options) {
        record.persist = void 0;
        this.persisting.delete(record);
      }
      if (options.retainOnUnmount === false && !record.persist) record.retained = false;
      return Boolean(previous && persistConfig && (previous.key !== persistConfig.key || previous.storage !== persistConfig.storage));
    }
    loadPersisted(record) {
      return record.persist ? this.storage.load(record.persist) : null;
    }
    persistPanel(record, edit = false) {
      const values = record.revision?.values;
      if (!record.persist || !values) return;
      this.storage.save(record.persist, {
        values,
        defaults: record.defaults,
        baseValues: record.baseValues,
        presets: record.presets,
        activePresetId: record.activePresetId,
        baseName: record.baseName
      }, edit);
    }
    adoptPersisted(record, persisted) {
      const { registration, defaults } = record;
      if (!registration || !defaults) {
        record.revision = void 0;
        record.baseValues = void 0;
        record.presets = void 0;
        record.activePresetId = void 0;
        record.baseName = void 0;
        return;
      }
      const { panel, controls } = registration;
      panel.values = reconcileValues(defaults, persisted.values ?? {}, controls, persisted.defaults);
      record.baseValues = reconcileValues(defaults, persisted.baseValues ?? {}, controls, persisted.defaults);
      record.presets = reconcilePresets(persisted.presets ?? [], defaults, controls, persisted.defaults);
      record.activePresetId = persisted.activePresetId ?? null;
      if (persisted.baseName) record.baseName = persisted.baseName;
      record.revision = publishValues(panel.values);
      this.notify(record.id);
    }
    notify(panelId) {
      callListeners(this.listeners.get(panelId));
    }
    notifyGlobal() {
      this.panelsSnapshot = [...this.registered].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)).flatMap((record) => record.registration?.panel ?? []);
      this.standardPanelsSnapshot = this.panelsSnapshot.filter((panel) => panel.kind !== "timeline");
      this.timelinePanelsSnapshot = this.panelsSnapshot.filter((panel) => panel.kind === "timeline");
      callListeners(this.globalListeners);
    }
  };
  var DialStore = /* @__PURE__ */ pageSingleton("DialStore", () => new DialStoreClass());
  function currentRevision(id) {
    const panel = DialStore.getPanel(id);
    const revision = panel && revisionOf(panel.values);
    return revision?.sequence ? revision : revisionOf(DialStore.getValues(id));
  }

  // src/store/binding.ts
  function serializer() {
    let last;
    return (value, fresh = false) => {
      if (fresh || !last || !Object.is(last.value, value)) {
        let text;
        try {
          text = JSON.stringify(value);
        } catch {
          text = "";
        }
        last = { value, text };
      }
      return last.text;
    };
  }
  function createPanelBinding(init) {
    return bindPanel(init).binding;
  }
  function bindPanel(init) {
    const { id } = init;
    let name = init.name;
    let config = init.config;
    let committedConfig = config;
    let options = init.options ?? {};
    let connected = false;
    let stopActions;
    let pushed;
    let cache;
    let resolvedConfig;
    const text = { config: serializer(), shortcuts: serializer(), persist: serializer() };
    function signature(fresh = false) {
      return [name, text.config(config, fresh), text.shortcuts(options.shortcuts, fresh), text.persist(options.persist, fresh)];
    }
    const storeOptions = () => ({
      currentConfig: () => committedConfig,
      retainOnUnmount: init.retainOnUnmount,
      adoptByName: init.adoptByName,
      legacyId: typeof init.legacyId === "function" ? init.legacyId(name) : init.legacyId,
      // Always an explicit key, so removing the option removes persistence.
      persist: options.persist,
      defaultCollapsed: options.defaultCollapsed,
      kind: init.kind
    });
    function stage(next) {
      name = next.name ?? name;
      config = next.config ?? config;
      options = next.options ?? options;
    }
    function read() {
      const revision = currentRevision(id);
      const configText = text.config(config);
      if (!cache || cache.revision !== revision || resolvedConfig !== configText) {
        cache = resolveSnapshot(config, revision, resolvedConfig === configText ? cache : void 0);
        resolvedConfig = configText;
      }
      return cache;
    }
    const binding = {
      id,
      get connected() {
        return connected;
      },
      connect() {
        if (connected) return;
        committedConfig = config;
        DialStore.registerPanel(id, name, config, options.shortcuts, storeOptions());
        connected = true;
        pushed = signature();
        stopActions = DialStore.subscribeActions(id, (action2) => options.onAction?.(action2));
      },
      disconnect() {
        if (!connected) return;
        connected = false;
        stopActions?.();
        stopActions = void 0;
        DialStore.unregisterPanel(id);
      },
      stage,
      update(next = {}, how = {}) {
        stage(next);
        if (how.force) cache = void 0;
        if (!connected) return;
        committedConfig = config;
        const current2 = signature(how.force);
        if (!how.force && pushed && current2.every((part, index) => part === pushed[index])) return;
        pushed = current2;
        DialStore.updatePanel(id, name, config, options.shortcuts ?? {}, storeOptions());
      },
      getValues() {
        return read().values;
      },
      getFlatValues() {
        return DialStore.getValues(id);
      },
      subscribe(listener) {
        return DialStore.subscribe(id, listener);
      },
      setValue(path, value) {
        DialStore.updateValue(id, path, value);
      },
      setValues(values) {
        DialStore.updateValues(id, flattenDialValueUpdates(config, values));
      },
      resetValues() {
        DialStore.resetValues(id);
      },
      setOpen(open) {
        DialStore.setPanelOpen(id, open);
      },
      getOpen() {
        return DialStore.getPanelOpen(id);
      }
    };
    return { binding, read };
  }

  // src/vanilla/createDialKit.ts
  var nextId = 0;
  function createDialKit(name, config, options = {}) {
    const id = options.id ?? `vanilla-${++nextId}`;
    const legacyId = `vanilla-${name}-${nextId}`;
    let settings = options;
    let destroyed = false;
    const subscriptions = /* @__PURE__ */ new Set();
    const binding = createPanelBinding({ id, retainOnUnmount: options.id !== void 0, legacyId, name, config, options: settings });
    binding.connect();
    return {
      id,
      get values() {
        return binding.getValues();
      },
      getValues: binding.getValues,
      setValue(path, value) {
        if (!destroyed)
          binding.setValue(path, value);
      },
      setValues(values) {
        if (!destroyed)
          binding.setValues(values);
      },
      resetValues() {
        if (!destroyed)
          binding.resetValues();
      },
      setOpen(open) {
        if (!destroyed)
          binding.setOpen(open);
      },
      getOpen: binding.getOpen,
      subscribe(listener, immediate = true) {
        if (destroyed)
          return () => {
          };
        const stop = binding.subscribe(() => listener(binding.getValues()));
        const unsubscribe = () => {
          stop();
          subscriptions.delete(unsubscribe);
        };
        subscriptions.add(unsubscribe);
        if (immediate) {
          try {
            listener(binding.getValues());
          } catch (error) {
            unsubscribe();
            throw error;
          }
        }
        return unsubscribe;
      },
      updateConfig(next, nextOptions = {}) {
        if (destroyed)
          return;
        const { name: nextName, ...rest } = nextOptions;
        settings = { ...settings, ...rest };
        binding.update({ name: nextName, config: next, options: settings }, { force: true });
      },
      destroy() {
        if (destroyed)
          return;
        destroyed = true;
        subscriptions.forEach((stop) => stop());
        binding.disconnect();
      }
    };
  }
  var createDialKitController = createDialKit;

  // src/store/TimelineStore.ts
  function loopSpan(duration, loopStart) {
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    if (!Number.isFinite(loopStart)) loopStart = 0;
    const start = Math.min(Math.max(0, loopStart), duration);
    return duration - start > 0 ? duration - start : duration;
  }
  function foldLoopTime(time, duration, loopStart = 0) {
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) {
      return { time: 0, wraps: 0 };
    }
    if (time < duration) return { time, wraps: 0 };
    const span = loopSpan(duration, loopStart);
    const base = duration - span;
    const over = time - base;
    return { time: base + over % span, wraps: Math.floor(over / span) };
  }
  var TIMELINE_CLIP_COLORS = [
    "#E8E8E8"
    // neutral white — slightly off-white so the pure-white selection ring still reads
  ];
  var EMPTY_TRANSPORT = Object.freeze({ time: 0, playing: false, duration: 0, wraps: 0 });
  var TimelineStoreClass = class {
    constructor() {
      this.timelines = /* @__PURE__ */ new Map();
      this.transports = /* @__PURE__ */ new Map();
      this.scrubs = /* @__PURE__ */ new Map();
      this.listeners = /* @__PURE__ */ new Map();
      this.globalListeners = /* @__PURE__ */ new Set();
      this.registrationCounts = /* @__PURE__ */ new Map();
      this.listCache = null;
      this.rafId = null;
      this.lastTick = 0;
      this.playbackRate = 1;
      this.tick = (now) => {
        this.rafId = null;
        const dt = Math.max(0, (now - this.lastTick) / 1e3) * this.playbackRate;
        this.lastTick = now;
        for (const [id, transport] of this.transports) {
          if (!transport.playing) continue;
          const meta = this.timelines.get(id);
          const duration = meta?.duration ?? transport.duration;
          if (!Number.isFinite(duration) || duration <= 0) {
            this.transports.set(id, { time: 0, playing: false, duration: 0, wraps: 0 });
            this.notify(id);
            continue;
          }
          let time = transport.time + dt;
          let playing = true;
          let wraps = transport.wraps;
          if (time >= duration) {
            if (meta?.loop) {
              const folded = foldLoopTime(time, duration, meta.loopStart);
              time = folded.time;
              wraps += folded.wraps;
            } else {
              time = duration;
              playing = false;
            }
          }
          this.transports.set(id, { time, playing, duration, wraps });
          this.notify(id);
        }
        for (const transport of this.transports.values()) {
          if (transport.playing) {
            this.rafId ?? (this.rafId = window.requestAnimationFrame(this.tick));
            break;
          }
        }
      };
    }
    /** Page-wide preview speed. Durations, edits and seeks stay in authored seconds. */
    getPlaybackRate() {
      return this.playbackRate;
    }
    setPlaybackRate(rate) {
      if (!Number.isFinite(rate) || rate <= 0 || rate === this.playbackRate) return;
      this.playbackRate = rate;
      this.notifyGlobal();
    }
    register(meta, options) {
      const existing = this.timelines.get(meta.id);
      if (existing && existing.name !== meta.name) {
        console.warn(
          `[dialkit] Timeline id "${meta.id}" is already registered by "${existing.name}"; "${meta.name}" will share and overwrite that transport.`
        );
      }
      this.registrationCounts.set(meta.id, (this.registrationCounts.get(meta.id) ?? 0) + 1);
      this.applyMeta(meta, options.autoplay);
    }
    update(meta) {
      if (!this.timelines.has(meta.id)) return;
      this.applyMeta(meta, false);
    }
    unregister(id) {
      const nextCount = (this.registrationCounts.get(id) ?? 1) - 1;
      if (nextCount > 0) {
        this.registrationCounts.set(id, nextCount);
        return;
      }
      this.registrationCounts.delete(id);
      this.timelines.delete(id);
      this.transports.delete(id);
      this.scrubs.delete(id);
      if (this.listeners.get(id)?.size === 0) this.listeners.delete(id);
      this.listCache = null;
      this.notifyGlobal();
    }
    play(id) {
      const transport = this.transports.get(id);
      if (!transport || transport.duration <= 0 || transport.playing) return;
      const scrub = this.scrubs.get(id);
      if (scrub) {
        scrub.resume = true;
        return;
      }
      const restart = transport.time >= transport.duration;
      this.transports.set(id, {
        ...transport,
        time: restart ? 0 : transport.time,
        wraps: restart ? 0 : transport.wraps,
        playing: true
      });
      this.notify(id);
      this.ensureLoop();
    }
    pause(id) {
      const scrub = this.scrubs.get(id);
      if (scrub) scrub.resume = false;
      const transport = this.transports.get(id);
      if (!transport || !transport.playing) return;
      this.transports.set(id, { ...transport, playing: false });
      this.notify(id);
    }
    replay(id) {
      const transport = this.transports.get(id);
      if (!transport || transport.duration <= 0) return;
      const scrub = this.scrubs.get(id);
      if (scrub) scrub.resume = true;
      this.transports.set(id, { ...transport, time: 0, wraps: 0, playing: !scrub });
      this.notify(id);
      if (!scrub) this.ensureLoop();
    }
    /**
     * A scrub owns the playhead until the returned function runs: playback stops,
     * and a host's play/pause/replay during it decide what happens afterwards
     * instead of fighting the gesture. Safe to call the returned function twice.
     */
    beginScrub(id) {
      let scrub = this.scrubs.get(id);
      if (scrub) {
        scrub.holds++;
      } else {
        const transport = this.transports.get(id);
        if (!transport) return () => {
        };
        scrub = { holds: 1, resume: transport.playing };
        this.scrubs.set(id, scrub);
        if (transport.playing) {
          this.transports.set(id, { ...transport, playing: false });
          this.notify(id);
        }
      }
      const held2 = scrub;
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        if (--held2.holds > 0 || this.scrubs.get(id) !== held2) return;
        this.scrubs.delete(id);
        if (held2.resume) this.play(id);
      };
    }
    seek(id, time) {
      const transport = this.transports.get(id);
      if (!transport || !Number.isFinite(time)) return;
      const clamped = Math.min(transport.duration, Math.max(0, time));
      this.transports.set(id, { ...transport, time: clamped, wraps: 0 });
      this.notify(id);
    }
    getTransport(id) {
      return this.transports.get(id) ?? EMPTY_TRANSPORT;
    }
    getTimeline(id) {
      return this.timelines.get(id);
    }
    getTimelines() {
      if (!this.listCache) {
        this.listCache = Array.from(this.timelines.values());
      }
      return this.listCache;
    }
    subscribe(id, listener) {
      if (!this.listeners.has(id)) {
        this.listeners.set(id, /* @__PURE__ */ new Set());
      }
      this.listeners.get(id).add(listener);
      return () => {
        const listeners = this.listeners.get(id);
        listeners?.delete(listener);
        if (listeners?.size === 0 && !this.timelines.has(id)) {
          this.listeners.delete(id);
        }
      };
    }
    subscribeGlobal(listener) {
      this.globalListeners.add(listener);
      return () => {
        this.globalListeners.delete(listener);
      };
    }
    applyMeta(meta, autoplay) {
      const duration = Number.isFinite(meta.duration) ? Math.max(0, meta.duration) : 0;
      const loopStart = Number.isFinite(meta.loopStart) ? Math.min(duration, Math.max(0, meta.loopStart)) : 0;
      const safeMeta = { ...meta, duration, loopStart };
      const previous = this.timelines.get(meta.id);
      const existing = this.transports.get(meta.id);
      if (previous && existing && previous.name === meta.name && previous.duration === duration && previous.loop === meta.loop && previous.loopStart === loopStart && previous.clips === meta.clips) {
        return;
      }
      this.timelines.set(meta.id, safeMeta);
      if (existing) {
        const previousSpan = previous ? loopSpan(previous.duration, previous.loopStart) : 0;
        const span = loopSpan(duration, loopStart);
        this.transports.set(meta.id, {
          time: Math.min(existing.time, duration),
          playing: duration > 0 && existing.playing,
          duration,
          wraps: span > 0 && previousSpan > 0 ? existing.wraps * previousSpan / span : existing.wraps
        });
      } else {
        const playing = duration > 0 && autoplay;
        this.transports.set(meta.id, { time: 0, playing, duration, wraps: 0 });
        if (playing) this.ensureLoop();
      }
      this.listCache = null;
      this.notify(meta.id);
      this.notifyGlobal();
    }
    ensureLoop() {
      if (this.rafId !== null || typeof window === "undefined") return;
      this.lastTick = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    }
    notify(id) {
      callListeners(this.listeners.get(id));
    }
    notifyGlobal() {
      callListeners(this.globalListeners);
    }
  };
  var TimelineStore = /* @__PURE__ */ pageSingleton("TimelineStore", () => new TimelineStoreClass());

  // src/store/TimelineUiStore.ts
  var TimelineUiStoreClass = class {
    constructor() {
      this.visible = true;
      this.initialized = false;
      this.controllers = /* @__PURE__ */ new Map();
      this.listeners = /* @__PURE__ */ new Set();
    }
    getVisible() {
      for (const controller of this.controllers.values()) {
        if (controller.visible !== void 0) return controller.visible;
      }
      return this.visible;
    }
    /** Whether a dock is mounted to show the timelines. */
    hasDock() {
      return this.controllers.size > 0;
    }
    registerController(id, controller) {
      if (this.controllers.size > 0) {
        warnOnce("More than one DialTimeline is mounted. One dock shows every registered timeline.");
      }
      if (!this.initialized) {
        this.visible = controller.defaultVisible;
        this.initialized = true;
      }
      this.controllers.set(id, controller);
      this.notify();
      return () => {
        this.controllers.delete(id);
        if (this.controllers.size === 0) this.initialized = false;
        this.notify();
      };
    }
    updateController(id, controller) {
      if (!this.controllers.has(id)) return;
      const previous = this.getVisible();
      this.controllers.set(id, controller);
      if (previous !== this.getVisible()) this.notify();
    }
    requestVisible(visible) {
      const current2 = this.getVisible();
      if (current2 === visible) return;
      const controlled = Array.from(this.controllers.values()).filter(
        (controller) => controller.visible !== void 0
      );
      if (controlled.length > 0) {
        controlled.forEach((controller) => controller.onVisibilityChange?.(visible));
        return;
      }
      this.visible = visible;
      this.controllers.forEach((controller) => controller.onVisibilityChange?.(visible));
      this.notify();
    }
    toggle() {
      this.requestVisible(!this.getVisible());
    }
    subscribe(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }
    notify() {
      callListeners(this.listeners);
    }
  };
  var TimelineUiStore = /* @__PURE__ */ pageSingleton("TimelineUiStore", () => new TimelineUiStoreClass());

  // src/panel-drag.ts
  var PANEL_DRAG_THRESHOLD = 8;
  var PANEL_VIEWPORT_MARGIN = 8;
  var COLLAPSED_PANEL_SIZE = 42;
  var PANEL_WIDTH = 292;
  var DRAG_EXCLUSION_SELECTOR = [
    ".dialkit-panel-icon",
    ".dialkit-panel-toolbar",
    "button",
    "input",
    "select",
    "textarea",
    "a",
    '[role="button"]',
    '[contenteditable="true"]'
  ].join(",");
  function getPanelDragHandle(target, panel) {
    if (!(target instanceof Element) || !panel) return null;
    const inner = target.closest(".dialkit-panel-inner");
    if (!inner || !panel.contains(inner)) return null;
    if (inner.getAttribute("data-collapsed") === "true") {
      return inner;
    }
    const header = target.closest(".dialkit-panel-header");
    if (!header || !inner.contains(header)) return null;
    if (target.closest(DRAG_EXCLUSION_SELECTOR)) return null;
    return header;
  }
  function getPanelDragStart(pointerX, pointerY, panel) {
    const rect = panel.getBoundingClientRect();
    return {
      pointerX,
      pointerY,
      elX: rect.left,
      elY: rect.top,
      width: rect.width
    };
  }
  function getPanelDragOffset(start, pointerX, pointerY) {
    return clampPanelOffset({
      x: start.elX + pointerX - start.pointerX,
      y: start.elY + pointerY - start.pointerY
    }, start.width);
  }
  function clampPanelOffset(offset, width = COLLAPSED_PANEL_SIZE, viewportWidth = typeof window !== "undefined" ? window.innerWidth : void 0, viewportHeight = typeof window !== "undefined" ? window.innerHeight : void 0) {
    if (!viewportWidth || !viewportHeight) return offset;
    const minX = PANEL_VIEWPORT_MARGIN - Math.max(0, width - COLLAPSED_PANEL_SIZE);
    const maxX = viewportWidth - COLLAPSED_PANEL_SIZE - PANEL_VIEWPORT_MARGIN;
    const maxY = viewportHeight - COLLAPSED_PANEL_SIZE - PANEL_VIEWPORT_MARGIN;
    return {
      x: Math.max(minX, Math.min(maxX, offset.x)),
      y: Math.max(PANEL_VIEWPORT_MARGIN, Math.min(maxY, offset.y))
    };
  }
  function hasPanelDragMoved(start, pointerX, pointerY) {
    const dx = pointerX - start.pointerX;
    const dy = pointerY - start.pointerY;
    return Math.hypot(dx, dy) >= PANEL_DRAG_THRESHOLD;
  }
  function getPanelOriginX(position2, offset, viewportWidth = typeof window !== "undefined" ? window.innerWidth : void 0) {
    if (offset && viewportWidth) {
      return offset.x + COLLAPSED_PANEL_SIZE / 2 < viewportWidth / 2 ? "left" : "right";
    }
    return position2.endsWith("left") ? "left" : "right";
  }
  function getPanelOriginY(position2, offset, viewportHeight = typeof window !== "undefined" ? window.innerHeight : void 0) {
    if (offset && viewportHeight) {
      return offset.y + COLLAPSED_PANEL_SIZE / 2 < viewportHeight / 2 ? "top" : "bottom";
    }
    return position2.startsWith("bottom") ? "bottom" : "top";
  }
  function getPanelCorner(position2, offset, viewportWidth = typeof window !== "undefined" ? window.innerWidth : void 0, viewportHeight = typeof window !== "undefined" ? window.innerHeight : void 0) {
    return `${getPanelOriginY(position2, offset, viewportHeight)}-${getPanelOriginX(position2, offset, viewportWidth)}`;
  }
  function blockPanelDragClick(handle) {
    const blocker = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
    };
    handle.addEventListener("click", blocker, { capture: true, once: true });
    window.setTimeout(() => {
      handle.removeEventListener("click", blocker, true);
    }, 0);
  }

  // src/pointer-gesture.ts
  function startPointerGesture(event, handle, handlers) {
    if (event.button !== 0) return null;
    const { pointerId } = event;
    try {
      handle?.setPointerCapture(pointerId);
    } catch {
    }
    let finished = false;
    const finish = (cancelled, last) => {
      if (finished) return;
      finished = true;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      window.removeEventListener("keydown", onKey, true);
      try {
        if (handle?.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      } catch {
      }
      handlers.end?.(cancelled, last);
    };
    const onMove = (next) => {
      if (next.pointerId !== pointerId) return;
      next.preventDefault();
      handlers.move?.(next);
    };
    const onEnd = (next) => {
      if (next.pointerId === pointerId) finish(next.type === "pointercancel", next);
    };
    const onKey = (next) => {
      if (next.key !== "Escape") return;
      next.preventDefault();
      next.stopPropagation();
      finish(true);
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    window.addEventListener("keydown", onKey, true);
    return (cancelled = true) => finish(cancelled);
  }

  // src/control-keyboard.ts
  function sliderKeyValue(key, value, min, max, step, shift = false, origin = min) {
    if (key === "Home") return min;
    if (key === "End") return max;
    const direction = ["ArrowRight", "ArrowUp", "PageUp"].includes(key) ? 1 : ["ArrowLeft", "ArrowDown", "PageDown"].includes(key) ? -1 : 0;
    if (!direction) return void 0;
    if (!(step > 0) || max <= min) return min;
    const amount = key.startsWith("Page") || shift ? 10 : 1;
    const position2 = (value - origin) / step;
    const nextStep = direction > 0 ? Math.floor(position2 + 1e-9) + amount : Math.ceil(position2 - 1e-9) - amount;
    const next = origin + nextStep * step;
    return Math.max(min, Math.min(max, cleanNumber(next)));
  }
  function handleSliderKey(event, value, min, max, step, change, edit, origin = min) {
    if (event.target !== event.currentTarget || event.altKey || event.metaKey || event.ctrlKey) return;
    const next = sliderKeyValue(event.key, value, min, max, step, event.shiftKey, origin);
    if (next === void 0 && event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (next === void 0) edit();
    else change(next);
  }
  function activateOnKey(event, activate) {
    if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    activate();
  }
  function optionKeyIndex(key, index, count, wrap = false) {
    if (!count) return void 0;
    if (key === "Home") return 0;
    if (key === "End") return count - 1;
    const delta = ["ArrowRight", "ArrowDown"].includes(key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(key) ? -1 : 0;
    if (!delta) return void 0;
    return wrap ? (index + delta + count) % count : Math.max(0, Math.min(count - 1, index + delta));
  }
  function handleSegmentKey(event) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const group = event.currentTarget;
    const buttons = Array.from(group.querySelectorAll(".dialkit-segmented-button:not(:disabled)"));
    const next = optionKeyIndex(event.key, buttons.indexOf(event.target), buttons.length, true);
    if (next === void 0) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[next].focus({ preventScroll: true });
    buttons[next].click();
  }
  var labelId = 0;
  function labelSegmentedControl(group) {
    if (group.hasAttribute("aria-label") || group.hasAttribute("aria-labelledby")) return;
    const label = group.closest(".dialkit-labeled-control")?.querySelector(".dialkit-labeled-control-label");
    if (!label) {
      group.setAttribute("aria-label", "Options");
      return;
    }
    label.id || (label.id = `dialkit-segment-label-${++labelId}`);
    group.setAttribute("aria-labelledby", label.id);
  }
  function openDropdownOnKey(event, open) {
    if (!["ArrowDown", "ArrowUp"].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    open();
  }
  function adjacentTabStop(trigger, backwards = false) {
    const candidates = Array.from(trigger.ownerDocument.querySelectorAll('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]'));
    const stops = candidates.filter((el) => el === trigger || el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden" && !el.closest('[inert], [aria-hidden="true"], .dialkit-select-dropdown, .dialkit-preset-dropdown, .dialkit-color-popover'));
    const index = stops.indexOf(trigger);
    return index < 0 ? void 0 : stops[index + (backwards ? -1 : 1)];
  }

  // src/icons.ts
  var ICON_VIEWBOX = "0 0 16 16";
  var ICON_STROKE = 1.25;
  var ICON_LINE_STROKE = 1.5;
  var ICON_CHEVRON = "M4 6L8 10L12 6";
  var ICON_CLOSE = "M4 4L12 12M12 4L4 12";
  var ICON_CHECK = "M3 8.5L6.5 12L13 4.5";
  var ICON_PLUS = "M8.25 3.25V13.25M3.25 8.25H13.25";
  var ICON_SPEED = [
    "M3.7574 13.2426A6 6 0 1 1 12.2426 13.2426",
    "M8.615 8.8884L8 5.5L7.385 8.8884A.625 .625 0 1 0 8.615 8.8884Z"
  ];
  var ICON_LINK = [
    "M6.875 5.125L8.5 3.5C10.125 1.875 11.125 1.875 12.625 3.375C14.125 4.875 14.125 5.875 12.5 7.5L10.875 9.125",
    "M9.125 10.875L7.5 12.5C5.875 14.125 4.875 14.125 3.375 12.625C1.875 11.125 1.875 10.125 3.5 8.5L5.125 6.875",
    "M5.875 10.125L10.125 5.875"
  ];
  var ICON_TRASH = [
    "M3.125 4.125L3.875 11.4375C4.0131 12.7837 4.9396 13.875 8 13.875C11.0604 13.875 11.9869 12.7837 12.125 11.4375L12.875 4.125Z",
    "M2.125 4.125H13.875",
    "M6.125 4.125C6.125 3.0204 6.9645 2.125 8 2.125C9.0355 2.125 9.875 3.0204 9.875 4.125",
    "M6.3594 7.05L6.5938 10.95M9.6406 7.05L9.4063 10.95"
  ];
  var ICON_CLIPBOARD = [
    "M6.125 2.625C3.6871 2.625 3.125 3.1871 3.125 5.5313V11.375C3.125 13.8129 3.6871 14.375 6.125 14.375H9.875C12.3129 14.375 12.875 13.8129 12.875 11.375V5.5313C12.875 3.1871 12.3129 2.625 9.875 2.625",
    "M7.5313 1.125H8.4688C9.6116 1.125 9.875 1.406 9.875 2.625C9.875 3.844 9.6116 4.125 8.4688 4.125H7.5313C6.3884 4.125 6.125 3.844 6.125 2.625C6.125 1.406 6.3884 1.125 7.5313 1.125Z",
    "M6.125 7.875H9.875",
    "M6.125 10.375H8.4688"
  ];
  var ICON_REWIND = "M6.25 4.5L1.75 8L6.25 11.5ZM13.5 4.5L9 8L13.5 11.5Z";
  var ICON_RESET = [
    "M2.75 7.9375C2.75 10.8715 5.0574 13.25 7.9722 13.25C10.8871 13.25 13.25 10.8715 13.25 7.9375C13.25 5.0035 10.8871 2.75 7.9722 2.75C6.311 2.75 4.7467 3.491 3.75 4.75",
    "M3.75 2.25V4.75H6.3889"
  ];
  var LINE_PATHS = /* @__PURE__ */ new Set([ICON_CHEVRON, ICON_CLOSE, ICON_CHECK, ICON_PLUS, ...ICON_RESET]);
  function iconStroke(paths) {
    const list = typeof paths === "string" ? [paths] : paths;
    return list.length > 0 && list.every((d) => LINE_PATHS.has(d)) ? ICON_LINE_STROKE : ICON_STROKE;
  }
  var ICON_PLAY_SHAPES = [
    [[6, 4.5], [8.5, 6.25], [8.5, 9.75], [6, 11.5]],
    [[8.5, 6.25], [11, 8], [11, 8], [8.5, 9.75]]
  ];
  var ICON_PAUSE_SHAPES = [
    [[4.99, 4.5], [5.01, 4.5], [5.01, 11.5], [4.99, 11.5]],
    [[10.99, 4.5], [11.01, 4.5], [11.01, 11.5], [10.99, 11.5]]
  ];
  var ICON_PLAY_STROKE = 3;
  var ICON_TIMELINE = {
    // Lines 6 and 8 wide; the tray 10 across the top, 8 across the bottom, 6 tall.
    lines: "M4.9513 2.625H11.0487M3.935 5.125H12.065",
    tray: "M3.1728 9.0625C3.0015 8.0815 3.2334 7.625 4.9513 7.625H11.0487C12.7666 7.625 12.9985 8.0815 12.8272 9.0625L12.319 11.9375C12.1457 12.9185 11.7504 13.375 10.0325 13.375H5.9675C4.2496 13.375 3.8543 12.9185 3.681 11.9375Z"
  };
  var ICON_VERSIONS = {
    back: "M8 2H10C12.4379 2 13 2.5621 13 5V9C13 11.4379 12.4379 12 10 12H8C5.5621 12 5 11.4379 5 9V5C5 2.5621 5.5621 2 8 2Z",
    backTransform: "rotate(12 9 7)",
    front: "M5.0313 4.625H6.9688C9.3305 4.625 9.875 5.173 9.875 7.55V11.45C9.875 13.827 9.3305 14.375 6.9688 14.375H5.0313C2.6695 14.375 2.125 13.827 2.125 11.45V7.55C2.125 5.173 2.6695 4.625 5.0313 4.625Z"
  };
  var ICON_IMAGE = [
    "M6.375 2.125H9.875C13.2103 2.125 13.875 2.7897 13.875 6.125V9.6832C13.875 13.1538 13.2103 13.875 9.875 13.875H6.375C2.8562 13.875 2.125 13.1538 2.125 9.6832V6.125C2.125 2.7897 2.8562 2.125 6.375 2.125Z",
    "M2.125 10.1764C5.125 8.4107 8.375 9.4367 10.875 13.875",
    "M8.875 5.875C8.875 6.5654 9.4346 7.125 10.125 7.125C10.8154 7.125 11.375 6.5654 11.375 5.875C11.375 5.1846 10.8154 4.625 10.125 4.625C9.4346 4.625 8.875 5.1846 8.875 5.875Z"
  ];
  var ICON_UPLOAD = [
    "M7.875 10.375V2.375M5.025 5.375L7.875 2.375L10.875 5.375",
    "M3.125 9.375V10.375C3.125 12.8129 3.659 13.375 5.975 13.375H9.875C12.3129 13.375 12.875 12.8129 12.875 10.375V9.375"
  ];
  var ICON_PANEL = {
    path: "M7.5953 2.75A3 3 0 0 0 7.5953 4.25H2A0.75 0.75 0 0 1 2 2.75ZM13.4047 2.75H14A0.75 0.75 0 0 1 14 4.25H13.4047A3 3 0 0 0 13.4047 2.75ZM3.0953 7.25A3 3 0 0 0 3.0953 8.75H2A0.75 0.75 0 0 1 2 7.25ZM8.9047 7.25H14A0.75 0.75 0 0 1 14 8.75H8.9047A3 3 0 0 0 8.9047 7.25ZM6.5953 11.75A3 3 0 0 0 6.5953 13.25H2A0.75 0.75 0 0 1 2 11.75ZM12.4047 11.75H14A0.75 0.75 0 0 1 14 13.25H12.4047A3 3 0 0 0 12.4047 11.75Z",
    circles: [
      { cx: "6", cy: "8", r: "1" },
      { cx: "10.5", cy: "3.5", r: "1" },
      { cx: "9.5", cy: "12.5", r: "1" }
    ]
  };
  var ICON_APPLY_SOURCE = [
    "M12.875 6.125V10.9688C12.875 13.3305 12.3129 13.875 9.875 13.875H5.975C3.659 13.875 3.125 13.3305 3.125 10.9688V5.125C3.125 2.6871 3.659 2.125 5.975 2.125H8.875Z",
    "M8.875 2.125V4.125C8.875 5.7503 9.2497 6.125 10.875 6.125H12.875",
    "M7.875 7.7399V11.2913",
    "M6.2914 9.6774L7.875 11.2913L9.542 9.6774"
  ];

  // src/dom-root.ts
  function getActiveElement(from) {
    const root = from?.getRootNode();
    let active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  }
  function eventWithin(event, ...nodes) {
    const path = event.composedPath();
    return nodes.some((node) => node != null && path.includes(node));
  }
  function eventOrigin(event) {
    const origin = event.composedPath()[0] ?? event.target;
    return origin instanceof Element ? origin : null;
  }
  function onFocusOutside(nodes, outside) {
    const roots = /* @__PURE__ */ new Set([document]);
    for (const node of nodes) {
      let root = node?.getRootNode();
      while (root instanceof ShadowRoot) {
        roots.add(root);
        root = root.host.getRootNode();
      }
    }
    const focusin = (event) => {
      if (!eventWithin(event, ...nodes)) outside();
    };
    roots.forEach((root) => root.addEventListener("focusin", focusin));
    return () => roots.forEach((root) => root.removeEventListener("focusin", focusin));
  }
  function getPopupContainer(trigger) {
    const root = trigger?.getRootNode();
    return root instanceof ShadowRoot ? root : document.body;
  }

  // src/vanilla/dom.ts
  function element(tag, className = "", text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== void 0)
      node.textContent = text;
    if (tag === "button")
      node.type = "button";
    return node;
  }
  function svg(tag, attrs = {}) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, String(value));
    return node;
  }
  function timeMarksPath(left, right, height, unit = 1) {
    return Array.from(
      { length: 21 },
      (_, i) => `M${left + (right - left) * i / 20} ${height - 8 * unit}v-${(i % 5 ? 5 : 11) * unit}`
    ).join(" ");
  }
  function icon(paths, className = "") {
    const node = svg("svg", { class: className ? `dialkit-glyph ${className}` : "dialkit-glyph", viewBox: ICON_VIEWBOX, fill: "none", stroke: "currentColor", "stroke-width": iconStroke(paths), "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
    for (const d of typeof paths === "string" ? [paths] : paths)
      node.append(svg("path", { d }));
    return node;
  }
  var versionsIconCount = 0;
  function versionsIcon(className = "") {
    const node = icon([], className);
    const id = `dialkit-versions-cut-${++versionsIconCount}`;
    const mask = svg("mask", { id, maskUnits: "userSpaceOnUse", x: -2, y: -2, width: 20, height: 20 });
    mask.append(
      svg("rect", { x: -2, y: -2, width: 20, height: 20, fill: "white" }),
      svg("path", { d: ICON_VERSIONS.front, fill: "black", stroke: "black", "stroke-width": ICON_STROKE * 2 })
    );
    const back = svg("g", { mask: `url(#${id})` });
    back.append(svg("path", { d: ICON_VERSIONS.back, transform: ICON_VERSIONS.backTransform }));
    node.append(mask, back, svg("path", { d: ICON_VERSIONS.front }));
    return node;
  }
  var sizeListeners = /* @__PURE__ */ new WeakMap();
  var sizeObserver;
  function observeSize(node, listener) {
    if (typeof ResizeObserver === "undefined")
      return () => {
      };
    sizeObserver ?? (sizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const box = entry.borderBoxSize?.[0];
        sizeListeners.get(entry.target)?.(box ? box.inlineSize : entry.contentRect.width, box ? box.blockSize : entry.contentRect.height);
      }
    }));
    sizeListeners.set(node, listener);
    sizeObserver.observe(node);
    return () => {
      sizeListeners.delete(node);
      sizeObserver?.unobserve(node);
    };
  }
  function placeNode(parent, node, before = null) {
    if (node.parentNode === parent && node.nextSibling === before)
      return;
    const movable = parent;
    if (typeof movable.moveBefore === "function" && node.isConnected && parent.isConnected) {
      try {
        movable.moveBefore(node, before);
        return;
      } catch {
      }
    }
    const active = node.isConnected ? getActiveElement(node) : null;
    const focused = active instanceof HTMLElement && node.contains(active) ? active : null;
    parent.insertBefore(node, before);
    if (focused && getActiveElement(node) !== focused)
      focused.focus({ preventScroll: true });
  }

  // src/vanilla/locks.ts
  var lock = [
    "M5.375 7.625V5.25C5.375 3.65 6.4 2.625 8 2.625S10.625 3.65 10.625 5.25V7.625",
    "M6.125 7.625H9.875C12.313 7.625 12.875 8.187 12.875 10.625V10.875C12.875 13.313 12.313 13.875 9.875 13.875H6.125C3.687 13.875 3.125 13.313 3.125 10.875V10.625C3.125 8.187 3.687 7.625 6.125 7.625Z"
  ];
  var panels = pageSingleton("panelLocks", () => /* @__PURE__ */ new Map());
  function jiggle(pin) {
    const glyph = pin.querySelector("svg");
    glyph.getAnimations().forEach((a) => a.cancel());
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    glyph.animate(
      reduced ? { opacity: [1, 0.4, 1] } : {
        transform: [
          "none",
          "translateX(-2px) rotate(-10deg)",
          "translateX(2px) rotate(9deg)",
          "translateX(-1px) rotate(-6deg)",
          "translateX(1px) rotate(3deg)",
          "none"
        ]
      },
      { duration: 275, easing: "ease-out" }
    );
  }
  function isLocked(id, path) {
    return panels.get(id)?.paths.has(path) ?? false;
  }
  function rejectLocked(id, path) {
    const state = panels.get(id);
    if (!state?.paths.has(path)) return false;
    state.pins.get(path)?.forEach(jiggle);
    return true;
  }
  var labelSelector = [
    ".dialkit-slider-label",
    ".dialkit-labeled-control-label",
    ".dialkit-color-label",
    ".dialkit-text-label",
    ".dialkit-select-label",
    ".dialkit-image-label",
    ".dialkit-pad-label",
    ".dialkit-folder-title"
  ].join(",");
  function installLocks(id, section, changed) {
    const state = panels.get(id) ?? { paths: /* @__PURE__ */ new Set(), pins: /* @__PURE__ */ new Map(), listeners: /* @__PURE__ */ new Set() };
    const { paths: locked, pins, listeners } = state;
    panels.set(id, state);
    const refresh = /* @__PURE__ */ new Map();
    const parameters = /* @__PURE__ */ new Map();
    const onLock = (path, owner) => {
      refresh.get(path)?.();
      changed(owner);
    };
    listeners.add(onLock);
    const cleanup = [];
    const events = new AbortController();
    const capture = { capture: true, signal: events.signal };
    const positions = /* @__PURE__ */ new Map();
    const labels = new ResizeObserver((entries) => {
      const range = document.createRange();
      const measurements = entries.map(({ target }) => {
        const { host, pin } = positions.get(target);
        range.selectNodeContents(target);
        const rect = target.querySelector(".dialkit-shortcut-pill") ? target.getBoundingClientRect() : range.getBoundingClientRect();
        const box = host.getBoundingClientRect();
        const scale = host.offsetWidth && box.width ? box.width / host.offsetWidth : 1;
        return { pin, left: (rect.right - box.left) / scale };
      });
      for (const { pin, left } of measurements) pin.style.setProperty("--label-end", left + "px");
    });
    function guard(e) {
      if (!locked.size || !(e.target instanceof Element)) return;
      const blocked = e.target.closest("[data-dialkit-locked]");
      if (!blocked) return;
      if (e instanceof KeyboardEvent && ["Tab", "Escape", "Shift", "Control", "Alt", "Meta"].includes(e.key))
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "pointerdown" || e instanceof KeyboardEvent && !e.repeat || e.type === "click" && e.detail === 0) {
        const outer = blocked.parentElement?.closest("[data-dialkit-locked]");
        rejectLocked(id, (outer ?? blocked).dataset.dialkitLocked);
      }
    }
    for (const name of [
      "pointerdown",
      "mousedown",
      "click",
      "dblclick",
      "keydown",
      "beforeinput",
      "paste",
      "drop"
    ])
      section.addEventListener(name, guard, capture);
    function bind(anchor2, caption, controls, path, label, owner = path) {
      const pin = element("button", "dialkit-tool dialkit-pin");
      pin.append(icon(lock));
      anchor2.append(pin);
      let buttons = pins.get(path);
      if (!buttons) pins.set(path, buttons = /* @__PURE__ */ new Set());
      buttons.add(pin);
      positions.set(caption, { pin, host: anchor2 });
      labels.observe(caption);
      const sync = () => {
        const on = locked.has(path);
        pin.setAttribute("aria-pressed", String(on));
        pin.title = (on ? "Unlock " : "Lock ") + label;
        pin.setAttribute("aria-label", pin.title);
        for (const control of controls) {
          if (on) {
            control.dataset.dialkitLocked = path;
            control.setAttribute("aria-disabled", "true");
          } else {
            delete control.dataset.dialkitLocked;
            control.removeAttribute("aria-disabled");
          }
        }
      };
      sync();
      refresh.set(path, sync);
      pin.addEventListener("click", (e) => {
        e.stopPropagation();
        if (locked.has(path)) locked.delete(path);
        else {
          const open = '[aria-haspopup][aria-expanded="true"]';
          for (const control of controls) {
            const picker = control.matches(open) ? control : control.querySelector(open);
            picker?.click();
          }
          locked.add(path);
        }
        for (const notify of listeners) notify(path, owner);
      });
      return () => {
        labels.unobserve(caption);
        positions.delete(caption);
        refresh.delete(path);
        buttons.delete(pin);
        if (!buttons.size) pins.delete(path);
        pin.remove();
        for (const control of controls) {
          delete control.dataset.dialkitLocked;
          control.removeAttribute("aria-disabled");
        }
      };
    }
    function observeEditor(row, c) {
      const host = row.querySelector(":scope > .dialkit-folder-content > .dialkit-folder-inner > div");
      const parts = /* @__PURE__ */ new Map();
      const fields = /* @__PURE__ */ new Set();
      parameters.set(c.path, fields);
      function sync() {
        for (const [part, remove] of parts)
          if (!host.contains(part)) {
            remove();
            parts.delete(part);
          }
        for (const part of host.querySelectorAll(
          ":scope > :is(.dialkit-slider-wrapper,.dialkit-labeled-control)"
        )) {
          if (parts.has(part)) continue;
          const caption = part.querySelector(labelSelector);
          const field = part.querySelector(
            ".dialkit-slider,.dialkit-segmented,.dialkit-text-input"
          );
          const name = caption.textContent.trim();
          const curve = name === "Ease" && host.querySelector(".dialkit-easing-viz");
          const key = JSON.stringify([c.path, name]);
          fields.add(key);
          const remove = bind(
            part,
            caption,
            curve ? [field, curve] : [field],
            key,
            c.label + " " + name,
            c.path
          );
          part.classList.add("dialkit-subrow");
          parts.set(part, () => {
            fields.delete(key);
            part.classList.remove("dialkit-subrow");
            remove();
          });
        }
      }
      const observer = new MutationObserver(() => {
        sync();
        if (locked.size) changed(c.path);
      });
      observer.observe(host, { childList: true });
      sync();
      cleanup.push(() => {
        observer.disconnect();
        parameters.delete(c.path);
        for (const remove of parts.values()) remove();
      });
    }
    function add(row, c) {
      const { path, label, type } = c;
      if (type === "action") return;
      if (type === "transition") {
        const header = row.querySelector(":scope > .dialkit-folder-header");
        const content = row.querySelector(":scope > .dialkit-folder-content");
        cleanup.push(bind(header, header.querySelector(".dialkit-folder-title"), [content], path, label));
      } else {
        const host = row;
        const control = host.firstElementChild;
        const caption = row.querySelector(labelSelector);
        if (caption) cleanup.push(bind(host, caption, [control], path, label));
      }
      if (type === "transition") observeEditor(row, c);
    }
    return {
      // A bulk replacement would also overwrite any locked field in the value.
      protects(path) {
        if (locked.has(path)) return true;
        const fields = parameters.get(path);
        if (fields) {
          for (const key of fields) if (locked.has(key)) return true;
        }
        return false;
      },
      add,
      clear() {
        for (const remove of cleanup.splice(0)) remove();
      },
      destroy() {
        events.abort();
        labels.disconnect();
        listeners.delete(onLock);
        if (!listeners.size) panels.delete(id);
        cleanup.forEach((fn) => fn());
      }
    };
  }

  // src/shortcut-utils.ts
  function getEffectiveStep(control, shortcut) {
    const range = (control.max ?? 1) - (control.min ?? 0);
    const step = control.step ?? 1;
    const mode = shortcut.mode ?? "normal";
    return mode === "fine" ? Math.max(step, range * 0.01) : mode === "coarse" ? Math.max(step, range * 0.1) : step;
  }
  function applySliderDelta(panelId, path, control, effectiveStep, direction) {
    const currentValue = DialStore.getValue(panelId, path);
    if (typeof currentValue !== "number") return;
    DialStore.updateValue(panelId, path, currentValue + direction * effectiveStep);
  }
  function snapToDecile(rawValue, min, max) {
    const normalized = (rawValue - min) / (max - min);
    const nearest2 = Math.round(normalized * 10) / 10;
    if (Math.abs(normalized - nearest2) <= 0.03125) {
      return min + nearest2 * (max - min);
    }
    return rawValue;
  }
  function isInputFocused() {
    const el = getActiveElement();
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
  }
  var CONTROL_SELECTOR = 'button, [role="slider"], [role="radio"], [role="listbox"], [role="menu"], [role="menuitem"], [role="menuitemradio"], [role="button"], [role="separator"]';
  var CONTROL_KEYS = /* @__PURE__ */ new Set(["Enter", " ", "Tab", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);
  function focusedControlUsesKey(key) {
    return CONTROL_KEYS.has(key) && getActiveElement()?.closest(CONTROL_SELECTOR) != null;
  }
  function getActiveModifier(e) {
    const held2 = [e.altKey && "alt", e.shiftKey && "shift", e.metaKey && "meta", e.ctrlKey && "ctrl"].filter(Boolean);
    if (held2.length === 0) return void 0;
    return held2.length === 1 && held2[0] !== "ctrl" ? held2[0] : "other";
  }
  function findControl(controls, path) {
    for (const control of controls) {
      if (control.path === path) return control;
      if (control.type === "folder" && control.children) {
        const found = findControl(control.children, path);
        if (found) return found;
      }
    }
    return null;
  }
  var DRAG_SENSITIVITY = 4;
  function formatInteractionLabel(interaction) {
    switch (interaction) {
      case "drag":
        return "Drag";
      case "move":
        return "Move";
      case "scroll-only":
        return "Scroll";
      default:
        return "Scroll";
    }
  }
  function formatSliderShortcut(sc) {
    const interaction = sc.interaction ?? "scroll";
    const actionLabel = formatInteractionLabel(interaction);
    if (!sc.key) return actionLabel;
    const mod = formatModifier(sc.modifier);
    return `${mod}${sc.key.toUpperCase()}+${actionLabel}`;
  }
  function formatToggleShortcut(sc) {
    if (!sc.key) return "Press";
    const mod = formatModifier(sc.modifier);
    return `${mod}${sc.key.toUpperCase()}`;
  }
  function formatModifier(modifier) {
    return modifier === "alt" ? "\u2325" : modifier === "shift" ? "\u21E7" : modifier === "meta" ? "\u2318" : "";
  }
  var shortcutState = /* @__PURE__ */ pageSingleton("Shortcuts", () => ({
    users: 0,
    active: null,
    listeners: /* @__PURE__ */ new Set()
  }));
  function subscribeShortcut(listener) {
    shortcutState.listeners.add(listener);
    listener(shortcutState.active);
    return () => {
      shortcutState.listeners.delete(listener);
    };
  }
  function setActiveShortcut(target) {
    const { active } = shortcutState;
    if (active?.panelId === target?.panelId && active?.path === target?.path) return;
    shortcutState.active = target;
    callListeners(shortcutState.listeners, target);
  }
  function mountShortcutListener() {
    if (shortcutState.users++ === 0) shortcutState.stop = listenForShortcuts();
    let destroyed = false;
    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (--shortcutState.users === 0) {
          shortcutState.stop?.();
          shortcutState.stop = void 0;
        }
      }
    };
  }
  function shortcutKeyOf(event) {
    if (event.altKey || event.shiftKey) {
      const match2 = /^(?:Key([A-Z])|Digit(\d))$/.exec(event.code);
      if (match2) return (match2[1] ?? match2[2]).toLowerCase();
    }
    return event.key.toLowerCase();
  }
  function isShortcutKey(key) {
    return DialStore.getPanels().some((panel) => Object.values(panel.shortcuts).some((shortcut) => shortcut.key?.toLowerCase() === key));
  }
  function listenForShortcuts() {
    const held2 = /* @__PURE__ */ new Map();
    let dragging = false;
    let lastX;
    let accumulator = 0;
    const sliderTarget = (modifier, ...interactions) => {
      for (const key of held2.values()) {
        const target = DialStore.resolveShortcutTarget(key, modifier);
        if (target?.control.type === "slider" && !isLocked(target.panelId, target.path) && interactions.includes(target.control.shortcut?.interaction ?? "scroll")) {
          return target;
        }
      }
      return null;
    };
    const nudge = (target, direction) => {
      applySliderDelta(target.panelId, target.path, target.control, getEffectiveStep(target.control, target.control.shortcut), direction);
    };
    const resetMouse = () => {
      dragging = false;
      lastX = void 0;
      accumulator = 0;
    };
    const refreshActive = (modifier) => {
      for (const key of held2.values()) {
        const target = DialStore.resolveShortcutTarget(key, modifier);
        if (target && !isLocked(target.panelId, target.path)) {
          setActiveShortcut({ panelId: target.panelId, path: target.path });
          return;
        }
      }
      setActiveShortcut(null);
    };
    const keydown = (event) => {
      if (isInputFocused() || focusedControlUsesKey(event.key)) return;
      const modifier = getActiveModifier(event);
      if (event.key.startsWith("Arrow") && held2.size) {
        const target2 = sliderTarget(modifier, "scroll", "drag", "move");
        if (target2) {
          event.preventDefault();
          nudge(target2, event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : -1);
          return;
        }
      }
      const key = shortcutKeyOf(event);
      if (!isShortcutKey(key)) {
        refreshActive(modifier);
        return;
      }
      const target = DialStore.resolveShortcutTarget(key, modifier);
      if (target && isLocked(target.panelId, target.path)) {
        event.preventDefault();
        if (!event.repeat) rejectLocked(target.panelId, target.path);
        return;
      }
      const physical = event.code || key;
      const wasHeld = held2.has(physical);
      held2.set(physical, key);
      refreshActive(modifier);
      if (target?.control.type === "toggle" && !wasHeld && !event.repeat) {
        DialStore.updateValue(target.panelId, target.path, !DialStore.getValue(target.panelId, target.path));
      }
      if (!wasHeld) {
        lastX = void 0;
        accumulator = 0;
      }
    };
    const keyup = (event) => {
      held2.delete(event.code || shortcutKeyOf(event));
      if (event.key === "Meta" || event.key === "OS") held2.clear();
      const modifier = getActiveModifier(event);
      if (!sliderTarget(modifier, dragging ? "drag" : "move")) resetMouse();
      refreshActive(modifier);
    };
    const wheel = (event) => {
      if (isInputFocused()) return;
      const target = sliderTarget(getActiveModifier(event), "scroll") ?? DialStore.resolveScrollOnlyTargets().find((candidate) => candidate.control.type === "slider" && !isLocked(candidate.panelId, candidate.path));
      if (!target) return;
      event.preventDefault();
      nudge(target, event.deltaY > 0 ? -1 : 1);
    };
    const mousedown = (event) => {
      if (event.button !== 0 || isInputFocused()) return;
      if (sliderTarget(getActiveModifier(event), "drag")) {
        dragging = true;
        lastX = event.clientX;
        accumulator = 0;
        event.preventDefault();
      }
    };
    const mousemove = (event) => {
      if (isInputFocused()) return;
      const target = sliderTarget(getActiveModifier(event), dragging ? "drag" : "move");
      if (!target) return;
      if (lastX === void 0) {
        lastX = event.clientX;
        return;
      }
      accumulator += event.clientX - lastX;
      lastX = event.clientX;
      const steps = Math.trunc(accumulator / DRAG_SENSITIVITY);
      if (steps) {
        accumulator -= steps * DRAG_SENSITIVITY;
        nudge(target, steps);
      }
    };
    const release = () => {
      held2.clear();
      resetMouse();
      setActiveShortcut(null);
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") release();
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("mousedown", mousedown);
    window.addEventListener("mousemove", mousemove);
    window.addEventListener("mouseup", resetMouse);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("mousedown", mousedown);
      window.removeEventListener("mousemove", mousemove);
      window.removeEventListener("mouseup", resetMouse);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", visibility);
      release();
    };
  }

  // src/truncated-title.ts
  function syncTruncatedTitle(node, text) {
    if (!node) return;
    if (node.scrollWidth > node.clientWidth) node.title = text;
    else node.removeAttribute("title");
  }

  // src/transition-math.ts
  var DEFAULT_CLIP_BOUNCE = 0.2;
  function round2(value) {
    return Math.round(value * 100) / 100;
  }
  function clamp2(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function isTransitionConfig(value) {
    return isSpringConfigValue(value) || isEasingConfigValue(value);
  }
  function springParams(spring) {
    if (isPhysicsSpring(spring)) {
      return {
        stiffness: spring.stiffness ?? SPRING_DEFAULTS.stiffness,
        damping: spring.damping ?? SPRING_DEFAULTS.damping,
        mass: spring.mass ?? SPRING_DEFAULTS.mass
      };
    }
    const visualDuration = Math.max(0.05, spring.visualDuration ?? SPRING_DEFAULTS.visualDuration);
    const bounce = spring.bounce ?? SPRING_DEFAULTS.bounce;
    const root = 2 * Math.PI / (visualDuration * 1.2);
    const stiffness = root * root;
    const damping = 2 * Math.min(1, Math.max(0.05, 1 - bounce)) * Math.sqrt(stiffness);
    return { stiffness, damping, mass: 1 };
  }
  function springProgress(t, { stiffness, damping, mass }) {
    if (t <= 0) return 0;
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    if (zeta < 0.9999) {
      const wd2 = w0 * Math.sqrt(1 - zeta * zeta);
      return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd2 * t) + zeta * w0 / wd2 * Math.sin(wd2 * t));
    }
    if (zeta < 1.0001) {
      return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    }
    const wd = w0 * Math.sqrt(zeta * zeta - 1);
    const r1 = -zeta * w0 + wd;
    const r2 = -zeta * w0 - wd;
    return 1 + (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r1 - r2);
  }
  function springSettleDuration(params) {
    const w0 = Math.sqrt(params.stiffness / params.mass);
    const zeta = params.damping / (2 * Math.sqrt(params.stiffness * params.mass));
    const decay = zeta >= 1 ? zeta * w0 - w0 * Math.sqrt(Math.max(0, zeta * zeta - 1)) : zeta * w0;
    const duration = Math.log(200) / Math.max(decay, 1e-6);
    return round2(clamp2(duration, 0.05, 10));
  }
  function cubicBezierProgress(p, ease) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    const x1 = ease[0], y1 = ease[1], x2 = ease[2], y2 = ease[3];
    let t = p;
    for (let i = 0; i < 8; i++) {
      const x = bezierAxis(t, x1, x2) - p;
      if (Math.abs(x) < 1e-5) return bezierAxis(t, y1, y2);
      const dx = bezierAxisDerivative(t, x1, x2);
      if (Math.abs(dx) < 1e-6) break;
      t -= x / dx;
    }
    let lo = 0;
    let hi = 1;
    t = p;
    while (hi - lo > 1e-5) {
      if (bezierAxis(t, x1, x2) < p) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return bezierAxis(t, y1, y2);
  }
  function bezierAxis(t, a1, a2) {
    return (1 - 3 * a2 + 3 * a1) * t * t * t + (3 * a2 - 6 * a1) * t * t + 3 * a1 * t;
  }
  function bezierAxisDerivative(t, a1, a2) {
    return 3 * (1 - 3 * a2 + 3 * a1) * t * t + 2 * (3 * a2 - 6 * a1) * t + 3 * a1;
  }
  function resolveClipTransition(raw, clipDuration) {
    const safeDuration = Math.max(0.05, clipDuration);
    if (raw.type === "easing") {
      return {
        transition: { ...raw, duration: safeDuration },
        duration: safeDuration,
        isPhysics: false
      };
    }
    if (isPhysicsSpring(raw)) {
      return {
        transition: raw,
        duration: springSettleDuration(springParams(raw)),
        isPhysics: true
      };
    }
    return {
      transition: { type: "spring", bounce: raw.bounce ?? DEFAULT_CLIP_BOUNCE, visualDuration: safeDuration },
      duration: safeDuration,
      isPhysics: false
    };
  }

  // src/vanilla/animation.ts
  var DEFAULT_SPRING = { visualDuration: 0.35, bounce: 0.1 };
  function prefersReducedMotion() {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function restDuration({ stiffness, damping, mass }) {
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const decay = zeta >= 1 ? zeta * w0 - w0 * Math.sqrt(Math.max(0, zeta * zeta - 1)) : zeta * w0;
    const seconds = Math.log(Math.max(1 / 5e-3, w0 / 0.01)) / Math.max(decay, 1e-6);
    return Math.min(10, Math.max(0.05, seconds));
  }
  function sampleSpring(spring) {
    const params = springParams({ type: "spring", ...spring });
    const duration = restDuration(params);
    return { params, duration, count: Math.max(2, Math.ceil(duration * 60)) };
  }
  function startNow(node, animation) {
    const now = node.ownerDocument.timeline?.currentTime;
    if (now != null && animation.pending && animation.startTime === null)
      animation.startTime = now;
    return animation;
  }
  var linearEasingSupport;
  function springEasing(spring = DEFAULT_SPRING) {
    const { params, duration, count } = sampleSpring(spring);
    linearEasingSupport ?? (linearEasingSupport = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("transition-timing-function", "linear(0, 1)"));
    if (!linearEasingSupport)
      return { duration: duration * 1e3, easing: "ease-out" };
    const points = Array.from({ length: count + 1 }, (_, index) => index === count ? "1" : String(Math.round(springProgress(index / count * duration, params) * 1e4) / 1e4));
    return { duration: duration * 1e3, easing: `linear(${points.join(", ")})` };
  }
  function createSpringValue(initial, onChange, defaults = DEFAULT_SPRING, precision = 0.01) {
    let value = initial;
    let goal = initial;
    let velocity = 0;
    let params = springParams({ type: "spring", ...defaults });
    let frame = null;
    let last = 0;
    const halt = () => {
      if (frame !== null)
        cancelAnimationFrame(frame);
      frame = null;
      velocity = 0;
    };
    const tick = (now) => {
      let remaining = Math.min(0.064, Math.max(0, (now - last) / 1e3));
      last = now;
      while (remaining > 0) {
        const dt = Math.min(remaining, 1 / 480);
        const acceleration = (-params.stiffness * (value - goal) - params.damping * velocity) / params.mass;
        velocity += acceleration * dt;
        value += velocity * dt;
        remaining -= dt;
      }
      if (Math.abs(value - goal) < precision && Math.abs(velocity) < precision * 10) {
        value = goal;
        frame = null;
        velocity = 0;
      } else
        frame = requestAnimationFrame(tick);
      onChange(value);
    };
    return {
      get: () => value,
      target: () => goal,
      isAnimating: () => frame !== null,
      jump(next) {
        halt();
        value = goal = next;
        onChange(value);
      },
      set(next, spring) {
        goal = next;
        if (spring)
          params = springParams({ type: "spring", ...spring });
        if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
          halt();
          value = goal;
          onChange(value);
          return;
        }
        if (frame === null && value !== goal) {
          last = performance.now();
          frame = requestAnimationFrame(tick);
        }
      },
      stop: halt
    };
  }
  function createPresence(node, options) {
    let running;
    const properties = Object.keys(options.hidden).filter((key) => key !== "offset" && key !== "easing" && key !== "composite");
    const current2 = () => {
      const style = getComputedStyle(node);
      return Object.fromEntries(properties.map((key) => [key, style[key]]));
    };
    const cancel = () => {
      running?.cancel();
      running = void 0;
    };
    const animatable = () => typeof node.animate === "function" && !prefersReducedMotion();
    return {
      cancel,
      enter() {
        const from = running ? current2() : options.hidden;
        cancel();
        if (!animatable())
          return;
        const { duration, easing } = springEasing(options.spring);
        const animation = startNow(node, node.animate([from, {}], { duration, easing }));
        running = animation;
        animation.finished.then(() => {
          if (running === animation) running = void 0;
        }, () => {
        });
      },
      exit() {
        const from = running ? current2() : {};
        cancel();
        if (!animatable())
          return Promise.resolve(true);
        const animation = startNow(node, node.animate([from, options.hidden], { duration: options.exit?.duration ?? 120, easing: options.exit?.easing ?? "ease-in", fill: "forwards" }));
        running = animation;
        return animation.finished.then(() => true, () => false);
      }
    };
  }

  // src/vanilla/shortcuts.ts
  function createShortcutPill(label, format2) {
    let pill = null;
    let shown;
    let text = "";
    let active = false;
    return {
      sync(shortcut, isActive = false) {
        if (!shortcut) {
          pill?.remove();
          pill = null;
          shown = void 0;
          return;
        }
        if (!pill) {
          pill = element("span", "dialkit-shortcut-pill");
          label.append(pill);
          text = "";
          active = false;
          shown = void 0;
        }
        if (shortcut !== shown) {
          shown = shortcut;
          const next = format2(shortcut);
          if (next !== text)
            pill.textContent = text = next;
        }
        if (isActive !== active) {
          active = isActive;
          pill.classList.toggle("dialkit-shortcut-pill-active", active);
        }
      }
    };
  }

  // src/vanilla/springs.ts
  function springFromRest(value, target) {
    if (value.target() === target && (value.isAnimating() || value.get() === target))
      return;
    value.stop();
    value.set(target);
  }

  // src/vanilla/slider.ts
  var CLICK_THRESHOLD = 3;
  var DEAD_ZONE = 32;
  var MAX_CURSOR_RANGE = 200;
  var MAX_STRETCH = 8;
  var HANDLE_BUFFER = 8;
  var LABEL_CSS_LEFT = 10;
  var VALUE_CSS_RIGHT = 12;
  var UNMEASURED_LEFT = 30;
  var UNMEASURED_RIGHT = 78;
  var VALUE_EDIT_DELAY = 800;
  var CLICK_SPRING = { stiffness: 300, damping: 25, mass: 0.8 };
  var STRETCH_SPRING = { visualDuration: 0.35, bounce: 0.15 };
  var HANDLE_WIDTH_SPRING = { visualDuration: 0.25, bounce: 0.15 };
  var HANDLE_HEIGHT_SPRING = { visualDuration: 0.2, bounce: 0.1 };
  var HANDLE_FADE = "opacity 150ms ease-out";
  var POINTER_FOCUS = { preventScroll: true, focusVisible: false };
  function stepCount(min, max, step) {
    return Math.round((max - min) / step * 1e9) / 1e9;
  }
  function mountSlider(host, initial) {
    let props = initial;
    const wrapper = element("div", "dialkit-slider-wrapper");
    const track = element("div", "dialkit-slider");
    track.tabIndex = 0;
    track.setAttribute("role", "slider");
    const hashes = element("div", "dialkit-slider-hashmarks");
    const fill = element("div", "dialkit-slider-fill");
    const handle = element("div", "dialkit-slider-handle");
    const label = element("span", "dialkit-slider-label");
    const labelText = element("span", "dialkit-slider-label-text");
    const labelNode = document.createTextNode("");
    labelText.append(labelNode);
    label.append(labelText);
    const display = element("span", "dialkit-slider-value");
    const valueNode = document.createTextNode("");
    display.append(valueNode);
    display.style.cursor = "default";
    const input = element("input", "dialkit-slider-input");
    input.type = "text";
    input.inputMode = "decimal";
    input.style.display = "none";
    track.append(hashes, fill, handle, label, display, input);
    wrapper.append(track);
    host.append(wrapper);
    const pill = createShortcutPill(label, formatSliderShortcut);
    let min = NaN, max = NaN, step = NaN, decimals = 0;
    let value = NaN;
    let valueText = "";
    let unit;
    let percent = 0;
    let editing = false, hovered = false, editable = false;
    let interacting = false, dragging = false;
    let timer;
    let stopGesture = null;
    let wrapperRect = null;
    let trackWidth = 0, labelWidth = 0, valueWidth = 0;
    const percentOf = (next) => max > min ? Math.max(0, Math.min(100, (next - min) / (max - min) * 100)) : 0;
    let springTarget = null;
    const paintFill = (next) => {
      fill.style.width = `${next}%`;
      handle.style.left = `max(5px, calc(${next}% - 9px))`;
    };
    const fillPercent = createSpringValue(0, paintFill, CLICK_SPRING, 0.02);
    paintFill(0);
    const syncFill = () => {
      if (interacting)
        return;
      if (fillPercent.isAnimating() && springTarget === percent)
        return;
      if (fillPercent.isAnimating() || fillPercent.get() !== percent)
        fillPercent.jump(percent);
    };
    const snapFill = () => {
      fillPercent.stop();
      syncFill();
    };
    const stretch = createSpringValue(0, (px2) => {
      track.style.width = px2 ? `calc(100% + ${Math.abs(px2)}px)` : "";
      track.style.transform = px2 < 0 ? `translateX(${px2}px)` : "";
    }, STRETCH_SPRING, 0.05);
    const rubberStretch = (clientX) => {
      if (!wrapperRect)
        return 0;
      const sign = clientX < wrapperRect.left ? -1 : clientX > wrapperRect.right ? 1 : 0;
      const past = sign < 0 ? wrapperRect.left - clientX : clientX - wrapperRect.right;
      return sign * MAX_STRETCH * Math.sqrt(Math.min(Math.max(0, past - DEAD_ZONE) / MAX_CURSOR_RANGE, 1));
    };
    const positionToValue = (clientX) => {
      if (!wrapperRect)
        return value;
      const position2 = Math.max(0, Math.min(1, (clientX - wrapperRect.left) / (wrapperRect.width || 1)));
      return min + position2 * (max - min);
    };
    let shownActive = false, shownOpacity = 0, shownWidth = 0.25, shownHeight = 1;
    const paintHandle = () => {
      handle.style.transform = `translateY(-50%) scaleX(${handleWidth.get()}) scaleY(${handleHeight.get()})`;
    };
    const handleWidth = createSpringValue(shownWidth, paintHandle, HANDLE_WIDTH_SPRING, 5e-4);
    const handleHeight = createSpringValue(shownHeight, paintHandle, HANDLE_HEIGHT_SPRING, 5e-4);
    handle.style.opacity = "0";
    paintHandle();
    const dodges = () => {
      let left = UNMEASURED_LEFT, right = UNMEASURED_RIGHT;
      if (trackWidth > 0) {
        if (labelWidth > 0)
          left = (LABEL_CSS_LEFT + labelWidth + HANDLE_BUFFER) / trackWidth * 100;
        if (valueWidth > 0)
          right = (trackWidth - VALUE_CSS_RIGHT - valueWidth - HANDLE_BUFFER) / trackWidth * 100;
      }
      return percent < left || percent > right;
    };
    const syncHandle = () => {
      const active = hovered || interacting;
      if (active !== shownActive) {
        shownActive = active;
        track.classList.toggle("dialkit-slider-active", active);
      }
      const dodge = active && dodges();
      const opacity = !active ? 0 : dodge ? 0.1 : dragging ? 0.9 : 0.5;
      const width = active ? 1 : 0.25;
      const height = dodge ? 0.75 : 1;
      if (opacity !== shownOpacity) {
        shownOpacity = opacity;
        handle.style.transition = prefersReducedMotion() ? "none" : HANDLE_FADE;
        handle.style.opacity = String(opacity);
      }
      if (width !== shownWidth)
        springFromRest(handleWidth, shownWidth = width);
      if (height !== shownHeight)
        springFromRest(handleHeight, shownHeight = height);
    };
    const showValue = (next) => {
      value = next;
      const text = typeof next === "number" ? next.toFixed(decimals) : "";
      if (text !== valueText)
        valueNode.data = valueText = text;
      track.setAttribute("aria-valuenow", String(next));
      track.setAttribute("aria-valuetext", unit ? `${text} ${unit}` : text);
      percent = percentOf(next);
      syncFill();
      if (shownActive)
        syncHandle();
    };
    const commit = (next) => {
      if (next === value)
        return;
      showValue(next);
      props.onChange(next);
    };
    const drawHashmarks = () => {
      const count = stepCount(min, max, step);
      const marks = [];
      const discrete = count <= 10;
      for (let i = 1; i < (discrete ? count : 10); i++) {
        const mark = element("div", "dialkit-slider-hashmark");
        mark.style.left = `${discrete ? i / count * 100 : i * 10}%`;
        marks.push(mark);
      }
      hashes.replaceChildren(...marks);
    };
    function apply(next, first) {
      const previous = props;
      props = next;
      if (!first && next === previous)
        return;
      const nextMin = next.min ?? 0, nextMax = next.max ?? 1, nextStep = next.step ?? 0.01;
      const rangeChanged = nextMin !== min || nextMax !== max || nextStep !== step;
      if (rangeChanged) {
        min = nextMin;
        max = nextMax;
        step = nextStep;
        decimals = decimalsForStep(step, min, max);
        track.setAttribute("aria-valuemin", String(min));
        track.setAttribute("aria-valuemax", String(max));
        drawHashmarks();
      }
      if (first || next.label !== previous.label) {
        labelNode.data = next.label;
        track.setAttribute("aria-label", next.label);
        input.setAttribute("aria-label", `${next.label} value`);
      }
      pill.sync(next.shortcut, next.shortcutActive);
      const unitChanged = next.unit !== unit;
      unit = next.unit;
      if (first || rangeChanged || unitChanged || next.value !== value)
        showValue(next.value);
    }
    function edit() {
      editing = true;
      input.value = valueText;
      input.style.width = display.offsetWidth + "px";
      input.style.display = "";
      display.style.display = "none";
      track.tabIndex = -1;
      input.focus();
      input.select();
    }
    function setEditable(next) {
      clearTimeout(timer);
      if (editable === next)
        return;
      editable = next;
      display.classList.toggle("dialkit-slider-value-editable", next);
      display.style.cursor = next ? "text" : "default";
    }
    function finishEdit(cancel = false) {
      if (!editing)
        return;
      editing = false;
      const typed = parseFloat(input.value);
      input.style.display = "none";
      display.style.display = "";
      track.tabIndex = 0;
      setEditable(false);
      if (!cancel && !Number.isNaN(typed)) {
        commit(roundValue(Math.max(min, Math.min(max, typed)), step, min, max));
        snapFill();
      }
    }
    track.addEventListener("keydown", (event) => {
      handleSliderKey(event, value, min, max, step, (next) => {
        commit(next);
        snapFill();
      }, edit);
    });
    track.addEventListener("pointerdown", (event) => {
      if (editing || stopGesture)
        return;
      const startValue = value;
      const startX = event.clientX, startY = event.clientY;
      let isClick = true;
      stopGesture = startPointerGesture(event, track, {
        move(next) {
          if (isClick && Math.hypot(next.clientX - startX, next.clientY - startY) > CLICK_THRESHOLD) {
            isClick = false;
            dragging = true;
          }
          if (isClick)
            return;
          stretch.jump(rubberStretch(next.clientX));
          const raw = positionToValue(next.clientX);
          fillPercent.jump(percentOf(raw));
          commit(roundValue(raw, step, min, max));
          syncHandle();
        },
        end(cancelled, last) {
          stopGesture = null;
          if (cancelled) {
            stretch.jump(0);
            if (!isClick)
              commit(startValue);
          } else {
            if (isClick && last) {
              const raw = positionToValue(last.clientX);
              const snapped = stepCount(min, max, step) <= 10 ? Math.max(min, Math.min(max, min + Math.round((raw - min) / step) * step)) : snapToDecile(raw, min, max);
              const committed = roundValue(snapped, step, min, max);
              springTarget = percentOf(committed);
              fillPercent.set(springTarget);
              commit(committed);
            }
            if (stretch.get() !== 0)
              springFromRest(stretch, 0);
          }
          interacting = false;
          dragging = false;
          syncFill();
          syncHandle();
        }
      });
      if (!stopGesture)
        return;
      event.preventDefault();
      track.focus(POINTER_FOCUS);
      interacting = true;
      wrapperRect = wrapper.getBoundingClientRect();
      syncHandle();
    });
    track.addEventListener("mouseenter", () => {
      hovered = true;
      syncHandle();
    });
    track.addEventListener("mouseleave", () => {
      hovered = false;
      syncHandle();
    });
    labelText.addEventListener("mouseenter", () => syncTruncatedTitle(labelText, props.label));
    display.addEventListener("mouseenter", () => {
      clearTimeout(timer);
      timer = setTimeout(() => setEditable(true), VALUE_EDIT_DELAY);
    });
    display.addEventListener("mouseleave", () => setEditable(false));
    display.addEventListener("pointerdown", (event) => {
      if (editable)
        event.stopPropagation();
    });
    display.addEventListener("click", (event) => {
      if (!editable)
        return;
      event.stopPropagation();
      event.preventDefault();
      edit();
    });
    input.addEventListener("pointerdown", (event) => event.stopPropagation());
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key !== "Enter" && event.key !== "Escape")
        return;
      event.preventDefault();
      finishEdit(event.key === "Escape");
      track.focus({ preventScroll: true });
    });
    input.addEventListener("blur", () => finishEdit());
    const stopSizes = [
      observeSize(wrapper, (width) => {
        trackWidth = width;
        if (shownActive) syncHandle();
      }),
      observeSize(label, (width) => {
        labelWidth = width;
        if (shownActive) syncHandle();
      }),
      observeSize(display, (width) => {
        valueWidth = width;
        if (shownActive) syncHandle();
      })
    ];
    apply(initial, true);
    return {
      update(next) {
        apply(next, false);
      },
      destroy() {
        clearTimeout(timer);
        stopGesture?.(false);
        fillPercent.stop();
        stretch.stop();
        handleWidth.stop();
        handleHeight.stop();
        stopSizes.forEach((stop) => stop());
        wrapper.remove();
      }
    };
  }

  // src/vanilla/timeline/motion.ts
  var PRESS_SCALE = 0.9;
  var PRESS_SPRING = { visualDuration: 0.15, bounce: 0.3 };
  function pressable(node, scale = PRESS_SCALE, spring = PRESS_SPRING) {
    const value = createSpringValue(1, (next) => {
      node.style.transform = next === 1 ? "" : `scale(${next})`;
    }, spring, 5e-4);
    let pressed = false;
    const release = () => {
      if (!pressed) return;
      pressed = false;
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      value.set(1);
    };
    const press = () => {
      if (pressed) return;
      pressed = true;
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
      value.set(scale);
    };
    const onPointerDown = (event) => {
      if (event.isPrimary && event.button === 0) press();
    };
    const onKeyDown = (event) => {
      if (event.key === "Enter" && !event.repeat) press();
    };
    const onKeyUp = (event) => {
      if (event.key === "Enter") release();
    };
    node.addEventListener("pointerdown", onPointerDown);
    node.addEventListener("keydown", onKeyDown);
    node.addEventListener("keyup", onKeyUp);
    node.addEventListener("blur", release);
    return () => {
      release();
      value.stop();
      node.style.transform = "";
      node.removeEventListener("pointerdown", onPointerDown);
      node.removeEventListener("keydown", onKeyDown);
      node.removeEventListener("keyup", onKeyUp);
      node.removeEventListener("blur", release);
    };
  }
  var MORPH_SPRING = { visualDuration: 0.3, bounce: 0.15 };
  function createPlayPauseMorph(host, initial) {
    const node = svg("svg", { class: "dialkit-glyph", viewBox: ICON_VIEWBOX, fill: "currentColor", stroke: "currentColor", "stroke-width": ICON_PLAY_STROKE, "stroke-linejoin": "round", "aria-hidden": "true" });
    const paths = ICON_PLAY_SHAPES.map(() => svg("path"));
    node.append(...paths);
    host.append(node);
    const draw = (t) => paths.forEach((path, i) => {
      const d = ICON_PAUSE_SHAPES[i].map(([x, y], j) => {
        const [px2, py] = ICON_PLAY_SHAPES[i][j];
        return `${j ? "L" : "M"}${+(x + (px2 - x) * t).toFixed(3)} ${+(y + (py - y) * t).toFixed(3)}`;
      }).join("") + "Z";
      path.setAttribute("d", d);
    });
    const value = createSpringValue(initial === "play" ? 1 : 0, draw, MORPH_SPRING, 1e-3);
    draw(value.get());
    return {
      set(key) {
        value.set(key === "play" ? 1 : 0);
      },
      destroy() {
        value.stop();
        node.remove();
      }
    };
  }

  // src/vanilla/value-control.ts
  var DIE = "M5 2H11Q14 2 14 5V11Q14 14 11 14H5Q2 14 2 11V5Q2 2 5 2Z M5 5h.35M10.65 5H11M8 8h.16M5 11h.35M10.65 11H11";
  function action(title, path, run) {
    const button = element("button", "dialkit-value-button");
    button.setAttribute("aria-label", title);
    button.title = title;
    button.append(icon(path));
    button.onclick = run;
    return button;
  }
  function setSlider(el, label, value, min, max, text) {
    el.tabIndex = 0;
    el.setAttribute("role", "slider");
    el.setAttribute("aria-label", label);
    el.setAttribute("aria-valuemin", String(min));
    el.setAttribute("aria-valuemax", String(max));
    el.setAttribute("aria-valuenow", String(value));
    el.setAttribute("aria-valuetext", text);
  }
  function format(value, { step, min, max }, unit = "") {
    return value.toFixed(Math.min(10, decimalsForStep(step, min, max))) + unit;
  }
  function numberText(output, unit) {
    const digits = document.createTextNode("");
    output.append(digits);
    if (unit) output.append(element("span", "dialkit-value-unit", unit));
    return digits;
  }
  function mountValueControl(host, initial) {
    const container = element("div", "dialkit-value-control");
    host.append(container);
    let props = initial;
    let editor = create();
    function create() {
      const { spec, label } = props;
      const change = (v) => props.onChange(v);
      if (spec.type === "progress") return progress(container, label, spec, change);
      const row = element("div", `dialkit-value-row dialkit-${spec.type}-row`);
      const name = element("span", "dialkit-slider-label dialkit-value-label", label);
      row.append(name);
      container.append(row);
      if (spec.type === "monitor") return monitor(row, () => props.spec);
      if (spec.type === "anchor") return anchor(row, label, change);
      return numeric(row, label, spec, change);
    }
    editor.paint(initial.value);
    return {
      update(next) {
        const rebuild = props.label !== next.label || props.spec !== next.spec && JSON.stringify(props.spec) !== JSON.stringify(next.spec);
        props = next;
        if (rebuild) {
          editor.destroy();
          container.replaceChildren();
          editor = create();
        }
        editor.paint(next.value);
      },
      destroy() {
        editor.destroy();
        container.remove();
      }
    };
  }
  function numeric(row, label, spec, change) {
    let value;
    let gesture = null;
    const paints = [];
    function drag(el, begin, tap) {
      el.classList.add("dialkit-scrubbable");
      el.onpointerdown = (event) => {
        if (gesture || event.button || !event.isPrimary || event.target.closest("button, input")) return;
        const before = value;
        const move2 = begin(event);
        if (!move2) return;
        event.preventDefault();
        event.stopPropagation();
        let moved = false;
        gesture = startPointerGesture(event, el, {
          move(next) {
            const dx = next.clientX - event.clientX;
            if (tap && !moved && Math.abs(dx) < 3) return;
            moved = true;
            move2(next, dx);
          },
          end(cancelled, last) {
            gesture = null;
            el.removeAttribute("data-dragging");
            if (cancelled) change(before);
            else if (!moved && last && Math.hypot(last.clientX - event.clientX, last.clientY - event.clientY) < 3) tap?.();
          }
        });
        el.dataset.dragging = "true";
      };
    }
    function field(title, axis, get, set, unit = "", axisName) {
      const cell = element("span", "dialkit-value-field");
      const output = element("span", "dialkit-value-number");
      const digits = numberText(output, unit);
      if (axisName !== void 0) {
        cell.classList.add("dialkit-vector-cell");
        cell.append(element("span", "dialkit-axis-name", axisName));
      }
      cell.append(output);
      row.append(cell);
      const { min, max, step } = axis;
      const apply = (v) => set(v, value);
      const edit = () => {
        if (cell.querySelector("input")) return;
        const input = element("input", "dialkit-value-input");
        input.inputMode = "decimal";
        input.setAttribute("aria-label", title);
        input.value = axisName === void 0 ? String(get()) : format(get(), axis);
        if (axisName !== void 0) {
          input.style.width = getComputedStyle(output).width;
          output.hidden = true;
        }
        cell.append(input);
        const finish = (cancel) => {
          input.onblur = null;
          const next = Number(input.value);
          input.remove();
          output.hidden = false;
          if (!cancel && input.value.trim() && Number.isFinite(next)) apply(next);
        };
        input.onblur = () => finish(false);
        input.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === "Escape" || e.key === "Enter") {
            e.preventDefault();
            finish(e.key === "Escape");
            cell.focus({ preventScroll: true });
          }
        };
        input.focus({ preventScroll: true });
        input.select();
      };
      cell.ondblclick = edit;
      cell.onkeydown = (e) => {
        if (spec.type === "angle" && !e.altKey && !e.ctrlKey && !e.metaKey && e.target === cell) {
          const delta = sliderKeyValue(e.key, 0, -10, 10, 1, e.shiftKey);
          if (delta !== void 0) {
            e.preventDefault();
            e.stopPropagation();
            apply(e.key === "Home" ? 0 : e.key === "End" ? stepAngle(0, step, -1) : stepAngle(get(), step, delta));
            return;
          }
        }
        handleSliderKey(e, get(), min, max, step, apply, edit, axis.origin);
      };
      drag(cell, () => {
        const start = get(), base = value;
        cell.focus({ preventScroll: true });
        return (e, dx) => {
          const offset = Math.round(dx / (e.altKey ? 8 : 2));
          set(spec.type === "angle" ? stepAngle(start, step, offset) : start + offset * step, base);
        };
      }, axisName === void 0 ? void 0 : edit);
      paints.push(() => {
        const next = get();
        digits.data = format(next, axis);
        setSlider(cell, title, next, min, max, digits.data + unit);
      });
      return cell;
    }
    if (spec.type === "range") {
      const axis = bounds(spec);
      const { min, max, step } = axis;
      const band = element("span", "dialkit-slider-fill");
      const out = element("span", "dialkit-value-number");
      const digits = numberText(out, spec.unit);
      row.append(band, out);
      const ratio = (v) => (v - min) / (max - min) * 100;
      const updateEnd = (pair, index, v) => change(index ? [pair[0], Math.max(pair[0], v)] : [Math.min(pair[1], v), pair[1]]);
      const handles = ["start", "end"].map((side, index) => {
        const handle = element("span", "dialkit-range-handle");
        row.append(handle);
        handle.onkeydown = (e) => {
          if (e.altKey || e.ctrlKey || e.metaKey) return;
          const pair = value;
          const next = sliderKeyValue(e.key, pair[index], min, max, step, e.shiftKey);
          if (next === void 0) return;
          e.preventDefault();
          e.stopPropagation();
          updateEnd(pair, index, next);
        };
        paints.push(() => {
          const pair = value;
          handle.style.left = ratio(pair[index]) + "%";
          setSlider(handle, label + " " + side, pair[index], index ? pair[0] : min, index ? max : pair[1], format(pair[index], axis, spec.unit));
        });
        return handle;
      });
      drag(row, (e) => {
        const pair = value, [a, b] = pair;
        const rect = row.getBoundingClientRect();
        const scale = (max - min) / rect.width;
        const at2 = min + (e.clientX - rect.left) * scale;
        const index = at2 < (a + b) / 2 ? 0 : 1;
        const edge = Math.abs(pair[index] - at2) <= scale * 10;
        if (!edge && at2 > a && at2 < b) return (_, dx) => {
          const delta = Math.max(min - a, Math.min(max - b, Math.round(dx * scale / step) * step));
          change([a + delta, b + delta]);
        };
        handles[index].focus({ preventScroll: true });
        const start = edge ? pair[index] : at2;
        if (!edge) updateEnd(pair, index, at2);
        return (_, dx) => updateEnd(pair, index, start + dx * scale);
      });
      paints.push(() => {
        const [a, b] = value;
        band.style.left = ratio(a) + "%";
        band.style.width = (b - a) / (max - min) * 100 + "%";
        digits.data = format(a, axis) + "\u2013" + format(b, axis);
      });
    } else if (spec.type === "vector") {
      let linked = spec.linked ?? false;
      const axes = spec.default.map((_, i) => bounds(spec, i));
      if (spec.linked !== void 0) {
        let paintLink2 = function() {
          link.setAttribute("aria-pressed", String(linked));
          link.setAttribute("aria-label", link.title = `${linked ? "Unlink" : "Link"} ${label} axes`);
        };
        var paintLink = paintLink2;
        const link = action("", ICON_LINK, () => {
          linked = !linked;
          paintLink2();
        });
        link.classList.add("dialkit-axis-link");
        paintLink2();
        row.append(link);
      }
      axes.forEach((axis, i) => {
        const key = vectorLabel(spec, i);
        field(`${label} ${key}`, axis, () => value[i], (v, base) => {
          const values = base;
          if (!linked) {
            const next = [...values];
            next[i] = v;
            change(next);
            return;
          }
          const additive = values[i] === 0;
          let factor = additive ? v : v / values[i];
          values.forEach((n, j) => {
            if (!additive && n === 0) return;
            const { min, max } = axes[j];
            const low = additive ? min - n : Math.min(min / n, max / n);
            const high = additive ? max - n : Math.max(min / n, max / n);
            factor = Math.max(low, Math.min(high, factor));
          });
          change(values.map((n) => additive ? n + factor : n * factor));
        }, vectorUnit(spec, i), key);
      });
    } else if (spec.type === "angle") {
      const axis = bounds(spec);
      const cell = field(label, axis, () => value, change, "\xB0");
      const dial = element("span", "dialkit-angle-knob");
      dial.setAttribute("aria-hidden", "true");
      row.append(dial);
      drag(dial, (down) => {
        cell.focus({ preventScroll: true });
        const rect = dial.getBoundingClientRect();
        const turn = (e) => {
          const x = e.clientX - rect.left - rect.width / 2;
          const y = e.clientY - rect.top - rect.height / 2;
          if (Math.hypot(x, y) < 2) return;
          const degrees = Math.atan2(x, -y) * 180 / Math.PI;
          change(e.shiftKey ? Math.round(degrees / 15) * 15 : degrees);
        };
        turn(down);
        return turn;
      });
      paints.push(() => {
        dial.style.transform = `rotate(${value}deg)`;
      });
    } else {
      const axis = bounds(spec);
      const nudge = (by) => change(sliderKeyValue(by > 0 ? "ArrowRight" : "ArrowLeft", value, axis.min, axis.max, axis.step));
      const minus = action("Decrease " + label, "M3 8h10", () => nudge(-1));
      const plus = action("Increase " + label, ICON_PLUS, () => nudge(1));
      if (spec.type === "stepper") row.append(minus);
      field(label, axis, () => value, change, spec.type === "stepper" ? spec.unit : "");
      if (spec.type === "seed") {
        row.append(action("Roll " + label, DIE, () => {
          const slot = axis.min + Math.floor(Math.random() * (axis.max - axis.min));
          change(slot < value ? slot : slot + 1);
        }));
      } else {
        row.append(plus);
        paints.push(() => {
          minus.disabled = value === axis.min;
          plus.disabled = value === axis.max;
        });
      }
    }
    return {
      paint(next) {
        value = next;
        paints.forEach((fn) => fn());
      },
      destroy() {
        gesture?.(false);
      }
    };
  }
  function progress(host, label, spec, change) {
    const row = element("div", "dialkit-progress-row");
    const play = element("button", "dialkit-value-button");
    const glyph = createPlayPauseMorph(play, "play");
    let frame = null;
    let current2 = 0, expected = 0;
    function playing(active) {
      glyph.set(active ? "pause" : "play");
      play.setAttribute("aria-label", play.title = (active ? "Pause " : "Play ") + label);
    }
    function pause() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      playing(false);
    }
    const sliderProps = (value) => ({
      label,
      value: Math.round(value * 100),
      min: 0,
      max: 100,
      step: 1,
      unit: "%",
      onChange(v) {
        pause();
        change(v / 100);
      }
    });
    const slider = mountSlider(row, sliderProps(0));
    row.append(play);
    host.append(row);
    playing(false);
    row.addEventListener("pointerdown", (e) => {
      if (frame !== null && !play.contains(e.target)) pause();
    }, true);
    play.onclick = () => {
      if (frame !== null) return pause();
      const duration = spec.duration && Number.isFinite(spec.duration) && spec.duration > 0 ? spec.duration : 1;
      const from = current2 === 1 ? 0 : current2;
      let previous = performance.now(), elapsed = 0;
      expected = current2;
      const tick = (now) => {
        if (host.getAttribute("aria-disabled") === "true") return pause();
        elapsed += Math.max(0, now - previous) * TimelineStore.getPlaybackRate();
        previous = Math.max(previous, now);
        const t = from + elapsed / (duration * 1e3);
        if (t >= 1 && !spec.loop) {
          pause();
          change(1);
          return;
        }
        frame = requestAnimationFrame(tick);
        expected = Math.round(t % 1 * 1e3) / 1e3;
        change(expected);
      };
      playing(true);
      frame = requestAnimationFrame(tick);
    };
    return {
      paint(next) {
        current2 = next;
        if (frame !== null && current2 !== expected) pause();
        slider.update(sliderProps(current2));
      },
      destroy() {
        if (frame !== null) cancelAnimationFrame(frame);
        slider.destroy();
        glyph.destroy();
      }
    };
  }
  function anchor(row, label, change) {
    const display = element("span", "dialkit-value-number");
    const grid = element("div", "dialkit-anchor-grid");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", label);
    row.append(display, grid);
    const buttons = anchors.map((value, i) => {
      const button = element("button");
      button.title = value;
      button.setAttribute("aria-label", label + " " + value);
      button.onclick = (event) => {
        if (event.detail === 0) change(value);
      };
      button.onkeydown = (e) => {
        const next = e.key === "ArrowDown" ? i < 6 ? i + 3 : i : e.key === "ArrowUp" ? i >= 3 ? i - 3 : i : e.key === "ArrowLeft" ? i % 3 ? i - 1 : i : e.key === "ArrowRight" ? i % 3 < 2 ? i + 1 : i : e.key === "Home" ? 0 : e.key === "End" ? 8 : void 0;
        if (next === void 0) return;
        e.preventDefault();
        e.stopPropagation();
        buttons[next].focus({ preventScroll: true });
        change(anchors[next]);
      };
      grid.append(button);
      return button;
    });
    let gesture = null;
    grid.onpointerdown = (event) => {
      if (gesture || !event.isPrimary || event.button !== 0) return;
      const rect = grid.getBoundingClientRect();
      const original = buttons.findIndex((button) => button.tabIndex === 0);
      let current2 = original;
      const index = (ratio) => Math.max(0, Math.min(2, Math.floor(ratio * 3)));
      const pick = (pointer) => {
        const x = index((pointer.clientX - rect.left) / rect.width);
        const y = index((pointer.clientY - rect.top) / rect.height);
        const next = y * 3 + x;
        if (current2 === next) return;
        current2 = next;
        change(anchors[next]);
      };
      event.preventDefault();
      gesture = startPointerGesture(event, grid, {
        move: pick,
        end(cancelled, last) {
          gesture = null;
          if (!last && !cancelled) return;
          if (cancelled && original >= 0) {
            current2 = original;
            change(anchors[original]);
          } else if (last) pick(last);
          buttons[current2]?.focus({ preventScroll: true });
        }
      });
      pick(event);
    };
    return {
      paint(value) {
        display.textContent = String(value).replace(/^./, (c) => c.toUpperCase());
        buttons.forEach((button, i) => {
          const selected = value === anchors[i];
          button.setAttribute("aria-pressed", String(selected));
          button.tabIndex = selected ? 0 : -1;
        });
      },
      destroy() {
        gesture?.(false);
      }
    };
  }
  function monitor(row, getSpec) {
    const output = element("span", "dialkit-value-number", "\u2014");
    const chart = svg("svg", { viewBox: "0 0 236 26", preserveAspectRatio: "none", "aria-hidden": "true" });
    const fill = svg("path", { fill: "currentColor", opacity: 0.1 });
    const line = svg("path", { fill: "none", stroke: "currentColor", "stroke-width": 1.25, "vector-effect": "non-scaling-stroke" });
    chart.append(fill, line);
    row.append(output, chart);
    const samples = [];
    const config = getSpec();
    const interval = Number.isFinite(config.interval) ? Math.max(16, config.interval) : 50;
    const precision = Number.isFinite(config.decimals) ? Math.max(0, Math.min(10, config.decimals)) : 0;
    function sample2() {
      if (row.parentElement?.getAttribute("aria-disabled") === "true") return;
      let value;
      try {
        value = getSpec().read();
      } catch {
        value = NaN;
      }
      if (!Number.isFinite(value)) {
        output.textContent = "\u2014";
        return;
      }
      output.textContent = value.toFixed(precision) + (config.unit ? " " + config.unit : "");
      if (samples.length >= 60) samples.shift();
      samples.push(value);
      const min = Number.isFinite(config.min) ? config.min : Math.min(...samples);
      const max = Number.isFinite(config.max) ? config.max : Math.max(...samples);
      const x = (60 - samples.length) * 4;
      const d = samples.map((s, i) => {
        const fraction = max > min ? Math.max(0, Math.min(1, (s - min) / (max - min))) : 0.5;
        return `${i ? "L" : "M"}${x + i * 4} ${(24 - 22 * fraction).toFixed(2)}`;
      }).join("");
      line.setAttribute("d", d);
      fill.setAttribute("d", d + `L236 26H${x}Z`);
    }
    let timer;
    let visible = typeof IntersectionObserver === "undefined";
    let disposed = false;
    const sync = () => {
      clearInterval(timer);
      if (!disposed && visible && !document.hidden) {
        timer = window.setInterval(sample2, interval);
        sample2();
      }
    };
    const observer = visible ? null : new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      sync();
    });
    observer?.observe(row);
    document.addEventListener("visibilitychange", sync);
    sync();
    return {
      paint(_value) {
      },
      destroy() {
        disposed = true;
        observer?.disconnect();
        document.removeEventListener("visibilitychange", sync);
        clearInterval(timer);
      }
    };
  }

  // src/dropdown-position.ts
  function getDropdownPosition(trigger, portalRoot, options = {}) {
    const { dropdownHeight = 0, gap = 4, allowAbove = true } = options;
    const triggerRect = trigger.getBoundingClientRect();
    const viewport2 = window.visualViewport;
    const viewportTop = viewport2?.offsetTop ?? 0;
    const viewportLeft = viewport2?.offsetLeft ?? 0;
    const viewportHeight = viewport2?.height ?? window.innerHeight;
    const viewportWidth = viewport2?.width ?? window.innerWidth;
    const margin = 8;
    const spaceBelow = Math.max(0, viewportTop + viewportHeight - triggerRect.bottom - gap - margin);
    const spaceAbove = Math.max(0, triggerRect.top - viewportTop - gap - margin);
    const above = allowAbove && spaceBelow < dropdownHeight && spaceAbove > spaceBelow;
    let maxHeight = Math.min(options.maxHeight ?? 320, above ? spaceAbove : spaceBelow);
    const height = Math.min(dropdownHeight, maxHeight);
    const width = Math.min(Math.max(options.minWidth ?? 0, options.width ?? triggerRect.width), Math.max(0, viewportWidth - margin * 2));
    let left = Math.max(viewportLeft + margin, Math.min(triggerRect.left, viewportLeft + viewportWidth - width - margin));
    let top = Math.max(viewportTop + margin, above ? triggerRect.top - height - gap : triggerRect.bottom + gap);
    if (options.preferSide) {
      const sideRect = trigger.closest(".dialkit-panel-inner")?.getBoundingClientRect() ?? triggerRect;
      const before = sideRect.left - width - gap;
      const after = sideRect.right + gap;
      if (before >= viewportLeft + margin) left = before;
      else if (after + width <= viewportLeft + viewportWidth - margin) left = after;
      maxHeight = Math.min(options.maxHeight ?? 480, viewportHeight - margin * 2);
      top = Math.max(viewportTop + margin, Math.min(triggerRect.top - 32, viewportTop + viewportHeight - Math.min(dropdownHeight, maxHeight) - margin));
    }
    if (!options.fixed && portalRoot instanceof Element) {
      const rootRect = portalRoot.getBoundingClientRect();
      top += portalRoot.scrollTop - rootRect.top - portalRoot.clientTop;
      left += portalRoot.scrollLeft - rootRect.left - portalRoot.clientLeft;
    }
    return { top, left, width, above, maxHeight };
  }
  function applyDropdownPosition(popup, position2, anchorOrigin = false) {
    const { style } = popup;
    const next = {
      top: `${position2.top}px`,
      left: `${position2.left}px`,
      width: `${position2.width}px`,
      maxHeight: `${position2.maxHeight}px`
    };
    if (anchorOrigin) next.transformOrigin = position2.above ? "center bottom" : "center top";
    for (const key in next) {
      if (style[key] !== next[key]) style[key] = next[key];
    }
  }
  function enclosingShadowRoots(node) {
    const roots = [];
    let root = node.getRootNode();
    while (root instanceof ShadowRoot) {
      roots.push(root);
      root = root.host.getRootNode();
    }
    return roots;
  }
  function observeDropdownPosition(trigger, update, popup) {
    let disposed = false;
    let frame = 0;
    let following = false;
    let still2 = 0;
    let lastRect = "";
    let observed = null;
    let mover;
    let retry;
    const rectKey = () => {
      const { left, top, width, height } = trigger.getBoundingClientRect();
      return `${left},${top},${width},${height}`;
    };
    const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(() => run()) : void 0;
    const adopt = () => {
      const floating = popup?.();
      if (!floating?.isConnected) return !popup;
      if (floating.style.position === "fixed" && typeof floating.showPopover === "function" && !floating.matches(":popover-open")) {
        floating.setAttribute("popover", "manual");
        floating.showPopover();
      }
      if (observed !== floating) {
        if (observed) sizes?.unobserve(observed);
        sizes?.observe(floating);
        observed = floating;
      }
      return true;
    };
    const stopWatching = () => {
      clearTimeout(retry);
      mover?.disconnect();
      mover = void 0;
    };
    const watch = (threshold = 1) => {
      stopWatching();
      if (disposed || following || typeof IntersectionObserver !== "function") return;
      const rect = trigger.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const view = trigger.ownerDocument.documentElement;
      const rootMargin = [rect.top, view.clientWidth - rect.right, view.clientHeight - rect.bottom, rect.left].map((inset) => `${-Math.floor(inset)}px`).join(" ");
      let first = true;
      const seen = (entries) => {
        const ratio = entries[entries.length - 1].intersectionRatio;
        if (ratio !== threshold) {
          if (!first) {
            follow();
            return;
          }
          if (ratio) watch(ratio);
          else retry = setTimeout(() => watch(1e-7), 1e3);
          return;
        }
        first = false;
      };
      const init = { rootMargin, threshold: Math.max(0, Math.min(1, threshold)) || 1 };
      try {
        mover = new IntersectionObserver(seen, { ...init, root: trigger.ownerDocument });
      } catch {
        mover = new IntersectionObserver(seen, init);
      }
      mover.observe(trigger);
    };
    const follow = () => {
      if (disposed || following) return;
      following = true;
      still2 = 0;
      stopWatching();
      cancelAnimationFrame(frame);
      const step = () => {
        if (disposed) return;
        const next = rectKey();
        if (next !== lastRect) {
          still2 = 0;
          run();
        } else if (++still2 >= 3) {
          following = false;
          frame = 0;
          watch();
          return;
        }
        if (!disposed) frame = requestAnimationFrame(step);
      };
      step();
    };
    const run = () => {
      if (disposed) return;
      const adopted = adopt();
      lastRect = rectKey();
      update();
      if (disposed) return;
      if (!adopted) schedule();
      else if (!following) watch();
    };
    const schedule = () => {
      if (disposed || following || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        run();
      });
    };
    const scrollRoots = [window, ...enclosingShadowRoots(trigger)];
    scrollRoots.forEach((root) => root.addEventListener("scroll", schedule, { capture: true, passive: true }));
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", schedule);
    sizes?.observe(trigger);
    run();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stopWatching();
      sizes?.disconnect();
      scrollRoots.forEach((root) => root.removeEventListener("scroll", schedule, { capture: true }));
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", schedule);
    };
  }
  function getDialKitPortalRoot(trigger) {
    return trigger?.closest(".dialkit-root") ?? null;
  }
  function isFloatingControlTarget(target) {
    return target instanceof Element && target.closest(".dialkit-color-popover, .dialkit-image-popover, .dialkit-select-dropdown") !== null;
  }
  function clipBar(section, clipKey) {
    if (!section) return null;
    for (const bar of Array.from(section.querySelectorAll("[data-clip-key]"))) {
      if (bar.dataset.clipKey === clipKey) return bar;
    }
    return null;
  }
  function clipAnchorRect(section, clipKey, stepKey) {
    const bar = clipBar(section, clipKey);
    if (!bar) return null;
    const anchor2 = stepKey && bar.querySelector(`[data-step="${stepKey}"]`) || bar;
    const { left, top, right, bottom, width, height } = anchor2.getBoundingClientRect();
    return { left, top, right, bottom, width, height };
  }
  function returnFocusToClip(section, clipKey) {
    const active = getActiveElement(section) ?? getActiveElement();
    if (active && active !== document.body && !active.closest(".dialkit-timeline-popover")) return;
    clipBar(section, clipKey)?.focus({ preventScroll: true });
  }

  // src/vanilla/gradient.ts
  function colorAt({ stops }, position2) {
    const i = stops.findIndex((s) => s.position > position2);
    if (i < 0) return stops[stops.length - 1].color;
    if (!i) return stops[0].color;
    const a = stops[i - 1], b = stops[i];
    if (a.position === position2) return a.color;
    const t = (position2 - a.position) / (b.position - a.position);
    const left = parseColor(a.color), right = parseColor(b.color);
    const x = colorToRgb(left), y = colorToRgb(right);
    const alpha = left.a * (1 - t) + right.a * t;
    const mix2 = (i2) => alpha ? (x[i2] * left.a * (1 - t) + y[i2] * right.a * t) / alpha : 0;
    return formatColor(rgbToColor([mix2(0), mix2(1), mix2(2)], alpha), "hex");
  }
  var angleSpec = { type: "angle" };
  var centerSpec = { type: "vector", default: [50, 50], min: 0, max: 100, step: 1, unit: "%" };
  function mountGradientEditor(host, initial, onSelect, onChange) {
    let { gradient, selected, label, value } = initial;
    const commit = () => onChange(gradient, selected, gradientCSS(gradient));
    const body = element("div", "dialkit-gradient-editor");
    const track = element("div", "dialkit-gradient-track");
    const strip = element("div", "dialkit-gradient-strip");
    const add = element("button", "dialkit-value-button");
    const remove = element("button", "dialkit-value-button");
    add.setAttribute("aria-label", add.title = "Add color stop");
    remove.setAttribute("aria-label", remove.title = "Remove color stop");
    add.append(icon(ICON_PLUS));
    remove.append(icon(ICON_TRASH));
    strip.append(track, add, remove);
    body.append(strip);
    host.append(body);
    let gesture = null;
    let angle;
    let center;
    let drawnKind;
    function clearGeometry() {
      angle?.destroy();
      center?.destroy();
      angle = center = void 0;
    }
    function paintGeometry() {
      if (drawnKind !== gradient.kind) {
        clearGeometry();
        drawnKind = gradient.kind;
      }
      if (gradient.kind !== "radial") {
        const props = {
          label: "Angle",
          spec: angleSpec,
          value: gradient.angle,
          onChange(value2) {
            const degrees = normalizeControl(angleSpec, value2);
            if (typeof degrees !== "number" || gradient.angle === degrees) return;
            gradient.angle = degrees;
            commit();
          }
        };
        if (angle) angle.update(props);
        else angle = mountValueControl(body, props);
      }
      if (gradient.kind !== "linear") {
        const props = {
          label: "Center",
          spec: centerSpec,
          value: gradient.center,
          onChange(value2) {
            const point = normalizeControl(centerSpec, value2);
            if (!Array.isArray(point) || point.length !== 2) return;
            if (point[0] === gradient.center[0] && point[1] === gradient.center[1]) return;
            gradient.center = point;
            commit();
          }
        };
        if (center) center.update(props);
        else center = mountValueControl(body, props);
      }
    }
    const handles = [];
    function select(i) {
      handles[i].focus({ preventScroll: true });
    }
    function insert(position2) {
      const stops = gradient.stops;
      const next = stops.findIndex((s) => s.position > position2);
      selected = next < 0 ? stops.length : next;
      stops.splice(selected, 0, { position: position2, color: colorAt(gradient, position2) });
      commit();
      select(selected);
    }
    let pressedTrack = false;
    track.onpointerdown = (e) => {
      if (e.isPrimary && e.button === 0) pressedTrack = e.target === track;
    };
    track.onclick = (e) => {
      if (!pressedTrack || e.target !== track) return;
      pressedTrack = false;
      const rect = track.getBoundingClientRect();
      insert(Math.round(clamp((e.clientX - rect.left) / rect.width) * 100));
    };
    add.onclick = () => {
      const stops = gradient.stops;
      const gaps = [0, ...stops.map((s) => s.position), 100];
      let widest = 0;
      for (let i = 1; i < gaps.length - 1; i++) {
        if (gaps[i + 1] - gaps[i] > gaps[widest + 1] - gaps[widest]) widest = i;
      }
      insert((gaps[widest] + gaps[widest + 1]) / 2);
    };
    remove.onclick = () => {
      if (gradient.stops.length <= 2) return;
      gradient.stops.splice(selected, 1);
      selected = Math.min(selected, gradient.stops.length - 1);
      commit();
      select(selected);
    };
    function makeHandle(i) {
      const node = element("div", "dialkit-gradient-stop");
      node.tabIndex = 0;
      node.setAttribute("role", "slider");
      const move2 = (v) => {
        const stops = gradient.stops;
        const position2 = clamp(v, stops[i - 1]?.position ?? 0, stops[i + 1]?.position ?? 100);
        if (position2 === stops[i].position) return;
        stops[i].position = position2;
        commit();
      };
      node.onfocus = () => onSelect(i);
      node.onkeydown = (e) => {
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          remove.click();
          return;
        }
        handleSliderKey(e, gradient.stops[i].position, 0, 100, 1, move2, () => select(i));
      };
      node.onpointerdown = (e) => {
        if (e.button || !e.isPrimary || gesture) return;
        e.preventDefault();
        select(i);
        const start = gradient.stops[i].position, width = track.getBoundingClientRect().width;
        const original = value;
        gesture = startPointerGesture(e, node, {
          move: (next) => move2(Math.round(start + (next.clientX - e.clientX) / width * 100)),
          end(cancelled) {
            gesture = null;
            if (!cancelled || value === original) return;
            gradient.stops[i].position = start;
            onChange(gradient, selected, original);
          }
        });
      };
      track.append(node);
      return node;
    }
    function paint() {
      const stops = gradient.stops;
      if (stops.length !== handles.length) {
        gesture?.(false);
        while (handles.length > stops.length) handles.pop().remove();
        while (handles.length < stops.length) handles.push(makeHandle(handles.length));
      }
      track.style.setProperty("--dial-color", rampCSS(stops));
      handles.forEach((node, i) => {
        const stop = stops[i];
        node.setAttribute("aria-label", label + " stop " + (i + 1) + " position");
        node.dataset.selected = String(i === selected);
        node.style.left = stop.position + "%";
        node.style.backgroundColor = stop.color;
        node.setAttribute("aria-valuenow", String(stop.position));
        node.setAttribute("aria-valuetext", stop.position + "%");
        node.setAttribute("aria-valuemin", String(stops[i - 1]?.position ?? 0));
        node.setAttribute("aria-valuemax", String(stops[i + 1]?.position ?? 100));
      });
      remove.disabled = stops.length <= 2;
      paintGeometry();
    }
    paint();
    return {
      update(next) {
        if (next.gradient !== gradient) gesture?.(false);
        ({ gradient, selected, label, value } = next);
        paint();
      },
      destroy() {
        gesture?.(false);
        clearGeometry();
        body.remove();
      }
    };
  }

  // src/vanilla/segmented.ts
  var PILL_SLIDE = "left 0.2s cubic-bezier(0.25, 1, 0.5, 1), width 0.2s cubic-bezier(0.25, 1, 0.5, 1)";
  function mountSegmentedControl(host, initial) {
    let props = initial;
    const group = element("div", "dialkit-segmented");
    group.setAttribute("role", "radiogroup");
    group.addEventListener("keydown", handleSegmentKey);
    const pill = element("div", "dialkit-segmented-pill");
    pill.setAttribute("aria-hidden", "true");
    group.append(pill);
    host.append(group);
    labelSegmentedControl(group);
    let buttons = [];
    let shown = [];
    let activeIndex = -1;
    let spans = [];
    let pillLeft = NaN, pillWidth = NaN;
    const measure = () => {
      spans = buttons.map((button) => ({ left: button.offsetLeft, width: button.offsetWidth }));
    };
    const placePill = (slide) => {
      const span = spans[activeIndex];
      if (!span || span.width === 0 || span.left === pillLeft && span.width === pillWidth)
        return;
      pill.style.transition = slide && !Number.isNaN(pillLeft) && !prefersReducedMotion() ? PILL_SLIDE : "none";
      pill.style.left = `${pillLeft = span.left}px`;
      pill.style.width = `${pillWidth = span.width}px`;
    };
    const mark = (index, active) => {
      const button = buttons[index];
      if (!button)
        return;
      button.dataset.active = String(active);
      button.setAttribute("aria-checked", String(active));
      button.tabIndex = active ? 0 : -1;
    };
    const sameOptions2 = (next) => next === shown || next.length === shown.length && next.every((option, index) => option.value === shown[index].value && option.label === shown[index].label);
    function apply(next, first) {
      const previous = props;
      props = next;
      if (!first && next === previous)
        return;
      let rebuilt = false;
      if (first || !sameOptions2(next.options)) {
        const active = getActiveElement(group);
        const focused = buttons.indexOf(active);
        const focusedValue = focused >= 0 ? shown[focused]?.value : void 0;
        buttons.forEach((button) => button.remove());
        buttons = next.options.map((option, index2) => {
          const button = element("button", "dialkit-segmented-button", option.label);
          button.setAttribute("role", "radio");
          button.addEventListener("click", () => props.onChange(props.options[index2].value));
          group.append(button);
          return button;
        });
        shown = next.options;
        activeIndex = -1;
        buttons.forEach((_, index2) => mark(index2, false));
        if (focusedValue !== void 0)
          buttons[next.options.findIndex((option) => option.value === focusedValue)]?.focus({ preventScroll: true });
        rebuilt = true;
      } else
        shown = next.options;
      const index = next.options.findIndex((option) => option.value === next.value);
      if (rebuilt || index !== activeIndex) {
        mark(activeIndex, false);
        mark(activeIndex = index, true);
        pill.hidden = index < 0;
        if (index < 0 && buttons.length) buttons[0].tabIndex = 0;
        else if (index > 0) buttons[0].tabIndex = -1;
        if (rebuilt && !first)
          measure();
        placePill(!rebuilt);
      }
    }
    const stopSize = observeSize(group, () => {
      measure();
      placePill(false);
    });
    apply(initial, true);
    return {
      update(next) {
        apply(next, false);
      },
      destroy() {
        stopSize();
        group.remove();
      }
    };
  }
  var TOGGLE_OPTIONS = [{ value: "off", label: "Off" }, { value: "on", label: "On" }];
  function mountToggle(host, initial) {
    let props = initial;
    const row = element("div", "dialkit-labeled-control");
    const label = element("span", "dialkit-labeled-control-label");
    const labelNode = document.createTextNode(props.label);
    label.append(labelNode);
    row.append(label);
    host.append(row);
    const pill = createShortcutPill(label, formatToggleShortcut);
    pill.sync(props.shortcut, props.shortcutActive);
    const onChange = (value) => props.onChange(value === "on");
    const segmented = mountSegmentedControl(row, { options: TOGGLE_OPTIONS, value: props.checked ? "on" : "off", onChange });
    return {
      update(next) {
        const previous = props;
        props = next;
        if (next === previous)
          return;
        if (next.label !== previous.label)
          labelNode.data = next.label;
        pill.sync(next.shortcut, next.shortcutActive);
        if (next.checked !== previous.checked)
          segmented.update({ options: TOGGLE_OPTIONS, value: next.checked ? "on" : "off", onChange });
      },
      destroy() {
        segmented.destroy();
        row.remove();
      }
    };
  }

  // src/color-control.ts
  var modes = [
    { value: "solid", label: "Solid" },
    { value: "linear", label: "Linear" },
    { value: "radial", label: "Radial" },
    { value: "conic", label: "Angular" }
  ];
  var colorFormats = [
    { value: "hex", label: "Hex" },
    { value: "oklch", label: "OKLCH" },
    { value: "p3", label: "Display P3" }
  ];
  function mountColorControl(host, initial, presentation = "popover") {
    return mountColorEditor(host, initial, presentation);
  }
  function mountColorEditor(host, initial, presentation, frameRender = false) {
    const inline = presentation === "inline";
    let props = initial;
    let gradient = parseGradient(initial.value);
    let selected = 0;
    const currentColor = () => gradient?.stops[selected].color ?? props.value;
    let color = parseColor(currentColor()) ?? { l: 0, c: 0, h: 0, a: 1 };
    let format2 = colorFormat(currentColor());
    let previousGradient;
    let original;
    function rememberGradient(value) {
      original = gradient ? { css: gradientCSS(gradient), value } : void 0;
    }
    let popup;
    let destroyPicker = () => {
    };
    let stopPosition;
    let paintFrame = 0;
    let updatePicker = () => {
    };
    let stopGesture = null;
    let drawn = {};
    const row = element("div", "dialkit-color-control");
    const label = element("span", "dialkit-color-label");
    const inputs = element("div", "dialkit-color-inputs");
    const field = element("label", "dialkit-color-field");
    const valueInput = element("input", "dialkit-color-value");
    valueInput.type = "text";
    valueInput.spellcheck = false;
    valueInput.autocomplete = "off";
    const swatch = element("button", "dialkit-color-swatch");
    swatch.setAttribute("aria-haspopup", "dialog");
    swatch.setAttribute("aria-expanded", "false");
    field.append(valueInput);
    inputs.append(field, swatch);
    row.append(label, inputs);
    host.append(row);
    if (inline) row.style.display = "none";
    const render = () => {
      if (drawn.label !== props.label) {
        label.textContent = props.label;
        valueInput.setAttribute("aria-label", `${props.label} color value`);
        swatch.setAttribute("aria-label", `Pick ${props.label.toLowerCase()} color`);
      }
      if (getActiveElement(valueInput) !== valueInput && valueInput.value !== props.value) valueInput.value = props.value;
      if (drawn.value !== props.value) {
        valueInput.title = props.value;
        row.dataset.fill = gradient ? "gradient" : "solid";
        swatch.title = props.value;
        swatch.style.setProperty("--dial-color", props.value);
      }
      drawn = { label: props.label, value: props.value };
      updatePicker();
    };
    function readColor(value) {
      const parsed = parseColor(value);
      if (parsed) color = { ...parsed, h: parsed.c < 1e-7 ? color.h : parsed.h };
      format2 = colorFormat(value);
    }
    function publish(value) {
      if (original?.css === value) value = original.value;
      const changed = value !== props.value;
      props = { ...props, value };
      render();
      if (changed) props.onChange(value);
    }
    function writeColor(value) {
      if (gradient) gradient.stops[selected].color = value;
      publish(gradient ? gradientCSS(gradient) : value);
    }
    function switchMode(mode) {
      if (mode === (gradient?.kind ?? "solid")) return;
      stopGesture?.(false);
      if (mode === "solid") {
        previousGradient = gradient;
        const value = currentColor();
        gradient = void 0;
        publish(value);
        return;
      }
      if (gradient) {
        gradient.kind = mode;
        publish(gradientCSS(gradient));
        return;
      }
      const solid = parseColor(props.value) ? props.value : formatColor(color, format2);
      if (previousGradient) {
        gradient = previousGradient;
        gradient.kind = mode;
      } else {
        selected = 0;
        gradient = { kind: mode, angle: mode === "conic" ? 0 : 90, shape: "ellipse", center: [50, 50], stops: [
          { color: solid, position: 0 },
          { color: formatColor({ ...color, a: color.a ? 0 : 1 }, format2), position: 100 }
        ] };
      }
      writeColor(solid);
    }
    const commit = (next, nextFormat = format2) => {
      format2 = nextFormat;
      color = format2 === "oklch" ? next : fitGamut(next, format2 === "p3" ? "p3" : "srgb");
      writeColor(formatColor(color, format2));
    };
    const acceptText = (input) => {
      const value = input.value.trim();
      const next = props.allowGradient === false ? void 0 : parseGradient(value);
      if (!next && !parseColor(value)) {
        input.setAttribute("aria-invalid", "true");
        input.title = "Enter a CSS color" + (props.allowGradient === false ? "" : " or gradient");
        return false;
      }
      input.removeAttribute("aria-invalid");
      if (next || input === valueInput) {
        gradient = next;
        previousGradient = void 0;
        rememberGradient(value);
        selected = 0;
        readColor(next?.stops[0].color ?? value);
        publish(value);
      } else {
        readColor(value);
        writeColor(value);
      }
      input.value = input === valueInput ? props.value : currentColor();
      input.title = input.value;
      return true;
    };
    valueInput.addEventListener("change", () => acceptText(valueInput));
    valueInput.addEventListener("focus", () => {
      if (gradient) valueInput.select();
    });
    valueInput.addEventListener("blur", () => {
      valueInput.value = valueInput.title = props.value;
      valueInput.removeAttribute("aria-invalid");
    });
    valueInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        if (acceptText(valueInput)) valueInput.blur();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        valueInput.value = props.value;
        valueInput.removeAttribute("aria-invalid");
        valueInput.blur();
      }
      e.stopPropagation();
    });
    const close = (restoreFocus = false) => {
      stopGesture?.(false);
      destroyPicker();
      destroyPicker = () => {
      };
      previousGradient = void 0;
      if (!gradient) selected = 0;
      stopPosition?.();
      stopPosition = void 0;
      cancelAnimationFrame(paintFrame);
      popup?.remove();
      popup = void 0;
      updatePicker = () => {
      };
      delete row.dataset.open;
      swatch.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", outside);
      stopFocus?.();
      stopFocus = void 0;
      if (restoreFocus) swatch.focus({ preventScroll: true });
    };
    let stopFocus;
    const outside = (e) => {
      if (!eventWithin(e, popup, row)) close();
    };
    const open = () => {
      if (popup) {
        if (!inline) close();
        return;
      }
      rememberGradient(props.value);
      const root = inline ? host : getDialKitPortalRoot(host) ?? host;
      popup = element("div", "dialkit-color-popover");
      popup.dataset.presentation = presentation;
      popup.style.position = inline ? "static" : "fixed";
      popup.setAttribute("role", inline ? "group" : "dialog");
      popup.setAttribute("aria-label", `${props.label} color picker`);
      const plane = element("div", "dialkit-color-plane");
      plane.setAttribute("role", "group");
      plane.setAttribute("aria-label", "Color field; use arrow keys to adjust saturation and lightness");
      plane.tabIndex = 0;
      const canvas = element("canvas", "dialkit-color-canvas");
      canvas.width = 252;
      canvas.height = 160;
      canvas.setAttribute("aria-hidden", "true");
      const marker = element("span", "dialkit-color-marker");
      marker.setAttribute("aria-hidden", "true");
      plane.append(canvas, marker);
      const tracks = element("div", "dialkit-color-tracks");
      function track(name, max, step, className) {
        const line = element("label", "dialkit-color-track-row");
        const nameEl = element("span", "", name);
        const input = element("input", `dialkit-color-track ${className}`);
        input.type = "range";
        input.min = "0";
        input.max = String(max);
        input.step = String(step);
        input.setAttribute("aria-label", name);
        line.append(nameEl, input);
        tracks.append(line);
        return input;
      }
      const hue = track("Hue", 360, 0.1, "dialkit-color-hue");
      const opacity = track("Opacity", 100, 1, "dialkit-color-opacity");
      hue.addEventListener("input", () => {
        const h = Number(hue.value);
        commit({ ...color, h, c: saturation * maxChroma(color.l, h, planeSpace()) });
      });
      opacity.addEventListener("input", () => commit({ ...color, a: Number(opacity.value) / 100 }));
      const modeRow = element("div", "dialkit-labeled-control dialkit-color-mode-row");
      const modeProps = () => ({ options: modes, value: gradient?.kind ?? "solid", onChange: switchMode });
      const mode = mountSegmentedControl(modeRow, modeProps());
      modeRow.querySelector('[role="radiogroup"]').setAttribute("aria-label", "Fill type");
      const ramp = element("div", "dialkit-color-ramp");
      let editor;
      function selectStop(index) {
        if (selected === index) return;
        stopGesture?.(false);
        selected = index;
        readColor(currentColor());
        updatePicker();
      }
      function editRamp(next, index, value) {
        gradient = next;
        selected = index;
        readColor(currentColor());
        publish(value);
      }
      const formatRow = element("div", "dialkit-labeled-control dialkit-color-format-row");
      const formatProps = () => ({
        options: colorFormats,
        value: format2,
        onChange: (f) => commit(color, f)
      });
      const formats = mountSegmentedControl(formatRow, formatProps());
      formatRow.querySelector('[role="radiogroup"]').setAttribute("aria-label", "Color format");
      destroyPicker = () => {
        mode.destroy();
        editor?.destroy();
        formats.destroy();
      };
      const outputRow = element("label", "dialkit-color-css-row");
      const output = element("input", "dialkit-color-css-input");
      outputRow.append(output);
      output.type = "text";
      output.spellcheck = false;
      output.setAttribute("aria-label", "CSS color");
      output.addEventListener("change", () => acceptText(output));
      output.addEventListener("blur", () => {
        output.value = output.title = currentColor();
        output.removeAttribute("aria-invalid");
      });
      output.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          acceptText(output);
        }
      });
      let lastHue = -1;
      let lastSpace = "";
      let lastHueTrack = "";
      let saturation = 0;
      const planeSpace = () => format2 === "hex" ? "srgb" : "p3";
      const ctx = canvas.getContext("2d", frameRender ? { colorSpace: "srgb", willReadFrequently: true } : { colorSpace: "display-p3" });
      const canvasSpace = ctx?.getContextAttributes?.().colorSpace === "display-p3" ? "p3" : "srgb";
      const paint = () => {
        if (!ctx) return;
        const space = planeSpace();
        if (lastHue === color.h && lastSpace === space) return;
        lastHue = color.h;
        lastSpace = space;
        const pixels = ctx.createImageData(canvas.width, canvas.height);
        for (let y = 0; y < canvas.height; y++) {
          const l = 1 - y / (canvas.height - 1);
          const max = maxChroma(l, color.h, space);
          for (let x = 0; x < canvas.width; x++) {
            const sample2 = { l, c: x / (canvas.width - 1) * max, h: color.h, a: 1 };
            const rgb = colorToRgb(sample2, canvasSpace);
            const index = (y * canvas.width + x) * 4;
            rgb.forEach((n, i) => {
              pixels.data[index + i] = Math.round(clamp(n) * 255);
            });
            pixels.data[index + 3] = 255;
          }
        }
        ctx.putImageData(pixels, 0, 0);
      };
      updatePicker = () => {
        popup?.setAttribute("aria-label", `${props.label} color picker`);
        modeRow.hidden = props.allowGradient === false;
        mode.update(modeProps());
        ramp.hidden = !gradient;
        if (gradient) {
          const state = { gradient, selected, label: props.label, value: props.value };
          if (editor) editor.update(state);
          else editor = mountGradientEditor(ramp, state, selectStop, editRamp);
        } else if (editor) {
          editor.destroy();
          editor = void 0;
        }
        formats.update(formatProps());
        const max = maxChroma(color.l, color.h, planeSpace());
        if (max > 0) saturation = clamp(color.c / max);
        marker.style.left = `${saturation * 100}%`;
        marker.style.top = `${(1 - color.l) * 100}%`;
        marker.style.background = formatColor({ ...color, a: 1 }, "oklch");
        hue.value = String(color.h);
        opacity.value = String(color.a * 100);
        hue.setAttribute("aria-valuetext", `${Math.round(color.h)} degrees`);
        opacity.setAttribute("aria-valuetext", `${Math.round(color.a * 100)} percent`);
        const hueTrackKey = `${color.l.toFixed(5)}:${saturation.toFixed(5)}:${planeSpace()}`;
        if (hueTrackKey !== lastHueTrack) {
          lastHueTrack = hueTrackKey;
          const stops = Array.from({ length: 73 }, (_, i) => {
            const h = i * 5;
            return formatColor({ l: color.l, c: saturation * maxChroma(color.l, h, planeSpace()), h, a: 1 }, "oklch");
          });
          hue.style.setProperty("--dial-color-track-bg", `linear-gradient(to right in oklab, ${stops.join(", ")})`);
        }
        hue.style.setProperty("--dial-color-thumb", formatColor({ ...color, a: 1 }, "oklch"));
        opacity.style.setProperty("--dial-color-thumb", formatColor(color, "oklch"));
        opacity.style.setProperty("--dial-color-opaque", formatColor({ ...color, a: 1 }, "oklch"));
        if (getActiveElement(output) !== output) {
          output.value = currentColor();
          output.removeAttribute("aria-invalid");
        }
        output.title = currentColor();
        cancelAnimationFrame(paintFrame);
        if (frameRender) paint();
        else paintFrame = requestAnimationFrame(paint);
      };
      const move2 = (e) => {
        const rect = plane.getBoundingClientRect();
        const l = 1 - clamp((e.clientY - rect.top) / rect.height);
        saturation = clamp((e.clientX - rect.left) / rect.width);
        commit({ ...color, l, c: saturation * maxChroma(l, color.h, planeSpace()) });
      };
      plane.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || stopGesture) return;
        e.preventDefault();
        plane.focus({ preventScroll: true });
        const started = { color, format: format2, saturation, value: props.value, stop: currentColor() };
        stopGesture = startPointerGesture(e, plane, {
          move: move2,
          end(cancelled) {
            stopGesture = null;
            if (!cancelled || props.value === started.value) return;
            ({ color, format: format2, saturation } = started);
            if (gradient) gradient.stops[selected].color = started.stop;
            publish(started.value);
          }
        });
        if (stopGesture) move2(e);
      });
      plane.addEventListener("lostpointercapture", () => stopGesture?.(false));
      plane.addEventListener("keydown", (e) => {
        if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 0.01;
        const l = clamp(color.l + (e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0));
        saturation = clamp(saturation + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0));
        commit({ ...color, l, c: saturation * maxChroma(l, color.h, planeSpace()) });
      });
      const firstControl = () => modeRow.hidden ? plane : modeRow.querySelector('[aria-checked="true"]');
      popup.addEventListener("keydown", (e) => {
        if (inline) return;
        if (e.key === "Escape") {
          e.preventDefault();
          close(true);
        }
        if (e.key === "Tab") {
          const first = firstControl();
          const active = getActiveElement(output);
          if (e.shiftKey && active === first || !e.shiftKey && active === output) {
            swatch.focus({ preventScroll: true });
            close();
          }
        }
        e.stopPropagation();
      });
      popup.append(modeRow, ramp, plane, formatRow, tracks, outputRow);
      root.append(popup);
      const maxHeight = 480;
      const updatePosition = () => {
        if (!popup) return;
        if (!host.isConnected || row.getClientRects().length === 0) {
          close();
          return;
        }
        const dropdownHeight = modeRow.hidden ? popup.scrollHeight + 2 : maxHeight;
        applyDropdownPosition(popup, getDropdownPosition(row, root, { dropdownHeight, width: 280, maxHeight, preferSide: true, fixed: true, gap: 8 }), true);
      };
      updatePicker();
      if (inline) return;
      stopPosition = observeDropdownPosition(row, updatePosition, () => popup);
      row.dataset.open = "true";
      swatch.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", outside);
      stopFocus = onFocusOutside([popup, row], () => close());
      firstControl()?.focus({ preventScroll: true });
    };
    swatch.addEventListener("click", open);
    row.addEventListener("click", (event) => {
      if (gradient && (event.target === row || event.target === label || event.target === inputs)) open();
    });
    render();
    if (inline) open();
    return {
      update(next) {
        const changed = next.value !== props.value || next.label !== props.label || next.allowGradient !== props.allowGradient;
        if (next.value !== props.value) {
          stopGesture?.(false);
          previousGradient = void 0;
          gradient = parseGradient(next.value);
          rememberGradient(next.value);
          selected = gradient ? Math.min(selected, gradient.stops.length - 1) : 0;
          readColor(gradient?.stops[selected].color ?? next.value);
        }
        props = next;
        if (changed) render();
      },
      destroy() {
        close();
        row.remove();
      }
    };
  }

  // src/image-control.ts
  var imageControlId = 0;
  var MAX_FILE_SIZE = 10 * 1024 * 1024;
  function imageLabel(value) {
    if (!value) return "No image";
    if (value.startsWith("data:") || value.startsWith("blob:")) return "Uploaded image";
    const name = value.split(/[?#]/)[0].split("/").filter(Boolean).pop();
    try {
      return name ? decodeURIComponent(name) : "Image";
    } catch {
      return name || "Image";
    }
  }
  function imageOptions(options = [], uploaded = [], value = "") {
    const unique = /* @__PURE__ */ new Map();
    for (const option of [...options, ...uploaded]) {
      const item = typeof option === "string" ? { value: option, label: imageLabel(option) } : option;
      if (item.value && !unique.has(item.value)) unique.set(item.value, item);
    }
    if (value && !unique.has(value)) unique.set(value, { value, label: imageLabel(value) });
    return [...unique.values()];
  }
  function sameOptions(a, b) {
    if (a === b) return true;
    if (!a || !b || a.length !== b.length) return false;
    return a.every((option, index) => {
      const other = b[index];
      return typeof option === "string" || typeof other === "string" ? option === other : option.value === other.value && option.label === other.label;
    });
  }
  function preview(className) {
    const frame = element("span", `dialkit-image-frame ${className}`);
    const fallback = element("span", "dialkit-image-fallback");
    fallback.append(icon(ICON_IMAGE));
    const img = element("img", "dialkit-image-img");
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.hidden = true;
    frame.append(fallback, img);
    let current2;
    img.addEventListener("load", () => {
      img.hidden = false;
      fallback.hidden = true;
      frame.removeAttribute("title");
    });
    img.addEventListener("error", () => {
      img.hidden = true;
      fallback.hidden = false;
      frame.title = "Image unavailable";
    });
    return {
      frame,
      update(value) {
        if (value === current2) return;
        current2 = value;
        img.hidden = true;
        fallback.hidden = false;
        frame.removeAttribute("title");
        if (value) img.src = value;
        else img.removeAttribute("src");
      }
    };
  }
  function mountImageControl(host, initial, presentation = "popover") {
    const inline = presentation === "inline";
    let props = initial;
    const uploaded = [];
    let popup;
    let stopPosition;
    let updatePicker = () => {
    };
    let resetUpload = () => {
    };
    let reader;
    let uploadRequest = 0;
    const popupId = `dialkit-image-picker-${++imageControlId}`;
    const trigger = element("button", "dialkit-image-control");
    const label = element("span", "dialkit-image-label");
    const name = element("span", "dialkit-image-value");
    const thumbnail = preview("dialkit-image-thumbnail");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.append(label, name, thumbnail.frame);
    const fileInput = element("input", "dialkit-image-file");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.hidden = true;
    host.append(trigger, fileInput);
    if (inline) trigger.style.display = "none";
    const choices = () => imageOptions(props.options, uploaded, props.value);
    const imageName = () => /\bimage$/i.test(props.label) ? props.label : `${props.label} image`;
    const render = () => {
      const selected = choices().find((item) => item.value === props.value)?.label ?? "No image";
      const description = `Choose ${imageName().toLowerCase()}: ${selected}`;
      if (label.textContent !== props.label) label.textContent = props.label;
      if (name.textContent !== selected) name.textContent = selected;
      if (trigger.getAttribute("aria-label") !== description) trigger.setAttribute("aria-label", description);
      thumbnail.update(props.value);
      updatePicker();
    };
    const commit = (value) => {
      props = { ...props, value };
      render();
      props.onChange(value);
    };
    const close = (restoreFocus = false) => {
      uploadRequest++;
      reader?.abort();
      reader = void 0;
      fileInput.onchange = null;
      stopPosition?.();
      stopPosition = void 0;
      popup?.remove();
      popup = void 0;
      updatePicker = () => {
      };
      resetUpload = () => {
      };
      delete trigger.dataset.open;
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-controls");
      document.removeEventListener("pointerdown", outside);
      stopFocus?.();
      stopFocus = void 0;
      if (restoreFocus) trigger.focus({ preventScroll: true });
    };
    let stopFocus;
    const outside = (event) => {
      if (!eventWithin(event, popup, trigger, fileInput)) close();
    };
    const open = () => {
      if (popup) {
        if (!inline) close();
        return;
      }
      const root = inline ? host : getDialKitPortalRoot(host) ?? host;
      popup = element("div", "dialkit-image-popover");
      popup.dataset.presentation = presentation;
      popup.style.position = inline ? "static" : "fixed";
      popup.id = popupId;
      popup.setAttribute("role", inline ? "group" : "dialog");
      const heading = element("div", "dialkit-image-heading");
      const title = element("span", "dialkit-image-title");
      const clear = element("button", "dialkit-image-clear", "Remove");
      clear.addEventListener("click", () => {
        commit("");
        if (!inline) close(true);
      });
      heading.append(title, clear);
      const grid = element("div", "dialkit-image-grid");
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-label", "Available images");
      const empty = element("div", "dialkit-image-empty", "Choose an image to get started.");
      const upload = element("button", "dialkit-button dialkit-image-upload");
      const uploadText = element("span", "", "Upload image");
      upload.append(icon(ICON_UPLOAD), uploadText);
      const status = element("div", "dialkit-image-status");
      status.setAttribute("role", "status");
      status.hidden = true;
      upload.addEventListener("click", () => {
        if (!busy) fileInput.click();
      });
      let buttons = [];
      let previousItems = [];
      let busy = false;
      const setBusy = (next) => {
        busy = next;
        upload.setAttribute("aria-disabled", String(next));
        uploadText.textContent = next ? "Loading image\u2026" : "Upload image";
        grid.setAttribute("aria-busy", String(next));
      };
      resetUpload = () => {
        uploadRequest++;
        reader?.abort();
        reader = void 0;
        setBusy(false);
        status.hidden = true;
      };
      const acceptFile = (file) => {
        if (busy) return;
        status.hidden = true;
        if (!file.type.startsWith("image/") || file.size > MAX_FILE_SIZE) {
          status.textContent = file.size > MAX_FILE_SIZE ? "Choose an image smaller than 10 MB." : "Choose an image file, such as PNG, JPG, WebP, GIF, or SVG.";
          status.hidden = false;
          return;
        }
        const request2 = ++uploadRequest;
        setBusy(true);
        const fail = () => {
          if (request2 !== uploadRequest) return;
          setBusy(false);
          status.textContent = "This image could not be opened. Try another file.";
          status.hidden = false;
        };
        reader = new FileReader();
        reader.addEventListener("error", fail);
        reader.addEventListener("load", () => {
          if (request2 !== uploadRequest) return;
          const value = reader?.result;
          reader = void 0;
          if (typeof value !== "string") {
            fail();
            return;
          }
          const check = new Image();
          check.onerror = fail;
          check.onload = () => {
            if (request2 !== uploadRequest) return;
            setBusy(false);
            if (!uploaded.some((item) => item.value === value)) uploaded.push({ value, label: file.name });
            commit(value);
            buttons.find((button) => button.getAttribute("aria-pressed") === "true")?.focus({ preventScroll: true });
          };
          check.src = value;
        });
        reader.readAsDataURL(file);
      };
      fileInput.onchange = () => {
        const file = fileInput.files?.[0];
        fileInput.value = "";
        if (file) acceptFile(file);
      };
      popup.addEventListener("dragover", (event) => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        popup.dataset.dragging = "true";
      });
      popup.addEventListener("dragleave", (event) => {
        if (!popup?.contains(event.relatedTarget)) delete popup.dataset.dragging;
      });
      popup.addEventListener("drop", (event) => {
        event.preventDefault();
        delete popup.dataset.dragging;
        const file = event.dataTransfer?.files[0];
        if (file) acceptFile(file);
      });
      grid.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const index = buttons.indexOf(getActiveElement(grid));
        if (index < 0) return;
        const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
        const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : event.key === "ArrowDown" ? index + columns : event.key === "ArrowUp" ? index - columns : event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : void 0;
        if (next === void 0) return;
        event.preventDefault();
        const button = buttons[Math.max(0, Math.min(buttons.length - 1, next))];
        buttons.forEach((item) => {
          item.tabIndex = item === button ? 0 : -1;
        });
        button.focus({ preventScroll: true });
        button.scrollIntoView({ block: "nearest" });
      });
      popup.addEventListener("keydown", (event) => {
        if (inline) return;
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          close(true);
        }
        if (event.key === "Tab") {
          const first = clear.hidden ? buttons.find((button) => button.tabIndex === 0) ?? upload : clear;
          const active = getActiveElement(upload);
          if (event.shiftKey && active === first || !event.shiftKey && active === upload) {
            const next = adjacentTabStop(trigger, event.shiftKey);
            close(true);
            if (next) {
              event.preventDefault();
              next.focus();
            }
          }
        }
      });
      updatePicker = () => {
        popup?.setAttribute("aria-label", `${imageName()} picker`);
        title.textContent = props.label;
        clear.hidden = !props.value;
        clear.setAttribute("aria-label", `Remove ${imageName().toLowerCase()}`);
        const items = choices();
        empty.hidden = items.length > 0;
        grid.hidden = items.length === 0;
        if (items.length !== previousItems.length || items.some((item, i) => item.value !== previousItems[i].value || item.label !== previousItems[i].label)) {
          const focusedIndex = buttons.indexOf(getActiveElement(grid));
          previousItems = items;
          buttons = items.map((item) => {
            const button = element("button", "dialkit-image-option");
            button.setAttribute("aria-label", item.label);
            button.title = item.label;
            const thumb = preview("dialkit-image-option-preview");
            thumb.update(item.value);
            button.append(thumb.frame);
            button.addEventListener("click", () => {
              resetUpload();
              commit(item.value);
            });
            return button;
          });
          grid.replaceChildren(...buttons);
          if (focusedIndex >= 0) buttons[Math.min(focusedIndex, buttons.length - 1)]?.focus({ preventScroll: true });
        }
        const selected = items.findIndex((item) => item.value === props.value);
        buttons.forEach((button, index) => {
          button.setAttribute("aria-pressed", String(index === selected));
          button.tabIndex = index === Math.max(0, selected) ? 0 : -1;
        });
      };
      popup.append(heading, grid, empty, upload, status);
      root.append(popup);
      render();
      const position2 = () => {
        if (!popup) return;
        if (!host.isConnected || trigger.getClientRects().length === 0) {
          close();
          return;
        }
        applyDropdownPosition(popup, getDropdownPosition(trigger, root, { dropdownHeight: popup.scrollHeight + 2, width: 320, maxHeight: 560, preferSide: true, fixed: true, gap: 8 }), true);
      };
      if (inline) return;
      stopPosition = observeDropdownPosition(trigger, position2, () => popup);
      trigger.dataset.open = "true";
      trigger.setAttribute("aria-expanded", "true");
      trigger.setAttribute("aria-controls", popupId);
      document.addEventListener("pointerdown", outside);
      stopFocus = onFocusOutside([popup, trigger, fileInput], () => close());
      (buttons.find((button) => button.tabIndex === 0) ?? upload).focus({ preventScroll: true });
    };
    trigger.addEventListener("click", open);
    trigger.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
      if (event.key === "ArrowDown" && !popup) {
        event.preventDefault();
        open();
      }
    });
    render();
    if (inline) open();
    return {
      update(next) {
        const changed = next.value !== props.value || next.label !== props.label || !sameOptions(next.options, props.options);
        if (next.value !== props.value) resetUpload();
        props = next;
        if (changed) render();
      },
      destroy() {
        close();
        fileInput.onchange = null;
        trigger.remove();
        fileInput.remove();
      }
    };
  }

  // src/dial-pad-control.ts
  var nextId2 = 0;
  function sameAxis(a, b) {
    return a === b || !!a && !!b && a.length === b.length && a.every((part, index) => part === b[index]);
  }
  function mountDialPad(host, initial) {
    let props = initial;
    let value = normalizePadValue(props.value, props);
    let stopGesture = null;
    let drag;
    const root = element("div", "dialkit-pad");
    const fields = element("div", "dialkit-pad-fields");
    const caption = element("div", "dialkit-pad-caption");
    const label = element("span", "dialkit-pad-label");
    caption.append(label);
    fields.append(caption);
    const surface = element("div", "dialkit-pad-surface");
    surface.tabIndex = 0;
    surface.setAttribute("role", "group");
    const plane = element("div", "dialkit-pad-plane");
    plane.setAttribute("aria-hidden", "true");
    const grid = element("div", "dialkit-pad-grid");
    grid.setAttribute("aria-hidden", "true");
    for (let index = 1; index < PAD_GRID_DIVISIONS; index++) {
      const vertical = element("span", "dialkit-pad-grid-line dialkit-pad-grid-vertical");
      const horizontal = element("span", "dialkit-pad-grid-line dialkit-pad-grid-horizontal");
      vertical.style.left = `${index / PAD_GRID_DIVISIONS * 100}%`;
      horizontal.style.top = `${index / PAD_GRID_DIVISIONS * 100}%`;
      grid.append(vertical, horizontal);
    }
    const center = element("span", "dialkit-pad-center");
    const point = element("span", "dialkit-pad-point");
    plane.append(center, point);
    surface.append(grid, plane);
    const instructions = element("span", "dialkit-pad-instructions", "Arrow keys adjust each axis. Shift adjusts by ten steps. Home resets both axes. Hold Shift while dragging to lock an axis.");
    instructions.id = `dialkit-pad-help-${++nextId2}`;
    surface.setAttribute("aria-describedby", instructions.id);
    const display = (n) => n === Number(n.toFixed(2)) ? n.toFixed(2) : String(n);
    const inputs = ["x", "y"].map((axis) => {
      const field = element("label", "dialkit-pad-field");
      const name = element("span", "dialkit-pad-axis");
      const input = element("input", "dialkit-pad-value");
      input.type = "text";
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("role", "spinbutton");
      field.append(name, input);
      fields.append(field);
      input.addEventListener("focus", () => input.select());
      input.addEventListener("blur", () => {
        const number2 = input.value.trim() === "" ? NaN : Number(input.value);
        if (Number.isFinite(number2)) commit({ ...value, [axis]: number2 });
        input.value = display(value[axis]);
      });
      input.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          if (event.key === "Escape") input.value = display(value[axis]);
          input.blur();
          surface.focus({ preventScroll: true });
        } else if (!event.altKey && !event.metaKey && !event.ctrlKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          const range = resolvePadAxis(props[axis]);
          const draft = input.value.trim() === "" ? NaN : Number(input.value);
          const current2 = Number.isFinite(draft) ? draft : value[axis];
          const direction = event.key === "ArrowUp" ? 1 : -1;
          commit({ ...value, [axis]: snapPadAxis(current2 + direction * range.step * (event.shiftKey ? 10 : 1), range) });
          input.value = display(value[axis]);
        }
      });
      return { axis, name, input };
    });
    root.append(fields, surface, instructions);
    host.append(root);
    function render() {
      label.textContent = props.label;
      label.title = props.label;
      const names = { x: props.labels?.x ?? "X", y: props.labels?.y ?? "Y" };
      surface.setAttribute("aria-label", `${props.label}: ${names.x} ${value.x}, ${names.y} ${value.y}`);
      inputs.forEach(({ axis, name, input }) => {
        const range = resolvePadAxis(props[axis]);
        name.textContent = names[axis];
        name.title = names[axis];
        input.setAttribute("aria-label", `${props.label} ${names[axis]}`);
        input.setAttribute("aria-valuemin", String(range.min));
        input.setAttribute("aria-valuemax", String(range.max));
        input.setAttribute("aria-valuenow", String(value[axis]));
        if (getActiveElement(input) !== input) input.value = display(value[axis]);
        const fraction = (value[axis] - range.min) / (range.max - range.min);
        point.style[axis === "x" ? "left" : "top"] = `${(axis === "x" ? fraction : 1 - fraction) * 100}%`;
      });
    }
    function commit(next) {
      const normalized = normalizePadValue(next, props);
      if (normalized.x === value.x && normalized.y === value.y) return;
      value = normalized;
      render();
      props.onChange({ ...value });
    }
    function endDrag() {
      stopGesture?.(false);
    }
    function move2(event, released = false) {
      if (!drag) return;
      if (Math.max(Math.abs(event.clientX - drag.start.x), Math.abs(event.clientY - drag.start.y)) >= 3) {
        drag.moved = true;
        surface.dataset.dragging = "true";
      }
      const bounds2 = plane.getBoundingClientRect();
      if (!bounds2.width || !bounds2.height) return;
      let x = event.clientX - drag.offset.x;
      let y = event.clientY - drag.offset.y;
      if (released && !drag.moved && !event.shiftKey) {
        const gridBounds = grid.getBoundingClientRect();
        const intersection = padGridIntersection(event.clientX - gridBounds.left, event.clientY - gridBounds.top, gridBounds.width, gridBounds.height);
        if (intersection) {
          x = gridBounds.left + intersection.x;
          y = gridBounds.top + intersection.y;
        }
      }
      const next = padValueFromPoint(
        (x - bounds2.left) / bounds2.width,
        (y - bounds2.top) / bounds2.height,
        props
      );
      if (event.shiftKey) {
        if (!drag.lock) {
          const dx = Math.abs(event.clientX - drag.start.x);
          const dy = Math.abs(event.clientY - drag.start.y);
          if (Math.max(dx, dy) < 3) return;
          drag.lock = dx >= dy ? "x" : "y";
          drag.lockValue = { ...value };
        }
        const fixed = drag.lock === "x" ? "y" : "x";
        next[fixed] = drag.lockValue[fixed];
      } else {
        drag.lock = void 0;
        drag.lockValue = void 0;
      }
      commit(next);
    }
    surface.addEventListener("dblclick", () => commit(normalizePadValue(void 0, props)));
    surface.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      surface.focus({ preventScroll: true });
      const bounds2 = point.getBoundingClientRect();
      const onPoint = event.target === point;
      const started = drag = {
        start: { x: event.clientX, y: event.clientY },
        value: { ...value },
        offset: onPoint ? { x: event.clientX - bounds2.left - bounds2.width / 2, y: event.clientY - bounds2.top - bounds2.height / 2 } : { x: 0, y: 0 },
        moved: false
      };
      stopGesture = startPointerGesture(event, surface, {
        move: (next) => move2(next),
        end(cancelled, last) {
          if (cancelled) commit(started.value);
          else if (last) move2(last, true);
          drag = void 0;
          stopGesture = null;
          delete surface.dataset.dragging;
        }
      });
      if (!stopGesture) {
        drag = void 0;
        return;
      }
      move2(event);
    });
    surface.addEventListener("lostpointercapture", endDrag);
    surface.addEventListener("keydown", (event) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const next = padValueFromKey(value, event.key, event.shiftKey, props);
      if (next || event.key === "Home") {
        event.preventDefault();
        event.stopPropagation();
        if (next) commit(next);
        else {
          endDrag();
          commit(normalizePadValue(void 0, props));
        }
      }
    });
    render();
    return {
      update(next) {
        const previous = props;
        props = next;
        const incoming = normalizePadValue(next.value, next);
        if (incoming.x === value.x && incoming.y === value.y && next.label === previous.label && sameAxis(next.x, previous.x) && sameAxis(next.y, previous.y) && next.labels?.x === previous.labels?.x && next.labels?.y === previous.labels?.y) return;
        value = incoming;
        render();
      },
      destroy() {
        endDrag();
        root.remove();
      }
    };
  }

  // src/path-control.ts
  var lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  var distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  var position = (a, kind) => kind === "point" ? a : a[kind];
  var mapAnchor = (a, map) => ({ ...map(a), in: map(a.in), out: map(a.out) });
  function split(from, to, t) {
    const a = lerp(from, from.out, t), b = lerp(from.out, to.in, t), c = lerp(to.in, to, t);
    const d = lerp(a, b, t), e = lerp(b, c, t);
    return { fromOut: a, middle: { ...lerp(d, e, t), in: d, out: e }, toIn: c };
  }
  function move(points, index, kind, dx, dy, independent) {
    const point = points[index];
    const shift = (p) => ({ x: p.x + dx, y: p.y + dy });
    const result = points.slice();
    if (kind === "point") {
      result[index] = mapAnchor(point, shift);
    } else {
      const at2 = shift(point[kind]);
      const next = result[index] = { ...point, [kind]: at2 };
      const reach = distance(point, at2);
      if (!independent && index > 0 && index < points.length - 1 && reach > 0) {
        const other = kind === "in" ? "out" : "in";
        next[other] = lerp(point, at2, -distance(point, point[other]) / reach);
      }
    }
    return result;
  }
  function fitCubic(points) {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + distance(points[i], points[i - 1]));
    const total = lengths[lengths.length - 1] || 1;
    const start = points[0], end = points[points.length - 1];
    let a11 = 0, a12 = 0, a22 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
    const shares = lengths.map((length) => length / total);
    points.forEach((point, index) => {
      const t = shares[index];
      const b0 = (1 - t) ** 3, b1 = 3 * (1 - t) ** 2 * t, b2 = 3 * (1 - t) * t * t, b3 = t ** 3;
      const rx = point.x - b0 * start.x - b3 * end.x, ry = point.y - b0 * start.y - b3 * end.y;
      a11 += b1 * b1;
      a12 += b1 * b2;
      a22 += b2 * b2;
      x1 += b1 * rx;
      y1 += b1 * ry;
      x2 += b2 * rx;
      y2 += b2 * ry;
    });
    const det = a11 * a22 - a12 * a12;
    const c1 = Math.abs(det) < 1e-9 ? lerp(start, end, 1 / 3) : { x: (a22 * x1 - a12 * x2) / det, y: (a22 * y1 - a12 * y2) / det };
    const c2 = Math.abs(det) < 1e-9 ? lerp(start, end, 2 / 3) : { x: (a11 * x2 - a12 * x1) / det, y: (a11 * y2 - a12 * y1) / det };
    let worst = 0;
    points.forEach((point, index) => {
      const t = shares[index];
      const b0 = (1 - t) ** 3, b1 = 3 * (1 - t) ** 2 * t, b2 = 3 * (1 - t) * t * t, b3 = t ** 3;
      const on = {
        x: b0 * start.x + b1 * c1.x + b2 * c2.x + b3 * end.x,
        y: b0 * start.y + b1 * c1.y + b2 * c2.y + b3 * end.y
      };
      const gap = distance(point, on);
      worst = Math.max(worst, gap);
    });
    return { start, c1, c2, end, worst };
  }
  function fitStroke(stroke, current2) {
    let length = 0;
    for (let i = 1; i < stroke.length; i++) length += distance(stroke[i], stroke[i - 1]);
    if (stroke.length < 2 || length < 10) return null;
    const snap2 = (point, to) => distance(point, to) < 9 ? { x: to.x, y: to.y } : point;
    stroke[0] = snap2(stroke[0], current2[0]);
    stroke[stroke.length - 1] = snap2(stroke[stroke.length - 1], current2[current2.length - 1]);
    const marks = [0];
    for (let i = 1; i < stroke.length; i++) marks.push(marks[i - 1] + distance(stroke[i], stroke[i - 1]));
    let cubics = [];
    for (let count = 1; count <= 5; count++) {
      const cuts = [0];
      for (let piece2 = 1; piece2 < count; piece2++) {
        const index = marks.findIndex((mark) => mark >= marks[marks.length - 1] * piece2 / count);
        if (index > cuts[cuts.length - 1] && index < stroke.length - 1) cuts.push(index);
      }
      cuts.push(stroke.length - 1);
      cubics = cuts.slice(1).map((cut, index) => fitCubic(stroke.slice(cuts[index], cut + 1)));
      if (Math.max(...cubics.map((cubic) => cubic.worst)) < 6) break;
    }
    const points = [{ ...cubics[0].start, in: { ...cubics[0].start }, out: cubics[0].c1 }];
    cubics.forEach((cubic, index) => {
      const next = cubics[index + 1];
      points.push({ ...cubic.end, in: cubic.c2, out: next ? next.c1 : { ...cubic.end } });
    });
    for (let i = 1; i < points.length - 1; i++) {
      const point = points[i];
      const span = distance(point.out, point.in);
      if (span < 0.5) continue;
      const dir = { x: (point.out.x - point.in.x) / span, y: (point.out.y - point.in.y) / span };
      const inLength = distance(point.in, point), outLength = distance(point.out, point);
      point.in = { x: point.x - dir.x * inLength, y: point.y - dir.y * inLength };
      point.out = { x: point.x + dir.x * outLength, y: point.y + dir.y * outLength };
    }
    return points;
  }
  function viewport(spec, points) {
    const { width, height } = pathSize(spec);
    let left = 0, right = width, top = 0, bottom = height;
    if (!spec.canvas) for (const a of points) {
      for (const p of [a, a.in, a.out]) {
        left = Math.min(left, p.x - width * 0.04);
        right = Math.max(right, p.x + width * 0.04);
        top = Math.min(top, p.y - height * 0.08);
        bottom = Math.max(bottom, p.y + height * 0.08);
      }
    }
    const sx = (right - left) / 270, sy = (bottom - top) / 134;
    return {
      sx,
      sy,
      project: (p) => ({ x: (p.x - left) / sx, y: (p.y - top) / sy }),
      unproject: (p) => ({ x: left + p.x * sx, y: top + p.y * sy })
    };
  }
  var nextId3 = 0;
  var modes2 = [{ label: "Edit", value: "edit" }, { label: "Draw", value: "draw" }];
  function mountPathControl(host, initial) {
    let props = initial;
    let value = props.value;
    let points = parsePath(value) ?? parsePath(defaultPath(props.spec));
    let view = viewport(props.spec, points);
    let selected = 0;
    let mode = props.spec.canvas ? "idle" : "edit";
    let stop = null;
    const root = element("div", "dialkit-path");
    root.setAttribute("role", "group");
    const surface = svg("svg", { class: "dialkit-path-surface", viewBox: "0 0 270 134", preserveAspectRatio: "none" });
    const stopSize = observeSize(root, (width) => {
      if (props.spec.canvas) {
        if (!width && surface.isConnected) setMode("idle");
      } else if (width) surface.style.setProperty("--dial-path-grip-scale", String(270 / width));
    });
    const tangents = svg("path", { class: "dialkit-path-tangents" });
    const curve = svg("path", { class: "dialkit-path-curve" });
    const reach = svg("path", { class: "dialkit-path-reach" });
    const stroke = svg("polyline", { class: "dialkit-path-stroke" });
    const handles = svg("g");
    const anchors2 = svg("g");
    surface.append(tangents, curve, reach, stroke, handles, anchors2);
    const help = element(
      "span",
      "dialkit-easing-instructions",
      "Arrow keys move a point. Shift moves faster. Enter adds a point, Delete removes one. Alt moves handles independently. Escape cancels a drag."
    );
    help.id = "dialkit-path-help-" + ++nextId3;
    const row = element("div", "dialkit-labeled-control");
    const label = element("span", "dialkit-labeled-control-label");
    row.append(label);
    const warning = element("span", "dialkit-path-warning");
    warning.setAttribute("role", "status");
    root.append(help, row, warning);
    if (!props.spec.canvas) root.prepend(surface);
    host.append(root);
    const options = [...modes2];
    const choose = (next) => setMode(props.spec.canvas && next === mode ? "idle" : next);
    const buttons = mountSegmentedControl(row, { value: mode, options, onChange: choose });
    const grips = /* @__PURE__ */ new Map();
    let detach;
    function attachCanvas(selector) {
      const tree = root.getRootNode();
      let target;
      try {
        target = tree instanceof ShadowRoot && tree.querySelector(selector) || document.querySelector(selector);
      } catch {
        return false;
      }
      if (!(target instanceof HTMLElement) || target instanceof HTMLCanvasElement || target.contains(root) || root.contains(target)) return false;
      target.querySelector(":scope > .dialkit-path-overlay")?.dispatchEvent(new Event("dialkit-path-close"));
      surface.classList.add("dialkit-path-overlay");
      target.append(surface);
      const size = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (width && height) {
          surface.style.setProperty("--dial-path-grip-scale", String(270 / width));
          surface.style.setProperty("--dial-path-grip-scale-y", String(134 / height));
        }
      });
      size.observe(target);
      const close = () => setMode("idle");
      const status = new MutationObserver(() => {
        if (root.closest('[aria-disabled="true"],[inert],[aria-hidden="true"]')) close();
      });
      for (let node = root; node; node = node.parentElement) {
        status.observe(node, { attributeFilter: ["aria-disabled", "inert", "aria-hidden"] });
      }
      const escape = (e) => {
        if (e.key === "Escape" && !stop && !e.defaultPrevented) close();
      };
      surface.addEventListener("dialkit-path-close", close);
      document.addEventListener("keydown", escape);
      detach = () => {
        size.disconnect();
        status.disconnect();
        document.removeEventListener("keydown", escape);
        surface.removeEventListener("dialkit-path-close", close);
        surface.remove();
        surface.classList.remove("dialkit-path-overlay");
        surface.style.removeProperty("--dial-path-grip-scale-y");
        detach = void 0;
      };
      return true;
    }
    function setMode(next) {
      stop?.();
      warning.textContent = "";
      if (props.spec.canvas) {
        if (next === "idle") detach?.();
        else if (!surface.isConnected) {
          detach?.();
          if (!attachCanvas(props.spec.canvas)) {
            warning.textContent = "Canvas unavailable";
            next = "idle";
          }
        }
      }
      mode = next;
      buttons.update({ options, value: mode, onChange: choose });
      render();
    }
    function commit(next, text = toPathString(next)) {
      if (value === text) return;
      points = next;
      value = text;
      render();
      props.onChange(value);
    }
    function insert(index, t) {
      const a = points[index - 1], b = points[index];
      const { fromOut, middle, toIn } = split(a, b, t);
      const next = points.slice();
      next.splice(index - 1, 2, { ...a, out: fromOut }, middle, { ...b, in: toIn });
      selected = index;
      commit(next);
      grips.get("point" + selected)?.focus({ preventScroll: true });
    }
    function remove(index) {
      if (points.length <= 2 || stop) return;
      selected = Math.min(index, points.length - 2);
      commit(points.filter((_, i) => i !== index));
      grips.get("point" + selected)?.focus({ preventScroll: true });
    }
    function local(event) {
      const transform = surface.getScreenCTM();
      if (!transform || transform.a * transform.d === transform.b * transform.c) return null;
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
      return Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
    }
    reach.addEventListener("pointerdown", (event) => {
      if (mode !== "edit" || event.button !== 0 || stop) return;
      event.preventDefault();
      event.stopPropagation();
      const at2 = local(event);
      if (!at2) return;
      let gap = Infinity, index = 1, t = 0.5;
      for (let i = 1; i < points.length; i++) {
        for (let step = 1; step < 64; step++) {
          const p = split(points[i - 1], points[i], step / 64).middle;
          const d = distance(at2, view.project(p));
          if (d < gap) {
            gap = d;
            index = i;
            t = step / 64;
          }
        }
      }
      insert(index, t);
    });
    surface.addEventListener("pointerdown", (event) => {
      if (mode !== "draw" || event.button !== 0 || stop) return;
      event.preventDefault();
      event.stopPropagation();
      const start = local(event);
      if (!start) return;
      const line = [start];
      const append = (next) => {
        const p = local(next);
        if (!p || distance(line[line.length - 1], p) < 1) return;
        line.push(p);
        stroke.setAttribute("points", line.map((a) => a.x + "," + a.y).join(" "));
      };
      stop = startPointerGesture(event, surface, {
        move: append,
        end(cancelled, last) {
          stop = null;
          if (last && !cancelled) append(last);
          stroke.removeAttribute("points");
          if (!last || cancelled) return;
          const fitted = fitStroke(line, points.map((a) => mapAnchor(a, view.project)));
          if (!fitted) return;
          selected = 0;
          setMode("edit");
          commit(fitted.map((a) => mapAnchor(a, view.unproject)));
        }
      });
    });
    function createGrip(index, kind) {
      const grip = svg("g", {
        class: "dialkit-path-grip",
        role: "button",
        tabindex: 0,
        "aria-describedby": help.id,
        "data-kind": kind,
        "data-index": index
      });
      grip.append(svg("circle", { r: 11, fill: "transparent" }), kind === "point" ? svg("rect", { class: "dialkit-path-mark", x: -4, y: -4, width: 8, height: 8, rx: 2 }) : svg("circle", { class: "dialkit-path-mark", r: 4.5 }));
      (kind === "point" ? anchors2 : handles).append(grip);
      grip.addEventListener("pointerdown", (event) => {
        if (mode !== "edit" || event.button !== 0 || stop) return;
        event.preventDefault();
        event.stopPropagation();
        selected = index;
        grip.focus({ preventScroll: true });
        const start = local(event), before = points, text = value;
        if (!start) return;
        const drag = (next) => {
          const at2 = local(next);
          if (!at2) return;
          if (at2.x === start.x && at2.y === start.y) return commit(before, text);
          commit(move(before, index, kind, (at2.x - start.x) * view.sx, (at2.y - start.y) * view.sy, next.altKey));
        };
        stop = startPointerGesture(event, grip, {
          move: drag,
          end(cancelled, last) {
            delete grip.dataset.dragging;
            if (cancelled) commit(before, text);
            else if (last) drag(last);
            stop = null;
            render();
          }
        });
        grip.dataset.dragging = "true";
        render();
      });
      grip.addEventListener("keydown", (event) => {
        if (mode !== "edit" || stop || event.metaKey || event.ctrlKey) return;
        const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
        const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
        if (dx || dy) {
          const step = event.shiftKey ? 10 : 1;
          selected = index;
          const { width, height } = pathSize(props.spec);
          commit(move(points, index, kind, dx * step * width / 270, dy * step * height / 134, event.altKey));
        } else if (event.key === "Delete" || event.key === "Backspace") {
          remove(index);
        } else if (event.key === "Enter" || event.key === " ") {
          insert(Math.min(index + 1, points.length - 1), 0.5);
        } else return;
        event.preventDefault();
        event.stopPropagation();
      });
      if (kind === "point") grip.addEventListener("dblclick", () => remove(index));
      return grip;
    }
    function render() {
      if (label.textContent !== props.label) label.textContent = props.label;
      root.setAttribute("aria-label", props.label + " path");
      surface.dataset.mode = mode;
      selected = Math.min(selected, points.length - 1);
      if (!stop) view = viewport(props.spec, points);
      const d = toPathString(points, view.project);
      curve.setAttribute("d", d);
      reach.setAttribute("d", d);
      const obsolete = new Set(grips.keys());
      let lines = "";
      function show2(index, kind) {
        const id = kind + index;
        obsolete.delete(id);
        const grip = grips.get(id) ?? createGrip(index, kind);
        grips.set(id, grip);
        const p = position(points[index], kind);
        const { x, y } = view.project(p);
        grip.setAttribute("transform", "translate(" + x + " " + y + ")");
        grip.setAttribute("aria-label", props.label + " " + kind + " " + (index + 1) + ", X " + +p.x.toFixed(3) + ", Y " + +p.y.toFixed(3));
        grip.setAttribute("tabindex", mode === "edit" ? "0" : "-1");
        grip.toggleAttribute("data-selected", kind === "point" && index === selected);
        if (kind !== "point") {
          const a = view.project(points[index]);
          lines += "M" + a.x + " " + a.y + "L" + x + " " + y;
        }
      }
      points.forEach((_, index) => {
        show2(index, "point");
        if (points.length > 2 && index !== selected) return;
        if (index > 0) show2(index, "in");
        if (index < points.length - 1) show2(index, "out");
      });
      tangents.setAttribute("d", lines);
      for (const id of obsolete) {
        grips.get(id)?.remove();
        grips.delete(id);
      }
    }
    render();
    return {
      update(next) {
        const moved = next.spec.canvas !== props.spec.canvas;
        const changed = moved || next.value !== value || next.spec.width !== props.spec.width || next.spec.height !== props.spec.height;
        const rename = next.label !== props.label;
        props = next;
        if (changed) {
          stop?.(false);
          value = next.value;
          points = parsePath(value) ?? parsePath(defaultPath(next.spec));
        }
        if (moved) {
          detach?.();
          surface.remove();
          if (!props.spec.canvas) root.prepend(surface);
          setMode(props.spec.canvas ? "idle" : "edit");
        } else if (changed || rename) render();
      },
      destroy() {
        stop?.(false);
        detach?.();
        stopSize();
        buttons.destroy();
        root.remove();
      }
    };
  }

  // src/panel-size.ts
  function measurePanelHeight(content) {
    const panel = content.parentElement;
    if (!panel) return content.offsetHeight;
    const style = getComputedStyle(panel);
    const chrome = style.boxSizing === "border-box" ? [style.paddingTop, style.paddingBottom, style.borderTopWidth, style.borderBottomWidth].reduce((total, value) => total + (parseFloat(value) || 0), 0) : 0;
    return content.offsetHeight + chrome;
  }
  function observePanelHeader(folder) {
    const header = folder.firstElementChild;
    if (!header) return () => {
    };
    const update = () => {
      folder.style.setProperty("--dial-panel-header-height", `${header.offsetHeight}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(header);
    update();
    return () => {
      observer.disconnect();
      folder.style.removeProperty("--dial-panel-header-height");
    };
  }
  var gridFolds = /* @__PURE__ */ new WeakMap();
  function foldGrid(grid, section) {
    const rows = () => getComputedStyle(grid).gridTemplateRows;
    const from = rows();
    gridFolds.get(grid)?.();
    finishSectionFold(section);
    const to = rows();
    if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    section.content.style.display = section.toolbar.style.display = "";
    const animation = grid.animate(
      [{ gridTemplateRows: from }, { gridTemplateRows: to }],
      { duration: 260, easing: "cubic-bezier(.25,.8,.25,1)" }
    );
    const finish = () => {
      animation.onfinish = null;
      animation.cancel();
      finishSectionFold(section);
      gridFolds.delete(grid);
    };
    animation.onfinish = finish;
    gridFolds.set(grid, finish);
  }
  var panelFolds = /* @__PURE__ */ new WeakMap();
  function finishSectionFold(section) {
    for (const element2 of [section.content, section.toolbar]) {
      element2.style.display = section.open ? "" : "none";
      element2.style.removeProperty("height");
      element2.inert = !section.open;
    }
  }
  function createPanelSectionTransition(folder, initiallyOpen) {
    const content = folder.querySelector(":scope > .dialkit-folder-content");
    const toolbar = folder.querySelector(":scope > .dialkit-folder-header > .dialkit-panel-section-toolbar-clip");
    if (!content || !toolbar) return { setOpen() {
    }, destroy() {
    } };
    let open = initiallyOpen;
    let panel = null;
    finishSectionFold({ content, toolbar, open });
    return {
      setOpen(next) {
        if (next === open) return;
        open = next;
        const grid = folder.parentElement;
        if (grid && getComputedStyle(grid).getPropertyValue("--dial-clip-sections").trim() === "1") {
          foldGrid(grid, { content, toolbar, open });
          return;
        }
        panel = folder.closest(".dialkit-panel-inner");
        if (!panel) {
          finishSectionFold({ content, toolbar, open });
          return;
        }
        const root = panel.querySelector(":scope > .dialkit-folder-root");
        if (!root) {
          finishSectionFold({ content, toolbar, open });
          return;
        }
        const shell = panel.closest(".dialkit-panel");
        const inline = panel.classList.contains("dialkit-panel-inline");
        let group = panelFolds.get(panel);
        if (!group) {
          group = { sections: /* @__PURE__ */ new Map(), frame: 0 };
          panelFolds.set(panel, group);
        }
        cancelAnimationFrame(group.frame);
        const panelFrom = parseFloat(getComputedStyle(panel).height);
        const scrollFrom = panel.scrollTop;
        const section = group.sections.get(folder) ?? {
          content,
          toolbar,
          open,
          fromContent: 0,
          toContent: 0,
          fromToolbar: 0,
          toToolbar: 0
        };
        section.open = open;
        group.sections.set(folder, section);
        for (const fold of group.sections.values()) {
          fold.fromContent = fold.content.offsetHeight;
          fold.fromToolbar = fold.toolbar.offsetHeight;
          for (const [element2, height] of [[fold.content, fold.fromContent], [fold.toolbar, fold.fromToolbar]]) {
            element2.style.height = `${height}px`;
            element2.style.display = "";
            element2.inert = !fold.open;
          }
          fold.toContent = fold.open ? fold.content.firstElementChild.offsetHeight : 0;
          fold.toToolbar = fold.open ? fold.toolbar.firstElementChild.offsetHeight : 0;
        }
        const fullTarget = measurePanelHeight(root) + [...group.sections.values()].reduce(
          (delta, fold) => delta + fold.toContent - fold.fromContent + fold.toToolbar - fold.fromToolbar,
          0
        );
        const limits = [window.innerHeight - 32, parseFloat(getComputedStyle(panel).maxHeight)];
        if (shell) limits.push(parseFloat(getComputedStyle(shell).maxHeight));
        const panelTo = Math.min(fullTarget, ...limits.filter(Number.isFinite));
        const scrollTo = Math.min(scrollFrom, Math.max(0, fullTarget - panelTo));
        const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260;
        const started = performance.now();
        const activePanel = panel;
        const activeGroup = group;
        const heightHost = activePanel.parentElement ?? activePanel;
        activePanel.setAttribute("data-folding", "true");
        const tick = (now) => {
          const time = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - started) / duration));
          const progress2 = 1 - (1 - time) ** 3;
          for (const fold of activeGroup.sections.values()) {
            fold.content.style.height = `${fold.fromContent + (fold.toContent - fold.fromContent) * progress2}px`;
            fold.toolbar.style.height = `${fold.fromToolbar + (fold.toToolbar - fold.fromToolbar) * progress2}px`;
          }
          if (!inline) {
            heightHost.style.setProperty("--dial-panel-fold-height", `${panelFrom + (panelTo - panelFrom) * progress2}px`);
            activePanel.scrollTop = scrollFrom + (scrollTo - scrollFrom) * progress2;
          }
          if (time < 1) {
            activeGroup.frame = requestAnimationFrame(tick);
            return;
          }
          for (const fold of activeGroup.sections.values()) finishSectionFold(fold);
          activeGroup.sections.clear();
          activeGroup.frame = requestAnimationFrame(() => {
            if (!inline && activePanel.dataset.collapsed !== "true" && activePanel.style.height !== "auto") activePanel.style.height = `${panelTo}px`;
            activePanel.removeAttribute("data-folding");
            heightHost.style.removeProperty("--dial-panel-fold-height");
            panelFolds.delete(activePanel);
          });
        };
        tick(started);
      },
      destroy() {
        if (folder.parentElement) gridFolds.get(folder.parentElement)?.();
        if (!panel) return;
        const group = panelFolds.get(panel);
        group?.sections.delete(folder);
        if (group && group.sections.size === 0) {
          cancelAnimationFrame(group.frame);
          panel.removeAttribute("data-folding");
          panel.parentElement?.style.removeProperty("--dial-panel-fold-height");
          panelFolds.delete(panel);
        }
      }
    };
  }

  // src/vanilla/panel-morph.ts
  var clamp3 = (n) => Math.min(1, Math.max(0, n));
  var mix = (a, b, t) => a + (b - a) * t;
  function createPanelMorph(panel, folder, badge, initialOpen, layout) {
    const wrapper = panel.parentElement;
    let open = initialOpen;
    let pending = 0;
    let endpoints;
    const progress2 = createSpringValue(open ? 1 : 0, paint, { visualDuration: 0.22, bounce: 0 }, 2e-3);
    function paint(value) {
      if (!endpoints) return;
      if (!progress2.isAnimating() && value === Number(open)) {
        finish();
        return;
      }
      const { bubble, card, origin } = endpoints;
      const t = clamp3(value);
      const y = t * t;
      const width = mix(bubble.width, card.width, t);
      const height = mix(bubble.height, card.height, y);
      const x = mix(bubble.left, card.left, t) - origin.left;
      const top = mix(bubble.top, card.top, y) - origin.top;
      const radius = mix(Math.min(width, height) / 2, 14, clamp3(t * 2.5));
      const style = panel.style;
      style.setProperty("width", width + "px", "important");
      style.height = height + "px";
      style.borderRadius = radius + "px";
      style.transform = `translate3d(${x}px, ${top}px, 0)`;
      style.setProperty("--dial-morph-progress", String(t));
      folder.style.transform = `scale(${Math.max(0.9, width / card.width)})`;
      folder.style.opacity = String(clamp3((t - 0.48) / 0.52) ** 2);
      badge.style.opacity = String(clamp3((0.56 - t) / 0.4));
    }
    function finish() {
      pending++;
      progress2.stop();
      if (endpoints) {
        endpoints = void 0;
        window.removeEventListener("resize", finish);
        delete panel.dataset.morphing;
        wrapper.style.width = wrapper.style.height = "";
        folder.style.width = folder.style.opacity = folder.style.transform = "";
        panel.style.removeProperty("--dial-morph-progress");
        badge.remove();
      }
      panel.style.transform = "";
      layout(open);
    }
    function change(next) {
      open = next;
      if (prefersReducedMotion() || !panel.isConnected || !wrapper.classList.contains("dialkit-panel-wrapper")) {
        finish();
        return;
      }
      const id = ++pending;
      const from = panel.getBoundingClientRect();
      const scroll = panel.scrollTop;
      if (!endpoints) {
        panel.style.transform = "";
        layout(open);
      }
      queueMicrotask(() => {
        if (pending !== id) return;
        if (!panel.isConnected || !from.width || !panel.offsetWidth) return finish();
        if (!endpoints) {
          const to = panel.getBoundingClientRect();
          const card = open ? to : from;
          const bubble = open ? from : to;
          if (card.width <= bubble.width) return finish();
          layout(true);
          const contentWidth = folder.getBoundingClientRect().width;
          wrapper.style.width = to.width + "px";
          wrapper.style.height = to.height + "px";
          folder.style.width = contentWidth + "px";
          panel.dataset.morphing = "";
          badge.style.marginTop = scroll + "px";
          panel.append(badge);
          endpoints = { bubble, card, origin: wrapper.getBoundingClientRect() };
          window.addEventListener("resize", finish);
          progress2.jump(Number(!open));
          panel.scrollTop = scroll;
        } else {
          endpoints.origin = wrapper.getBoundingClientRect();
          paint(progress2.get());
        }
        progress2.set(Number(open));
      });
    }
    return { change, finish };
  }

  // src/vanilla/folder.ts
  var FOLD_SPRING = { visualDuration: 0.35, bounce: 0.1 };
  var CHEVRON_SPRING = { visualDuration: 0.35, bounce: 0.15 };
  var PRESS_SPRING2 = { visualDuration: 0.15, bounce: 0.3 };
  var PRESS_SCALE2 = 0.9;
  var OPEN_PANEL = { width: `${PANEL_WIDTH}px`, height: "auto", maxHeight: "calc(100dvh - 32px)", borderRadius: "14px", boxShadow: "var(--dial-shadow)", overflowX: "hidden", overflowY: "auto", cursor: "" };
  var COLLAPSED_PANEL = { width: `${COLLAPSED_PANEL_SIZE}px`, height: `${COLLAPSED_PANEL_SIZE}px`, maxHeight: `${COLLAPSED_PANEL_SIZE}px`, borderRadius: "50%", boxShadow: "var(--dial-shadow-collapsed)", overflowX: "hidden", overflowY: "hidden", cursor: "pointer" };
  function mountFolder(host, initial, adopt = {}) {
    let props = initial;
    const isRoot = !!props.isRoot;
    const isSection = !isRoot && !!props.isSection;
    const inline = isRoot && !!props.inline;
    let open = props.open ?? props.defaultOpen ?? true;
    const folderClass = `dialkit-folder${isRoot ? " dialkit-folder-root" : isSection ? " dialkit-folder-section" : ""}`;
    const adopted = adopt.host && !isRoot ? { className: host.className, style: host.getAttribute("style") } : null;
    const folder = adopted ? host : element("div", folderClass);
    if (adopted)
      host.classList.add(...folderClass.split(" "));
    const header = element("div", `dialkit-folder-header${isRoot ? " dialkit-panel-header" : ""}`);
    const top = element("div", "dialkit-folder-header-top");
    const titleRow = element("div", "dialkit-folder-title-row");
    const title = element("span", `dialkit-folder-title${isRoot ? " dialkit-folder-title-root" : ""}`);
    const titleNode = document.createTextNode(props.title);
    title.append(titleNode);
    titleRow.append(title);
    top.append(titleRow);
    top.setAttribute("aria-label", props.title);
    if (!inline) {
      top.setAttribute("role", "button");
      top.tabIndex = 0;
    }
    const glyph = icon(isRoot ? [] : ICON_CHEVRON, isRoot ? "dialkit-panel-icon" : "dialkit-folder-icon");
    if (!inline)
      top.append(glyph);
    const toolbar = element("div", isRoot ? "dialkit-panel-toolbar" : "dialkit-panel-section-toolbar");
    header.append(top);
    if (isSection) {
      const toolbarClip = element("div", "dialkit-panel-section-toolbar-clip");
      toolbarClip.append(toolbar);
      header.append(toolbarClip);
    } else if (isRoot)
      header.append(toolbar);
    const content = element("div", "dialkit-folder-content");
    const body = adopt.body ?? element("div", "dialkit-folder-inner");
    if (!adopt.body)
      content.append(body);
    folder.append(header, content);
    const node = isRoot ? element("div", `dialkit-panel-inner${inline ? " dialkit-panel-inline" : ""}`) : folder;
    if (isRoot) {
      node.tabIndex = -1;
      node.append(folder);
    }
    if (!adopted)
      host.append(node);
    if (adopt.body)
      placeNode(content, body);
    let priming = false;
    const finishFold = () => {
      delete content.dataset.folding;
      content.style.height = "";
      content.style.display = open ? "" : "none";
    };
    const height = createSpringValue(0, (next) => {
      if (priming || height.isAnimating())
        content.style.height = `${Math.max(0, next)}px`;
      else
        finishFold();
    }, FOLD_SPRING, 0.5);
    const fold = () => {
      content.dataset.folding = "true";
      content.inert = !open;
      if (!height.isAnimating()) {
        const from = open ? 0 : content.offsetHeight;
        content.style.display = "";
        priming = true;
        height.jump(from);
        priming = false;
      }
      springFromRest(height, open ? body.offsetHeight : 0);
      if (!height.isAnimating())
        finishFold();
    };
    const rotation = createSpringValue(open ? 180 : 0, (degrees) => {
      glyph.style.transform = degrees === 0 ? "" : `rotate(${degrees}deg)`;
    }, CHEVRON_SPRING, 0.2);
    let stopPress = null;
    const press = createSpringValue(1, (scale) => {
      node.style.transform = scale === 1 ? "" : `scale(${scale})`;
    }, PRESS_SPRING2, 1e-3);
    const drawPanelIcon = (target, expanded) => {
      target.setAttribute("stroke-width", String(iconStroke(expanded ? ICON_CLOSE : [])));
      target.replaceChildren(...expanded ? [svg("path", { d: ICON_CLOSE })] : [svg("path", { d: ICON_PANEL.path, fill: "currentColor", stroke: "none" }), ...ICON_PANEL.circles.map((circle) => svg("circle", { ...circle, fill: "currentColor" }))]);
    };
    const layout = (expanded) => {
      drawPanelIcon(glyph, expanded);
      titleRow.style.display = toolbar.style.display = content.style.display = expanded ? "" : "none";
      node.toggleAttribute("data-bubble", !expanded);
      if (!inline) Object.assign(node.style, expanded ? OPEN_PANEL : COLLAPSED_PANEL);
    };
    let morph;
    if (isRoot && !inline) {
      const badge = icon([], "dialkit-morph-badge");
      drawPanelIcon(badge, false);
      morph = createPanelMorph(node, folder, badge, open, layout);
    }
    let sectionTransition;
    const showOpen = (animate) => {
      folder.dataset.open = String(open);
      top.setAttribute("aria-expanded", String(open));
      if (isRoot) {
        content.inert = toolbar.inert = !open;
        if (animate && morph) {
          press.stop();
          morph.change(open);
        } else layout(open);
        node.dataset.collapsed = String(!open);
        return;
      }
      if (animate)
        springFromRest(rotation, open ? 180 : 0);
      else
        rotation.jump(open ? 180 : 0);
      if (isSection)
        sectionTransition?.setOpen(open);
      else if (animate)
        fold();
      else {
        content.inert = !open;
        finishFold();
      }
    };
    const toggle = () => {
      if (inline)
        return;
      const next = !open;
      if (props.open === void 0) {
        open = next;
        showOpen(true);
      }
      props.onOpenChange?.(next);
    };
    header.addEventListener("click", (event) => {
      if (event.composedPath().includes(toolbar))
        return;
      event.stopPropagation();
      toggle();
    });
    top.addEventListener("keydown", (event) => activateOnKey(event, toggle));
    if (isRoot && !inline) {
      node.addEventListener("click", () => {
        if (!open)
          toggle();
      });
      node.addEventListener("pointerdown", (event) => {
        if (open || stopPress || node.hasAttribute("data-morphing"))
          return;
        stopPress = startPointerGesture(event, null, {
          end() {
            stopPress = null;
            springFromRest(press, 1);
          }
        });
        if (stopPress)
          springFromRest(press, PRESS_SCALE2);
      });
    }
    showOpen(false);
    if (isSection)
      sectionTransition = createPanelSectionTransition(folder, open);
    const stopHeader = isRoot ? observePanelHeader(folder) : void 0;
    return {
      element: node,
      folder,
      header,
      /** Where the folder's children go. */
      body,
      toolbar,
      update(next) {
        const previous = props;
        props = next;
        if (next === previous)
          return;
        if (next.title !== previous.title) {
          titleNode.data = next.title;
          top.setAttribute("aria-label", next.title);
        }
        const nextOpen = next.open ?? open;
        if (nextOpen !== open) {
          open = nextOpen;
          showOpen(true);
        }
      },
      destroy() {
        stopPress?.(false);
        height.stop();
        rotation.stop();
        press.stop();
        morph?.finish();
        stopHeader?.();
        sectionTransition?.destroy();
        if (!adopted) {
          node.remove();
          return;
        }
        header.remove();
        content.remove();
        host.className = adopted.className;
        if (adopted.style === null)
          host.removeAttribute("style");
        else
          host.setAttribute("style", adopted.style);
        delete host.dataset.open;
      }
    };
  }

  // src/text-autosize.ts
  function observeTextSize(input) {
    const row = input.parentElement;
    const mirror = input.ownerDocument.createElement("textarea");
    mirror.className = input.className;
    mirror.rows = 1;
    mirror.tabIndex = -1;
    mirror.readOnly = true;
    mirror.inert = true;
    mirror.setAttribute("aria-hidden", "true");
    Object.assign(mirror.style, {
      position: "absolute",
      visibility: "hidden",
      pointerEvents: "none",
      top: "0",
      left: "0",
      height: "0",
      minHeight: "0",
      maxHeight: "none",
      overflow: "hidden",
      transition: "none"
    });
    row.append(mirror);
    let frame = 0;
    let width = 0;
    let disposed = false;
    const update = () => {
      if (disposed || !input.isConnected || !input.offsetWidth) return;
      const style = getComputedStyle(input);
      const lineHeight = parseFloat(style.lineHeight);
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
      mirror.style.width = style.width;
      mirror.value = input.value || input.placeholder;
      const minimum = lineHeight + padding + border;
      const maximum = lineHeight * 5 + padding + border;
      const contentHeight = mirror.scrollHeight + border;
      const height = Math.max(minimum, Math.min(maximum, contentHeight));
      input.style.height = `${height}px`;
      input.style.overflowY = contentHeight > maximum ? "auto" : "hidden";
      if (contentHeight <= maximum) input.scrollTop = 0;
      const rowStyle = getComputedStyle(row);
      const rowInsets = parseFloat(rowStyle.paddingTop) + parseFloat(rowStyle.paddingBottom) + parseFloat(rowStyle.borderTopWidth) + parseFloat(rowStyle.borderBottomWidth);
      row.style.height = `${height + rowInsets}px`;
      if (!row.hasAttribute("data-autosized")) {
        void row.offsetHeight;
        row.setAttribute("data-autosized", "true");
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(() => {
      if (input.offsetWidth === width) return;
      width = input.offsetWidth;
      schedule();
    });
    resize.observe(input);
    input.addEventListener("input", update);
    input.ownerDocument.fonts?.addEventListener("loadingdone", schedule);
    update();
    return {
      update,
      destroy() {
        disposed = true;
        cancelAnimationFrame(frame);
        resize.disconnect();
        input.removeEventListener("input", update);
        input.ownerDocument.fonts?.removeEventListener("loadingdone", schedule);
        mirror.remove();
        row.removeAttribute("data-autosized");
        row.style.removeProperty("height");
      }
    };
  }

  // src/vanilla/text-control.ts
  function mountTextControl(host, initial) {
    let props = initial;
    const row = element("label", "dialkit-text-control");
    const label = element("span", "dialkit-text-label");
    const labelNode = document.createTextNode(props.label);
    label.append(labelNode);
    const input = element("textarea", "dialkit-text-input");
    input.rows = 1;
    input.value = props.value ?? "";
    input.placeholder = props.placeholder ?? "";
    row.append(label, input);
    host.append(row);
    const size = observeTextSize(input);
    const onInput = () => props.onChange(input.value);
    input.addEventListener("input", onInput);
    return {
      update(next) {
        const previous = props;
        props = next;
        if (next === previous)
          return;
        if (next.label !== previous.label)
          labelNode.data = next.label;
        const value = next.value ?? "";
        const placeholder = next.placeholder ?? "";
        const changed = input.value !== value || input.placeholder !== placeholder;
        if (!changed)
          return;
        if (input.value !== value)
          input.value = value;
        if (input.placeholder !== placeholder)
          input.placeholder = placeholder;
        size.update();
      },
      destroy() {
        input.removeEventListener("input", onInput);
        size.destroy();
        row.remove();
      }
    };
  }

  // src/vanilla/button-group.ts
  function mountButtonGroup(host, initial) {
    let props = initial;
    const group = element("div", "dialkit-button-group");
    host.append(group);
    const buttons = [];
    const labels = [];
    function apply(next) {
      props = next;
      const items = next.buttons;
      while (buttons.length > items.length) {
        buttons.pop().remove();
        labels.pop();
      }
      items.forEach((item, index) => {
        if (!buttons[index]) {
          const button = element("button", "dialkit-button", item.label);
          button.addEventListener("click", () => props.buttons[index]?.onClick());
          group.append(button);
          buttons[index] = button;
          labels[index] = item.label;
        } else if (labels[index] !== item.label)
          buttons[index].textContent = labels[index] = item.label;
      });
    }
    apply(initial);
    return {
      update(next) {
        if (next !== props)
          apply(next);
      },
      destroy() {
        group.remove();
      }
    };
  }

  // src/theme.ts
  var DEFAULT_THEME = "dark";

  // src/dropdown-keyboard.ts
  var dropdownId = 0;
  var ITEMS = {
    select: ".dialkit-select-option",
    presets: ".dialkit-preset-name, .dialkit-preset-delete, .dialkit-preset-create"
  };
  function connectDropdownKeyboard(trigger, popup, close, kind = "select") {
    popup.inert = false;
    popup.removeAttribute("aria-hidden");
    popup.id || (popup.id = `dialkit-dropdown-${++dropdownId}`);
    popup.setAttribute("role", kind === "select" ? "listbox" : "menu");
    popup.setAttribute("aria-label", trigger.getAttribute("aria-label") || trigger.querySelector(".dialkit-select-label")?.textContent?.trim() || trigger.getAttribute("title") || trigger.textContent?.trim() || "Options");
    popup.tabIndex = -1;
    trigger.setAttribute("aria-controls", popup.id);
    const selector = ITEMS[kind];
    let active;
    let activeIndex = 0;
    let query = "";
    let typedAt = 0;
    let leaving = false;
    const items = () => Array.from(popup.querySelectorAll(selector)).filter((el) => !el.hasAttribute("disabled"));
    const focusItem = (index) => {
      const options = items();
      activeIndex = Math.max(0, Math.min(options.length - 1, index));
      active = options[activeIndex];
      (active ?? popup).focus({ preventScroll: true });
      active?.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    const refresh = () => {
      if (trigger.matches(":disabled")) {
        leaving = true;
        const previous = adjacentTabStop(trigger, true);
        close();
        queueMicrotask(() => previous?.focus());
        return;
      }
      const options = items();
      options.forEach((el) => {
        el.tabIndex = -1;
        el.setAttribute("role", kind === "select" ? "option" : !el.classList.contains("dialkit-preset-name") ? "menuitem" : "menuitemradio");
        if (kind === "select") el.setAttribute("aria-selected", el.dataset.selected ?? "false");
        else if (el.classList.contains("dialkit-preset-name")) el.setAttribute("aria-checked", el.parentElement?.dataset.active ?? "false");
      });
      if (active && !active.isConnected && !leaving) focusItem(activeIndex);
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(popup, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-active", "data-selected"] });
    const restore = () => {
      leaving = true;
      trigger.focus({ preventScroll: true });
    };
    const keydown = (event) => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
      if (event.key === "Tab") {
        const next2 = adjacentTabStop(trigger, event.shiftKey);
        restore();
        close();
        if (next2) {
          event.preventDefault();
          event.stopPropagation();
          queueMicrotask(() => next2.focus());
        }
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        restore();
        close();
        return;
      }
      const options = items();
      const index = options.indexOf(getActiveElement(popup));
      const next = optionKeyIndex(event.key, Math.max(0, index), options.length);
      if (next !== void 0) {
        event.preventDefault();
        event.stopPropagation();
        focusItem(next);
        return;
      }
      if (["Enter", " "].includes(event.key) && index >= 0) {
        event.preventDefault();
        event.stopPropagation();
        options[index].click();
        return;
      }
      if (event.key.length === 1 && event.key !== " ") {
        const now = Date.now();
        query = now - typedAt < 700 ? query + event.key.toLocaleLowerCase() : event.key.toLocaleLowerCase();
        typedAt = now;
        const search = [...query].every((c) => c === query[0]) ? query[0] : query;
        for (let offset = search.length > 1 ? 0 : 1; offset <= options.length; offset++) {
          const candidate = (Math.max(0, index) + offset) % options.length;
          if (options[candidate]?.textContent?.trim().toLocaleLowerCase().startsWith(search)) {
            focusItem(candidate);
            break;
          }
        }
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const click = (event) => {
      const target = event.target.closest(selector);
      if (target && !target.classList.contains("dialkit-preset-delete")) restore();
    };
    const stopFocus = onFocusOutside([popup, trigger], () => {
      if (!leaving) {
        leaving = true;
        close();
      }
    });
    popup.addEventListener("keydown", keydown);
    popup.addEventListener("click", click, true);
    const selected = items().findIndex((el) => el.dataset.selected === "true" || el.classList.contains("dialkit-preset-name") && el.parentElement?.dataset.active === "true");
    focusItem(Math.max(0, selected));
    return () => {
      leaving = true;
      if (popup.contains(getActiveElement(popup))) trigger.focus({ preventScroll: true });
      popup.inert = true;
      popup.setAttribute("aria-hidden", "true");
      observer.disconnect();
      popup.removeEventListener("keydown", keydown);
      popup.removeEventListener("click", click, true);
      stopFocus();
      trigger.removeAttribute("aria-controls");
    };
  }

  // src/versions/spring.ts
  function bakedSpring(easing, duration) {
    const stops = easing.replace(/^linear\(|\)$/g, "").split(",").map((part) => {
      const [value, position2] = part.trim().split(/\s+/);
      return { value: parseFloat(value), at: position2 ? parseFloat(position2) / 100 : NaN };
    });
    if (isNaN(stops[0].at)) stops[0].at = 0;
    if (isNaN(stops[stops.length - 1].at)) stops[stops.length - 1].at = 1;
    for (let i = 1; i < stops.length; i++) {
      if (!isNaN(stops[i].at)) continue;
      let j = i;
      while (isNaN(stops[j].at)) j++;
      const step = (stops[j].at - stops[i - 1].at) / (j - i + 1);
      for (let n = i; n < j; n++) stops[n].at = stops[i - 1].at + step * (n - i + 1);
    }
    return {
      easing,
      duration,
      timeAt: (p) => {
        for (let i = 1; i < stops.length; i++) {
          const a = stops[i - 1];
          const b = stops[i];
          if (b.value < p) continue;
          const t = b.value === a.value ? b.at : a.at + (p - a.value) / (b.value - a.value) * (b.at - a.at);
          return Math.max(0, t) * duration;
        }
        return duration;
      }
    };
  }
  var GALLERY_SPRING = bakedSpring(
    "linear(0, 0.0043, 0.0162 1.83%, 0.0853 4.56%, 0.5106 15.52%, 0.6846 20.99%, 0.7529 23.73%, 0.8258 27.38%, 0.8684 30.12%, 0.9118, 0.9428 37.42%, 0.9686, 0.9842 46.55%, 0.9944, 0.9992 57.5%, 1.0013 64.8%, 1.0002 99.48%)",
    0.4681
  );

  // src/versions/grid.ts
  var CARD_RADIUS = 14;
  var SETTLE_FADE_MS = 140;
  var current = null;
  function openVersionGrid(options) {
    current?.close();
    registerSceneProperties();
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let versions = options.versions;
    let activeKey = options.activeKey;
    let focusKey = activeKey;
    let closing = false;
    let animations = [];
    const overlay = element("div", "dialkit-version-overlay");
    overlay.dataset.theme = options.theme ?? DEFAULT_THEME;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Versions");
    const scroller = element("div", "dialkit-version-overlay-scroll");
    const grid = element("div", "dialkit-version-overlay-grid");
    const close = element("button", "dialkit-version-overlay-close");
    close.setAttribute("aria-label", "Close versions");
    close.append(icon(ICON_CLOSE));
    scroller.append(grid);
    overlay.append(scroller, close);
    const cards = /* @__PURE__ */ new Map();
    const focusCard = (key, opts) => cards.get(key)?.querySelector(".dialkit-version-card-frame")?.focus(opts);
    const render = () => {
      grid.textContent = "";
      cards.clear();
      grid.style.setProperty("--dialkit-version-aspect", String(window.innerWidth / window.innerHeight));
      grid.style.setProperty("--dialkit-version-columns", String(columnsFor(versions.length)));
      for (const version of versions) {
        const card = element("div", "dialkit-version-card");
        card.dataset.key = version.key;
        const frame = element("button", "dialkit-version-card-frame");
        frame.setAttribute("aria-label", version.name);
        if (version.thumbnail) {
          const img = element("img");
          img.src = version.thumbnail.src;
          img.alt = "";
          img.draggable = false;
          img.decoding = "sync";
          frame.append(img);
        }
        const label = element("span", "dialkit-version-card-label");
        label.textContent = version.name;
        label.title = "Double-click to rename";
        label.addEventListener("dblclick", () => editLabel(version.key, label, frame));
        card.append(frame, label);
        frame.addEventListener("click", () => choose(version.key));
        frame.addEventListener("focus", () => {
          focusKey = version.key;
        });
        cards.set(version.key, card);
        grid.append(card);
      }
      reserveDialKitSpace();
    };
    const editLabel = (key, label, frame) => {
      if (closing || !options.onRename) return;
      const previous = versions.find((v) => v.key === key)?.name ?? label.textContent ?? "";
      const input = element("input", "dialkit-version-card-input");
      input.value = previous;
      input.setAttribute("aria-label", "Version name");
      let done = false;
      const end = (save) => {
        if (done) return;
        done = true;
        const name = input.value.trim();
        if (save && name && name !== previous) {
          options.onRename(key, name);
          versions = versions.map((v) => v.key === key ? { ...v, name } : v);
          label.textContent = name;
          frame.setAttribute("aria-label", name);
        }
        input.replaceWith(label);
        frame.focus({ preventScroll: true });
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          end(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          end(false);
        }
      });
      input.addEventListener("blur", () => end(true));
      label.replaceWith(input);
      input.focus();
      input.select();
    };
    const reserveDialKitSpace = () => {
      const panel = document.querySelector('.dialkit-panel:not([data-mode="inline"])');
      const rect = panel?.getBoundingClientRect();
      const gutter = 32;
      scroller.style.paddingRight = "";
      scroller.style.paddingLeft = "";
      if (!rect || rect.width === 0) return;
      if (rect.left > window.innerWidth / 2) scroller.style.paddingRight = `${window.innerWidth - rect.left + gutter}px`;
      else scroller.style.paddingLeft = `${rect.right + gutter}px`;
    };
    const zoomedInto = (key) => {
      const frame = cards.get(key)?.querySelector(".dialkit-version-card-frame");
      if (!frame) return null;
      const prev = grid.style.transform;
      grid.style.transform = "none";
      const home = frame.getBoundingClientRect();
      const origin = grid.getBoundingClientRect();
      grid.style.transform = prev;
      const s = window.innerWidth / home.width;
      const tx = -origin.x - s * (home.x - origin.x);
      const ty = -origin.y - s * (home.y - origin.y);
      return `translate3d(${tx}px, ${ty}px, 0) scale(${s})`;
    };
    const animateTo = (transform, scene) => {
      const style = getComputedStyle(grid);
      const from = {
        transform: style.transform === "none" ? "translate3d(0px, 0px, 0) scale(1)" : style.transform,
        scene: parseFloat(getComputedStyle(overlay).getPropertyValue("--dialkit-scene")) || 0,
        radius: style.getPropertyValue("--dialkit-card-radius").trim() || "0px"
      };
      animations.forEach((a) => a.cancel());
      const scale = scaleOf(transform);
      const timing = {
        duration: reduceMotion ? 0 : GALLERY_SPRING.duration * 1e3,
        easing: GALLERY_SPRING.easing,
        fill: "forwards"
      };
      overlay.dataset.animating = "true";
      animations = [
        grid.animate([
          { transform: from.transform, "--dialkit-card-radius": from.radius },
          { transform, "--dialkit-card-radius": `${CARD_RADIUS * scene / scale}px` }
        ], timing),
        overlay.animate([{ "--dialkit-scene": from.scene }, { "--dialkit-scene": scene }], timing)
      ];
      return Promise.all(animations.map((a) => a.finished)).then(
        () => {
          delete overlay.dataset.animating;
        },
        () => {
        }
        // superseded by a newer transition
      );
    };
    const finish = () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
      if (current === handle) current = null;
      const fade = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: reduceMotion ? 0 : SETTLE_FADE_MS,
        easing: "linear",
        fill: "forwards"
      });
      fade.onfinish = () => overlay.remove();
      options.onClose?.();
    };
    const choose = (requested) => {
      if (closing) return;
      const key = versions.some((v) => v.key === requested) ? requested : activeKey;
      closing = true;
      overlay.dataset.closing = "true";
      if (key !== activeKey) {
        options.onSelect(key);
        activeKey = key;
      }
      const target = zoomedInto(key);
      if (!target) {
        finish();
        return;
      }
      let done = false;
      const settle = () => {
        if (!done) {
          done = true;
          finish();
        }
      };
      animateTo(target, 0).then(settle);
      setTimeout(settle, GALLERY_SPRING.duration * 750);
    };
    const onKey = (e) => {
      if (e.target instanceof HTMLInputElement && overlay.contains(e.target)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        choose(activeKey);
        return;
      }
      const columns = columnsFor(versions.length);
      const arrows = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
      if (e.key in arrows) {
        e.preventDefault();
        const index = versions.findIndex((v) => v.key === focusKey);
        const next = versions[Math.max(0, Math.min(versions.length - 1, (index < 0 ? 0 : index) + arrows[e.key]))];
        focusCard(next.key);
      }
    };
    const onResize = () => {
      if (closing) return;
      animations.forEach((a) => a.cancel());
      delete overlay.dataset.animating;
      render();
    };
    close.addEventListener("click", () => choose(activeKey));
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    overlay.style.setProperty("--dialkit-scene", "0");
    overlay.style.visibility = "hidden";
    document.body.append(overlay);
    render();
    const anchor2 = cards.get(activeKey);
    if (anchor2) scroller.scrollTop = Math.max(0, anchor2.offsetTop - (scroller.clientHeight - anchor2.offsetHeight) / 2);
    const start = zoomedInto(activeKey);
    if (start) {
      grid.style.transform = start;
      grid.style.setProperty("--dialkit-card-radius", "0px");
    }
    overlay.style.visibility = "";
    animateTo("translate3d(0px, 0px, 0) scale(1)", 1).then(() => {
      if (closing) return;
      overlay.style.setProperty("--dialkit-scene", "1");
      grid.style.transform = "";
      grid.style.removeProperty("--dialkit-card-radius");
      animations.forEach((a) => a.cancel());
      animations = [];
    });
    focusCard(activeKey, { preventScroll: true });
    const handle = {
      select: (key) => choose(key),
      dismiss: () => choose(activeKey),
      close: () => {
        if (closing) return;
        closing = true;
        animations.forEach((a) => a.cancel());
        finish();
      },
      update: (next, nextActive) => {
        versions = next;
        activeKey = nextActive;
        for (const [key, card] of cards) {
          if (versions.some((v) => v.key === key)) continue;
          card.remove();
          cards.delete(key);
        }
        if (versions.some((v) => !cards.has(v.key)) && !closing) {
          render();
          return;
        }
        for (const version of versions) {
          const card = cards.get(version.key);
          const img = card?.querySelector("img");
          if (img && version.thumbnail && img.src !== version.thumbnail.src) img.src = version.thumbnail.src;
          const label = card?.querySelector(".dialkit-version-card-label");
          if (label && label.textContent !== version.name) label.textContent = version.name;
        }
      }
    };
    current = handle;
    return handle;
  }
  function scaleOf(transform) {
    const match2 = /scale\(([^)]+)\)/.exec(transform);
    return match2 ? parseFloat(match2[1]) : 1;
  }
  var registered = false;
  function registerSceneProperties() {
    if (registered || typeof CSS === "undefined" || !("registerProperty" in CSS)) return;
    registered = true;
    for (const [name, syntax, initialValue] of [
      ["--dialkit-scene", "<number>", "1"],
      ["--dialkit-card-radius", "<length>", `${CARD_RADIUS}px`]
    ]) {
      try {
        CSS.registerProperty({ name, syntax, inherits: true, initialValue });
      } catch {
      }
    }
  }
  function columnsFor(count) {
    const width = window.innerWidth;
    const max = width >= 1100 ? 3 : width >= 680 ? 2 : 1;
    return Math.max(1, Math.min(max, Math.max(count, 2)));
  }

  // src/versions/capture.ts
  var SKIP_TAGS = /* @__PURE__ */ new Set(["SCRIPT", "NOSCRIPT", "TEMPLATE", "IFRAME", "LINK", "META"]);
  var FROZEN = "animation: none !important; transition: none !important; caret-color: transparent !important;";
  async function rasterizeViewport({ ignore, scale }) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const canvasFrames = await snapshotCanvases(ignore);
    const root = document.documentElement;
    const clone = root.cloneNode(true);
    const pairs = [];
    collectPairs(root, clone, pairs);
    const pseudoRules = [];
    const resources = [];
    let pseudoId = 0;
    for (const [source, copy] of pairs) {
      if (!clone.contains(copy)) continue;
      if (SKIP_TAGS.has(source.tagName) || source !== root && source.matches(ignore)) {
        copy.remove();
        continue;
      }
      const style = getComputedStyle(source);
      if (style.display === "none") {
        copy.remove();
        continue;
      }
      let css = inlineStyle(style) + FROZEN;
      copy.removeAttribute("class");
      for (const pseudo of ["::before", "::after"]) {
        const ps = getComputedStyle(source, pseudo);
        if (ps.content && ps.content !== "none" && ps.content !== "normal") {
          const cls = `dk-capture-${pseudoId++}`;
          copy.classList.add(cls);
          pseudoRules.push(`.${cls}${pseudo}{${inlineStyle(ps)}${FROZEN}}`);
        }
      }
      if (source instanceof HTMLCanvasElement) {
        const img = document.createElement("img");
        img.decoding = "sync";
        img.src = canvasFrames.get(source) ?? "";
        img.setAttribute("style", css);
        copy.replaceWith(img);
        continue;
      }
      if (source instanceof HTMLVideoElement) {
        const img = document.createElement("img");
        img.decoding = "sync";
        img.src = videoFrame(source);
        img.setAttribute("style", css);
        copy.replaceWith(img);
        continue;
      }
      if (source instanceof HTMLImageElement && copy instanceof HTMLImageElement) {
        const src = source.currentSrc || source.src;
        copy.decoding = "sync";
        copy.removeAttribute("srcset");
        copy.removeAttribute("loading");
        if (src && !src.startsWith("data:")) {
          resources.push(toDataUrl(src).then((data) => {
            copy.src = data;
          }));
        }
      }
      if (source instanceof HTMLInputElement || source instanceof HTMLTextAreaElement) {
        copy.setAttribute("value", source.value);
        if (copy instanceof HTMLTextAreaElement) copy.textContent = source.value;
      }
      const urls = [...css.matchAll(/url\("?([^")]+)"?\)/g)].map((m) => m[1]).filter((u) => !u.startsWith("data:"));
      if (urls.length) {
        resources.push(Promise.all(urls.map(async (u) => [u, await toDataUrl(u)])).then((pairs2) => {
          for (const [u, data] of pairs2) css = css.split(u).join(data);
          copy.setAttribute("style", css);
        }));
      }
      copy.setAttribute("style", css);
    }
    await Promise.all(resources);
    const body = clone.querySelector("body");
    body?.setAttribute("style", `${body.getAttribute("style") ?? ""}; margin-top: ${-window.scrollY}px; margin-left: ${-window.scrollX}px;`);
    clone.querySelectorAll("style").forEach((node) => node.remove());
    const styleEl = document.createElement("style");
    styleEl.textContent = pseudoRules.join("\n");
    clone.querySelector("head")?.append(styleEl);
    clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    const markup = new XMLSerializer().serializeToString(clone);
    const svg3 = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`;
    const image = new Image();
    image.decoding = "sync";
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg3)}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = pageBackground();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function collectPairs(source, copy, out) {
    out.push([source, copy]);
    const a = source.children;
    const b = copy.children;
    for (let i = 0; i < a.length; i++) collectPairs(a[i], b[i], out);
  }
  function inlineStyle(style) {
    let css = "";
    for (let i = 0; i < style.length; i++) {
      const name = style[i];
      css += `${name}:${style.getPropertyValue(name)};`;
    }
    return css;
  }
  function snapshotCanvases(ignore) {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        const frames = /* @__PURE__ */ new Map();
        for (const canvas of Array.from(document.querySelectorAll("canvas"))) {
          if (canvas.width === 0 || canvas.height === 0 || canvas.closest(ignore)) continue;
          try {
            const copy = document.createElement("canvas");
            copy.width = canvas.width;
            copy.height = canvas.height;
            copy.getContext("2d").drawImage(canvas, 0, 0);
            frames.set(canvas, copy.toDataURL("image/webp", 0.92));
          } catch {
          }
        }
        resolve(frames);
      });
    });
  }
  function videoFrame(video) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      return canvas.toDataURL("image/webp", 0.9);
    } catch {
      return video.poster || "";
    }
  }
  var dataUrlCache = /* @__PURE__ */ new Map();
  function toDataUrl(url) {
    let cached = dataUrlCache.get(url);
    if (!cached) {
      cached = fetch(url).then((res) => res.blob()).then((blob) => new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => resolve("");
        reader.readAsDataURL(blob);
      })).catch(() => "");
      dataUrlCache.set(url, cached);
    }
    return cached;
  }
  function pageBackground() {
    for (const el of [document.body, document.documentElement]) {
      const color = getComputedStyle(el).backgroundColor;
      if (color && color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) return color;
    }
    return "#ffffff";
  }

  // src/versions/thumbnails.ts
  var BASE_VERSION = "base";
  var THUMBNAIL_WIDTH = 720;
  var THUMBNAIL_QUALITY = 0.8;
  var IGNORE_SELECTOR = ".dialkit-root, .dialkit-version-overlay, [data-dialkit-ignore]";
  var MAX_STORED_CHARS = 15e5;
  function versionKey(presetId) {
    return presetId ?? BASE_VERSION;
  }
  var ThumbnailStoreImpl = class {
    constructor() {
      this.cache = /* @__PURE__ */ new Map();
      this.stale = /* @__PURE__ */ new Map();
      /** Stale versions to recapture once the page settles, kept across a remount under a new id. */
      this.due = /* @__PURE__ */ new Map();
      this.listeners = /* @__PURE__ */ new Set();
      DialStore.subscribePanelMoves?.((from, to) => this.move(from, to));
    }
    /** A hot update remounted the panel under a new id (Solid, Svelte, Vue); its captures go with it. */
    move(from, to) {
      const cached = this.cache.get(cacheKey(from, to));
      if (cached) {
        this.cache.delete(cacheKey(from, to));
        this.cache.set(cacheKey(to), cached);
      }
      for (const byPanel of [this.stale, this.due]) {
        const keys = byPanel.get(from);
        byPanel.delete(from);
        if (keys) byPanel.set(to, keys);
      }
      if (cached) callListeners(this.listeners);
    }
    get(panelId, key) {
      return this.read(panelId)[key];
    }
    getAll(panelId) {
      return this.read(panelId);
    }
    set(panelId, key, thumbnail) {
      this.stale.get(panelId)?.delete(key);
      this.due.get(panelId)?.delete(key);
      const next = { ...this.read(panelId), [key]: thumbnail };
      this.write(panelId, next);
    }
    /** The version's values changed since its thumbnail was captured. */
    markStale(panelId, key) {
      let keys = this.stale.get(panelId);
      if (!keys) this.stale.set(panelId, keys = /* @__PURE__ */ new Set());
      keys.add(key);
    }
    isStale(panelId, key) {
      return this.stale.get(panelId)?.has(key) ?? false;
    }
    /** Recapture this stale version once the page settles; a watcher started later for the panel picks it up. */
    markDue(panelId, key) {
      let keys = this.due.get(panelId);
      if (!keys) this.due.set(panelId, keys = /* @__PURE__ */ new Set());
      keys.add(key);
    }
    isDue(panelId, key) {
      return this.due.get(panelId)?.has(key) ?? false;
    }
    delete(panelId, key) {
      this.stale.get(panelId)?.delete(key);
      this.due.get(panelId)?.delete(key);
      const current2 = this.read(panelId);
      if (!(key in current2)) return;
      const next = { ...current2 };
      delete next[key];
      this.write(panelId, next);
    }
    /** Drop thumbnails whose versions no longer exist. */
    prune(panelId, keys) {
      const current2 = this.read(panelId);
      const keep2 = new Set(keys);
      if (Object.keys(current2).every((key) => keep2.has(key))) return;
      const next = {};
      for (const key of keys) if (current2[key]) next[key] = current2[key];
      this.write(panelId, next);
    }
    /** The panel and its versions are gone for good, so its captures can go too. */
    forget(panelId) {
      this.cache.delete(cacheKey(panelId));
      this.stale.delete(panelId);
      this.due.delete(panelId);
    }
    subscribe(listener) {
      this.listeners.add(listener);
      return () => {
        this.listeners.delete(listener);
      };
    }
    read(panelId) {
      const key = cacheKey(panelId);
      const cached = this.cache.get(key);
      if (cached) return cached;
      let parsed = {};
      try {
        const raw = storageFor(panelId)?.getItem(storageKey(panelId));
        if (raw) parsed = JSON.parse(raw);
      } catch {
      }
      this.cache.set(key, parsed);
      return parsed;
    }
    write(panelId, value) {
      this.cache.set(cacheKey(panelId), value);
      this.persist(panelId, value);
      callListeners(this.listeners);
    }
    persist(panelId, value) {
      const storage = storageFor(panelId);
      if (!storage) return;
      const entries = Object.entries(value).sort((a, b) => b[1].capturedAt - a[1].capturedAt);
      for (let keep2 = entries.length; keep2 >= 0; keep2--) {
        const text = JSON.stringify(Object.fromEntries(entries.slice(0, keep2)));
        if (text.length > MAX_STORED_CHARS && keep2 > 0) continue;
        try {
          storage.setItem(storageKey(panelId), text);
          return;
        } catch {
        }
      }
    }
  };
  function storageFor(panelId) {
    const config = DialStore.getPresetStorage(panelId);
    if (!config || typeof window === "undefined") return null;
    try {
      return config.storage === "sessionStorage" ? window.sessionStorage : window.localStorage;
    } catch {
      return null;
    }
  }
  function storageKey(panelId) {
    return `${DialStore.getPresetStorage(panelId).key}:thumbnails`;
  }
  function cacheKey(panelId, slotOf = panelId) {
    return `${panelId}\0${DialStore.getPresetStorage(slotOf)?.key ?? ""}`;
  }
  var ThumbnailStore = /* @__PURE__ */ pageSingleton("ThumbnailStore", () => new ThumbnailStoreImpl());
  async function captureViewport() {
    if (typeof window === "undefined") return null;
    try {
      const canvas = await rasterizeViewport({
        ignore: IGNORE_SELECTOR,
        scale: Math.min(window.devicePixelRatio || 1, 2)
      });
      return { canvas, thumbnail: await toThumbnail(canvas, window.innerWidth, window.innerHeight) };
    } catch {
      return null;
    }
  }
  var pendingThumbnail;
  function captureThumbnail() {
    if (pendingThumbnail) return pendingThumbnail;
    const width = window.innerWidth, height = window.innerHeight;
    const scale = Math.min(1, THUMBNAIL_WIDTH / width);
    pendingThumbnail = rasterizeViewport({ ignore: IGNORE_SELECTOR, scale }).then((canvas) => toThumbnail(canvas, width, height)).catch(() => null);
    requestAnimationFrame(() => {
      pendingThumbnail = void 0;
    });
    return pendingThumbnail;
  }
  async function toThumbnail(canvas, width, height) {
    const scale = Math.min(1, THUMBNAIL_WIDTH / width);
    let out = canvas;
    if (canvas.width !== Math.round(width * scale)) {
      out = document.createElement("canvas");
      out.width = Math.round(width * scale);
      out.height = Math.round(height * scale);
      const ctx = out.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, 0, 0, out.width, out.height);
    }
    const src = await new Promise((resolve, reject) => {
      out.toBlob((blob) => {
        if (!blob) return reject(new Error("Thumbnail encoding failed"));
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      }, "image/webp", THUMBNAIL_QUALITY);
    });
    return {
      src,
      width,
      height,
      capturedAt: Date.now()
    };
  }

  // src/versions/controller.ts
  var SETTLE_DELAY_MS = 900;
  function listVersions(panelId) {
    const thumbnails = ThumbnailStore.getAll(panelId);
    const presets = DialStore.getPresets(panelId);
    return [
      { key: BASE_VERSION, presetId: null, name: DialStore.getBaseName(panelId), thumbnail: thumbnails[BASE_VERSION] },
      ...presets.map((preset) => ({
        key: preset.id,
        presetId: preset.id,
        name: preset.name,
        thumbnail: thumbnails[preset.id]
      }))
    ];
  }
  function selectVersion(panelId, key) {
    if (key === BASE_VERSION) DialStore.clearActivePreset(panelId);
    else DialStore.loadPreset(panelId, key);
  }
  function renameVersion(panelId, key, name) {
    DialStore.renamePreset(panelId, key === BASE_VERSION ? null : key, name);
  }
  function deleteVersion(panelId, key) {
    if (key === BASE_VERSION) return;
    DialStore.deletePreset(panelId, key);
    ThumbnailStore.delete(panelId, key);
  }
  function watchVersionThumbnails(panelId) {
    const activeKey = () => versionKey(DialStore.getActivePresetId(panelId));
    const valuesOf = () => JSON.stringify(DialStore.getValues(panelId));
    let timer;
    let lastValues = currentRevision(panelId);
    let lastKey = activeKey();
    let lastEdits = DialStore.hasEdits(panelId);
    let capturing = null;
    let stopped = false;
    const missing = (key) => {
      const thumbnail = ThumbnailStore.get(panelId, key);
      return !thumbnail || thumbnail.values !== void 0 && thumbnail.values !== valuesOf();
    };
    const capture = () => {
      capturing ?? (capturing = (async () => {
        const key = activeKey();
        const values = valuesOf();
        const result = await captureThumbnail();
        if (!result || stopped || key !== activeKey()) return;
        ThumbnailStore.set(panelId, key, { ...result, values });
        if (valuesOf() !== values) ThumbnailStore.markStale(panelId, key);
      })().finally(() => {
        capturing = null;
      }));
      return capturing;
    };
    const flush = async () => {
      await capturing;
      const key = activeKey();
      if (missing(key) || ThumbnailStore.isStale(panelId, key)) await capture();
      DialStore.keepEdits(panelId);
    };
    const captureMissingSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const key = activeKey();
        if (stopped || !missing(key) && !ThumbnailStore.isDue(panelId, key) || DialStore.hasEdits(panelId)) return;
        if (document.querySelector(".dialkit-version-overlay, .dialkit-appshot, .dialkit-root [data-folding]")) {
          captureMissingSoon();
          return;
        }
        void capture();
      }, SETTLE_DELAY_MS);
    };
    const unsubscribe = DialStore.subscribe(panelId, () => {
      const values = currentRevision(panelId);
      const key = activeKey();
      const edits = DialStore.hasEdits(panelId);
      if (key !== lastKey) captureMissingSoon();
      else if (overwritten(lastValues) || !sameDialValue(lastValues.values, values.values)) ThumbnailStore.markStale(panelId, key);
      else if (lastEdits && !edits && ThumbnailStore.isStale(panelId, key)) {
        ThumbnailStore.markDue(panelId, key);
        captureMissingSoon();
      }
      lastValues = values;
      lastKey = key;
      lastEdits = edits;
    });
    ThumbnailStore.prune(panelId, [BASE_VERSION, ...DialStore.getPresets(panelId).map((p) => p.id)]);
    ThumbnailStore.markStale(panelId, lastKey);
    captureMissingSoon();
    return {
      flush,
      stop: () => {
        stopped = true;
        clearTimeout(timer);
        unsubscribe();
        queueMicrotask(() => {
          const gone = !DialStore.getPanel(panelId) && Object.keys(DialStore.getValues(panelId)).length === 0;
          if (gone) ThumbnailStore.forget(panelId);
        });
      }
    };
  }
  function openVersionsOverview(panelId, theme, onClose) {
    const key = versionKey(DialStore.getActivePresetId(panelId));
    const handle = openVersionGrid({
      versions: listVersions(panelId),
      activeKey: key,
      theme,
      onSelect: (next) => selectVersion(panelId, next),
      onRename: (next, name) => renameVersion(panelId, next, name),
      onClose: () => {
        stopThumbnails();
        stopVersions();
        onClose?.();
      }
    });
    const refresh = () => handle.update(listVersions(panelId), versionKey(DialStore.getActivePresetId(panelId)));
    const stopThumbnails = ThumbnailStore.subscribe(refresh);
    const stopVersions = DialStore.subscribe(panelId, refresh);
    return handle;
  }

  // src/vanilla/menus.ts
  var POPUP_SPRING = { visualDuration: 0.15, bounce: 0 };
  var CHEVRON_SPRING2 = { visualDuration: 0.2, bounce: 0.15 };
  var MENU_HIDDEN = { opacity: 0, transform: "translateY(4px) scale(0.97)" };
  function startWithoutDelay(node) {
    const now = node.ownerDocument.timeline?.currentTime;
    if (now == null || typeof node.getAnimations !== "function")
      return;
    for (const animation of node.getAnimations()) {
      if (animation.pending && animation.startTime === null)
        animation.startTime = now;
    }
  }
  function setText(node, text) {
    if (node.textContent !== text)
      node.textContent = text;
  }
  function setData(node, key, value) {
    if (node.dataset[key] !== value)
      node.dataset[key] = value;
  }
  function mountChevron(trigger) {
    const chevron = icon(ICON_CHEVRON, "dialkit-select-chevron");
    const rotation = createSpringValue(0, (degrees) => {
      chevron.style.transform = degrees ? `rotate(${degrees}deg)` : "";
    }, CHEVRON_SPRING2);
    trigger.append(chevron);
    return { element: chevron, setOpen: (open) => rotation.set(open ? 180 : 0), destroy: () => rotation.stop() };
  }
  function popupMenu(trigger, options) {
    let popup;
    let open = false;
    let above = false;
    let presence;
    let presenceAbove = false;
    let exitTiming;
    let stopKeyboard, stopPosition;
    const outside = (event) => {
      if (!eventWithin(event, trigger, popup))
        close();
    };
    const currentPresence = (node) => {
      if (!presence || presenceAbove !== above) {
        presence?.cancel();
        presenceAbove = above;
        exitTiming ?? (exitTiming = springEasing(POPUP_SPRING));
        presence = createPresence(node, { hidden: typeof options.hidden === "function" ? options.hidden(above) : options.hidden, spring: POPUP_SPRING, exit: exitTiming });
      }
      return presence;
    };
    const place = () => {
      if (!popup || !open)
        return;
      if (!trigger.isConnected || !trigger.getClientRects().length) {
        close();
        return;
      }
      const position2 = getDropdownPosition(trigger, popup, { fixed: true, dropdownHeight: popup.scrollHeight + 2, width: options.width, minWidth: options.minWidth });
      above = position2.above;
      applyDropdownPosition(popup, position2, options.anchorOrigin);
    };
    const stopObserving = () => {
      stopKeyboard?.();
      stopPosition?.();
      stopKeyboard = stopPosition = void 0;
      document.removeEventListener("pointerdown", outside);
    };
    const remove = () => {
      presence?.cancel();
      presence = void 0;
      popup?.remove();
      popup = void 0;
    };
    const setOpen = (next) => {
      open = next;
      trigger.dataset.open = String(next);
      trigger.setAttribute("aria-expanded", String(next));
      options.onOpenChange?.(next);
    };
    function close() {
      if (!open)
        return;
      stopObserving();
      setOpen(false);
      const leaving = popup;
      if (!leaving)
        return;
      const exit = currentPresence(leaving).exit();
      startWithoutDelay(leaving);
      exit.then((finished) => {
        if (finished && !open && popup === leaving)
          remove();
      });
    }
    function show2() {
      if (open || trigger.disabled)
        return;
      if (!popup) {
        popup = element("div", options.className);
        popup.style.position = "fixed";
        const root = getDialKitPortalRoot(trigger);
        if (!root)
          popup.classList.add("dialkit-root");
        (root ?? getPopupContainer(trigger)).append(popup);
      }
      const node = popup;
      options.populate(node);
      setOpen(true);
      const position2 = observeDropdownPosition(trigger, place, () => popup);
      const keyboard = open ? connectDropdownKeyboard(trigger, node, close, options.kind) : void 0;
      if (!open) {
        position2();
        keyboard?.();
        return;
      }
      stopPosition = position2;
      stopKeyboard = keyboard;
      document.addEventListener("pointerdown", outside);
      currentPresence(node).enter();
      startWithoutDelay(node);
    }
    const click = () => {
      if (open)
        close();
      else
        show2();
    };
    const key = (e) => openDropdownOnKey(e, show2);
    trigger.setAttribute("aria-haspopup", options.kind === "select" ? "listbox" : "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.addEventListener("click", click);
    trigger.addEventListener("keydown", key);
    return {
      isOpen: () => open,
      close,
      /** Call after the contents' inputs change. Does nothing while closed. */
      refresh() {
        if (popup && open && options.populate(popup))
          place();
      },
      destroy() {
        stopObserving();
        if (open)
          setOpen(false);
        remove();
        trigger.removeEventListener("click", click);
        trigger.removeEventListener("keydown", key);
      }
    };
  }
  function normalizeOptions(options) {
    return options.map((option) => typeof option === "string" ? { value: option, label: option.replace(/\b\w/g, (c) => c.toUpperCase()) } : option);
  }
  function mountSelectControl(host, initial) {
    let props = initial;
    let options = normalizeOptions(props.options);
    const row = element("div", "dialkit-select-row");
    const trigger = element("button", "dialkit-select-trigger");
    let choice;
    const choices = element("div", "dialkit-labeled-control dialkit-choice");
    const caption = element("span", "dialkit-labeled-control-label");
    choices.append(caption);
    const label = element("span", "dialkit-select-label");
    const right = element("div", "dialkit-select-right");
    const value = element("span", "dialkit-select-value");
    right.append(value);
    trigger.append(label, right);
    const chevron = mountChevron(right);
    row.append(trigger);
    host.append(row);
    let buttons = [];
    let built;
    const menu = popupMenu(trigger, {
      className: "dialkit-select-dropdown",
      kind: "select",
      anchorOrigin: true,
      hidden: (above) => ({ opacity: 0, transform: `translateY(${above ? 8 : -8}px) scale(0.95)` }),
      onOpenChange: chevron.setOpen,
      populate(popup) {
        const rebuild = built !== options || buttons[0]?.parentElement !== popup;
        if (rebuild) {
          built = options;
          buttons = options.map((option) => {
            const b = element("button", "dialkit-select-option", option.label);
            b.addEventListener("click", () => {
              props.onChange(option.value);
              menu.close();
            });
            return b;
          });
          popup.replaceChildren(...buttons);
        }
        buttons.forEach((b, i) => setData(b, "selected", String(options[i].value === props.value)));
        return rebuild;
      }
    });
    function render() {
      if (options.length === 2 && options.every((option) => option.label.length <= 8)) {
        if (!choice) {
          menu.close();
          trigger.replaceWith(choices);
          choice = mountSegmentedControl(choices, { options, value: props.value, onChange: (v) => props.onChange(v) });
        } else choice.update({ options, value: props.value, onChange: (v) => props.onChange(v) });
        setText(caption, props.label);
        const group = choices.querySelector(".dialkit-segmented");
        if (group.getAttribute("aria-label") !== props.label) group.setAttribute("aria-label", props.label);
        return;
      }
      if (choice) {
        choice.destroy();
        choice = void 0;
        choices.replaceWith(trigger);
      }
      setText(label, props.label);
      setText(value, options.find((o) => o.value === props.value)?.label ?? props.value);
      const disabled = !options.length;
      if (trigger.disabled !== disabled)
        trigger.disabled = disabled;
      menu.refresh();
    }
    render();
    return {
      update(next) {
        if (next.options !== props.options) {
          const normalized = normalizeOptions(next.options);
          if (normalized.length !== options.length || normalized.some((o, i) => o.value !== options[i].value || o.label !== options[i].label))
            options = normalized;
        }
        props = next;
        render();
      },
      destroy() {
        choice?.destroy();
        menu.destroy();
        chevron.destroy();
        row.remove();
      }
    };
  }
  function mountPresetManager(host, initial) {
    let props = initial;
    const row = element("div", "dialkit-preset-manager");
    const trigger = element("button", "dialkit-preset-trigger");
    const label = element("span", "dialkit-preset-label");
    trigger.setAttribute("aria-label", "Versions");
    trigger.append(label);
    const chevron = mountChevron(trigger);
    row.append(trigger);
    host.append(row);
    let built = "";
    let builtIn;
    const menu = popupMenu(trigger, {
      className: "dialkit-preset-dropdown",
      minWidth: 168,
      kind: "presets",
      hidden: MENU_HIDDEN,
      onOpenChange: chevron.setOpen,
      populate(popup) {
        const versions = [{ id: null, name: DialStore.getBaseName(props.panelId) }, ...props.presets];
        const signature = JSON.stringify([props.activePresetId, versions.map((version) => [version.id, version.name])]);
        if (built === signature && builtIn === popup)
          return false;
        built = signature;
        builtIn = popup;
        popup.replaceChildren(...versions.map((preset) => {
          const active = preset.id === props.activePresetId;
          const item = element("div", "dialkit-preset-item");
          item.dataset.active = String(active);
          const name = element("button", "dialkit-preset-name", preset.name);
          item.addEventListener("click", () => {
            if (preset.id)
              DialStore.loadPreset(props.panelId, preset.id);
            else
              DialStore.clearActivePreset(props.panelId);
            menu.close();
          });
          const check = icon(active ? ICON_CHECK : [], "dialkit-preset-check");
          check.removeAttribute("stroke-linejoin");
          item.append(check, name);
          if (preset.id) {
            const del = element("button", "dialkit-preset-delete");
            del.title = `Delete ${preset.name}`;
            del.setAttribute("aria-label", del.title);
            del.append(icon(ICON_TRASH));
            del.addEventListener("click", (event) => {
              event.stopPropagation();
              deleteVersion(props.panelId, preset.id);
            });
            item.append(del);
          }
          return item;
        }));
        const divider = element("div", "dialkit-preset-divider");
        divider.setAttribute("role", "separator");
        const create = element("button", "dialkit-preset-create");
        const plus = icon(ICON_PLUS, "dialkit-preset-check");
        plus.removeAttribute("stroke-linejoin");
        create.append(plus, document.createTextNode("New version"));
        create.addEventListener("click", () => {
          if (props.onAdd) props.onAdd();
          else DialStore.saveNewPreset(props.panelId);
          menu.close();
          trigger.focus();
        });
        popup.append(divider, create);
        return true;
      }
    });
    function render() {
      const active = props.presets.find((p) => p.id === props.activePresetId);
      setText(label, active?.name ?? DialStore.getBaseName(props.panelId));
      setData(trigger, "hasPreset", String(!!active));
      menu.refresh();
    }
    render();
    return {
      update(next) {
        props = next;
        render();
      },
      destroy() {
        menu.destroy();
        chevron.destroy();
        row.remove();
      }
    };
  }

  // src/easing-geometry.ts
  var MIN_Y = -1;
  var MAX_Y = 2;
  var clampY = (value) => Math.max(MIN_Y, Math.min(MAX_Y, value));
  var easingPresets = {
    linear: [0, 0, 1, 1],
    easeIn: [0.42, 0, 1, 1],
    easeOut: [0, 0, 0.58, 1],
    easeInOut: [0.42, 0, 0.58, 1]
  };
  function formatEase(ease) {
    return ease.join(", ");
  }
  function parseEase(text) {
    const parts = text.split(",").map((part) => part.trim());
    if (parts.length !== 4 || parts.some((part) => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(part))) return null;
    const values = parts.map(Number);
    if (!values.every(Number.isFinite) || values[0] < 0 || values[0] > 1 || values[2] < 0 || values[2] > 1) return null;
    values[1] = clampY(values[1]);
    values[3] = clampY(values[3]);
    return values;
  }
  function normalizeEase(ease) {
    return ease.map((value, index) => {
      const finite2 = Number.isFinite(value) ? value : index < 2 ? 0 : 1;
      return index % 2 === 0 ? Math.max(0, Math.min(1, finite2)) : finite2;
    });
  }
  function fitEasingGraph(ease, width, height, basis = ease) {
    const value = normalizeEase(ease);
    const inset = Math.min(12, width / 4, height / 4);
    const span = width - 2 * Math.min(width / 10, 24);
    const min = Math.min(0, basis[1], basis[3]);
    const max = Math.max(1, basis[1], basis[3]);
    const scale = { x: span, y: Math.min(height * 2 / 3, (height - 2 * inset) / (max - min)) };
    const baseline = Math.max(
      inset + max * scale.y,
      Math.min((height + scale.y) / 2, height - inset + min * scale.y)
    );
    const project = (x, y) => ({
      x: (width - span) / 2 + x * scale.x,
      y: baseline - y * scale.y
    });
    return { scale, start: project(0, 0), end: project(1, 1), handles: [project(value[0], value[1]), project(value[2], value[3])] };
  }
  function moveEasingHandle(ease, handle, dx, dy, scale) {
    const next = [...ease];
    if (!Number.isFinite(scale.x) || !Number.isFinite(scale.y) || scale.x <= 0 || scale.y <= 0) return next;
    const index = handle * 2;
    const x = ease[index] + dx / scale.x;
    const y = ease[index + 1] - dy / scale.y;
    if (dx !== 0) next[index] = Number(Math.max(0, Math.min(1, x)).toFixed(2));
    if (dy !== 0 && Number.isFinite(y)) next[index + 1] = Number(clampY(y).toFixed(2));
    return next;
  }
  function easingHandleFromKey(ease, handle, key, shift) {
    const delta = shift ? 0.1 : 0.01;
    const scale = { x: 1, y: 1 };
    if (key === "ArrowLeft") return moveEasingHandle(ease, handle, -delta, 0, scale);
    if (key === "ArrowRight") return moveEasingHandle(ease, handle, delta, 0, scale);
    if (key === "ArrowUp") return moveEasingHandle(ease, handle, 0, -delta, scale);
    if (key === "ArrowDown") return moveEasingHandle(ease, handle, 0, delta, scale);
  }

  // src/easing-control.ts
  var nextId4 = 0;
  function mountEasingVisualization(host, initial) {
    let props = initial;
    let value = normalizeEase(props.easing.ease);
    let width = 256;
    let height = 148;
    let drag;
    let stopGesture = null;
    let drawn = "";
    const root = document.createElement("div");
    root.className = "dialkit-easing-viz";
    root.setAttribute("aria-label", "B\xE9zier easing curve");
    const plot = svg("svg", { "aria-hidden": "true" });
    const shape = (tag, className) => {
      const node = svg(tag, { class: className });
      plot.append(node);
      return node;
    };
    const path = shape("path", "dialkit-easing-curve");
    const tangents = [shape("line", "dialkit-easing-tangent"), shape("line", "dialkit-easing-tangent")];
    const endpoints = [shape("circle", "dialkit-easing-endpoint"), shape("circle", "dialkit-easing-endpoint")];
    const help = document.createElement("span");
    help.className = "dialkit-easing-instructions";
    help.id = `dialkit-easing-help-${++nextId4}`;
    help.textContent = "Drag to adjust X from 0 to 1 and Y from -1 to 2. Arrow keys adjust by 0.01. Shift adjusts by 0.1. Escape cancels a drag.";
    root.append(plot, help);
    const handles = [0, 1].map((handle) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dialkit-easing-handle";
      button.setAttribute("aria-describedby", help.id);
      button.addEventListener("pointerdown", (event) => {
        if (!props.onChange || event.button !== 0 || drag) return;
        event.preventDefault();
        event.stopPropagation();
        button.focus({ preventScroll: true });
        measure();
        const bounds2 = root.getBoundingClientRect();
        if (!bounds2.width || !bounds2.height) return;
        const started = { handle, x: event.clientX, y: event.clientY, scale: fitEasingGraph(value, width, height).scale, ratioX: width / bounds2.width, ratioY: height / bounds2.height, value: [...value] };
        drag = started;
        stopGesture = startPointerGesture(event, button, {
          move: move2,
          end(cancelled, last) {
            if (cancelled) commit(started.value);
            else if (last) move2(last);
            drag = void 0;
            stopGesture = null;
            delete button.dataset.dragging;
            render();
          }
        });
        if (stopGesture) button.dataset.dragging = "true";
        else drag = void 0;
      });
      button.addEventListener("lostpointercapture", () => {
        if (drag?.handle === handle) endDrag();
      });
      button.addEventListener("keydown", (event) => {
        if (!props.onChange || event.altKey || event.metaKey || event.ctrlKey) return;
        const next = easingHandleFromKey(value, handle, event.key, event.shiftKey);
        if (next) {
          event.preventDefault();
          event.stopPropagation();
          endDrag();
          commit(next);
        }
      });
      root.append(button);
      return button;
    });
    host.append(root);
    function line(node, a, b) {
      node.setAttribute("x1", String(a.x));
      node.setAttribute("y1", String(a.y));
      node.setAttribute("x2", String(b.x));
      node.setAttribute("y2", String(b.y));
    }
    function render() {
      const key = `${drag ? "drag" : "idle"}|${value.join(",")}|${width}x${height}|${props.onChange ? 1 : 0}`;
      if (key === drawn) return;
      drawn = key;
      const graph = fitEasingGraph(value, width, height, drag?.value);
      const bounds2 = plot.viewBox.baseVal;
      if (bounds2.width !== width || bounds2.height !== height) {
        plot.setAttribute("viewBox", `0 0 ${width} ${height}`);
      }
      [graph.start, graph.end].forEach((point, index) => {
        line(tangents[index], point, graph.handles[index]);
        endpoints[index].setAttribute("cx", String(point.x));
        endpoints[index].setAttribute("cy", String(point.y));
        endpoints[index].setAttribute("r", "1.25");
        const button = handles[index];
        button.style.left = `${graph.handles[index].x / width * 100}%`;
        button.style.top = `${graph.handles[index].y / height * 100}%`;
        button.disabled = !props.onChange;
        button.setAttribute("aria-label", `B\xE9zier handle ${index + 1}: X ${value[index * 2]}, Y ${value[index * 2 + 1]}`);
      });
      root.setAttribute("role", props.onChange ? "group" : "img");
      const { start, end, handles: [a, b] } = graph;
      path.setAttribute("d", `M ${start.x} ${start.y} C ${a.x} ${a.y}, ${b.x} ${b.y}, ${end.x} ${end.y}`);
    }
    function measure() {
      width = root.clientWidth || width;
      height = root.clientHeight || height;
      render();
    }
    function commit(next) {
      if (next.every((part, index) => part === value[index])) return;
      value = next;
      render();
      props.onChange?.([...value]);
    }
    function move2(event) {
      if (!drag) return;
      commit(moveEasingHandle(drag.value, drag.handle, (event.clientX - drag.x) * drag.ratioX, (event.clientY - drag.y) * drag.ratioY, drag.scale));
    }
    function endDrag() {
      stopGesture?.(false);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    measure();
    return {
      update(next) {
        const incoming = normalizeEase(next.easing.ease);
        if (!next.onChange || incoming.some((part, index) => part !== value[index])) endDrag();
        props = next;
        value = incoming;
        render();
      },
      destroy() {
        endDrag();
        observer.disconnect();
        root.remove();
      }
    };
  }

  // src/vanilla/transitions.ts
  var VIZ_WIDTH = 256;
  var VIZ_HEIGHT = 140;
  var VIZ_SECONDS = 2;
  var VIZ_STEPS = 100;
  var TIME_MARKS = timeMarksPath(0, VIZ_WIDTH, VIZ_HEIGHT);
  function mountSpringVisualization(host, initial) {
    const inset = 9;
    const root = svg("svg", {
      viewBox: `-${inset} 0 ${VIZ_WIDTH + 2 * inset} ${VIZ_HEIGHT}`,
      preserveAspectRatio: "none",
      class: "dialkit-spring-viz",
      role: "img",
      "aria-label": "Spring response curve"
    });
    const guide = svg("line", { class: "dialkit-spring-guide", x1: 0, x2: VIZ_WIDTH });
    const path = svg("path", { class: "dialkit-spring-curve", fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" });
    root.append(guide, path, svg("path", { class: "dialkit-spring-ticks", d: TIME_MARKS, fill: "none" }));
    host.append(root);
    let drawn = "";
    function update({ spring, isSimpleMode }) {
      const params = springParams(isSimpleMode ? { type: "spring", visualDuration: spring.visualDuration, bounce: spring.bounce } : { type: "spring", stiffness: spring.stiffness ?? SPRING_DEFAULTS.stiffness, damping: spring.damping, mass: spring.mass });
      const key = `${params.stiffness},${params.damping},${params.mass}`;
      if (key === drawn)
        return;
      drawn = key;
      const values = Array.from({ length: VIZ_STEPS + 1 }, (_, i) => springProgress(i / VIZ_STEPS * VIZ_SECONDS, params));
      const min = Math.min(...values), range = Math.max(...values) - min || 1;
      const y = (v) => VIZ_HEIGHT * (0.8 - (v - min) / range * 0.6);
      const end = String(y(values[VIZ_STEPS]));
      guide.setAttribute("y1", end);
      guide.setAttribute("y2", end);
      path.setAttribute("d", values.map((v, i) => `${i ? "L" : "M"} ${i / VIZ_STEPS * VIZ_WIDTH} ${y(v)}`).join(" "));
    }
    update(initial);
    return {
      update,
      destroy() {
        root.remove();
      }
    };
  }
  function sameTransition(a, b) {
    if (a === b)
      return true;
    if (a.type !== b.type)
      return false;
    if (a.type === "easing" && b.type === "easing")
      return a.duration === b.duration && a.ease.every((part, index) => part === b.ease[index]);
    const x = a, y = b;
    return x.visualDuration === y.visualDuration && x.bounce === y.bounce && x.stiffness === y.stiffness && x.damping === y.damping && x.mass === y.mass;
  }
  function sameDuration(a, b) {
    return a === b || !!a && !!b && a.value === b.value && a.min === b.min && a.max === b.max && a.step === b.step;
  }
  function mountTransitionControl(host, initial, springOnly = false) {
    let props = initial;
    const folder = mountFolder(host, { title: props.label });
    const body = element("div", "dialkit-transition-fields");
    folder.body.append(body);
    const cache = {
      easing: { type: "easing", duration: 0.3, ease: [1, -0.4, 0.5, 1] },
      simple: { type: "spring", visualDuration: 0.3, bounce: 0.2 },
      advanced: { type: "spring", stiffness: 200, damping: 25, mass: 1 }
    };
    const modeOf = (value) => {
      if (springOnly)
        return value.type === "spring" && isPhysicsSpring(value) ? "advanced" : "simple";
      return transitionModeOf(value);
    };
    const remember = (value) => {
      if (value.type === "easing") {
        if (!springOnly)
          cache.easing = value;
      } else
        cache[isPhysicsSpring(value) ? "advanced" : "simple"] = value;
    };
    remember(props.value);
    let mode = modeOf(props.value);
    const change = (value) => props.onChange(value);
    let preview2;
    const typeRow = element("div", "dialkit-labeled-control");
    typeRow.append(element("span", "dialkit-labeled-control-label", "Type"));
    body.append(typeRow);
    const segmentProps = () => ({
      options: [...springOnly ? [] : [{ value: "easing", label: "Easing" }], { value: "simple", label: "Time" }, { value: "advanced", label: "Physics" }],
      value: mode,
      onChange: (next) => change(cache[next])
    });
    const segment = mountSegmentedControl(typeRow, segmentProps());
    let fields = [];
    function mountPreview() {
      const kind = mode === "easing" ? "easing" : "spring";
      if (preview2?.kind === kind)
        return;
      preview2?.destroy();
      if (kind === "easing") {
        const vizProps = () => ({ easing: cache.easing, onChange: (ease) => change({ ...cache.easing, ease }) });
        const viz = mountEasingVisualization(body, vizProps());
        preview2 = { kind, update: () => viz.update(vizProps()), destroy: viz.destroy };
      } else {
        const vizProps = () => ({ spring: cache[mode], isSimpleMode: mode === "simple" });
        const viz = mountSpringVisualization(body, vizProps());
        preview2 = { kind, update: () => viz.update(vizProps()), destroy: viz.destroy };
      }
      body.insertBefore(body.lastElementChild, typeRow);
    }
    function slider(label, key, fallback, min, max, step, duration = false) {
      const built = mode;
      const getProps = () => {
        const value = cache[built];
        const external = duration ? props.durationControl : void 0;
        return {
          label,
          value: external?.value ?? value[key] ?? fallback,
          min: external?.min ?? min,
          max: external?.max ?? max,
          step: external?.step ?? step,
          unit: duration ? "s" : void 0,
          onChange: external?.onChange ?? ((v) => {
            const next = { ...cache[built], [key]: v };
            if (built === "simple") {
              delete next.stiffness;
              delete next.damping;
              delete next.mass;
            } else if (built === "advanced") {
              delete next.visualDuration;
              delete next.bounce;
            }
            change(next);
          })
        };
      };
      const control = mountSlider(body, getProps());
      fields.push({ update: () => control.update(getProps()), destroy: control.destroy });
    }
    function easeInput() {
      const row = element("div", "dialkit-labeled-control");
      row.append(element("span", "dialkit-labeled-control-label", "Ease"));
      const input = element("input", "dialkit-text-input dialkit-ease-input");
      input.type = "text";
      input.setAttribute("aria-label", "B\xE9zier coordinates");
      input.spellcheck = false;
      input.value = formatEase(cache.easing.ease);
      row.append(input);
      body.append(row);
      const commit = () => {
        const ease = parseEase(input.value);
        if (ease)
          change({ ...cache.easing, ease });
        input.value = formatEase(cache.easing.ease);
      };
      const keydown = (event) => {
        if (event.key === "Escape")
          input.value = formatEase(cache.easing.ease);
        if (event.key === "Escape" || event.key === "Enter") {
          event.preventDefault();
          input.blur();
        }
        event.stopPropagation();
      };
      input.addEventListener("blur", commit);
      input.addEventListener("keydown", keydown);
      fields.push({
        update() {
          const text = formatEase(cache.easing.ease);
          if (getActiveElement(input) !== input && input.value !== text)
            input.value = text;
        },
        destroy() {
          input.removeEventListener("blur", commit);
          input.removeEventListener("keydown", keydown);
          row.remove();
        }
      });
    }
    function mountFields() {
      fields.forEach((field) => field.destroy());
      fields = [];
      if (mode === "easing")
        easeInput();
      else if (mode === "simple") {
        if (springOnly && !props.hideDuration)
          slider("Duration", "visualDuration", SPRING_DEFAULTS.visualDuration, 0.1, 1, 0.05, true);
        slider("Bounce", "bounce", SPRING_DEFAULTS.bounce, 0, 1, 0.05);
      } else {
        slider("Stiffness", "stiffness", SPRING_DEFAULTS.stiffness, 1, 1e3, 10);
        slider("Damping", "damping", SPRING_DEFAULTS.damping, 1, 100, 1);
        slider("Mass", "mass", SPRING_DEFAULTS.mass, 0.1, 10, 0.1);
      }
      if (!springOnly && !props.hideDuration && mode !== "advanced")
        slider("Duration", mode === "easing" ? "duration" : "visualDuration", SPRING_DEFAULTS.visualDuration, 0.1, mode === "easing" ? 2 : 1, 0.05, true);
    }
    mountPreview();
    mountFields();
    return {
      update(next) {
        const previous = props;
        props = next;
        if (next.label !== previous.label)
          folder.update({ title: next.label });
        const layout = !next.hideDuration !== !previous.hideDuration;
        if (!layout && sameTransition(next.value, previous.value) && sameDuration(next.durationControl, previous.durationControl))
          return;
        remember(next.value);
        const nextMode = modeOf(next.value);
        if (nextMode !== mode || layout) {
          mode = nextMode;
          mountPreview();
          preview2.update();
          segment.update(segmentProps());
          mountFields();
          return;
        }
        preview2.update();
        fields.forEach((field) => field.update());
      },
      destroy() {
        preview2?.destroy();
        segment.destroy();
        fields.forEach((field) => field.destroy());
        folder.destroy();
      }
    };
  }
  function mountSpringControl(host, props) {
    const convert = (p) => ({ label: p.label, value: p.spring, onChange: (value) => p.onChange(value) });
    const mounted2 = mountTransitionControl(host, convert(props), true);
    return {
      update(next) {
        mounted2.update(convert(next));
      },
      destroy: mounted2.destroy
    };
  }

  // src/vanilla/ControlRenderer.ts
  var keyOf = (control) => `${control.type}:${control.path}`;
  function sameList(a, b) {
    if (a === b)
      return true;
    if (!a || !b || a.length !== b.length)
      return false;
    return a.every((item, index) => {
      const other = b[index];
      if (item === other)
        return true;
      return typeof item === "object" && typeof other === "object" && item !== null && other !== null && item.value === other.value && item.label === other.label;
    });
  }
  function sameControl(a, b) {
    if (a === b)
      return true;
    return a.spec === b.spec && a.label === b.label && a.min === b.min && a.max === b.max && a.step === b.step && a.placeholder === b.placeholder && a.defaultOpen === b.defaultOpen && a.allowGradient === b.allowGradient && sameList(a.options, b.options) && (a.pad === b.pad || JSON.stringify(a.pad) === JSON.stringify(b.pad)) && a.pathConfig === b.pathConfig && (a.shortcut === b.shortcut || !!a.shortcut && !!b.shortcut && a.shortcut.key === b.shortcut.key && a.shortcut.modifier === b.shortcut.modifier && a.shortcut.mode === b.shortcut.mode && a.shortcut.interaction === b.shortcut.interaction);
  }
  function sameDuration2(a, b) {
    return a === b || !!a && !!b && a.value === b.value && a.onChange === b.onChange && a.min === b.min && a.max === b.max && a.step === b.step;
  }
  function mountControlRenderer(host, initial) {
    return renderControls(host, initial);
  }
  function renderControls(host, initial, tools) {
    let props = initial;
    let revision = revisionOf(props.values);
    let active = null;
    const root = { host, items: [] };
    let leaves = [];
    let byPath = /* @__PURE__ */ new Map();
    const isActive = (path) => active !== null && active.panelId === props.panelId && active.path === path;
    function leaf(target, control, factory, toProps) {
      const item = { key: keyOf(control), control, value: props.values[control.path] };
      const change = (value) => {
        if (!tools || !rejectLocked(props.panelId, item.control.path))
          DialStore.updateValue(props.panelId, item.control.path, value);
      };
      const mark = target.lastChild;
      const wrapper = tools && control.type !== "transition" ? element("div", "dialkit-lock-row") : null;
      if (wrapper) target.append(wrapper);
      const instance = factory(wrapper ?? target, toProps(item, change));
      if (target.lastChild === mark)
        target.append(document.createComment(""));
      item.first = mark ? mark.nextSibling : target.firstChild;
      item.last = target.lastChild;
      item.push = () => instance.update(toProps(item, change));
      item.destroy = () => {
        instance.destroy();
        wrapper?.remove();
      };
      return item;
    }
    function create(target, control) {
      switch (control.type) {
        case "folder": {
          const folder = mountFolder(target, { title: control.label, defaultOpen: control.defaultOpen });
          const children = { host: folder.body, items: [] };
          const item = {
            key: keyOf(control),
            control,
            value: void 0,
            first: folder.element,
            last: folder.element,
            children,
            push: () => folder.update({ title: item.control.label, defaultOpen: item.control.defaultOpen }),
            destroy() {
              children.items.forEach((child) => child.destroy());
              folder.destroy();
            }
          };
          reconcile(children, control.children ?? []);
          return item;
        }
        case "slider":
          return leaf(target, control, mountSlider, ({ control: c, value }, onChange) => ({ label: c.label, value, min: c.min, max: c.max, step: c.step, onChange, shortcut: c.shortcut, shortcutActive: isActive(c.path) }));
        case "toggle":
          return leaf(target, control, mountToggle, ({ control: c, value }, onChange) => ({ label: c.label, checked: value, onChange, shortcut: c.shortcut, shortcutActive: isActive(c.path) }));
        case "text":
          return leaf(target, control, mountTextControl, ({ control: c, value }, onChange) => ({ label: c.label, value, placeholder: c.placeholder, onChange }));
        case "select":
          return leaf(target, control, mountSelectControl, ({ control: c, value }, onChange) => ({ label: c.label, value, options: c.options ?? [], onChange }));
        case "color":
          return leaf(target, control, mountColorControl, ({ control: c, value }, onChange) => ({ label: c.label, value, allowGradient: c.allowGradient, onChange }));
        case "image":
          return leaf(target, control, mountImageControl, ({ control: c, value }, onChange) => ({ label: c.label, value, options: c.options, onChange }));
        case "range":
        case "angle":
        case "vector":
        case "seed":
        case "stepper":
        case "progress":
        case "anchor":
        case "monitor":
          return leaf(target, control, mountValueControl, ({ control: c, value }, onChange) => ({
            label: c.label,
            spec: c.spec,
            value,
            onChange
          }));
        case "pad":
          return leaf(target, control, mountDialPad, ({ control: c, value }, onChange) => ({ ...c.pad, label: c.label, value, onChange }));
        case "path":
          return leaf(target, control, mountPathControl, ({ control: c, value }, onChange) => ({
            label: c.label,
            spec: c.pathConfig ?? { type: "path" },
            value,
            onChange
          }));
        case "transition":
          return leaf(target, control, mountTransitionControl, ({ control: c, value }, onChange) => ({ panelId: props.panelId, path: c.path, label: c.label, value, durationControl: props.transitionDuration, onChange }));
        case "action": {
          const node = element("button", "dialkit-button", control.label);
          const item = {
            key: keyOf(control),
            control,
            value: void 0,
            first: node,
            last: node,
            push() {
              node.textContent = item.control.label;
            },
            destroy() {
              node.remove();
            }
          };
          node.addEventListener("click", () => DialStore.triggerAction(props.panelId, item.control.path));
          target.append(node);
          return item;
        }
        default:
          return null;
      }
    }
    function refresh(item, control) {
      const previous = item.control;
      item.control = control;
      const changed = !sameControl(previous, control);
      if (item.children) {
        if (changed)
          item.push();
        reconcile(item.children, control.children ?? []);
        return;
      }
      if (control.type === "action") {
        if (changed)
          item.push();
        return;
      }
      const value = props.values[control.path];
      if (changed || value !== item.value) {
        item.value = value;
        item.push();
      }
    }
    function reconcile(level, controls) {
      const old = level.items;
      if (old.length === controls.length && old.every((item, index2) => item.key === keyOf(controls[index2]))) {
        old.forEach((item, index2) => refresh(item, controls[index2]));
        return;
      }
      const kept = /* @__PURE__ */ new Map();
      for (const item of old)
        kept.set(item.key, item);
      const before = old.length ? old[0].first.previousSibling : null;
      const next = [];
      for (const control of controls) {
        const key = keyOf(control);
        let item = kept.get(key) ?? null;
        if (item) {
          kept.delete(key);
          refresh(item, control);
        } else
          item = create(level.host, control);
        if (item)
          next.push(item);
      }
      kept.forEach((item) => item.destroy());
      level.items = next;
      if (!old.length)
        return;
      let cursor = before ? before.nextSibling : level.host.firstChild;
      for (const item of next) {
        if (item.first !== cursor) {
          let node = item.first;
          while (node) {
            const following = node === item.last ? null : node.nextSibling;
            placeNode(level.host, node, cursor);
            node = following;
          }
        }
        cursor = item.last.nextSibling;
      }
    }
    function index() {
      leaves = [];
      byPath = /* @__PURE__ */ new Map();
      const walk = (level) => {
        for (const item of level.items) {
          if (item.children)
            walk(item.children);
          else if (item.control.type !== "action") {
            leaves.push(item);
            byPath.set(item.control.path, item);
          }
        }
      };
      walk(root);
      tools?.index(root.items);
    }
    function clear() {
      root.items.forEach((item) => item.destroy());
      root.items = [];
      leaves = [];
      byPath = /* @__PURE__ */ new Map();
    }
    function refreshValue(item) {
      const value = props.values[item.control.path];
      if (value !== item.value) {
        item.value = value;
        item.push();
      }
    }
    const stopShortcut = subscribeShortcut((next) => {
      const previous = active;
      active = next;
      if (previous?.panelId === props.panelId)
        byPath.get(previous.path)?.push();
      if (next?.panelId === props.panelId)
        byPath.get(next.path)?.push();
    });
    reconcile(root, props.controls);
    index();
    return {
      update(next) {
        const previous = props;
        const before = revision;
        props = next;
        revision = revisionOf(next.values);
        if (next === previous && revision === before)
          return;
        if (next.panelId !== previous.panelId) {
          clear();
          reconcile(root, next.controls);
          index();
          return;
        }
        const durationChanged = !sameDuration2(next.transitionDuration, previous.transitionDuration);
        if (next.controls !== previous.controls) {
          reconcile(root, next.controls);
          index();
        } else if (revision !== before) {
          const paths = editedPaths(before, revision);
          if (paths && byPath.size === leaves.length) {
            for (const path of paths) {
              const item = byPath.get(path);
              if (item) refreshValue(item);
            }
          } else leaves.forEach(refreshValue);
          tools?.update(paths);
        }
        if (durationChanged) {
          for (const item of leaves) {
            if (item.control.type === "transition")
              item.push();
          }
        }
      },
      destroy() {
        stopShortcut();
        clear();
      }
    };
  }

  // src/vanilla/panel-buttons.ts
  var dice = [
    "M6.125 2.125h3.75c3.25 0 4 .75 4 4v3.75c0 3.25-.75 4-4 4h-3.75c-3.25 0-4-.75-4-4v-3.75c0-3.25.75-4 4-4Z",
    "M5.25 5.25h.01M10.75 5.25h.01M8 8h.01M5.25 10.75h.01M10.75 10.75h.01"
  ];
  var faces = ["", "4", "08", "048", "0268", "02468", "023568"];
  function tool(label, paths, run) {
    const button = element("button", "dialkit-tool");
    button.title = label;
    button.setAttribute("aria-label", label);
    button.append(icon(paths));
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      run();
    });
    return button;
  }
  function showDie(glyph, n) {
    const point = (i) => [5.25, 8, 10.75][i];
    glyph.lastElementChild.setAttribute(
      "d",
      [...faces[n]].map((i) => "M" + point(+i % 3) + " " + point(Math.floor(+i / 3)) + "h.01").join("")
    );
  }
  function rollDie(glyph) {
    return glyph.animate(
      [
        { transform: "rotate(0)" },
        { transform: "translateY(-2px) rotate(72deg) scale(.83)", offset: 0.27 },
        { transform: "translateY(.5px) rotate(188deg) scale(1.04)", offset: 0.73 },
        { transform: "rotate(180deg)" }
      ],
      { duration: 320, easing: "cubic-bezier(.27,.6,.35,1)" }
    );
  }
  function die(button) {
    let last = 5, timer = 0;
    const glyph = icon(dice, "dialkit-die");
    glyph.lastElementChild.setAttribute("stroke-width", "1.95");
    button.replaceChildren(glyph);
    const show2 = (n) => showDie(glyph, n);
    const roll = () => {
      clearTimeout(timer);
      last = 1 + (last + Math.floor(Math.random() * 5)) % 6;
      button.setAttribute("aria-description", "Rolled " + last);
      if (prefersReducedMotion()) {
        show2(last);
        return;
      }
      glyph.getAnimations().forEach((a) => a.cancel());
      rollDie(glyph);
      show2(1 + (last + 1) % 6);
      timer = window.setTimeout(() => {
        show2(1 + (last + 3) % 6);
        timer = window.setTimeout(() => show2(last), 75);
      }, 75);
    };
    button.addEventListener("click", roll);
    return () => {
      clearTimeout(timer);
      button.removeEventListener("click", roll);
    };
  }
  function mountSpeedButton() {
    const rates = [1, 0.25, 0.05];
    const speed = element("button", "dialkit-speed");
    const readout = element("span", "dialkit-speed-readout");
    readout.setAttribute("aria-hidden", "true");
    speed.append(icon(ICON_SPEED), readout);
    let shown = NaN;
    function showSpeed() {
      const rate = TimelineStore.getPlaybackRate();
      if (rate === shown) return;
      shown = rate;
      const percent = Math.round(rate * 100) + "%";
      speed.style.setProperty("--speed-angle", (rate >= 1 ? 81 : rate <= 0.05 ? -81 : 0) + "deg");
      speed.title = "Playback speed " + percent + " \xB7 Cycle 100%, 25%, 5%";
      speed.setAttribute("aria-label", "Playback speed " + rate + "\xD7");
      readout.textContent = percent;
    }
    speed.onclick = (event) => {
      event.stopPropagation();
      const index = rates.indexOf(TimelineStore.getPlaybackRate());
      TimelineStore.setPlaybackRate(rates[(index + 1) % rates.length]);
      readout.getAnimations().forEach((animation) => animation.cancel());
      readout.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }],
        900
      );
      if (!prefersReducedMotion()) {
        readout.animate(
          { transform: ["translateY(4px)", "translateY(-4px)"] },
          {
            duration: 900,
            easing: "cubic-bezier(.2,0,0,1)"
          }
        );
      }
    };
    showSpeed();
    const stopSpeed = TimelineStore.subscribeGlobal(showSpeed);
    return {
      element: speed,
      destroy() {
        stopSpeed();
        speed.remove();
      }
    };
  }

  // src/vanilla/randomize.ts
  var random = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  var gradients = [
    "linear-gradient(110deg, #594479, #a77fde 48%, #ffbb90)",
    "linear-gradient(130deg, #283568, #da6979 55%, #ffce82)",
    "linear-gradient(110deg, #183c54, #3caca2 55%, #e2ee9a)",
    "linear-gradient(120deg, #75352d, #d96a32, #f5dc8b)"
  ];
  function sample({ min, max, step }) {
    return min + random(0, Math.floor((max - min) / step + 1e-9)) * step;
  }
  function randomValue(c, current2) {
    const spec = c.spec;
    if (spec) {
      switch (spec.type) {
        case "monitor":
        case "progress":
          return;
        case "anchor":
          return anchors[random(0, anchors.length - 1)];
        case "vector": {
          const ratio = 0.78 + Math.random() * 0.38;
          return normalizeControl(spec, spec.default.map((value, i) => {
            const axis = bounds(spec, i);
            if (spec.linked && value !== 0) return value * ratio;
            const span = Math.max(1, Math.abs(value), axis.step * 10);
            if (spec.min === void 0) axis.min = value - span;
            if (spec.max === void 0) axis.max = value + span;
            return sample(axis);
          }));
        }
        case "range": {
          const axis = bounds(spec);
          return normalizeControl(spec, [sample(axis), sample(axis)]);
        }
        default:
          return normalizeControl(spec, sample(bounds(spec)));
      }
    }
    switch (c.type) {
      case "slider":
        return sample({ min: c.min ?? 0, max: c.max ?? 1, step: c.step || 0.01 });
      case "toggle":
        return Math.random() > 0.5;
      case "color": {
        const fill = parseGradient(current2);
        if (fill) {
          const palette = parseGradient(gradients[random(0, gradients.length - 1)]);
          return gradientCSS({ ...fill, stops: palette.stops, angle: palette.angle });
        }
        return ["#ffb19a", "#7ad8ec", "#bdb0fb", "#fbc165"][random(0, 3)];
      }
      case "pad": {
        const x = resolvePadAxis(c.pad?.x), y = resolvePadAxis(c.pad?.y);
        return { x: snapPadAxis(sample(x), x), y: snapPadAxis(sample(y), y) };
      }
      case "select": {
        const options = c.options;
        if (!options?.length) return;
        const option = options[random(0, options.length - 1)];
        return typeof option === "string" ? option : option.value;
      }
    }
  }

  // src/vanilla/panel-tools.ts
  function mountPanelTools(id, body) {
    const fields = /* @__PURE__ */ new Map();
    const cleanup = [];
    const locks = installLocks(id, body, (path) => update([path]));
    let header;
    let title;
    let rows = [];
    const overflow = new ResizeObserver(showOverflow);
    function showOverflow() {
      const viewport2 = body.parentElement;
      viewport2?.toggleAttribute("data-more-above", body.scrollTop > 0.5);
      viewport2?.toggleAttribute("data-more-below", body.scrollHeight - body.clientHeight - body.scrollTop > 1);
    }
    body.addEventListener("scroll", showOverflow);
    function group(host, label, root) {
      const controls = [];
      function edit(randomize) {
        const values = DialStore.getPanel(id)?.values;
        const original = DialStore.getDefaults(id);
        if (!values || !original) return;
        const next = /* @__PURE__ */ Object.create(null);
        for (const c of controls) {
          if (locks.protects(c.path)) continue;
          const value = randomize ? randomValue(c, values[c.path]) : original[c.path];
          if (value !== void 0) next[c.path] = value;
        }
        DialStore.updateValues(id, next);
      }
      const bar = element("span", "dialkit-tools");
      const reset = tool("Reset " + label + " to original values", ICON_RESET, () => edit(false));
      reset.disabled = true;
      bar.append(reset);
      if (!root) {
        const roll = tool("Randomize " + label, dice, () => edit(true));
        cleanup.push(die(roll));
        bar.append(roll);
      }
      host.firstElementChild.after(bar);
      cleanup.push(() => bar.remove());
      return { controls, reset, dirty: 0 };
    }
    function bind(items, groups) {
      for (const { control, first, children } of items) {
        if (!(first instanceof HTMLElement) || control.type === "action") continue;
        if (children) {
          const heading = first.querySelector(":scope > .dialkit-folder-header");
          bind(children.items, [...groups, group(heading, control.label, false)]);
          continue;
        }
        locks.add(first, control);
        if (control.type === "monitor") continue;
        for (const group2 of groups) group2.controls.push(control);
        const field = { groups, control, dirty: false };
        fields.set(control.path, field);
        if (control.type === "slider") {
          const tick = element("i", "dialkit-tick");
          first.firstElementChild.append(tick);
          field.tick = tick;
          cleanup.push(() => tick.remove());
        }
        if (control.type === "seed") {
          const button = first.querySelector('.dialkit-seed-row button[aria-label^="Roll"]');
          if (button) cleanup.push(die(button));
        }
      }
    }
    function update(paths) {
      const values = DialStore.getPanel(id)?.values;
      const defaults = DialStore.getDefaults(id);
      if (!values || !defaults) return;
      for (const path of paths ?? fields.keys()) {
        const field = fields.get(path);
        if (!field) continue;
        const original = defaults[path];
        const changed = original !== void 0 && !sameDialValue(values[path], original);
        const { tick, control } = field;
        if (tick) {
          const hidden = !changed;
          if (tick.hidden !== hidden) tick.hidden = hidden;
          if (field.original !== original && typeof original === "number") {
            const min = control.min ?? 0;
            const percent = 100 * (original - min) / ((control.max ?? 1) - min);
            tick.style.left = `clamp(0px, ${percent}%, calc(100% - 1px))`;
            field.original = original;
          }
        }
        const dirty = changed && !locks.protects(path);
        if (field.dirty === dirty) continue;
        field.dirty = dirty;
        for (const group2 of field.groups) {
          group2.dirty += dirty ? 1 : -1;
          const disabled = group2.dirty === 0;
          if (group2.reset.disabled !== disabled) group2.reset.disabled = disabled;
        }
      }
    }
    function clear() {
      overflow.disconnect();
      locks.clear();
      fields.clear();
      for (const remove of cleanup.splice(0)) remove();
    }
    function index(items) {
      clear();
      rows = items;
      bind(items, [group(header, title, true)]);
      overflow.observe(body);
      for (const row of body.children) overflow.observe(row);
      update();
    }
    return {
      attach(next, name) {
        const changed = header !== next || name !== title;
        header = next;
        title = name;
        if (changed && rows.length) index(rows);
      },
      index,
      update,
      destroy() {
        clear();
        locks.destroy();
        body.removeEventListener("scroll", showOverflow);
      }
    };
  }

  // src/vanilla/floating-panels.ts
  var registry = pageSingleton("floatingPanels", () => ({
    panels: /* @__PURE__ */ new Map(),
    listeners: /* @__PURE__ */ new Set()
  }));
  function addFloatingPanel(panel, open) {
    registry.panels.set(panel, open);
    floatingPanelsChanged();
    return () => {
      registry.panels.delete(panel);
      floatingPanelsChanged();
    };
  }
  function floatingPanelsChanged() {
    callListeners(registry.listeners);
  }
  function getFloatingPanels() {
    return registry.panels;
  }
  function subscribeFloatingPanels(listener) {
    registry.listeners.add(listener);
    return () => {
      registry.listeners.delete(listener);
    };
  }

  // src/vanilla/timeline/toggle.ts
  function timelineIcon() {
    const face = element("span", "dialkit-icon-fill");
    const solid = icon([ICON_TIMELINE.lines, ICON_TIMELINE.tray], "dialkit-icon-solid");
    solid.lastElementChild?.setAttribute("fill", "currentColor");
    face.append(icon([ICON_TIMELINE.lines, ICON_TIMELINE.tray], "dialkit-icon-line"), solid);
    return face;
  }
  function mountTimelineToggleButton(host) {
    const node = element("button", "dialkit-toolbar-add dialkit-timeline-toolbar-toggle");
    node.append(timelineIcon());
    node.addEventListener("click", () => TimelineUiStore.toggle());
    const stopPress = pressable(node);
    let shown;
    const render = () => {
      const visible = TimelineUiStore.getVisible();
      if (visible === shown) return;
      shown = visible;
      const label = visible ? "Hide timeline" : "Show timeline";
      if (visible) node.dataset.active = "";
      else delete node.dataset.active;
      node.setAttribute("aria-pressed", String(visible));
      node.setAttribute("aria-label", label);
      node.title = label;
    };
    const stop = TimelineUiStore.subscribe(render);
    render();
    host.append(node);
    return {
      element: node,
      destroy() {
        stop();
        stopPress();
        node.remove();
      }
    };
  }

  // src/writer/protocol.ts
  var SOURCE_WRITER_KEY = "dialkit.sourceWriter";
  var SOURCE_WRITER_EVENT = "dialkit:source-writer";
  var TOKEN_HEADER = "x-dialkit-token";
  var APPLY_PATH = "/apply";
  var PING_PATH = "/ping";
  function parseWriterConfig(value) {
    if (typeof value !== "string") return null;
    const m = /^(\d{1,5})(?::([A-Za-z0-9_-]{16,128}))?$/.exec(value.trim());
    if (!m) return null;
    const port = Number(m[1]);
    if (port < 1 || port > 65535) return null;
    return { port, token: m[2] ?? null };
  }
  function isLoopbackHostname(hostname) {
    const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    return h === "localhost" || h.endsWith(".localhost") || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) || h === "::1" || /^0{0,4}(:0{0,4}){6}:0{0,3}1$/.test(h);
  }

  // src/writer/client.ts
  var TIMEOUT_MS = 2e4;
  var STARTED = /* @__PURE__ */ Symbol.for("dialkit.httpSourceWriter");
  function configured() {
    let value;
    try {
      value = process.env.DIALKIT_WRITER;
    } catch {
    }
    if (!value) {
      const global = globalThis.DIALKIT_WRITER;
      if (typeof global === "string" || typeof global === "number") value = String(global);
    }
    return value || void 0;
  }
  function startHttpSourceWriter() {
    try {
      if (process.env.NODE_ENV === "production") return;
    } catch {
    }
    if (typeof window === "undefined" || typeof fetch !== "function") return;
    const g = globalThis;
    if (g[STARTED]) return;
    const raw = configured();
    if (!raw || !isLoopbackHostname(window.location.hostname)) return;
    const config = parseWriterConfig(raw);
    if (!config) {
      console.warn(`[dialkit] DIALKIT_WRITER is set but is not "<port>" or "<port>:<token>": ${JSON.stringify(raw)}`);
      return;
    }
    g[STARTED] = true;
    const KEY = Symbol.for(SOURCE_WRITER_KEY);
    const base = `http://127.0.0.1:${config.port}`;
    const headers = config.token ? { [TOKEN_HEADER]: config.token } : {};
    const announce = () => window.dispatchEvent(new Event(SOURCE_WRITER_EVENT));
    const writer = {
      async apply(request2) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
        let response;
        try {
          response = await fetch(base + APPLY_PATH, {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({ request: request2 }),
            signal: controller.signal,
            credentials: "omit",
            cache: "no-store"
          });
        } catch {
          clearTimeout(timer);
          if (controller.signal.aborted) throw new Error("the dev server did not answer");
          disconnect();
          throw new Error("the dev server disconnected");
        }
        clearTimeout(timer);
        let reply;
        try {
          reply = await response.json();
        } catch {
          throw new Error(`the dev server answered ${response.status} without a result`);
        }
        if (typeof reply?.error === "string") throw new Error(reply.error);
        return { results: reply.results, site: reply.site };
      }
    };
    const disconnect = () => {
      if (g[KEY] !== writer) return;
      delete g[KEY];
      announce();
    };
    void fetch(base + PING_PATH, { headers, credentials: "omit", cache: "no-store" }).then((response) => {
      if (!response.ok) {
        console.warn(`[dialkit] the source writer at ${base} refused this page (${response.status}); Save changes stays off`);
        return;
      }
      if (g[KEY] === writer) return;
      g[KEY] = writer;
      announce();
    }).catch(() => {
      console.warn(`[dialkit] DIALKIT_WRITER points at ${base}, but nothing answered there; Save changes stays off. Is the dev server running?`);
    });
  }

  // src/source-writer.ts
  function getSourceWriter() {
    const writer = globalThis[Symbol.for(SOURCE_WRITER_KEY)];
    return writer && typeof writer.apply === "function" ? writer : null;
  }
  function subscribeSourceWriter(listener) {
    startHttpSourceWriter();
    const target = globalThis.window;
    if (!target) return () => {
    };
    target.addEventListener(SOURCE_WRITER_EVENT, listener);
    return () => target.removeEventListener(SOURCE_WRITER_EVENT, listener);
  }

  // src/versions/strip.ts
  function bindStrip(strip, rename) {
    let drag = null;
    let moved = false;
    const events = new AbortController();
    const opts = { signal: events.signal };
    strip.addEventListener(
      "dblclick",
      (e) => {
        const frame = e.target.closest("[role=option]");
        if (frame) rename(frame);
      },
      opts
    );
    strip.addEventListener(
      "pointerdown",
      (e) => {
        if (e.target.closest("input, .dialkit-version-thumb-delete")) return;
        moved = false;
        if (e.pointerType === "mouse" && e.button === 0 && strip.scrollWidth > strip.clientWidth)
          drag = { id: e.pointerId, start: e.clientX, left: strip.scrollLeft };
      },
      opts
    );
    strip.addEventListener(
      "pointermove",
      (e) => {
        if (!drag || e.pointerId !== drag.id || !(e.buttons & 1)) return;
        const d = e.clientX - drag.start;
        if (Math.abs(d) < 4 && !moved) return;
        moved = true;
        strip.setPointerCapture(drag.id);
        strip.classList.add("dragging");
        strip.scrollLeft = drag.left - d;
      },
      opts
    );
    const end = () => {
      drag = null;
      strip.classList.remove("dragging");
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      strip.addEventListener(type, end, opts);
    strip.addEventListener(
      "click",
      (e) => {
        if (moved && e.detail) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
        moved = false;
      },
      { ...opts, capture: true }
    );
    strip.addEventListener(
      "keydown",
      (e) => {
        if (!e.target.matches("[role=option]")) return;
        if (e.key === "F2") {
          e.preventDefault();
          rename(e.target);
          return;
        }
        const nodes = Array.from(strip.querySelectorAll("[role=option]"));
        const i = nodes.indexOf(e.target);
        const dest = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: nodes.length - 1 }[e.key];
        if (dest === void 0) return;
        e.preventDefault();
        nodes[dest]?.focus();
      },
      opts
    );
    return () => events.abort();
  }

  // src/versions/appshot.ts
  var APPSHOT = {
    shutterFadeIn: 150,
    // ms, ease-in-out
    moveFallbackDelay: 200,
    // ms; the flight starts when the shutter is in, or after this
    imageFadeIn: 180,
    // ms, ease-in, over the opaque shutter
    arcOvershoot: 50,
    // px the path swings past the target, vertically
    sizeBump: 0.06,
    // peak extra size mid-flight
    paddingX: 20,
    // px of shadow room around the flying frame
    paddingTop: 10,
    minCornerRadius: 2,
    landingAt: 0.75,
    // progress at which the real thumbnail shows underneath
    labelAt: 0.95
    // progress at which the thumbnail's label fades in
  };
  var EASE_IN = "cubic-bezier(0.42, 0, 1, 1)";
  var EASE_IN_OUT = "cubic-bezier(0.42, 0, 0.58, 1)";
  var lerp2 = (a, b, t) => a + (b - a) * t;
  var clamp01 = (v) => Math.min(1, Math.max(0, v));
  function frameAt(source, target, p) {
    const sx = source.x + source.width / 2;
    const sy = source.y + source.height / 2;
    const tx = target.x + target.width / 2;
    const ty = target.y + target.height / 2;
    const my = ty + (ty < sy ? -1 : 1) * APPSHOT.arcOvershoot;
    const cx = 2 * ((sx + tx) / 2 - 0.25 * sx - 0.25 * tx);
    const cy = 2 * (my - 0.25 * sy - 0.25 * ty);
    const q = 1 - p;
    const x = q * q * sx + 2 * p * q * cx + p * p * tx;
    const y = q * q * sy + 2 * p * q * cy + p * p * ty;
    const swell = 1 + q * Math.sin(Math.PI * p) * APPSHOT.sizeBump;
    const width = lerp2(source.width, target.width, p) * swell;
    const height = lerp2(source.height, target.height, p) * swell;
    return { x: x - width / 2, y: y - height / 2, width, height };
  }
  function sampleAppshot(source, rect, slotRadius, p) {
    const { width: W, height: H } = source;
    const target = {
      x: rect.x - APPSHOT.paddingX,
      y: rect.y - APPSHOT.paddingTop,
      width: rect.width + APPSHOT.paddingX * 2,
      height: rect.height + APPSHOT.paddingTop
    };
    const f = frameAt(source, target, p);
    const padX = Math.min(Math.floor((f.width - 1) / 2), APPSHOT.paddingX * p);
    const padTop = APPSHOT.paddingTop * p;
    const boxW = f.width - padX * 2;
    const boxH = f.height - padTop;
    const k = Math.min(boxW / W, boxH / H);
    const frameRadius = lerp2(0, slotRadius, p);
    return {
      p,
      k,
      x: f.x + padX + (boxW - W * k) / 2,
      y: f.y + padTop,
      radius: lerp2(frameRadius, Math.max(APPSHOT.minCornerRadius, slotRadius), p),
      fade: clamp01((p - APPSHOT.landingAt) * 4)
    };
  }
  function startAppshot() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const source = { x: 0, y: 0, width: W, height: H };
    const container = layer("dialkit-appshot");
    const shadow = layer("dialkit-appshot-shadow");
    const card = layer("dialkit-appshot-card");
    const shutter = layer("dialkit-appshot-shutter");
    const image = layer("dialkit-appshot-image");
    card.append(shutter, image);
    container.append(shadow, card);
    for (const node of [card, shutter, image]) {
      node.style.width = `${W}px`;
      node.style.height = `${H}px`;
    }
    document.body.append(container);
    const shutterIn = shutter.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: APPSHOT.shutterFadeIn,
      easing: EASE_IN_OUT,
      fill: "forwards"
    });
    const ready = Promise.race([
      shutterIn.finished.catch(() => {
      }),
      new Promise((resolve) => setTimeout(resolve, APPSHOT.moveFallbackDelay))
    ]);
    const cancel = () => container.remove();
    const fly = async (frame, slot, { onLanding, onLabel }) => {
      await ready;
      const rect = slot?.getBoundingClientRect();
      if (!slot || !rect || rect.width === 0) {
        const out = shutter.animate([{ opacity: 1 }, { opacity: 0 }], { duration: APPSHOT.imageFadeIn, easing: EASE_IN, fill: "forwards" });
        await out.finished.catch(() => {
        });
        cancel();
        return;
      }
      const slotRadius = Math.min(parseFloat(getComputedStyle(slot).borderRadius) || 0, rect.width / 2, rect.height / 2);
      const steps = 48;
      const samples = Array.from({ length: steps + 1 }, (_, i) => sampleAppshot(source, rect, slotRadius, i / steps));
      const end = samples[steps];
      shadow.style.width = `${W * end.k}px`;
      shadow.style.height = `${H * end.k}px`;
      shadow.style.borderRadius = `${slotRadius}px`;
      frame.className = "dialkit-appshot-frame";
      image.append(frame);
      container.dataset.flying = "true";
      shutterIn.finish();
      image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: APPSHOT.imageFadeIn, easing: EASE_IN, fill: "forwards" });
      const timing = { duration: GALLERY_SPRING.duration * 1e3, easing: GALLERY_SPRING.easing, fill: "forwards" };
      const flight = card.animate(samples.map((s) => ({
        offset: s.p,
        transform: `translate3d(${s.x}px, ${s.y}px, 0) scale(${s.k})`
      })), timing);
      card.animate(samples.map((s) => ({ offset: s.p, borderRadius: `${s.radius / s.k}px` })), timing);
      shadow.animate(samples.map((s) => ({
        offset: s.p,
        transform: `translate3d(${s.x}px, ${s.y}px, 0) scale(${s.k / end.k})`,
        opacity: s.p * (1 - 0.8 * s.fade)
      })), timing);
      let landed = false;
      let labeled = false;
      const land = () => {
        if (!landed) {
          landed = true;
          onLanding();
        }
      };
      const label = () => {
        land();
        if (!labeled) {
          labeled = true;
          onLabel();
        }
      };
      const landTimer = setTimeout(land, GALLERY_SPRING.timeAt(APPSHOT.landingAt) * 1e3);
      const labelTimer = setTimeout(label, GALLERY_SPRING.timeAt(APPSHOT.labelAt) * 1e3);
      await flight.finished.catch(() => {
      });
      clearTimeout(landTimer);
      clearTimeout(labelTimer);
      label();
      container.remove();
    };
    return { fly, cancel };
  }
  var ArrivalStoreImpl = class {
    constructor() {
      this.arrivals = /* @__PURE__ */ new Map();
      /** Panels remounted under a new id mid-flight: the flight still reports under the old one. */
      this.movedTo = /* @__PURE__ */ new Map();
      this.listeners = /* @__PURE__ */ new Set();
      DialStore.subscribePanelMoves?.((from, to) => {
        const arrival = this.arrivals.get(from);
        if (!arrival) return;
        this.arrivals.delete(from);
        for (const [old, current2] of this.movedTo) if (current2 === from) this.movedTo.set(old, to);
        this.movedTo.set(from, to);
        this.set(to, arrival);
      });
    }
    get(panelId) {
      return this.arrivals.get(panelId) ?? null;
    }
    set(panelId, arrival) {
      const id = this.movedTo.get(panelId) ?? panelId;
      if (arrival) this.arrivals.set(id, arrival);
      else {
        this.arrivals.delete(id);
        this.movedTo.delete(panelId);
      }
      callListeners(this.listeners);
    }
    subscribe(fn) {
      this.listeners.add(fn);
      return () => {
        this.listeners.delete(fn);
      };
    }
  };
  var ArrivalStore = /* @__PURE__ */ pageSingleton("ArrivalStore", () => new ArrivalStoreImpl());
  async function saveVersionWithAppshot(panelId, resolveSlot) {
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const previousKey = versionKey(DialStore.getActivePresetId(panelId));
    const capturedValues = JSON.stringify(DialStore.getValues(panelId));
    const appshot = reduceMotion ? null : startAppshot();
    const capture = await captureViewport();
    if (!DialStore.getPanel(panelId)) {
      appshot?.cancel();
      return null;
    }
    const edited = DialStore.hasEdits(panelId);
    let id;
    try {
      id = DialStore.saveNewPreset(panelId);
    } catch (error) {
      appshot?.cancel();
      throw error;
    }
    if (appshot && capture) ArrivalStore.set(panelId, { key: id, stage: "pending" });
    if (capture) {
      const matches = JSON.stringify(DialStore.getValues(panelId)) === capturedValues;
      const thumbnail = { ...capture.thumbnail, values: capturedValues };
      ThumbnailStore.set(panelId, id, thumbnail);
      if (!matches) ThumbnailStore.markStale(panelId, id);
      if (matches && !edited && (!ThumbnailStore.get(panelId, previousKey) || ThumbnailStore.isStale(panelId, previousKey))) {
        ThumbnailStore.set(panelId, previousKey, thumbnail);
      }
    }
    if (!appshot || !capture) {
      appshot?.cancel();
      return id;
    }
    try {
      await appshot.fly(capture.canvas, await resolveSlot(id), {
        onLanding: () => ArrivalStore.set(panelId, { key: id, stage: "landing" }),
        onLabel: () => ArrivalStore.set(panelId, null)
      });
    } finally {
      ArrivalStore.set(panelId, null);
    }
    return id;
  }
  function layer(className) {
    const node = document.createElement("div");
    node.className = className;
    node.dataset.dialkitIgnore = "";
    return node;
  }

  // src/versions/gallery.ts
  function warnVersionsMenu(versions) {
    if (versions !== "menu") return;
    const flag = /* @__PURE__ */ Symbol.for("dialkit.versionsMenuWarned");
    const registry2 = globalThis;
    if (registry2[flag]) return;
    registry2[flag] = true;
    console.warn('[dialkit] versions="menu" is no longer supported and is ignored; panels show the version gallery.');
  }
  function mountVersionGallery(host, initial) {
    let props = initial;
    let overview = null;
    let opening = false;
    let saving = false;
    let editing = null;
    let switchingTo = null;
    let destroyed = false;
    const root = element("div", "dialkit-versions");
    const actions = element("div", "dialkit-versions-actions");
    const save = element("button", "dialkit-versions-button");
    save.dataset.primary = "true";
    save.setAttribute("aria-label", "New version");
    save.title = "New version";
    save.append(icon(ICON_PLUS));
    const toggle = element("button", "dialkit-versions-button");
    toggle.dataset.icon = "true";
    toggle.append(versionsIcon());
    actions.append(save, toggle);
    const strip = element("div", "dialkit-versions-strip");
    strip.setAttribute("role", "listbox");
    strip.setAttribute("aria-label", "Versions");
    root.append(actions, strip);
    host.append(root);
    let selected;
    const thumbs = /* @__PURE__ */ new Map();
    const syncCopy = (disabled) => {
      const panel = root.closest(".dialkit-folder");
      panel?.toggleAttribute("data-version-overview", disabled);
      panel?.querySelectorAll("button[data-version-action]").forEach((button) => {
        button.disabled = disabled;
      });
    };
    const stopWriter = subscribeSourceWriter(() => requestAnimationFrame(() => {
      if (!destroyed) syncCopy(!!overview);
    }));
    const busy = () => !!overview || opening || saving;
    const render = () => {
      const { panelId } = props;
      const versions = listVersions(panelId);
      const activeKey = versionKey(DialStore.getActivePresetId(panelId));
      const arrival = ArrivalStore.get(panelId);
      root.dataset.panel = panelId;
      toggle.dataset.total = String(versions.length);
      toggle.setAttribute("aria-pressed", String(!!overview || opening));
      root.toggleAttribute("data-overview", !!overview);
      syncCopy(!!overview);
      save.disabled = busy();
      toggle.setAttribute("aria-label", `All versions (${versions.length})`);
      toggle.title = `All versions (${versions.length})`;
      const keys = new Set(versions.map((v) => v.key));
      for (const [key, node] of thumbs) {
        if (!keys.has(key)) {
          node.remove();
          thumbs.delete(key);
        }
      }
      versions.forEach((version, index) => {
        const node = thumbs.get(version.key) ?? createThumb(version.key);
        const frame = node.firstElementChild;
        node.dataset.active = String(version.key === activeKey);
        frame.setAttribute("aria-selected", String(version.key === activeKey));
        frame.setAttribute("aria-label", version.name);
        frame.title = version.name + " \xB7 Double-click to rename";
        if (arrival?.key === version.key) node.dataset.arrival = arrival.stage;
        else delete node.dataset.arrival;
        const img = frame.querySelector("img");
        if (version.thumbnail && img?.getAttribute("src") !== version.thumbnail.src) {
          const next = img ?? element("img");
          next.alt = "";
          next.draggable = false;
          next.src = version.thumbnail.src;
          if (!img) frame.append(next);
        }
        const label = node.querySelector(".dialkit-version-thumb-label");
        if (label && editing !== version.key) label.textContent = version.name;
        const remove = node.querySelector(".dialkit-version-thumb-delete");
        if (remove) remove.setAttribute("aria-label", `Delete ${version.name}`);
        if (strip.children[index] !== node) strip.insertBefore(node, strip.children[index] ?? null);
      });
      const active = thumbs.get(activeKey);
      if (active && active !== selected) {
        selected = active;
        const inset = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
        const left = active.offsetLeft - inset;
        const right = left + active.offsetWidth + inset * 2 - strip.clientWidth;
        if (left < strip.scrollLeft) strip.scrollLeft = left;
        else if (right > strip.scrollLeft) strip.scrollLeft = right;
      }
    };
    const createThumb = (key) => {
      const node = element("div", "dialkit-version-thumb");
      node.dataset.version = key;
      const frame = element("button", "dialkit-version-thumb-frame");
      frame.setAttribute("role", "option");
      frame.addEventListener("click", () => {
        if (overview) overview.select(key);
        else void switchTo(key);
      });
      const label = element("span", "dialkit-version-thumb-label");
      label.title = "Double-click to rename";
      label.addEventListener("dblclick", () => rename(key, label));
      node.append(frame, label);
      if (key !== versionKey(null)) {
        const remove = element("button", "dialkit-version-thumb-delete");
        remove.append(icon(ICON_CLOSE));
        remove.addEventListener("click", () => {
          if (!busy()) deleteVersion(props.panelId, key);
        });
        node.append(remove);
      }
      thumbs.set(key, node);
      return node;
    };
    const rename = (key, label) => {
      const current2 = listVersions(props.panelId).find((v) => v.key === key)?.name ?? "";
      const input = element("input", "dialkit-version-thumb-label dialkit-version-thumb-input");
      input.value = current2;
      input.setAttribute("aria-label", "Version name");
      editing = key;
      let done = false;
      const end = (commit) => {
        if (done) return;
        done = true;
        editing = null;
        input.replaceWith(label);
        if (commit) renameVersion(props.panelId, key, input.value);
        render();
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") end(true);
        else if (e.key === "Escape") end(false);
      });
      input.addEventListener("blur", () => end(true));
      label.replaceWith(input);
      input.focus();
      input.select();
    };
    const stopStrip = bindStrip(strip, (target) => {
      const node = target.closest(".dialkit-version-thumb");
      const label = node?.querySelector("span.dialkit-version-thumb-label");
      if (!busy() && node?.dataset.version && label) rename(node.dataset.version, label);
    });
    const switchTo = async (key) => {
      if (switchingTo !== null) {
        switchingTo = key;
        return;
      }
      if (saving || opening) return;
      if (key === versionKey(DialStore.getActivePresetId(props.panelId))) return;
      switchingTo = key;
      await watcher.flush();
      const next = switchingTo;
      switchingTo = null;
      if (!destroyed) selectVersion(props.panelId, next);
    };
    save.addEventListener("click", async () => {
      if (busy()) return;
      saving = true;
      render();
      try {
        await saveVersionWithAppshot(props.panelId, async (key) => {
          await new Promise(requestAnimationFrame);
          const slot = thumbs.get(key)?.querySelector(".dialkit-version-thumb-frame") ?? null;
          slot?.scrollIntoView({ block: "nearest", inline: "nearest" });
          return slot;
        });
      } finally {
        saving = false;
        if (!destroyed) render();
      }
    });
    toggle.addEventListener("click", async () => {
      if (overview) {
        overview.dismiss();
        return;
      }
      if (opening || saving) return;
      opening = true;
      render();
      await watcher.flush();
      opening = false;
      if (destroyed) return;
      overview = openVersionsOverview(props.panelId, props.theme, () => {
        overview = null;
        render();
      });
      render();
    });
    const syncAspect = () => root.style.setProperty("--dialkit-version-aspect", String(window.innerWidth / window.innerHeight));
    syncAspect();
    window.addEventListener("resize", syncAspect);
    let watcher = watchVersionThumbnails(props.panelId);
    let snapshot = currentRevision(props.panelId);
    const onPanel = () => {
      const previous = snapshot;
      snapshot = currentRevision(props.panelId);
      if (snapshot !== previous && !editedPaths(previous, snapshot)) render();
    };
    let stopStore = DialStore.subscribe(props.panelId, onPanel);
    const stopThumbnails = ThumbnailStore.subscribe(render);
    const stopArrivals = ArrivalStore.subscribe(render);
    render();
    return {
      element: root,
      update(next) {
        if (next.panelId !== props.panelId) {
          watcher.stop();
          stopStore();
          thumbs.forEach((node) => node.remove());
          thumbs.clear();
          watcher = watchVersionThumbnails(next.panelId);
          snapshot = currentRevision(next.panelId);
          stopStore = DialStore.subscribe(next.panelId, onPanel);
        }
        props = next;
        render();
      },
      destroy() {
        destroyed = true;
        overview?.close();
        syncCopy(false);
        stopStrip();
        stopWriter();
        watcher.stop();
        stopStore();
        stopThumbnails();
        stopArrivals();
        window.removeEventListener("resize", syncAspect);
        root.remove();
      }
    };
  }

  // src/copy-instruction.ts
  function buildCopyInstruction(hookName, panelName, values, paths, rawValues = values) {
    const pick = (path) => path in values ? values[path] : rawValues[path];
    const shownPaths = paths?.flatMap((path) => path.endsWith(".transition") ? [path, path.replace(/transition$/, "duration")] : [path]);
    const shown = shownPaths ? Object.fromEntries([...new Set(shownPaths)].filter((path) => pick(path) !== void 0).map((path) => [path, pick(path)])) : values;
    const jsonStr = JSON.stringify(shown, null, 2);
    if (hookName === "useDialTimeline" || hookName === "createDialTimeline") {
      return `Update the ${hookName} configuration for "${panelName}" with these values:

\`\`\`json
${jsonStr}
\`\`\`

Apply these values as the new defaults in the ${hookName} call. Keep the existing \`clip.current\` bindings while this timeline is being authored; do not convert the animation or remove DialKit yet.

Add this comment immediately above the ${hookName} call as a production handoff note:

\`\`\`tsx
// TODO(production): DialKit's clip.current values are the scrubbable authoring preview.
// Replace them with equivalent real Motion animations using the tuned timeline
// timings and transitions, then remove ${hookName} and <DialTimeline />.
\`\`\``;
    }
    return `Update the ${hookName} configuration for "${panelName}" with these values:

\`\`\`json
${jsonStr}
\`\`\`

Apply these values as the new defaults in the ${hookName} call.`;
  }
  var SAVE_HELPER_HINT = `DialKit can also write values like these straight into the source file, through a one-line helper in the project's dev config. If this project has no \`dialkit/vite\`, \`dialkit/next\`, \`dialkit/webpack\` or \`dialkit --\` line yet, add the one that matches its setup (see the Quick start table in \`node_modules/dialkit/README.md\`) and tell me, so the panel's Save changes button is there next time. Skip this if the helper is already set up, or if saving was turned off on purpose with \`save: false\`, \`--no-save\` or \`DIALKIT_SAVE\`.`;
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  // src/source-apply.ts
  function getSourceWriter2() {
    const store = DialStore;
    const capable = typeof store.getDefaults === "function" && typeof store.markApplied === "function" && typeof store.hasExplicitId === "function";
    return capable ? getSourceWriter() : null;
  }
  function sourceEditPaths(panelId) {
    const values = DialStore.getValues(panelId);
    const defaults = DialStore.getDefaults(panelId);
    if (!defaults) return [];
    return Object.keys(defaults).filter((path) => path in values && !sameDialValue(values[path], defaults[path]));
  }
  function countSourceEdits(panelId) {
    return sourceEditPaths(panelId).length;
  }
  function controlsByPath(controls, into = /* @__PURE__ */ new Map()) {
    for (const control of controls) {
      into.set(control.path, control);
      if (control.children) controlsByPath(control.children, into);
    }
    return into;
  }
  function wireControl(control) {
    if (!control) return { type: "unknown" };
    const { type, min, max, step, options, pad, pathConfig, placeholder, allowGradient } = control;
    const spec = control.spec;
    return { type, min, max, step, options, pad, pathConfig, placeholder, allowGradient, ...spec && spec.type !== "monitor" && { spec } };
  }
  async function applyPanelToSource(panelId, options) {
    const panel = DialStore.getPanel(panelId);
    const defaults = DialStore.getDefaults(panelId);
    const paths = sourceEditPaths(panelId);
    if (!panel || !defaults || !paths.length) return { status: "unchanged", written: 0, skipped: [], copied: false };
    const values = { ...DialStore.getValues(panelId) };
    const version = DialStore.getActivePresetId(panelId);
    const controls = controlsByPath(panel.controls);
    const edits = paths.map((path) => ({
      path,
      value: values[path],
      expected: defaults[path],
      control: wireControl(controls.get(path))
    }));
    const request2 = {
      kind: panel.kind === "timeline" ? "timeline" : "panel",
      name: panel.name,
      ...DialStore.hasExplicitId(panelId) ? { id: panelId } : {},
      defaults: { ...defaults },
      edits
    };
    let written = [];
    let skipped;
    let site;
    const writer = getSourceWriter2();
    if (!writer) {
      skipped = paths.map((path) => ({ path, reason: "no source writer is connected" }));
    } else {
      try {
        const reply = await writer.apply(request2);
        const results = new Map((Array.isArray(reply?.results) ? reply.results : []).map((result) => [result.path, result]));
        written = paths.filter((path) => results.get(path)?.status === "written");
        skipped = paths.filter((path) => results.get(path)?.status !== "written").map((path) => ({ path, reason: results.get(path)?.reason ?? "nothing to write" }));
        site = reply?.site;
        if (written.length) DialStore.markApplied(panelId, Object.fromEntries(written.map((path) => [path, values[path]])), version);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        skipped = paths.map((path) => ({ path, reason }));
      }
    }
    let copied = false;
    let copyPrompt;
    if (skipped.length) {
      const copyValues = options.normalizeCopy ? options.normalizeCopy(values) : values;
      const prompt = buildCopyInstruction(options.hookName, panel.name, copyValues, skipped.map((entry) => entry.path), values);
      copied = await copyText(prompt);
      if (!copied) copyPrompt = prompt;
      const where = written.length ? `${written.length} saved to source; these were not` : "Nothing was saved to source";
      const retry = written.length ? "click Copy prompt to copy them" : "click Copy prompt to copy all values";
      console.warn(
        `[dialkit] "${panel.name}": ${where}${copied ? " (copied to the clipboard as a prompt)" : ""}:
` + skipped.map((entry) => `  ${entry.path}: ${entry.reason}`).join("\n") + (copied ? "" : `
The clipboard refused them; ${retry}, or copy from here:

${prompt}`)
      );
    }
    const status = written.length ? skipped.length ? "partial" : "applied" : copied ? "copied" : "failed";
    return { status, written: written.length, skipped, copied, copyPrompt, site };
  }
  var SAVE_LABEL = "Save changes";
  var SAVE_EMPTY_TITLE = "No changes to save";
  var SAVING_LABEL = "Saving\u2026";
  var COPY_LABEL = "Copy prompt";
  var SAVE_MIN_MS = 1650;
  var FEEDBACK_SHORT_MS = 1500;
  var FEEDBACK_LONG_MS = 2500;
  var COPY_OFFER_MS = 1e4;
  var FACE_SWAP = { duration: 180, offset: 4, blur: 2, easing: "cubic-bezier(0.2, 0, 0, 1)" };
  var countValues = (n) => `${n} value${n === 1 ? "" : "s"}`;
  function sourceApplyFeedback(summary) {
    const reasons = summary.skipped.map((entry) => `${entry.path}: ${entry.reason}`).join("\n");
    const into = summary.site ? ` to ${summary.site.file}` : "";
    const skipped = summary.skipped.length;
    const attempted = summary.written + skipped;
    const withReasons = (text) => reasons ? `${text}:
${reasons}` : text;
    const failed = { state: "failed", icon: "close", label: "Couldn't save", title: withReasons("Nothing could be saved"), duration: FEEDBACK_LONG_MS };
    switch (summary.status) {
      case "applied": {
        const saved = `Saved ${countValues(summary.written)}${into}`;
        return {
          save: { state: "saved", icon: "check", label: "Saved", title: saved, duration: FEEDBACK_SHORT_MS },
          message: saved
        };
      }
      case "partial": {
        const saved = `Saved ${summary.written} of ${countValues(attempted)}${into}`;
        const save = { state: "partial", icon: "check", label: `Saved ${summary.written} of ${attempted}`, title: withReasons(`${saved}. Not saved`), duration: FEEDBACK_LONG_MS };
        if (summary.copyPrompt) {
          const offer = `Copy the ${countValues(skipped)} that couldn't be saved`;
          return {
            save,
            copy: { state: "offer", icon: "clipboard", label: `Copy ${skipped}`, title: offer, duration: COPY_OFFER_MS, offer: { prompt: summary.copyPrompt, count: skipped } },
            message: `${saved}. Use Copy prompt to copy the ${countValues(skipped)} that couldn't be saved`
          };
        }
        const copied = `Copied prompt for ${countValues(skipped)} that couldn't be saved`;
        return {
          save,
          copy: { state: "partial", icon: "check", label: `Copied ${skipped}`, title: copied, duration: FEEDBACK_LONG_MS },
          message: `${saved}. ${copied}`
        };
      }
      case "copied": {
        const copied = `Copied prompt for ${countValues(skipped)} that couldn't be saved`;
        return {
          save: failed,
          copy: { state: "copied", icon: "check", label: "Copied", title: copied, duration: FEEDBACK_LONG_MS },
          message: `Nothing could be saved. ${copied}`
        };
      }
      case "failed":
        return {
          save: failed,
          copy: { state: "offer", icon: "clipboard", label: COPY_LABEL, title: "Nothing could be saved. Copy the prompt", duration: COPY_OFFER_MS, offer: { count: skipped } },
          message: "Nothing could be saved. Use Copy prompt to copy the values"
        };
      default:
        return null;
    }
  }
  var COPY_DONE_FEEDBACK = { state: "copied", icon: "check", label: "Copied", title: "Copied the prompt", duration: FEEDBACK_SHORT_MS };
  function sourceApplyCopyFeedback(copied, count) {
    return copied ? { state: "copied", icon: "check", label: `Copied ${count}`, title: `Copied prompt for ${countValues(count)} that couldn't be saved`, duration: FEEDBACK_SHORT_MS } : { state: "failed", icon: "close", label: "Couldn't copy", title: "The clipboard refused the values; they're in the browser console", duration: FEEDBACK_LONG_MS };
  }
  var HELD_KEY = "dialkit:source-apply-feedback";
  var held = pageSingleton("sourceActions.v1", () => ({ requests: /* @__PURE__ */ new Map(), listeners: /* @__PURE__ */ new Set() }));
  function heldKey(panelId) {
    const panel = DialStore.getPanel(panelId);
    if (!panel) return null;
    return DialStore.hasExplicitId(panelId) ? `id:${panelId}` : `${panel.kind ?? "panel"}:${panel.name}`;
  }
  function sessionStore() {
    try {
      return typeof sessionStorage === "undefined" ? null : sessionStorage;
    } catch {
      return null;
    }
  }
  var live = (entry, now) => typeof entry?.until === "number" && entry.until > now;
  function readStored() {
    try {
      const parsed = JSON.parse(sessionStore()?.getItem(HELD_KEY) ?? "{}");
      return typeof parsed === "object" && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }
  function writeStored(key, shown) {
    const now = Date.now();
    const all = {};
    for (const [other, value] of Object.entries({ ...readStored(), [key]: shown })) {
      const kept = Object.fromEntries(Object.entries(value ?? {}).filter(([, part]) => live(part, now)));
      if (Object.keys(kept).length) all[other] = kept;
    }
    try {
      if (Object.keys(all).length) sessionStore()?.setItem(HELD_KEY, JSON.stringify(all));
      else sessionStore()?.removeItem(HELD_KEY);
    } catch {
    }
  }
  function request(key) {
    let entry = held.requests.get(key);
    if (entry) return entry;
    entry = { busy: false, shown: {}, timers: {} };
    held.requests.set(key, entry);
    const stored = readStored()[key];
    const now = Date.now();
    for (const part of ["save", "copy"]) {
      const value = stored?.[part];
      if (live(value, now) && value?.feedback?.label) keep(key, entry, part, value);
    }
    if (live(stored?.message, now) && typeof stored?.message?.text === "string") keep(key, entry, "message", stored.message);
    return entry;
  }
  function keep(key, entry, part, value) {
    clearTimeout(entry.timers[part]);
    entry.shown[part] = value;
    if (value) entry.timers[part] = setTimeout(() => show(key, { [part]: void 0 }), value.until - Date.now());
  }
  function shownWith(entry, parts, at2) {
    const next = { ...entry.shown };
    for (const part of ["save", "copy"]) {
      if (!(part in parts)) continue;
      const feedback = parts[part];
      next[part] = feedback && { feedback, until: at2 + feedback.duration };
    }
    if ("message" in parts) {
      const until = Math.max(next.save?.until ?? 0, next.copy?.until ?? 0, at2 + FEEDBACK_SHORT_MS);
      next.message = parts.message ? { text: parts.message, until } : void 0;
    }
    return next;
  }
  function show(key, parts) {
    const entry = request(key);
    const next = shownWith(entry, parts, Date.now());
    for (const part of ["save", "copy", "message"]) {
      if (part in parts) keep(key, entry, part, next[part]);
    }
    writeStored(key, entry.shown);
    callListeners(held.listeners);
  }
  var sameView = (a, b) => a.announcement === b.announcement && ["save", "copy"].every((part) => Object.keys(a[part]).concat(Object.keys(b[part])).every((field) => a[part][field] === b[part][field]));
  function createSourceApplyControl(panelId, options) {
    let lastKey = null;
    const key = () => lastKey = heldKey(panelId) ?? lastKey;
    let current2;
    let offer;
    let offerValues;
    const listeners = /* @__PURE__ */ new Set();
    let stop;
    const face = (feedback) => ({ icon: feedback.icon, label: feedback.label, title: feedback.title, state: feedback.state, primary: !!feedback.offer });
    const view = () => {
      const k = key();
      const entry = k ? request(k) : void 0;
      const saveShown = entry?.shown.save?.feedback;
      const copyShown = entry?.shown.copy?.feedback;
      if (copyShown?.offer && copyShown !== offer) {
        offer = copyShown;
        offerValues = DialStore.getValues(panelId);
      }
      const busy = !!entry?.busy;
      const defaults = DialStore.getDefaults(panelId);
      const disabled = !saveShown && !busy && (!defaults || !hasChanges(currentRevision(panelId), defaults));
      const next = {
        save: busy ? { icon: "save", label: SAVING_LABEL, title: SAVING_LABEL, state: "saving", disabled: false, busy: true } : saveShown ? { ...face(saveShown), disabled: false, busy: false } : { icon: "save", label: SAVE_LABEL, title: disabled ? SAVE_EMPTY_TITLE : SAVE_LABEL, state: disabled ? "empty" : void 0, disabled, busy: false },
        copy: copyShown ? face(copyShown) : { icon: "clipboard", label: COPY_LABEL, title: COPY_LABEL, primary: false },
        announcement: entry?.shown.message?.text ?? ""
      };
      if (!current2 || !sameView(current2, next)) current2 = next;
      return current2;
    };
    const emit = () => callListeners(listeners);
    const onValues = () => {
      const k = key();
      const shown = k ? held.requests.get(k)?.shown.copy?.feedback : void 0;
      if (k && shown?.offer && shown === offer && !sameDialValue(offerValues, DialStore.getValues(panelId))) show(k, { copy: void 0 });
      else emit();
    };
    return {
      view,
      save() {
        const k = key();
        const entry = k ? request(k) : void 0;
        if (!k || !entry || entry.busy || countSourceEdits(panelId) === 0) return;
        entry.busy = true;
        callListeners(held.listeners);
        const showAt = Date.now() + SAVE_MIN_MS;
        let outcome = null;
        void applyPanelToSource(panelId, options()).then((summary) => {
          outcome = sourceApplyFeedback(summary);
        }).catch((error) => console.error("[dialkit] Save changes failed:", error)).finally(() => {
          const staleOffer = !!outcome && !outcome.copy && !!entry.shown.copy?.feedback.offer;
          const parts = outcome && { save: outcome.save, ...outcome.copy || staleOffer ? { copy: outcome.copy } : {}, message: outcome.message };
          const finish = () => {
            entry.busy = false;
            if (parts) show(k, parts);
            else callListeners(held.listeners);
          };
          const wait = showAt - Date.now();
          if (wait <= 0) {
            finish();
            return;
          }
          if (parts) writeStored(k, shownWith(entry, parts, showAt));
          setTimeout(finish, wait);
        });
      },
      copy() {
        const k = key();
        if (!k) return;
        const pending = request(k).shown.copy?.feedback.offer;
        if (pending?.prompt) {
          const prompt2 = pending.prompt;
          void copyText(prompt2).then((copied) => {
            const feedback = sourceApplyCopyFeedback(copied, pending.count);
            show(k, { copy: feedback, message: feedback.title });
          });
          return;
        }
        const panel = DialStore.getPanel(panelId);
        if (!panel) return;
        const { hookName, normalizeCopy } = options();
        const values = DialStore.getValues(panelId);
        const prompt = buildCopyInstruction(hookName, panel.name, normalizeCopy ? normalizeCopy(values) : values);
        void copyText(getSourceWriter2() ? prompt : `${prompt}

${SAVE_HELPER_HINT}`).then((copied) => {
          if (copied) show(k, { copy: COPY_DONE_FEEDBACK, message: COPY_DONE_FEEDBACK.title });
        });
      },
      subscribe(listener) {
        listeners.add(listener);
        if (listeners.size === 1) {
          held.listeners.add(emit);
          const stopValues = DialStore.subscribe(panelId, onValues);
          stop = () => {
            held.listeners.delete(emit);
            stopValues();
          };
        }
        return () => {
          listeners.delete(listener);
          if (listeners.size === 0) {
            stop?.();
            stop = void 0;
          }
        };
      }
    };
  }

  // src/morph-text.ts
  var DEFAULTS = {
    duration: 400,
    // Torph's default
    ease: "cubic-bezier(0.19, 1, 0.22, 1)",
    // Torph's default: fast start, long settle
    timeScale: 1
  };
  var FADE_OUT = 0.25;
  var FADE_IN_DELAY = 0.25;
  var FADE_IN = 0.5;
  var PAIR_MIN = 0.4;
  var STILL = 0.1;
  var mounted = /* @__PURE__ */ new WeakMap();
  var segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(void 0, { granularity: "grapheme" }) : null;
  var graphemes = (text) => segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
  function lcs(a, b, same) {
    const len = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        len[i][j] = same(a[i], b[j]) ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
      }
    }
    const pairs = [];
    for (let i = 0, j = 0; i < a.length && j < b.length; ) {
      if (same(a[i], b[j])) pairs.push([i++, j++]);
      else if (len[i + 1][j] >= len[i][j + 1]) i++;
      else j++;
    }
    return pairs;
  }
  var isSpace = (word) => !word.text.trim();
  function words(chars) {
    const out = [];
    chars.forEach((char, i) => {
      const last = out[out.length - 1];
      if (char.trim() && last && !isSpace(last)) {
        last.text += char;
        last.chars.push(char);
      } else {
        out.push({ text: char, start: i, chars: [char] });
      }
    });
    return out;
  }
  function match(prev, next) {
    const keep2 = new Array(next.length).fill(-1);
    const a = words(prev);
    const b = words(next);
    const sameChar = (x, y) => x === y;
    const pair = (from, to, letters) => {
      letters.forEach(([i, j]) => {
        keep2[to.start + j] = from.start + i;
      });
    };
    const exact = lcs(a, b, (x, y) => x.text === y.text);
    exact.forEach(([i, j]) => pair(a[i], b[j], a[i].chars.map((_, n) => [n, n])));
    const bounds2 = [[-1, -1], ...exact, [a.length, b.length]];
    for (let g = 0; g + 1 < bounds2.length; g++) {
      const free = [];
      for (let i = bounds2[g][0] + 1; i < bounds2[g + 1][0]; i++) if (!isSpace(a[i])) free.push(i);
      for (let j = bounds2[g][1] + 1; j < bounds2[g + 1][1]; j++) {
        if (isSpace(b[j])) continue;
        let best = -1;
        let bestLetters = [];
        let bestScore = PAIR_MIN;
        for (const i of free) {
          const letters = lcs(a[i].chars, b[j].chars, sameChar);
          const score = letters.length / Math.max(a[i].chars.length, b[j].chars.length);
          if (score > bestScore) {
            best = i;
            bestLetters = letters;
            bestScore = score;
          }
        }
        if (best < 0) continue;
        pair(a[best], b[j], bestLetters);
        free.splice(free.indexOf(best), 1);
      }
    }
    return keep2;
  }
  function piece(char) {
    const el = document.createElement("span");
    el.textContent = char;
    el.setAttribute("aria-hidden", "true");
    return { char, el };
  }
  function nearest(list, from, test) {
    for (let d = 1; d < list.length; d++) {
      for (const i of [from - d, from + d]) {
        if (i >= 0 && i < list.length && test(i)) return list[i].el;
      }
    }
    return null;
  }
  var still = () => document.hidden || typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function morphText(root, text, options = {}) {
    const { duration: base, ease, timeScale } = { ...DEFAULTS, ...options };
    const duration = base * timeScale;
    const state = mounted.get(root);
    if (state?.text === text) return;
    const chars = graphemes(text);
    if (!state || duration <= 0 || typeof root.animate !== "function" || still()) {
      const sr = state?.sr ?? document.createElement("span");
      sr.dataset.morphSr = "";
      sr.textContent = text;
      const list2 = chars.map(piece);
      root.replaceChildren(sr, ...list2.map((p) => p.el));
      mounted.set(root, { text, list: list2, sr });
      return;
    }
    const before = root.getBoundingClientRect();
    const laidOut = parseFloat(getComputedStyle(root).width);
    const zoom = laidOut > 0 && before.width > 0 ? before.width / laidOut : 1;
    const first = /* @__PURE__ */ new Map();
    const opacity = /* @__PURE__ */ new Map();
    for (const { el } of state.list) {
      const r = el.getBoundingClientRect();
      first.set(el, { x: (r.left - before.left) / zoom, y: (r.top - before.top) / zoom });
      opacity.set(el, Number(getComputedStyle(el).opacity));
    }
    [root, ...state.list.map((p) => p.el)].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    const keep2 = match(state.list.map((p) => p.char), chars);
    const kept = new Set(keep2.filter((i) => i >= 0));
    const list = chars.map((char, j) => keep2[j] >= 0 ? state.list[keep2[j]] : piece(char));
    const leaving = state.list.filter((_, i) => !kept.has(i));
    for (const { el } of leaving) {
      const at2 = first.get(el);
      Object.assign(el.style, { position: "absolute", left: `${at2.x}px`, top: `${at2.y}px` });
      el.dataset.morphOut = "";
    }
    state.sr.textContent = text;
    root.append(...list.map((p) => p.el));
    const after = root.getBoundingClientRect();
    const back = /* @__PURE__ */ new Map();
    for (const { el } of list) {
      const from = first.get(el);
      if (!from) continue;
      const r = el.getBoundingClientRect();
      back.set(el, { x: from.x - (r.left - after.left) / zoom, y: from.y - (r.top - after.top) / zoom });
    }
    const offset = (el) => el && back.get(el) || { x: 0, y: 0 };
    const moved = (d) => Math.abs(d.x) > STILL || Math.abs(d.y) > STILL;
    const slide = { duration, easing: ease };
    list.forEach(({ el }, j) => {
      const isNew = keep2[j] < 0;
      const d = offset(isNew ? nearest(list, j, (i) => keep2[i] >= 0) : el);
      if (moved(d)) el.animate({ transform: [`translate(${d.x}px, ${d.y}px)`, "none"] }, slide);
      const from = isNew ? 0 : opacity.get(el) ?? 1;
      if (from < 1) {
        el.animate({ opacity: [from, 1] }, { duration: duration * FADE_IN, delay: isNew ? duration * FADE_IN_DELAY : 0, fill: "backwards" });
      }
    });
    state.list.forEach(({ el }, i) => {
      if (kept.has(i)) return;
      const d = offset(nearest(state.list, i, (n) => kept.has(n)));
      if (moved(d)) el.animate({ transform: ["none", `translate(${-d.x}px, ${-d.y}px)`] }, { ...slide, fill: "both" });
      const fade = el.animate({ opacity: [opacity.get(el) ?? 1, 0] }, { duration: duration * FADE_OUT, fill: "both" });
      const remove = () => el.remove();
      fade.finished.then(remove, remove);
    });
    if (Math.abs(before.width - after.width) > STILL) {
      root.animate({ width: [`${before.width / zoom}px`, `${after.width / zoom}px`] }, slide);
    }
    mounted.set(root, { text, list, sr: state.sr });
  }

  // src/save-icon.ts
  var PAGE = "M19.3125 9.1875V16.4531C19.3125 19.9957 18.4694 20.8125 14.8125 20.8125H9C5.4955 20.8125 4.6875 19.9957 4.6875 16.4531V7.6875C4.6875 4.0306 5.4955 3.1875 9 3.1875H13.3125Z";
  var FOLD = "M13.3125 3.1875V6.1875C13.3125 8.6254 13.8746 9.1875 16.3125 9.1875H19.3125";
  var MARK = {
    stem: "M11 17V11.5",
    short: "M11 17L8.5 14.5",
    // arrowhead's left arm · bottom line · check's short arm
    long: "M11 17L15 12.5"
    // arrowhead's right arm · top line · check's long arm
  };
  function createSaveIcon(className, state) {
    const root = svg("svg", {
      class: `${className} dialkit-save-icon`,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.875,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      "data-state": state
    });
    const group = (name, ...children) => {
      const node = svg("g", { class: `dialkit-save-${name}` });
      node.append(...children);
      return node;
    };
    const stroke = (name) => svg("path", { class: `dialkit-save-${name}`, d: MARK[name], pathLength: 1 });
    root.append(group(
      "pop",
      svg("path", { d: PAGE }),
      svg("path", { d: FOLD }),
      group("dip", group("mark", stroke("stem"), stroke("short"), stroke("long")))
    ));
    return root;
  }
  function setSaveIconState(icon2, state) {
    if (icon2.dataset.state === state) return;
    const pinned = /* @__PURE__ */ new Map();
    const running = typeof icon2.getAnimations === "function" ? icon2.getAnimations({ subtree: true }) : [];
    for (const animation of running) {
      const target = animation.effect?.target;
      if (!target || animation.playState !== "running") continue;
      if (!pinned.has(target)) pinned.set(target, target.style.cssText);
      try {
        animation.commitStyles();
      } catch {
      }
    }
    icon2.dataset.state = state;
    if (!pinned.size) return;
    icon2.getBoundingClientRect();
    pinned.forEach((css, target) => {
      target.style.cssText = css;
    });
  }

  // src/source-actions.ts
  var ICONS = {
    save: ICON_APPLY_SOURCE,
    clipboard: ICON_CLIPBOARD,
    check: [ICON_CHECK],
    close: [ICON_CLOSE]
  };
  function copyIcon(checked) {
    const mark = icon(ICON_CLIPBOARD, "dialkit-action-icon dialkit-copy-icon");
    mark.dataset.checked = String(checked);
    return mark;
  }
  var LIVE_KEY = "live";
  var isLive = (view) => view.icon !== "close";
  var saveIconState = (view) => view.icon === "check" ? "saved" : view.state === "saving" ? "saving" : "idle";
  var reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function mountSourceActions(host, initial) {
    let props = initial;
    const wide = (props.layout ?? "toolbar") === "toolbar";
    let control = createSourceApplyControl(props.panelId, () => props);
    let destroyed = false;
    const make = (action2, onClick) => {
      const node = element("button", "dialkit-action");
      node.dataset.action = action2;
      if (wide) node.dataset.versionAction = "";
      const stack = element("span", "dialkit-action-stack");
      node.append(stack);
      node.addEventListener("click", onClick);
      return { node, stack, face: null, leaving: null };
    };
    const copy = make("copy", () => control.copy());
    let save = null;
    const status = element("span", "dialkit-visually-hidden");
    status.setAttribute("role", "status");
    host.append(copy.node, status);
    const renderFace = (view, live2, copyAction) => {
      const layer2 = element("span", "dialkit-action-face");
      if (!live2) {
        layer2.append(icon(ICONS[view.icon], "dialkit-action-icon"));
        layer2.append(element("span", "dialkit-action-label", view.label));
        return { key: `${view.icon}|${view.label}`, layer: layer2 };
      }
      const mark = copyAction ? copyIcon(view.icon === "check") : createSaveIcon("dialkit-action-icon", saveIconState(view));
      const label = element("span", "dialkit-action-label dialkit-morph");
      layer2.append(mark);
      morphText(label, view.label);
      layer2.append(label);
      return { key: LIVE_KEY, layer: layer2, live: { icon: mark, label } };
    };
    const setShape = (button, labelled, name) => {
      button.node.toggleAttribute("data-wide", labelled);
      if (button.node.getAttribute("aria-label") !== name) button.node.setAttribute("aria-label", name);
    };
    const setFace = (button, view, animate) => {
      const copyAction = button === copy;
      const live2 = isLive(view);
      if (view.label === SAVE_LABEL || view.label === COPY_LABEL) {
        view = { ...view, label: copyAction ? "Copy" : "Save" };
      }
      const key = live2 ? LIVE_KEY : `${view.icon}|${view.label}`;
      if (button.face?.key === key) {
        const parts = button.face.live;
        if (!parts) return;
        if (copyAction) parts.icon.dataset.checked = String(view.icon === "check");
        else setSaveIconState(parts.icon, saveIconState(view));
        morphText(parts.label, view.label, animate ? void 0 : { duration: 0 });
        return;
      }
      const face = renderFace(view, live2, copyAction);
      const next = face.layer;
      const prev = button.face?.layer;
      button.face = face;
      if (!prev || !animate || typeof next.animate !== "function") {
        button.leaving = null;
        button.stack.replaceChildren(next);
        return;
      }
      button.leaving?.remove();
      button.leaving = prev;
      prev.setAttribute("aria-hidden", "true");
      prev.dataset.leaving = "";
      const reduce = reducedMotion();
      const { duration, offset, blur, easing } = FACE_SWAP;
      const away = (direction) => reduce ? { opacity: 0 } : { opacity: 0, transform: `translateY(${offset * direction}px)`, filter: `blur(${blur}px)` };
      const rest = reduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)", filter: "blur(0px)" };
      const now = getComputedStyle(prev);
      const from = reduce ? { opacity: now.opacity } : { opacity: now.opacity, transform: now.transform === "none" ? "translateY(0px)" : now.transform, filter: now.filter === "none" ? "blur(0px)" : now.filter };
      prev.getAnimations().forEach((animation) => animation.cancel());
      const out = prev.animate([from, away(-1)], { duration, easing, fill: "forwards" });
      const drop = () => {
        if (button.leaving === prev) button.leaving = null;
        prev.remove();
      };
      out.onfinish = drop;
      out.oncancel = drop;
      button.stack.append(next);
      next.animate([away(1), rest], { duration, easing });
    };
    const setFlag3 = (node, name, on) => {
      if (on) node.setAttribute(name, "true");
      else node.removeAttribute(name);
    };
    const setState = (node, state) => {
      if (state) node.dataset.state = state;
      else delete node.dataset.state;
    };
    let rendered;
    const render = (animate = true) => {
      if (destroyed) return;
      const view = control.view();
      if (animate && view === rendered) return;
      rendered = view;
      if (save) {
        setShape(save, wide, SAVE_LABEL);
        setFace(save, view.save, animate);
        setFlag3(save.node, "aria-disabled", view.save.disabled);
        setFlag3(save.node, "aria-busy", view.save.busy);
        setState(save.node, view.save.state);
        if (save.node.title !== view.save.title) save.node.title = view.save.title;
      }
      const copyLabelled = wide && !save;
      setShape(copy, copyLabelled, view.copy.primary ? view.copy.title : COPY_LABEL);
      setFace(copy, view.copy, animate);
      setState(copy.node, view.copy.state);
      copy.node.dataset.fill = !save || view.copy.primary ? "primary" : "quiet";
      if (copy.node.title !== view.copy.title) copy.node.title = view.copy.title;
      if (status.textContent !== view.announcement) status.textContent = view.announcement;
    };
    const syncWriter = () => {
      if (destroyed) return;
      const connected = getSourceWriter2() !== null;
      if (connected && !save) {
        save = make("save", () => control.save());
        if (wide && host.closest(".dialkit-folder")?.hasAttribute("data-version-overview")) save.node.disabled = true;
        host.insertBefore(save.node, copy.node);
      } else if (!connected && save) {
        save.node.remove();
        save = null;
      }
      if (save) save.node.dataset.fill = "primary";
      render(false);
    };
    syncWriter();
    const stopWriter = subscribeSourceWriter(syncWriter);
    let stopControl = control.subscribe(() => render());
    return {
      update(next) {
        const panelChanged = next.panelId !== props.panelId;
        props = { ...next, layout: props.layout };
        if (!panelChanged) return;
        stopControl();
        control = createSourceApplyControl(props.panelId, () => props);
        stopControl = control.subscribe(() => render());
        render(false);
      },
      destroy() {
        destroyed = true;
        stopWriter();
        stopControl();
        save?.node.remove();
        copy.node.remove();
        status.remove();
      }
    };
  }

  // src/vanilla/DialRoot.ts
  var DEFAULT_HOOK_NAME = "createDialKit";
  function mountPanelToolbar(host, id, hookName = DEFAULT_HOOK_NAME, versions) {
    void versions;
    const actionsHost = element("span", "dialkit-actions-host");
    host.append(actionsHost);
    const actions = mountSourceActions(actionsHost, { panelId: id, hookName });
    return {
      update(nextHookName = DEFAULT_HOOK_NAME) {
        actions.update({ panelId: id, hookName: nextHookName });
      },
      destroy() {
        actions.destroy();
        actionsHost.remove();
      }
    };
  }
  function createDialRoot(initial = {}) {
    let options = initial;
    const root = element("div", "dialkit-root");
    const shell = element("div", "dialkit-panel");
    const wrapper = element("div", "dialkit-panel-wrapper");
    shell.append(wrapper);
    root.append(shell);
    const isInline = () => options.mode === "inline";
    const enabled = () => options.productionEnabled !== false;
    const hookName = () => options.hookName ?? DEFAULT_HOOK_NAME;
    const corner = () => options.position ?? "top-right";
    const defaultOpen = () => isInline() || (options.defaultOpen ?? true);
    let inline = isInline();
    let activePosition = corner();
    let offset = null;
    let lastDragOffset = null;
    let shellOpen = options.defaultOpen ?? true;
    let wasOpen = null;
    let reported = null;
    let layout = null;
    let mounted2 = false;
    let destroyed = false;
    let stopDrag = null;
    let stopStores = [];
    let panels2 = [];
    let timelineCount = 0;
    const views = /* @__PURE__ */ new Map();
    let shellFolder;
    let speed;
    let placeholder;
    let timelineToggle;
    const setOffset = (next) => {
      offset = next;
      if (inline) {
        delete shell.dataset.position;
        delete shell.dataset.originX;
        delete shell.dataset.originY;
        Object.assign(shell.style, { left: "", top: "", right: "", bottom: "" });
        return;
      }
      if (offset) {
        delete shell.dataset.position;
        Object.assign(shell.style, { left: `${offset.x}px`, top: `${offset.y}px`, right: "auto", bottom: "auto" });
      } else {
        shell.dataset.position = activePosition;
        Object.assign(shell.style, { left: "", top: "", right: "", bottom: "" });
      }
      shell.dataset.originX = getPanelOriginX(activePosition, offset);
      shell.dataset.originY = getPanelOriginY(activePosition, offset);
      floatingPanelsChanged();
    };
    const applyMode = () => {
      root.dataset.mode = shell.dataset.mode = inline ? "inline" : "popover";
      setOffset(offset);
    };
    root.dataset.theme = options.theme ?? DEFAULT_THEME;
    applyMode();
    const isVisible = () => panels2.length > 0 || timelineCount > 0;
    const rootOpen = () => inline || (panels2.length === 1 ? DialStore.getPanelOpen(panels2[0].id) ?? defaultOpen() : shellOpen);
    function carryOpenAcrossLayouts() {
      if (!isVisible() || !layout || layout.count === panels2.length || layout.open === rootOpen())
        return;
      if (panels2.length !== 1)
        shellOpen = layout.open;
      else if (layout.count > 1)
        DialStore.setPanelOpen(panels2[0].id, layout.open);
      else if (DialStore.getPanelOpen(panels2[0].id) === void 0)
        DialStore.initPanelOpen(panels2[0].id, layout.open);
    }
    function settleOpen() {
      if (!mounted2 || !isVisible())
        return;
      const open = rootOpen();
      if (layout) {
        layout.count = panels2.length;
        layout.open = open;
      } else
        layout = { count: panels2.length, open };
      if (wasOpen !== null && wasOpen !== open && !inline) {
        if (open) {
          lastDragOffset = offset ?? lastDragOffset;
          activePosition = offset ? getPanelCorner(corner(), offset) : corner();
          setOffset(null);
        } else if (offset)
          lastDragOffset = offset;
        else if (lastDragOffset)
          setOffset(lastDragOffset);
      }
      wasOpen = open;
      const changed = reported !== null && reported !== open;
      reported = open;
      if (changed)
        options.onOpenChange?.(open);
    }
    const shellProps = () => ({ title: "DialKit", open: inline || shellOpen, isRoot: true, inline, onOpenChange: setShellOpen });
    function setShellOpen(open) {
      shellOpen = open;
      shellFolder?.update(shellProps());
      settleOpen();
    }
    const folderProps = (view) => ({
      title: view.name,
      open: view.open,
      isRoot: view.role === "root",
      isSection: view.role === "section",
      inline: view.role === "root" && inline,
      onOpenChange: (open) => DialStore.setPanelOpen(view.id, open)
    });
    const openOf = (view) => view.role === "root" && inline ? true : DialStore.getPanelOpen(view.id);
    function syncView(view) {
      const panel = DialStore.getPanel(view.id);
      if (!panel || !view.folder)
        return;
      const revision = currentRevision(view.id);
      if (panel.controls !== view.controls || revision !== view.revision) {
        view.controls = panel.controls;
        view.revision = revision;
        view.renderer?.update({ panelId: view.id, controls: panel.controls, values: revision.values });
      }
      const open = openOf(view);
      if (panel.name !== view.name || open !== view.open) {
        view.name = panel.name;
        view.open = open;
        view.folder.update(folderProps(view));
        view.tools?.attach(view.folder.header, panel.name);
      }
      if (view.role === "root")
        settleOpen();
    }
    function attachView(panel, role, host, rebuild) {
      let view = views.get(panel.id);
      if (!view) {
        const created = {
          id: panel.id,
          role: null,
          host: null,
          folder: null,
          body: null,
          toolbar: null,
          renderer: null,
          gallery: null,
          tools: null,
          name: panel.name,
          open: void 0,
          controls: null,
          revision: null,
          stop: DialStore.subscribe(panel.id, () => syncView(created))
        };
        views.set(panel.id, view = created);
      }
      if (view.role === role && view.host === host && !rebuild)
        return view;
      DialStore.initPanelOpen(panel.id, role === "root" ? defaultOpen() : true);
      const previous = view.folder;
      view.role = role;
      view.host = host;
      view.name = DialStore.getPanel(panel.id)?.name ?? panel.name;
      view.open = openOf(view);
      view.toolbar?.destroy();
      view.folder = mountFolder(host, folderProps(view), view.body ? { body: view.body } : {});
      view.folder.folder.classList.add("dialkit-panel-controls");
      view.folder.toolbar.classList.add("dialkit-panel-actions");
      view.toolbar = mountPanelToolbar(view.folder.toolbar, panel.id, hookName());
      view.tools ?? (view.tools = mountPanelTools(panel.id, view.folder.body));
      view.tools.attach(view.folder.header, view.name);
      if (view.gallery) placeNode(view.folder.toolbar, view.gallery.element);
      previous?.destroy();
      if (!view.body) {
        view.body = view.folder.body;
        view.controls = DialStore.getPanel(panel.id)?.controls ?? panel.controls;
        view.revision = currentRevision(panel.id);
        view.renderer = renderControls(view.body, { panelId: panel.id, controls: view.controls, values: view.revision.values }, view.tools);
        view.gallery = mountVersionGallery(view.folder.toolbar, { panelId: panel.id, theme: options.theme });
      }
      return view;
    }
    function destroyView(view) {
      view.stop();
      view.toolbar?.destroy();
      view.gallery?.destroy();
      view.tools?.destroy();
      view.renderer?.destroy();
      view.folder?.destroy();
      views.delete(view.id);
    }
    function syncTimelineToggle(host) {
      if (host) {
        speed ?? (speed = mountSpeedButton());
        if (speed.element.parentElement !== host) host.prepend(speed.element);
      } else {
        speed?.destroy();
        speed = void 0;
      }
      if (!host || !timelineCount) {
        timelineToggle?.stop();
        timelineToggle?.node.remove();
        timelineToggle = void 0;
        return;
      }
      if (!timelineToggle) {
        const toggle = mountTimelineToggleButton(host);
        timelineToggle = { node: toggle.element, stop: toggle.destroy };
      }
      if (timelineToggle.node.parentNode !== host || timelineToggle.node.nextSibling)
        placeNode(host, timelineToggle.node);
    }
    function render(rebuild = false) {
      if (!mounted2)
        return;
      panels2 = DialStore.getPanels("panel");
      timelineCount = TimelineUiStore.hasDock() ? TimelineStore.getTimelines().length : 0;
      carryOpenAcrossLayouts();
      const visible = isVisible();
      root.style.display = visible ? "" : "none";
      shell.dataset.multiple = String(panels2.length > 1);
      for (const view of [...views.values()]) {
        if (!panels2.some((panel) => panel.id === view.id))
          destroyView(view);
      }
      if (visible && panels2.length !== 1) {
        if (!shellFolder || rebuild) {
          const previous = shellFolder;
          shellFolder = mountFolder(wrapper, shellProps(), previous ? { body: previous.body } : {});
          previous?.destroy();
        }
        const body = shellFolder.body;
        if (!panels2.length && !placeholder)
          body.append(placeholder = element("div", "dialkit-timeline-toolkit-only", "Timeline"));
        else if (panels2.length && placeholder) {
          placeholder.remove();
          placeholder = void 0;
        }
        let cursor = null;
        for (let index = panels2.length - 1; index >= 0; index--) {
          const node = attachView(panels2[index], "section", body, false).folder.element;
          placeNode(body, node, cursor);
          cursor = node;
        }
        syncTimelineToggle(shellFolder.toolbar);
      } else {
        const view = visible ? attachView(panels2[0], "root", wrapper, rebuild) : void 0;
        shellFolder?.destroy();
        shellFolder = void 0;
        placeholder = void 0;
        syncTimelineToggle(view?.folder?.toolbar);
      }
      settleOpen();
      floatingPanelsChanged();
    }
    const onResize = () => {
      if (inline)
        return;
      if (offset)
        setOffset(clampPanelOffset(offset, shell.getBoundingClientRect().width));
      if (lastDragOffset)
        lastDragOffset = clampPanelOffset(lastDragOffset);
    };
    shell.addEventListener("pointerdown", (event) => {
      if (inline)
        return;
      const handle = getPanelDragHandle(event.target, shell);
      if (!handle || stopDrag)
        return;
      const start = getPanelDragStart(event.clientX, event.clientY, shell);
      const startOffset = offset;
      let moved = false;
      stopDrag = startPointerGesture(event, handle, {
        move(next) {
          if (!moved && !hasPanelDragMoved(start, next.clientX, next.clientY))
            return;
          moved = true;
          setOffset(getPanelDragOffset(start, next.clientX, next.clientY));
        },
        end(cancelled) {
          stopDrag = null;
          if (!moved)
            return;
          if (cancelled)
            setOffset(startOffset);
          else
            blockPanelDragClick(handle);
        }
      });
    });
    function mount() {
      if (mounted2 || destroyed)
        return;
      mounted2 = true;
      (options.target ?? document.body).append(root);
      const shortcuts = mountShortcutListener();
      window.addEventListener("resize", onResize);
      const update = () => render();
      stopStores = [
        DialStore.subscribeGlobal(update),
        TimelineStore.subscribeGlobal(update),
        TimelineUiStore.subscribe(update),
        // Requests to open a panel also reveal the shell it sits in.
        DialStore.subscribePanelOpen((id, open) => {
          if (open && panels2.length > 1 && panels2.some((panel) => panel.id === id))
            setShellOpen(true);
        }),
        () => window.removeEventListener("resize", onResize),
        () => shortcuts.destroy(),
        addFloatingPanel(shell, () => mounted2 && isVisible() && rootOpen())
      ];
      render();
    }
    function unmount() {
      if (!mounted2)
        return;
      mounted2 = false;
      stopDrag?.(false);
      stopStores.forEach((stop) => stop());
      stopStores = [];
      syncTimelineToggle(void 0);
      [...views.values()].forEach(destroyView);
      shellFolder?.destroy();
      shellFolder = void 0;
      placeholder = void 0;
      panels2 = [];
      timelineCount = 0;
      reported = null;
      root.remove();
    }
    if (enabled()) {
      warnVersionsMenu(options.versions);
      mount();
    }
    return {
      element: root,
      /** Changes options in place: the panel keeps its DOM, its dragged position and its open state. */
      update(next = {}) {
        if (destroyed)
          return;
        const previous = options;
        options = { ...previous, ...next };
        if (enabled())
          warnVersionsMenu(options.versions);
        const theme = options.theme ?? DEFAULT_THEME;
        if (root.dataset.theme !== theme) {
          root.dataset.theme = theme;
          views.forEach((view) => view.gallery?.update({ panelId: view.id, theme: options.theme }));
        }
        if (options.hookName !== previous.hookName)
          views.forEach((view) => view.toolbar?.update(hookName()));
        if (options.position !== previous.position && !offset && !lastDragOffset) {
          activePosition = corner();
          setOffset(null);
        }
        const modeChanged = isInline() !== inline;
        if (modeChanged) {
          stopDrag?.(true);
          inline = isInline();
          applyMode();
        }
        if (!enabled()) {
          unmount();
          return;
        }
        if (!mounted2) {
          mount();
          return;
        }
        if (options.target !== previous.target)
          placeNode(options.target ?? document.body, root);
        if (modeChanged)
          render(true);
      },
      destroy() {
        if (destroyed)
          return;
        unmount();
        destroyed = true;
        root.remove();
      }
    };
  }
  var DialRoot = createDialRoot;

  // src/timeline-core.ts
  var CLIP_VALUE_STEP = 0.01;
  var TIMELINE_MIN_CLIP_DURATION = 0.05;
  var DEFAULT_STEP_DURATION = 0.3;
  var DEFAULT_CLIP_TRANSITION = { type: "spring", bounce: DEFAULT_CLIP_BOUNCE };
  var RESERVED_KEYS = /* @__PURE__ */ new Set(["time", "playing", "duration", "play", "pause", "replay", "seek"]);
  function isClipConfig(value) {
    return isPlainObject(value) && Number.isFinite(value.at);
  }
  function isGroupConfig(value) {
    if (!isPlainObject(value) || "at" in value) return false;
    const entries = Object.values(value);
    return entries.length > 0 && entries.some(isClipConfig);
  }
  function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function nonNegativeFinite(value, fallback = 0) {
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : fallback;
  }
  function animatedDuration(value, fallback = DEFAULT_STEP_DURATION) {
    return Math.max(TIMELINE_MIN_CLIP_DURATION, nonNegativeFinite(value, fallback));
  }
  function transitionDefaultDuration(transition) {
    if (transition.type === "easing") return animatedDuration(transition.duration);
    if (isPhysicsSpring(transition)) {
      return animatedDuration(springSettleDuration(springParams(transition)));
    }
    if (transition.visualDuration !== void 0) return animatedDuration(transition.visualDuration);
    return animatedDuration(springSettleDuration(springParams(transition)));
  }
  function defaultStepDuration(step, inheritedTransition) {
    const curve = step.transition ?? inheritedTransition;
    if (curve && isPhysicsSpring(curve)) return transitionDefaultDuration(curve);
    if (step.duration !== void 0) return animatedDuration(step.duration);
    if (step.transition) return transitionDefaultDuration(step.transition);
    return DEFAULT_STEP_DURATION;
  }
  function storedSegmentDuration(authored, curve, bar) {
    return curve && isPhysicsSpring(curve) && typeof authored === "number" && Number.isFinite(authored) ? animatedDuration(authored) : bar;
  }
  function defaultTrackDuration(track, inheritedTransition) {
    const curve = track.transition ?? inheritedTransition;
    if (track.steps?.length) {
      return track.steps.reduce((sum, step) => sum + defaultStepDuration(step, curve), 0);
    }
    if (curve && isPhysicsSpring(curve)) return transitionDefaultDuration(curve);
    if (track.duration !== void 0) return animatedDuration(track.duration);
    if (track.transition) return transitionDefaultDuration(track.transition);
    return DEFAULT_STEP_DURATION;
  }
  function defaultClipDuration(clip) {
    const defaultCurve = isTransitionConfig(clip.transition) ? clip.transition : DEFAULT_CLIP_TRANSITION;
    if (clip.props) {
      return Object.values(clip.props).reduce(
        (max, track) => Math.max(
          max,
          nonNegativeFinite(track.delay) + defaultTrackDuration(track, defaultCurve)
        ),
        0
      );
    }
    if (clip.steps?.length) {
      return clip.steps.reduce((sum, step) => sum + defaultStepDuration(step, defaultCurve), 0);
    }
    const animating = Boolean(clip.transition || clip.from || clip.to);
    if (!animating) return nonNegativeFinite(clip.duration);
    if (isPhysicsSpring(defaultCurve)) return transitionDefaultDuration(defaultCurve);
    if (clip.duration !== void 0) return animatedDuration(clip.duration);
    if (isTransitionConfig(clip.transition)) return transitionDefaultDuration(clip.transition);
    return clip.from || clip.to ? transitionDefaultDuration(DEFAULT_CLIP_TRANSITION) : 0;
  }
  function normalizeLoopMode(value) {
    if (value === true || value === "mirror" || value === "repeat") return "repeat";
    return "off";
  }
  function normalizeStoredTransition(transition, clipDuration) {
    if (transition.type === "easing") {
      return { ...transition, duration: clipDuration };
    }
    if (isPhysicsSpring(transition)) {
      return transition;
    }
    return { type: "spring", bounce: transition.bounce ?? DEFAULT_CLIP_BOUNCE };
  }
  function collectClipEntries(config) {
    const entries = [];
    for (const [key, value] of Object.entries(config)) {
      if (key === "duration") continue;
      if (RESERVED_KEYS.has(key)) {
        console.warn(`[dialkit] Timeline key "${key}" collides with a reserved key and was skipped.`);
        continue;
      }
      if (isClipConfig(value)) {
        entries.push({ path: key, childKey: key, clip: value });
      } else if (isGroupConfig(value)) {
        for (const [childKey, childClip] of Object.entries(value)) {
          if (isClipConfig(childClip)) {
            entries.push({ path: `${key}.${childKey}`, childKey, group: key, clip: childClip });
          } else {
            console.warn(
              `[dialkit] Timeline clip "${key}.${childKey}" is missing a numeric "at" and was skipped.`
            );
          }
        }
      } else {
        console.warn(
          `[dialkit] Timeline entry "${key}" is neither a clip (needs a numeric "at") nor a group of clips and was skipped.`
        );
      }
    }
    return entries;
  }
  function definedValues(values) {
    if (!values) return void 0;
    const result = {};
    for (const [key, value] of Object.entries(values)) {
      if (value !== void 0) result[key] = value;
    }
    return result;
  }
  function setDialPath(dialConfig, path, value) {
    const segments = path.split(".");
    let node = dialConfig;
    for (const segment of segments.slice(0, -1)) {
      node = node[segment] ?? (node[segment] = {});
    }
    node[segments[segments.length - 1]] = value;
  }
  function parseTimelineConfig(config) {
    const entries = collectClipEntries(config);
    const totals = entries.map(({ clip }) => defaultClipDuration(clip));
    let maxEnd = 0;
    entries.forEach(({ clip }, index) => {
      maxEnd = Math.max(maxEnd, nonNegativeFinite(clip.at) + totals[index]);
    });
    const duration = typeof config.duration === "number" && Number.isFinite(config.duration) && config.duration > 0 ? config.duration : maxEnd > 0 ? Math.ceil(maxEnd * 100 - 1e-4) / 100 : 1;
    const dialConfig = {};
    const clips = [];
    const timingDial = (value) => [value, 0, Math.max(duration, value), CLIP_VALUE_STEP];
    entries.forEach(({ path, childKey, group, clip }, index) => {
      const raw = clip;
      if (raw.props && (raw.steps?.length || raw.from || raw.to)) {
        console.warn(
          `[dialkit] Timeline clip "${path}": "props" is mutually exclusive with from/to/steps \u2014 using "props".`
        );
      } else if (raw.steps?.length && raw.to) {
        console.warn(
          `[dialkit] Timeline clip "${path}": "to" is ignored when "steps" is present \u2014 each leg's "to" defines its targets.`
        );
      }
      const hasSteps = Boolean(clip.steps?.length) && !clip.props;
      const hasProps = Boolean(clip.props);
      const single = isTransitionConfig(clip.transition) ? clip.transition : void 0;
      const total = totals[index];
      const defaultCurve = single ?? DEFAULT_CLIP_TRANSITION;
      const clipAt = nonNegativeFinite(clip.at);
      const clipDial = {
        at: timingDial(clipAt)
      };
      if (!hasSteps && !hasProps) {
        const animating = Boolean(clip.transition || clip.from || clip.to);
        clipDial.duration = timingDial(animating ? storedSegmentDuration(clip.duration, defaultCurve, total) : total);
      }
      if (!hasSteps && !hasProps && (clip.transition || clip.from || clip.to)) {
        clipDial.transition = normalizeStoredTransition(defaultCurve, total);
      }
      let tracks;
      if (clip.props) {
        tracks = [];
        for (const [prop, track] of Object.entries(clip.props)) {
          if (TRACK_RESERVED.has(prop) || /^step\d+$/.test(prop)) {
            console.warn(`[dialkit] Timeline property "${prop}" collides with a clip field and was skipped.`);
            continue;
          }
          const trackDuration = defaultTrackDuration(track, defaultCurve);
          const trackCurve = track.transition ?? defaultCurve;
          const hasTrackSteps = Boolean(track.steps?.length);
          const trackDial = {
            delay: timingDial(nonNegativeFinite(track.delay))
          };
          if (!hasTrackSteps) {
            trackDial.duration = timingDial(storedSegmentDuration(track.duration, trackCurve, trackDuration));
            trackDial.transition = normalizeStoredTransition(trackCurve, trackDuration);
          }
          const fromValue = track.from ?? (hasTrackSteps ? void 0 : track.to);
          if (hasTrackSteps && fromValue === void 0) {
            console.warn(
              `[dialkit] Timeline clip "${path}": track "${prop}" has steps but no "from" \u2014 declare its starting value.`
            );
          }
          if (fromValue !== void 0) {
            trackDial.from = scalarDial(prop, fromValue, hasTrackSteps ? track.steps[0]?.to : track.to);
          }
          if (!hasTrackSteps && track.to !== void 0) {
            trackDial.to = scalarDial(prop, track.to, fromValue);
          }
          let trackStepKeys;
          if (hasTrackSteps) {
            trackStepKeys = [];
            let previous = fromValue;
            track.steps.forEach((step, stepIndex) => {
              const stepKey = `step${stepIndex + 1}`;
              trackStepKeys.push(stepKey);
              const stepDuration = defaultStepDuration(step, trackCurve);
              const stepDial = {
                duration: timingDial(storedSegmentDuration(step.duration, step.transition ?? trackCurve, stepDuration)),
                transition: normalizeStoredTransition(step.transition ?? trackCurve, stepDuration)
              };
              if (step.to !== void 0) {
                stepDial.to = scalarDial(prop, step.to, previous);
                previous = step.to;
              }
              trackDial[stepKey] = stepDial;
            });
          }
          clipDial[prop] = trackDial;
          tracks.push({ prop, stepKeys: trackStepKeys });
        }
      }
      if (clip.from && !hasProps) {
        clipDial.from = withFromToRanges(
          clip.from,
          hasSteps ? definedValues(clip.steps[0]?.to) : clip.to
        );
      }
      if (!hasSteps && !hasProps && clip.to) {
        clipDial.to = withFromToRanges(clip.to, clip.from);
      }
      let stepKeys;
      if (hasSteps) {
        stepKeys = [];
        let running = clip.from;
        clip.steps.forEach((step, stepIndex) => {
          const stepKey = `step${stepIndex + 1}`;
          stepKeys.push(stepKey);
          const stepDuration = defaultStepDuration(step, defaultCurve);
          const stepDial = {
            duration: timingDial(storedSegmentDuration(step.duration, step.transition ?? defaultCurve, stepDuration)),
            transition: normalizeStoredTransition(step.transition ?? defaultCurve, stepDuration)
          };
          const stepTo = definedValues(step.to);
          if (stepTo) {
            for (const prop of Object.keys(stepTo)) {
              if (!running || !(prop in running)) {
                console.warn(
                  `[dialkit] Timeline clip "${path}": property "${prop}" first animates in step ${stepIndex + 1} with no starting value \u2014 declare it in "from".`
                );
              }
            }
            stepDial.to = withFromToRanges(stepTo, running);
          }
          clipDial[stepKey] = stepDial;
          running = { ...running ?? {}, ...stepTo ?? {} };
        });
      }
      setDialPath(dialConfig, path, clipDial);
      clips.push({
        key: path,
        label: formatLabel(childKey),
        color: TIMELINE_CLIP_COLORS[index % TIMELINE_CLIP_COLORS.length],
        loop: normalizeLoopMode(clip.loop),
        group,
        stepKeys,
        tracks
      });
    });
    return { duration, dialConfig, clips };
  }
  var TRACK_RESERVED = /* @__PURE__ */ new Set(["at", "duration", "loop", "from", "to", "transition", "delay"]);
  function scalarDial(prop, value, counterpart) {
    const record = withFromToRanges(
      { [prop]: value },
      counterpart === void 0 ? void 0 : { [prop]: counterpart }
    );
    return record[prop];
  }
  var FROM_TO_RANGE_PRESETS = [
    [/^(x|y|z|tx|ty|offsetx|offsety|translatex|translatey)$/i, { min: -100, max: 100, step: 1 }],
    [/rotat|angle|skew/i, { min: -180, max: 180, step: 1 }],
    [/^scale/i, { min: 0, max: 2, step: 0.01 }],
    [/opacity|alpha/i, { min: 0, max: 1, step: 0.01 }],
    [/blur|radius|spread/i, { min: 0, max: 100, step: 1 }]
  ];
  function inferFromToRange(key, value, counterpart) {
    const lo = Math.min(value, counterpart ?? value);
    const hi = Math.max(value, counterpart ?? value);
    const preset = FROM_TO_RANGE_PRESETS.find(([pattern]) => pattern.test(key))?.[1];
    if (preset) {
      return [value, Math.min(preset.min, lo), Math.max(preset.max, hi), preset.step];
    }
    if (lo >= 0 && hi <= 1) {
      return [value, 0, 1, 0.01];
    }
    const extent = Math.max(Math.abs(lo), Math.abs(hi), 1);
    const min = lo < 0 ? -extent * 2 : 0;
    const max = Math.max(extent * 2, hi);
    return [value, min, max, inferStep(min, max)];
  }
  function withFromToRanges(config, counterpart) {
    const result = {};
    for (const [key, value] of Object.entries(config)) {
      const other = counterpart?.[key];
      if (typeof value === "number") {
        result[key] = inferFromToRange(key, value, typeof other === "number" ? other : void 0);
      } else if (isPlainObject(value) && !("type" in value)) {
        result[key] = withFromToRanges(
          value,
          isPlainObject(other) && !("type" in other) ? other : void 0
        );
      } else {
        result[key] = value;
      }
    }
    return result;
  }
  function curveStatic(transition, duration) {
    if (!transition) return { duration };
    if (transition.type === "easing") return { duration, ease: transition.ease };
    const spring = springParams(transition);
    return { duration, spring, settle: springSettleDuration(spring) };
  }
  function sampleCurve(curve, elapsed) {
    if (elapsed <= 0) return 0;
    if (curve.spring) {
      if (curve.settle !== void 0 && elapsed >= curve.settle) return 1;
      return springProgress(elapsed, curve.spring);
    }
    if (curve.ease) {
      return cubicBezierProgress(clamp2(curve.duration > 0 ? elapsed / curve.duration : 1, 0, 1), curve.ease);
    }
    return curve.duration > 0 ? Math.min(1, elapsed / curve.duration) : 1;
  }
  function resolvedAtPath(resolved, path) {
    let node = resolved;
    for (const segment of path.split(".")) {
      node = isPlainObject(node) ? node[segment] : void 0;
    }
    return isPlainObject(node) ? node : {};
  }
  var compilations = /* @__PURE__ */ new WeakMap();
  var indexes = /* @__PURE__ */ new WeakMap();
  function clipIndex(clips) {
    let index = indexes.get(clips);
    if (!index) {
      index = new Map(clips.map((clip, i) => [clip.key, i]));
      indexes.set(clips, index);
    }
    return index;
  }
  function changedClipKeys(clips, previous, next) {
    const changed = /* @__PURE__ */ new Set();
    const index = clipIndex(clips);
    function mark(path) {
      for (let dot = path.indexOf("."); dot >= 0; dot = path.indexOf(".", dot + 1)) {
        const key = path.slice(0, dot);
        if (index.has(key)) changed.add(key);
      }
    }
    const paths = editedPaths(previous, next);
    if (paths) {
      for (const path of paths) mark(path);
    } else if (overwritten(previous)) {
      return new Set(index.keys());
    } else if (previous.values !== next.values) {
      const before = previous.values, after = next.values;
      for (const path in after) if (before[path] !== after[path]) mark(path);
      for (const path in before) if (!(path in after)) mark(path);
    }
    return changed;
  }
  function dialConfigAt(dialConfig, path) {
    const narrowed = {};
    const segments = path.split(".");
    let source = dialConfig;
    let target = narrowed;
    segments.forEach((segment, index) => {
      source = isPlainObject(source) ? source[segment] : void 0;
      if (index === segments.length - 1) {
        if (source !== void 0) target[segment] = source;
      } else {
        target = target[segment] = {};
      }
    });
    return narrowed;
  }
  function compile(parsed, values) {
    const kept = compilations.get(parsed.clips);
    const previous = kept?.parsed === parsed ? kept : void 0;
    const revision = revisionOf(values);
    if (previous?.revision === revision) return previous;
    const changed = previous && changedClipKeys(parsed.clips, previous.revision, revision);
    if (previous && changed.size === 0) {
      previous.revision = revision;
      return previous;
    }
    const everything = previous && changed.size * 2 <= parsed.clips.length ? void 0 : resolveDialValues(parsed.dialConfig, values);
    const built = parsed.clips.map((clip, index) => {
      if (previous && !changed.has(clip.key)) return previous.built[index];
      const resolved = everything ?? resolveDialValues(dialConfigAt(parsed.dialConfig, clip.key), values);
      return buildClipStatic(resolvedAtPath(resolved, clip.key), clip, parsed.duration);
    });
    const maxEnd = built.reduce((end, clip) => Math.max(end, clip.at + clip.duration), parsed.duration);
    const duration = maxEnd > parsed.duration ? Math.ceil(maxEnd * 100 - 1e-4) / 100 : parsed.duration;
    const clips = built.map((clip, index) => {
      if (duration === parsed.duration || clip.loop !== "repeat") return clip;
      const before = previous?.timeline.clips[index];
      return previous?.built[index] === clip && before?.end === duration ? before : { ...clip, end: duration };
    });
    const compilation = {
      parsed,
      revision,
      built,
      timeline: { duration, clips }
    };
    compilations.set(parsed.clips, compilation);
    return compilation;
  }
  function computeStaticTimeline(parsed, flatValues) {
    return compile(parsed, flatValues).timeline;
  }
  function compiledClipFor(clips, values, clip) {
    const parsed = compilations.get(clips)?.parsed;
    if (!parsed) return void 0;
    const index = clipIndex(clips).get(clip.key);
    if (index === void 0) return void 0;
    return compile(parsed, values).timeline.clips[clips[index] === clip ? index : clips.indexOf(clip)];
  }
  function computeClipStaticFromValues(values, clip, timelineDuration) {
    return buildClipStatic(unflattenClipValues(values, clip.key), clip, timelineDuration);
  }
  function buildClipStatic(clipResolved, clip, timelineDuration) {
    {
      const at2 = typeof clipResolved.at === "number" ? clipResolved.at : 0;
      const from = isPlainObject(clipResolved.from) ? clipResolved.from : void 0;
      const single = isTransitionConfig(clipResolved.transition) ? clipResolved.transition : void 0;
      const staticClip = {
        key: clip.key,
        childKey: clip.group ? clip.key.slice(clip.group.length + 1) : clip.key,
        group: clip.group,
        at: at2,
        duration: 0,
        loop: "off",
        end: 0,
        isPhysics: false,
        from,
        tracks: [],
        explicitSteps: Boolean(clip.stepKeys?.length)
      };
      if (clip.tracks?.length) {
        const tracks = clip.tracks.map(({ prop, stepKeys }) => {
          const trackResolved = isPlainObject(clipResolved[prop]) ? clipResolved[prop] : {};
          const delay = typeof trackResolved.delay === "number" ? trackResolved.delay : 0;
          const fromValue = trackResolved.from;
          let steps;
          let trackDuration = 0;
          if (stepKeys?.length) {
            let running = fromValue;
            steps = stepKeys.map((stepKey) => {
              const stepResolved = isPlainObject(trackResolved[stepKey]) ? trackResolved[stepKey] : {};
              const storedDuration = typeof stepResolved.duration === "number" ? stepResolved.duration : 0;
              const raw = isTransitionConfig(stepResolved.transition) ? stepResolved.transition : void 0;
              const effective = raw ? resolveClipTransition(raw, storedDuration) : { transition: void 0, duration: storedDuration, isPhysics: false };
              const toValue = stepResolved.to;
              const step = {
                key: stepKey,
                offset: trackDuration,
                duration: effective.duration,
                isPhysics: effective.isPhysics,
                start: running === void 0 ? {} : { [prop]: running },
                to: toValue === void 0 ? {} : { [prop]: toValue },
                curve: curveStatic(effective.transition, effective.duration)
              };
              if (toValue !== void 0) running = toValue;
              trackDuration += effective.duration;
              return step;
            });
          } else {
            const storedDuration = typeof trackResolved.duration === "number" ? trackResolved.duration : 0;
            const raw = isTransitionConfig(trackResolved.transition) ? trackResolved.transition : void 0;
            const effective = raw ? resolveClipTransition(raw, storedDuration) : { transition: void 0, duration: storedDuration, isPhysics: false };
            const toValue = trackResolved.to;
            trackDuration = effective.duration;
            steps = [
              {
                key: null,
                offset: 0,
                duration: effective.duration,
                isPhysics: effective.isPhysics,
                start: fromValue === void 0 ? {} : { [prop]: fromValue },
                to: toValue === void 0 ? {} : { [prop]: toValue },
                curve: curveStatic(effective.transition, effective.duration)
              }
            ];
          }
          return { prop, delay, duration: trackDuration, steps };
        });
        staticClip.tracks = tracks;
        staticClip.props = tracks.map((track) => track.prop);
        staticClip.duration = tracks.reduce((max, track) => Math.max(max, track.delay + track.duration), 0);
        staticClip.from = Object.fromEntries(
          tracks.map((track) => [track.prop, track.steps[0].start[track.prop]])
        );
        staticClip.to = Object.fromEntries(
          tracks.map((track) => {
            const last = track.steps[track.steps.length - 1];
            return [track.prop, last.to[track.prop] ?? last.start[track.prop]];
          })
        );
        staticClip.loop = staticClip.duration > 0 ? clip.loop : "off";
        staticClip.end = staticClip.loop === "off" ? staticClip.at + staticClip.duration : timelineDuration;
        return staticClip;
      }
      if (clip.stepKeys?.length) {
        let running = { ...from ?? {} };
        let offset = 0;
        const steps = clip.stepKeys.map((stepKey) => {
          const stepResolved = isPlainObject(clipResolved[stepKey]) ? clipResolved[stepKey] : {};
          const storedDuration = typeof stepResolved.duration === "number" ? stepResolved.duration : 0;
          const raw = isTransitionConfig(stepResolved.transition) ? stepResolved.transition : void 0;
          const effective = raw ? resolveClipTransition(raw, storedDuration) : { transition: void 0, duration: storedDuration, isPhysics: false };
          const to = isPlainObject(stepResolved.to) ? stepResolved.to : {};
          const step = {
            key: stepKey,
            offset,
            duration: effective.duration,
            isPhysics: effective.isPhysics,
            start: running,
            to,
            curve: curveStatic(effective.transition, effective.duration)
          };
          running = { ...running, ...to };
          offset += effective.duration;
          return step;
        });
        staticClip.tracks = [{ delay: 0, duration: offset, steps }];
        staticClip.duration = offset;
        staticClip.to = running;
      } else {
        const storedDuration = typeof clipResolved.duration === "number" ? clipResolved.duration : 0;
        const to = isPlainObject(clipResolved.to) ? clipResolved.to : void 0;
        if (single) {
          const effective = resolveClipTransition(single, storedDuration);
          staticClip.duration = effective.duration;
          staticClip.isPhysics = effective.isPhysics;
          staticClip.transition = effective.transition;
          staticClip.css = transitionToCss(effective.transition);
          staticClip.to = to;
          if (from && to) {
            staticClip.tracks = [
              {
                delay: 0,
                duration: effective.duration,
                steps: [
                  {
                    key: null,
                    offset: 0,
                    duration: effective.duration,
                    isPhysics: effective.isPhysics,
                    start: from,
                    to,
                    curve: curveStatic(effective.transition, effective.duration)
                  }
                ]
              }
            ];
          }
        } else {
          staticClip.duration = storedDuration;
          staticClip.to = to;
          if (from && to) {
            const base = resolveClipTransition(DEFAULT_CLIP_TRANSITION, storedDuration);
            staticClip.duration = base.duration;
            staticClip.tracks = [
              {
                delay: 0,
                duration: base.duration,
                steps: [
                  {
                    key: null,
                    offset: 0,
                    duration: base.duration,
                    isPhysics: false,
                    start: from,
                    to,
                    curve: curveStatic(base.transition, base.duration)
                  }
                ]
              }
            ];
          }
        }
      }
      if (staticClip.tracks.length) {
        const props = new Set(Object.keys(from ?? {}));
        for (const track of staticClip.tracks) {
          for (const step of track.steps) {
            for (const prop of Object.keys(step.to)) props.add(prop);
          }
        }
        staticClip.props = Array.from(props);
      }
      staticClip.loop = staticClip.duration > 0 ? clip.loop : "off";
      staticClip.end = staticClip.loop === "off" ? staticClip.at + staticClip.duration : timelineDuration;
      return staticClip;
    }
  }
  function stepIndexAt(steps, pos) {
    let low = 0;
    let high = steps.length - 1;
    while (low < high) {
      const mid = low + high >>> 1;
      const step = steps[mid];
      if (pos < step.offset + step.duration) high = mid;
      else low = mid + 1;
    }
    return low;
  }
  function computeClipState(clip, time, cycleTime = time) {
    const total = clip.duration;
    const looping = clip.loop === "repeat" && total > 0;
    const started = time >= clip.at || looping && cycleTime > time;
    const done = time >= clip.end;
    const elapsed = time - clip.at;
    const phaseElapsed = looping ? cycleTime - clip.at : elapsed;
    const position2 = started ? Math.max(0, phaseElapsed) : 0;
    const basePos = looping ? position2 % total : position2;
    const progress2 = total > 0 ? clamp2(basePos / total, 0, 1) : started ? 1 : 0;
    let current2;
    let stepIndex = 0;
    if (clip.tracks.length && clip.props?.length) {
      current2 = {};
      for (const track of clip.tracks) {
        const phase = phaseElapsed - track.delay;
        const waiting = !started || phase <= 0;
        const pos = waiting ? 0 : looping && track.duration > 0 ? phase % track.duration : phase;
        const index = stepIndexAt(track.steps, pos);
        if (track.prop === void 0) stepIndex = index;
        const step = track.steps[index];
        const eased = waiting ? 0 : sampleCurve(step.curve, pos - step.offset);
        const count = track.prop === void 0 ? clip.props.length : 1;
        for (let i = 0; i < count; i++) {
          const prop = track.prop ?? clip.props[i];
          const start = step.start[prop];
          const value = !waiting && prop in step.to ? interpolateResolved(start, step.to[prop], eased) : start;
          if (value !== void 0) current2[prop] = value;
        }
      }
    }
    return {
      at: clip.at,
      duration: clip.duration,
      loop: clip.loop,
      started,
      active: started && !done,
      done,
      progress: progress2,
      step: clip.explicitSteps ? stepIndex : void 0,
      from: clip.from,
      to: clip.to,
      animate: started ? clip.to : clip.from,
      transition: clip.transition,
      css: clip.css,
      current: current2
    };
  }
  function interpolateResolved(from, to, p) {
    if (typeof from === "number" && typeof to === "number") {
      return from + (to - from) * p;
    }
    if (typeof from === "string" && typeof to === "string") {
      const mixed = mixHexColors(from, to, p);
      if (mixed) return mixed;
    }
    if (isPlainObject(from) && isPlainObject(to)) {
      const result = {};
      for (const key of Object.keys(from)) {
        result[key] = key in to ? interpolateResolved(from[key], to[key], p) : from[key];
      }
      for (const key of Object.keys(to)) {
        if (!(key in from)) result[key] = to[key];
      }
      return result;
    }
    return p < 0.5 ? from : to;
  }
  function parseHex(hex) {
    if (!isHexColor(hex)) return null;
    let h = hex.slice(1);
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255
    ];
  }
  function mixHexColors(a, b, p) {
    const ca = parseHex(a);
    const cb = parseHex(b);
    if (!ca || !cb) return null;
    const t = clamp2(p, 0, 1);
    const mixed = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
    const hex = (n) => n.toString(16).padStart(2, "0");
    const rgb = `#${hex(mixed[0])}${hex(mixed[1])}${hex(mixed[2])}`;
    return mixed[3] === 255 ? rgb : `${rgb}${hex(mixed[3])}`;
  }
  function transitionToCss(transition) {
    if (!transition) return void 0;
    if (transition.type === "easing") {
      return {
        transitionDuration: `${round2(transition.duration)}s`,
        transitionTimingFunction: `cubic-bezier(${transition.ease.map((v) => round2(v)).join(", ")})`
      };
    }
    const params = springParams(transition);
    const dampingRatio = params.damping / (2 * Math.sqrt(params.stiffness * params.mass));
    const duration = transition.visualDuration ?? springSettleDuration(params);
    const bounce = transition.bounce ?? Math.max(0, round2(1 - dampingRatio));
    return {
      transitionDuration: `${round2(duration)}s`,
      transitionTimingFunction: bounce > 0.05 ? `cubic-bezier(0.34, ${round2(1.2 + bounce)}, 0.64, 1)` : "cubic-bezier(0.25, 0.6, 0.35, 1)"
    };
  }
  function timelinePopoverDisplayValues(values, clipKey, stepKeys, stepKey) {
    const display = { ...values };
    const swap = (path, duration) => {
      const raw = display[path];
      if (isTransitionConfig(raw)) display[path] = resolveClipTransition(raw, duration).transition;
    };
    if (stepKey) {
      swap(`${clipKey}.${stepKey}.transition`, numberValue(values[`${clipKey}.${stepKey}.duration`]));
      return display;
    }
    const cycle = stepKeys?.length ? stepKeys.reduce((sum, sk) => sum + numberValue(values[`${clipKey}.${sk}.duration`]), 0) : numberValue(values[`${clipKey}.duration`]);
    swap(`${clipKey}.transition`, cycle);
    return display;
  }
  function numberValue(value) {
    return typeof value === "number" ? value : 0;
  }
  function unflattenClipValues(values, clipKey) {
    const prefix = `${clipKey}.`;
    const result = {};
    const entries = Object.entries(values).filter(([path]) => path.startsWith(prefix)).map(([path, value]) => ({ segments: path.slice(prefix.length).split("."), value })).sort((a, b) => a.segments.length - b.segments.length);
    for (const { segments, value } of entries) {
      let node = result;
      for (let i = 0; i < segments.length - 1; i++) {
        const existing = node[segments[i]];
        node = isPlainObject(existing) ? existing : node[segments[i]] = {};
      }
      node[segments[segments.length - 1]] = cloneDialValue(value);
    }
    return result;
  }
  function clampTrackDelay(delay, at2, trackDuration, timelineDuration) {
    return clamp2(round2(delay), 0, Math.max(0, round2(timelineDuration - at2 - trackDuration)));
  }
  var TIMELINE_WHEEL_ZOOM_DISTANCE = 240;
  var WHEEL_LINE_HEIGHT_PX = 16;
  function isTimelineWheelZoom(event) {
    return event.metaKey || event.ctrlKey;
  }
  function zoomTimelineFromWheel(event, lane, view) {
    const { duration, maxZoom, zoom, viewStart } = view;
    if (duration <= 0 || lane.width <= 0) return null;
    const rawDelta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
    const delta = event.deltaMode === 1 ? rawDelta * WHEEL_LINE_HEIGHT_PX : rawDelta;
    if (delta === 0) return null;
    const visibleDuration = duration / zoom;
    const ratio = clamp2((event.clientX - lane.left) / lane.width, 0, 1);
    const anchorTime = viewStart + ratio * visibleDuration;
    const nextZoom = clamp2(zoom * Math.exp(delta / TIMELINE_WHEEL_ZOOM_DISTANCE), 1, Math.max(1, maxZoom));
    const nextVisibleDuration = duration / nextZoom;
    const nextViewStart = clamp2(anchorTime - ratio * nextVisibleDuration, 0, Math.max(0, duration - nextVisibleDuration));
    if (nextZoom === zoom && nextViewStart === viewStart) return null;
    return { zoom: nextZoom, viewStart: nextViewStart };
  }
  function clampClipMove(at2, duration, timelineDuration) {
    return clamp2(round2(at2), 0, Math.max(0, timelineDuration - duration));
  }
  function clampClipResizeEnd(duration, at2, timelineDuration) {
    return clamp2(round2(duration), TIMELINE_MIN_CLIP_DURATION, Math.max(TIMELINE_MIN_CLIP_DURATION, timelineDuration - at2));
  }
  function clampClipResizeStart(newAt, at2, duration) {
    const clampedAt = clamp2(round2(newAt), 0, Math.max(0, at2 + duration - TIMELINE_MIN_CLIP_DURATION));
    return { at: clampedAt, duration: Math.max(TIMELINE_MIN_CLIP_DURATION, round2(at2 + duration - clampedAt)) };
  }
  function clampStepResize(duration, at2, otherStepsTotal, timelineDuration) {
    const max = Math.max(TIMELINE_MIN_CLIP_DURATION, timelineDuration - at2 - otherStepsTotal);
    return clamp2(round2(duration), TIMELINE_MIN_CLIP_DURATION, max);
  }
  function normalizeTimelineValuesForCopy(values, clips) {
    const normalized = { ...values };
    const normalizeTransitionAt = (transitionPath, durationPath) => {
      const raw = normalized[transitionPath];
      if (!isTransitionConfig(raw)) return;
      if (isPhysicsSpring(raw)) {
        normalized[durationPath] = transitionDefaultDuration(raw);
      }
      normalized[transitionPath] = normalizeStoredTransition(
        raw,
        numberValue(normalized[durationPath])
      );
    };
    for (const clip of clips) {
      for (const stepKey of clip.stepKeys ?? []) {
        normalizeTransitionAt(
          `${clip.key}.${stepKey}.transition`,
          `${clip.key}.${stepKey}.duration`
        );
      }
      normalizeTransitionAt(`${clip.key}.transition`, `${clip.key}.duration`);
      for (const track of clip.tracks ?? []) {
        const trackKey = `${clip.key}.${track.prop}`;
        for (const stepKey of track.stepKeys ?? []) {
          normalizeTransitionAt(
            `${trackKey}.${stepKey}.transition`,
            `${trackKey}.${stepKey}.duration`
          );
        }
        normalizeTransitionAt(`${trackKey}.transition`, `${trackKey}.duration`);
        if (normalized[`${trackKey}.delay`] === 0) {
          delete normalized[`${trackKey}.delay`];
        }
      }
      delete normalized[`${clip.key}.loop`];
    }
    return normalized;
  }
  function formatClock(time, tenths = false) {
    const safe = Math.max(0, time);
    const minutes = Math.floor(safe / 60);
    const seconds = safe - minutes * 60;
    const secondsText = tenths ? seconds.toFixed(1).padStart(4, "0") : String(Math.floor(seconds)).padStart(2, "0");
    return `${String(minutes).padStart(2, "0")}:${secondsText}`;
  }
  function formatRulerSeconds(time, step) {
    if (step >= 1 && Number.isInteger(time)) return formatClock(time);
    const decimals = Math.min(3, Math.max(1, Math.ceil(-Math.log10(step))));
    return `${time.toFixed(decimals)}s`;
  }
  function formatSeconds(value) {
    return `${round2(value)}s`;
  }
  function formatStepLabel(stepKey) {
    const match2 = /^step(\d+)$/.exec(stepKey);
    return match2 ? `Step ${match2[1]}` : formatLabel(stepKey);
  }

  // src/timeline/adapter.ts
  function resolveTimelineLoop(loop) {
    if (typeof loop === "object" && loop !== null) {
      return {
        enabled: true,
        start: Number.isFinite(loop.from) ? Math.max(0, loop.from) : 0
      };
    }
    return { enabled: Boolean(loop), start: 0 };
  }
  function buildTimelineMeta(id, name, duration, parsed, loop) {
    const resolvedLoop = resolveTimelineLoop(loop);
    return {
      id,
      name,
      duration,
      loop: resolvedLoop.enabled,
      loopStart: resolvedLoop.start,
      clips: parsed.clips
    };
  }
  function settled(clip, time) {
    const elapsed = time - clip.at;
    if (elapsed < clip.duration) return false;
    for (const track of clip.tracks) {
      const last = track.steps[track.steps.length - 1];
      if (elapsed - track.delay - last.offset < (last.curve.settle ?? last.duration)) return false;
    }
    return true;
  }
  function sampleFrame({ clips, duration: timelineDuration }, transport, loopStart, actions, previous) {
    var _a;
    const time = Math.min(transport.time, timelineDuration);
    const result = {
      time,
      playing: transport.playing,
      duration: timelineDuration,
      ...actions
    };
    const span = loopSpan(timelineDuration, loopStart);
    const cycleTime = (span > 0 ? transport.wraps * span : 0) + time;
    const before = previous?.values.time ?? time;
    const earliest = Math.min(time, before);
    const latest = Math.max(time, before);
    const stationary = previous && time === before && cycleTime === time + previous.transport.wraps * loopSpan(previous.timeline.duration, previous.loopStart);
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const unchanged = stationary || clip.loop === "off" && (latest < clip.at || earliest >= clip.end && settled(clip, earliest));
      const bucket = clip.group ? result[_a = clip.group] ?? (result[_a] = {}) : result;
      const key = clip.group ? clip.childKey : clip.key;
      if (unchanged && previous && previous.timeline.clips[i] === clip) {
        const last = previous.values;
        bucket[key] = clip.group ? last[clip.group][key] : last[key];
      } else {
        bucket[key] = computeClipState(clip, time, cycleTime);
      }
    }
    return result;
  }
  function startScrubGesture(id, event, handle, seek, onEnd) {
    let endScrub = () => {
    };
    const stop = startPointerGesture(event, handle, {
      move: (next) => seek(next.clientX),
      end: () => {
        endScrub();
        onEnd?.();
      }
    });
    if (!stop) return null;
    endScrub = TimelineStore.beginScrub(id);
    seek(event.clientX);
    return stop;
  }
  function wheelTimeline(event, options) {
    if (isTimelineWheelZoom(event)) {
      event.preventDefault();
      event.stopPropagation();
      const rect = options.lane?.getBoundingClientRect();
      if (!rect) return;
      const next = zoomTimelineFromWheel(event, rect, options);
      if (next) options.setView(next);
      return;
    }
    const { scroller } = options;
    if (!scroller || options.zoom <= 1) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.shiftKey ? event.deltaY : 0;
    if (delta === 0) return;
    event.preventDefault();
    scroller.scrollLeft += delta;
  }
  var PLAYHEAD_KEY_STEP = 1e-3;
  var PLAYHEAD_SHIFT_KEY_STEP = 0.1;
  function isTimeInView(time, start, end, pxPerSecond) {
    const slack = pxPerSecond > 0 ? 1 / pxPerSecond : 0;
    return time >= start - slack && time <= end + slack;
  }
  function seekFromKey(id, event, view) {
    const { time, duration } = TimelineStore.getTransport(id);
    const step = event.shiftKey ? PLAYHEAD_SHIFT_KEY_STEP : PLAYHEAD_KEY_STEP;
    const next = event.key === "Home" ? 0 : event.key === "End" ? duration : event.key === "ArrowLeft" ? time - step : event.key === "ArrowRight" ? time + step : void 0;
    if (next === void 0) return;
    event.preventDefault();
    const target = clamp2(next, 0, duration);
    if (!isTimeInView(target, view.start, view.end, view.pxPerSecond)) view.reveal(target);
    TimelineStore.seek(id, target);
  }
  var MIN_DOCK_MAX_HEIGHT = 120;
  var DOCK_KEY_STEP_PX = 20;
  function clampDockHeight(height) {
    return clamp2(height, MIN_DOCK_MAX_HEIGHT, Math.max(MIN_DOCK_MAX_HEIGHT, window.innerHeight - 24));
  }
  function resizeDockFromKey(dock, event, setHeight) {
    if (!dock || event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step = event.key === "ArrowUp" ? DOCK_KEY_STEP_PX : -DOCK_KEY_STEP_PX;
    setHeight(clampDockHeight(dock.getBoundingClientRect().height + step));
  }
  function pressClipFromKey(event, press) {
    activateOnKey(event, () => {
      if (!event.repeat) press();
    });
  }
  var CLIP_DRAG_THRESHOLD_PX = 3;
  function startClipDrag(event, bar, options) {
    const { timelineId, clipKey, at: at2, duration, steps, fixedDuration, baseAt = 0, delayMode = false } = options;
    const id = () => typeof timelineId === "function" ? timelineId() : timelineId;
    const target = event.target;
    const boundary = target.dataset?.boundary;
    const edge = fixedDuration ? void 0 : target.dataset?.edge;
    const mode = boundary !== void 0 ? "boundary" : edge ?? "move";
    const boundaryIndex = Number(boundary ?? 0);
    const stepDurations = steps?.map((step) => step.duration);
    const clickEl = target.closest?.("[data-step]") ?? null;
    const pointerX = event.clientX;
    const originals = {};
    let moved = false;
    const write = (updates) => {
      for (const path of Object.keys(updates)) {
        if (path in originals) continue;
        const original = DialStore.getValue(id(), path);
        if (original !== void 0) originals[path] = original;
      }
      DialStore.updateValues(id(), updates);
    };
    const startPath = delayMode ? `${clipKey}.delay` : `${clipKey}.at`;
    const startValue = (nextAt) => delayMode ? Math.max(0, nextAt - baseAt) : nextAt;
    return startPointerGesture(event, bar, {
      move(next) {
        const { pxPerSecond, timelineDuration } = options.getScale();
        if (pxPerSecond <= 0) return;
        const dx = next.clientX - pointerX;
        if (!moved) {
          if (Math.abs(dx) <= CLIP_DRAG_THRESHOLD_PX) return;
          moved = true;
          options.onDragStart?.();
        }
        const dt = dx / pxPerSecond;
        if (mode === "boundary" && steps && stepDurations) {
          const others = stepDurations.reduce((sum, value, index) => index === boundaryIndex ? sum : sum + value, 0);
          write({
            [`${clipKey}.${steps[boundaryIndex].key ?? ""}.duration`]: clampStepResize(stepDurations[boundaryIndex] + dt, at2, others, timelineDuration)
          });
        } else if (mode === "move") {
          write(delayMode ? { [startPath]: clampTrackDelay(at2 + dt - baseAt, baseAt, duration, timelineDuration) } : { [startPath]: clampClipMove(at2 + dt, duration, timelineDuration) });
        } else if (mode === "end") {
          write({ [`${clipKey}.duration`]: clampClipResizeEnd(duration + dt, at2, timelineDuration) });
        } else if (steps && stepDurations) {
          const clamped = clampClipResizeStart(Math.max(at2 + dt, Math.max(baseAt, 0)), at2, stepDurations[0]);
          write({
            [startPath]: startValue(clamped.at),
            [`${clipKey}.${steps[0].key ?? ""}.duration`]: clamped.duration
          });
        } else {
          const clamped = clampClipResizeStart(Math.max(at2 + dt, Math.max(baseAt, 0)), at2, duration);
          write({ [startPath]: startValue(clamped.at), [`${clipKey}.duration`]: clamped.duration });
        }
      },
      end(cancelled, last) {
        if (cancelled && moved) DialStore.updateValues(id(), originals);
        options.onEnd?.();
        if (!cancelled && !moved && last) options.onClick?.(clickEl?.dataset?.step, clickEl ?? bar);
      }
    });
  }

  // src/timeline/binding.ts
  function serializer2() {
    let last;
    return (value, fresh) => {
      if (fresh || !last || !Object.is(last.value, value)) {
        let text;
        try {
          text = JSON.stringify(value);
        } catch {
          text = void 0;
        }
        last = { value, text };
      }
      return last.text;
    };
  }
  function copyOf(option) {
    return typeof option === "object" && option !== null ? { ...option } : option;
  }
  function createTimelineBinding(init) {
    const { id } = init;
    let name = init.name;
    let options = init.options ?? {};
    const textOf = serializer2();
    let configText = textOf(init.config, false);
    let parsed = parseTimelineConfig(init.config);
    let connected = false;
    let disposed = false;
    let stopValues;
    let stopTransport;
    let lastValues;
    let cache;
    const listeners = /* @__PURE__ */ new Set();
    let emitted = false;
    let pushed = false;
    const panelUpdate = () => ({ name, config: parsed.dialConfig, options: { persist: options.persist } });
    const panel = createPanelBinding({
      id,
      retainOnUnmount: init.retainOnUnmount,
      adoptByName: init.adoptByName,
      legacyId: init.legacyId,
      kind: "timeline",
      ...panelUpdate()
    });
    lastValues = panel.getFlatValues();
    const actions = {
      play: () => {
        if (!disposed) TimelineStore.play(id);
      },
      pause: () => {
        if (!disposed) TimelineStore.pause(id);
      },
      replay: () => {
        if (!disposed) TimelineStore.replay(id);
      },
      seek: (time) => {
        if (!disposed) TimelineStore.seek(id, time);
      }
    };
    const timeline = () => computeStaticTimeline(parsed, lastValues ?? currentRevision(id).values);
    const meta = () => buildTimelineMeta(id, name, timeline().duration, parsed, options.loop);
    function emit() {
      emitted = true;
      callListeners(listeners);
    }
    function stage(next, how = {}) {
      name = next.name ?? name;
      options = next.options ?? options;
      if (how.force) options = { ...options, persist: copyOf(options.persist), loop: copyOf(options.loop) };
      if (next.config !== void 0) {
        const text = textOf(next.config, Boolean(how.force));
        if (text === void 0 || text !== configText) {
          configText = text;
          parsed = parseTimelineConfig(next.config);
        }
      }
      panel.stage(panelUpdate());
    }
    function disconnect() {
      if (!connected) return;
      lastValues = panel.getFlatValues();
      connected = false;
      stopValues?.();
      stopTransport?.();
      stopValues = stopTransport = void 0;
      TimelineStore.unregister(id);
      panel.disconnect();
    }
    return {
      id,
      ...actions,
      get connected() {
        return connected;
      },
      connect() {
        if (connected || disposed) return;
        connected = true;
        lastValues = void 0;
        panel.connect();
        TimelineStore.register(meta(), { autoplay: options.autoplay ?? true });
        stopValues = panel.subscribe(() => {
          emitted = false;
          TimelineStore.update(meta());
          pushed = true;
          if (!emitted) emit();
        });
        stopTransport = TimelineStore.subscribe(id, emit);
        emit();
      },
      disconnect,
      dispose() {
        disconnect();
        disposed = true;
      },
      stage,
      update(next = {}, how = {}) {
        if (disposed) return;
        const wasAutoplay = options.autoplay ?? true;
        stage(next, how);
        if (!connected) {
          if (how.force) lastValues = panel.getFlatValues();
          return;
        }
        pushed = false;
        panel.update(panelUpdate(), how);
        if (!pushed) TimelineStore.update(meta());
        if (init.liveAutoplay) {
          const autoplay = options.autoplay ?? true;
          if (autoplay !== wasAutoplay) {
            if (autoplay) TimelineStore.play(id);
            else TimelineStore.pause(id);
          }
        }
      },
      getValues() {
        const compiled = timeline();
        const transport = TimelineStore.getTransport(id);
        const loopStart = resolveTimelineLoop(options.loop).start;
        if (!cache || cache.timeline !== compiled || cache.transport !== transport || cache.loopStart !== loopStart) {
          cache = {
            timeline: compiled,
            transport,
            loopStart,
            values: sampleFrame(compiled, transport, loopStart, actions, cache)
          };
        }
        return cache.values;
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }
    };
  }

  // src/vanilla/createDialTimeline.ts
  var nextId5 = 0;
  function createDialTimeline(name, config, options = {}) {
    const id = options.id ?? `vanilla-timeline-${++nextId5}`;
    const legacyId = `vanilla-timeline-${name}-${nextId5}`;
    let settings = options;
    let destroyed = false;
    const binding = createTimelineBinding({ id, retainOnUnmount: options.id !== void 0, legacyId, liveAutoplay: true, name, config, options: settings });
    binding.connect();
    const listeners = /* @__PURE__ */ new Set();
    const stop = binding.subscribe(() => {
      if (!listeners.size)
        return;
      const values = binding.getValues();
      callListeners(listeners, values);
    });
    return {
      id,
      // No-ops once destroyed: the binding sees to it.
      play: binding.play,
      pause: binding.pause,
      replay: binding.replay,
      seek: binding.seek,
      get values() {
        return binding.getValues();
      },
      getValues: binding.getValues,
      subscribe(listener, immediate = true) {
        if (destroyed)
          return () => {
          };
        const existing = listeners.has(listener);
        listeners.add(listener);
        if (immediate) {
          try {
            listener(binding.getValues());
          } catch (error) {
            if (!existing) listeners.delete(listener);
            throw error;
          }
        }
        return () => {
          listeners.delete(listener);
        };
      },
      updateConfig(next, nextOptions = {}) {
        if (destroyed)
          return;
        const { name: nextName, ...rest } = nextOptions;
        settings = { ...settings, ...rest };
        binding.update({ name: nextName, config: next, options: settings }, { force: true });
      },
      destroy() {
        if (destroyed)
          return;
        destroyed = true;
        listeners.clear();
        stop();
        binding.dispose();
      }
    };
  }

  // src/vanilla/timeline/clearance.ts
  var GAP = 8;
  var MIN_DOCK_WIDTH = 480;
  function getDockInsets(dock, panels2, pageWidth, margins) {
    let { left, right } = margins;
    for (const panel of panels2) {
      if (!panel.width || !panel.height) continue;
      if (panel.bottom <= dock.top || panel.top >= dock.bottom) continue;
      const onLeft = panel.left + panel.width / 2 < pageWidth / 2;
      const nextLeft = onLeft ? Math.max(left, panel.right + GAP) : left;
      const nextRight = onLeft ? right : Math.max(right, pageWidth - panel.left + GAP);
      if (pageWidth - nextLeft - nextRight < MIN_DOCK_WIDTH) continue;
      left = nextLeft;
      right = nextRight;
    }
    return { left: left > margins.left ? Math.round(left) : null, right: right > margins.right ? Math.round(right) : null };
  }
  function keepDockClearOfPanels(root) {
    let frame = 0;
    let stopped = false;
    const watched = /* @__PURE__ */ new Set();
    const margins = { left: 0, right: 0 };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => schedule());
    function measure() {
      frame = 0;
      if (stopped) return;
      const panels2 = getFloatingPanels();
      for (const panel of panels2.keys()) {
        if (watched.has(panel)) continue;
        watched.add(panel);
        observer?.observe(panel);
      }
      for (const panel of watched) {
        if (panels2.has(panel)) continue;
        watched.delete(panel);
        observer?.unobserve(panel);
      }
      const dock = root.getBoundingClientRect();
      if (!dock.height) {
        apply({ left: null, right: null });
        return;
      }
      const style = getComputedStyle(root);
      if (!root.style.left) margins.left = parseFloat(style.left) || 0;
      if (!root.style.right) margins.right = parseFloat(style.right) || 0;
      const floating = [...panels2].filter(([panel, open]) => panel.isConnected && panel.dataset.mode !== "inline" && open()).map(([panel]) => panel.getBoundingClientRect());
      apply(getDockInsets(dock, floating, document.documentElement.clientWidth, margins));
    }
    function apply(insets) {
      const left = insets.left === null ? "" : `${insets.left}px`;
      const right = insets.right === null ? "" : `${insets.right}px`;
      if (root.style.left !== left) root.style.left = left;
      if (root.style.right !== right) root.style.right = right;
    }
    function schedule() {
      if (stopped || frame) return;
      frame = requestAnimationFrame(measure);
    }
    observer?.observe(root);
    const stopPanels = subscribeFloatingPanels(schedule);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      stopped = true;
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      stopPanels();
      window.removeEventListener("resize", schedule);
      watched.clear();
      apply({ left: null, right: null });
    };
  }

  // src/vanilla/timeline/model.ts
  var DRAG_THRESHOLD_PX = 3;
  var MAJOR_TICK_TARGET_PX = 140;
  var MILLISECOND_STEP = 1e-3;
  var SECOND_TICK_STEPS = [
    1e-3,
    2e-3,
    5e-3,
    0.01,
    0.02,
    0.05,
    0.1,
    0.2,
    0.5,
    1,
    2,
    5,
    10,
    15,
    30,
    60,
    120,
    300,
    600
  ];
  var MIN_TIMELINE_MAX_ZOOM = 8;
  var PLAYHEAD_FLAG_WIDTH = 52;
  var PLAYHEAD_FLAG_EDGE_OVERHANG = 1;
  var POPOVER_WIDTH = 280;
  var ZOOM_DRAG_DISTANCE = 180;
  var DEFAULT_DOCK_MAX_HEIGHT = 400;
  var MIN_BAR_WIDTH = 14;
  var BAR_LABEL_MIN_WIDTH = 56;
  var SEGMENT_LABEL_MIN_WIDTH = 52;
  var MAX_GHOST_CYCLES = 256;
  function clampViewStart(start, duration, visibleDuration) {
    return clamp2(start, 0, Math.max(0, duration - visibleDuration));
  }
  function maxTimelineZoom(duration, laneWidth) {
    const millisecondReadableZoom = laneWidth > 0 && duration > 0 ? MAJOR_TICK_TARGET_PX * duration / (MILLISECOND_STEP * 10 * laneWidth) : MIN_TIMELINE_MAX_ZOOM;
    return Math.max(MIN_TIMELINE_MAX_ZOOM, millisecondReadableZoom);
  }
  function resolveDockView(zoom, viewStart, duration, laneWidth) {
    const maxZoom = maxTimelineZoom(duration, laneWidth);
    const safeZoom = clamp2(zoom, 1, maxZoom);
    const visibleDuration = duration > 0 ? duration / safeZoom : duration;
    const safeViewStart = clampViewStart(viewStart, duration, visibleDuration);
    return {
      zoom: safeZoom,
      viewStart: safeViewStart,
      duration,
      laneWidth,
      viewEnd: safeViewStart + visibleDuration,
      visibleDuration,
      pxPerSecond: visibleDuration > 0 && laneWidth > 0 ? laneWidth / visibleDuration : 0,
      maxZoom
    };
  }
  function sameDockView(a, b) {
    return a.zoom === b.zoom && a.viewStart === b.viewStart && a.duration === b.duration && a.laneWidth === b.laneWidth;
  }
  function centeredViewStart(time, view) {
    if (view.zoom <= 1 || view.duration <= 0) return null;
    const windowDuration = view.duration / view.zoom;
    return clampViewStart(time - windowDuration / 2, view.duration, windowDuration);
  }
  function timeAtPointer(clientX, rect, start, duration) {
    return clamp2(start + (clientX - rect.left) / rect.width * duration, start, start + duration);
  }
  function dragZoomAnchor(clientX, rect, view) {
    const ratio = clamp2((clientX - rect.left) / rect.width, 0, 1);
    return { zoom: view.zoom, viewStart: view.viewStart, ratio, time: view.viewStart + ratio * view.visibleDuration };
  }
  function zoomTimelineFromDrag(dx, anchor2, duration, maxZoom) {
    const zoom = clamp2(anchor2.zoom * Math.exp(dx / ZOOM_DRAG_DISTANCE), 1, maxZoom);
    const visibleDuration = duration / zoom;
    return { zoom, viewStart: clampViewStart(anchor2.time - anchor2.ratio * visibleDuration, duration, visibleDuration) };
  }
  function computeTimelineTicks(view) {
    const { zoom, viewStart, viewEnd, duration, pxPerSecond } = view;
    const rawStep = pxPerSecond > 0 ? MAJOR_TICK_TARGET_PX / pxPerSecond : 1;
    const adaptiveMajorStep = SECOND_TICK_STEPS.find((step) => step >= rawStep) ?? SECOND_TICK_STEPS[SECOND_TICK_STEPS.length - 1];
    const majorStep = zoom < 1.5 && duration >= 1 ? Math.max(1, adaptiveMajorStep) : adaptiveMajorStep;
    const fineTickStep = majorStep / 10;
    const major = [];
    const medium = [];
    const fine = [];
    const firstMajorTick = Math.ceil((viewStart - 1e-6) / majorStep) * majorStep;
    for (let t = firstMajorTick; t <= viewEnd + 1e-6; t += majorStep) {
      major.push(Number(t.toFixed(4)));
    }
    const firstFineIndex = Math.ceil((viewStart - 1e-6) / fineTickStep);
    const lastFineIndex = Math.floor((viewEnd + 1e-6) / fineTickStep);
    for (let index = firstFineIndex; index <= lastFineIndex; index++) {
      if (index % 10 === 0) continue;
      const tick = Number((index * fineTickStep).toFixed(6));
      if (index % 5 === 0) medium.push(tick);
      else fine.push(tick);
    }
    return { majorStep, major, medium, fine };
  }
  function isPlayheadInView(time, view) {
    return view.pxPerSecond > 0 && view.laneWidth > 0 && isTimeInView(time, view.viewStart, view.viewEnd, view.pxPerSecond);
  }
  function playheadX(time, view) {
    return clamp2((time - view.viewStart) * view.pxPerSecond, 0, view.laneWidth);
  }
  function playheadFlagOffset(x, laneWidth) {
    const flagCenter = clamp2(
      x,
      PLAYHEAD_FLAG_WIDTH / 2 - PLAYHEAD_FLAG_EDGE_OVERHANG,
      laneWidth - PLAYHEAD_FLAG_WIDTH / 2 + PLAYHEAD_FLAG_EDGE_OVERHANG
    );
    return flagCenter - x;
  }
  function playheadEdge(flagOffset) {
    return flagOffset > 0.5 ? "start" : flagOffset < -0.5 ? "end" : "center";
  }
  function clipBarModel(clip, stat) {
    const composite = Boolean(clip.tracks?.length);
    return {
      clip,
      at: stat.at,
      duration: stat.duration,
      loop: stat.loop,
      steps: clip.stepKeys?.length ? stat.tracks[0]?.steps : void 0,
      fixedDuration: composite ? true : stat.isPhysics,
      composite,
      baseAt: 0,
      delayMode: false
    };
  }
  function trackBarModel(clip, trackRef, stat) {
    const track = stat.tracks.find((candidate) => candidate.prop === trackRef.prop);
    if (!track) return null;
    return {
      clip: {
        key: `${clip.key}.${trackRef.prop}`,
        label: `${clip.label} \xB7 ${formatLabel(trackRef.prop)}`,
        color: clip.color,
        loop: clip.loop,
        group: clip.group,
        stepKeys: trackRef.stepKeys
      },
      at: stat.at + track.delay,
      duration: track.duration,
      loop: stat.loop,
      steps: trackRef.stepKeys?.length ? track.steps : void 0,
      fixedDuration: !trackRef.stepKeys?.length && track.steps[0]?.isPhysics === true,
      composite: false,
      baseAt: stat.at,
      delayMode: true
    };
  }
  function buildRowModels(clips, collapsedGroups, expandedTracks, statFor) {
    const rows = [];
    let lastGroup;
    for (const clip of clips) {
      if (clip.group !== lastGroup) {
        lastGroup = clip.group;
        if (clip.group) {
          const collapsed = collapsedGroups.has(clip.group);
          rows.push({
            key: `group:${clip.group}`,
            kind: "group",
            label: formatLabel(clip.group),
            grouped: false,
            group: clip.group,
            disclosure: { open: !collapsed, title: collapsed ? "Expand layer" : "Collapse layer" }
          });
        }
      }
      if (clip.group && collapsedGroups.has(clip.group)) continue;
      const stat = statFor(clip);
      const bar = clipBarModel(clip, stat);
      const tracksOpen = bar.composite && expandedTracks.has(clip.key);
      rows.push({
        key: clip.key,
        kind: "clip",
        label: clip.label,
        grouped: Boolean(clip.group),
        source: clip,
        stat,
        disclosure: bar.composite ? { open: tracksOpen, title: tracksOpen ? "Collapse properties" : "Expand properties" } : void 0,
        bar
      });
      if (!tracksOpen) continue;
      for (const trackRef of clip.tracks ?? []) {
        const trackBar = trackBarModel(clip, trackRef, stat);
        if (!trackBar) continue;
        rows.push({
          key: trackBar.clip.key,
          kind: "track",
          label: formatLabel(trackRef.prop),
          grouped: Boolean(clip.group),
          source: clip,
          stat,
          bar: trackBar
        });
      }
    }
    return rows;
  }
  function barTexts({ clip, at: at2, duration, loop, fixedDuration, composite, delayMode }) {
    const looping = loop === "repeat" && duration > 0;
    const durationText = `${fixedDuration && !composite ? "~" : ""}${formatSeconds(duration)}`;
    const title = composite ? `${clip.label} \u2014 composite of its property tracks${looping ? " \xB7 repeats through timeline" : ""} \xB7 click to expand` : `${clip.label} \u2014 ${formatSeconds(at2)} for ${durationText}${fixedDuration ? " (duration set by spring physics)" : ""}${looping ? " \xB7 repeats through timeline" : ""}${delayMode ? " \xB7 drag to phase-shift" : ""}`;
    return { durationText, title, looping, resizable: duration > 0 && !fixedDuration && !composite };
  }
  function computeGhostCycles(at2, duration, view) {
    const cycles = [];
    if (duration <= 0) return cycles;
    const firstGhostIndex = Math.max(1, Math.floor((view.viewStart - at2) / duration));
    for (let offset = 0; offset < MAX_GHOST_CYCLES; offset++) {
      const index = firstGhostIndex + offset;
      const start = at2 + duration * index;
      if (start >= view.duration - 1e-6 || start > view.viewEnd) break;
      cycles.push({ start, duration: Math.min(duration, view.duration - start), index });
    }
    return cycles;
  }
  function placeClipPopover(anchor2, naturalHeight, viewport2) {
    const viewportRight = viewport2.offsetLeft + viewport2.width;
    const viewportBottom = viewport2.offsetTop + viewport2.height;
    const width = Math.min(POPOVER_WIDTH, Math.max(220, viewport2.width - 24));
    const left = clamp2(
      anchor2.left + anchor2.width / 2 - width / 2,
      viewport2.offsetLeft + 12,
      Math.max(viewport2.offsetLeft + 12, viewportRight - width - 12)
    );
    const spaceAbove = Math.max(0, anchor2.top - viewport2.offsetTop - 22);
    const spaceBelow = Math.max(0, viewportBottom - anchor2.bottom - 22);
    const above = naturalHeight === 0 ? spaceAbove >= spaceBelow : naturalHeight <= spaceAbove || naturalHeight > spaceBelow && spaceAbove >= spaceBelow;
    const maxHeight = above ? spaceAbove : spaceBelow;
    const renderedHeight = Math.min(naturalHeight || maxHeight, maxHeight);
    const top = clamp2(
      above ? anchor2.top - 10 - renderedHeight : anchor2.bottom + 10,
      viewport2.offsetTop + 12,
      Math.max(viewport2.offsetTop + 12, viewportBottom - renderedHeight - 12)
    );
    return { left, top, width, maxHeight, above };
  }

  // src/vanilla/timeline/clip.ts
  function setFlag(node, name, on) {
    if (on) node.dataset[name] = "";
    else delete node.dataset[name];
  }
  var px = (value) => `${value}px`;
  function mountClipBar(lane, host) {
    const node = element("div", "dialkit-timeline-clip");
    node.tabIndex = 0;
    node.setAttribute("role", "button");
    lane.append(node);
    const infinity = element("span", "dialkit-timeline-loop-infinity", "\u221E");
    infinity.setAttribute("aria-hidden", "true");
    infinity.title = "Repeats indefinitely";
    let model;
    let texts;
    let stop = null;
    let gone = false;
    let shape = "";
    let selected = false;
    let selectedStep;
    let segments = [];
    let boundaries = [];
    let durationLabel;
    const ghosts = [];
    const edge = (side) => {
      const handle = element("div", "dialkit-timeline-clip-handle");
      handle.dataset.edge = side;
      node.append(handle);
    };
    function buildShape(steps) {
      const next = `${model.composite}|${texts.resizable}|${steps?.map((step) => `${step.key}:${step.isPhysics}`).join(",") ?? ""}`;
      if (next === shape) return;
      shape = next;
      node.replaceChildren();
      segments = [];
      boundaries = [];
      durationLabel = void 0;
      if (steps?.length && !model.composite) {
        segments = steps.map((step) => {
          const segment = element("div", "dialkit-timeline-clip-segment");
          if (step.key !== null) segment.dataset.step = step.key;
          const label = element("span", "dialkit-timeline-clip-duration");
          segment.append(label);
          node.append(segment);
          return { node: segment, label };
        });
        boundaries = steps.map((step, index) => {
          if (step.isPhysics) return void 0;
          const handle = element("div", "dialkit-timeline-clip-handle");
          handle.dataset.boundary = String(index);
          node.append(handle);
          return handle;
        });
        if (!steps[0].isPhysics) edge("start");
        return;
      }
      if (texts.resizable) edge("start");
      durationLabel = element("span", "dialkit-timeline-clip-duration");
      node.append(durationLabel);
      if (texts.resizable) edge("end");
    }
    function layoutGhosts(view) {
      const { at: at2, duration, steps, clip } = model;
      const cycles = texts.looping ? computeGhostCycles(at2, duration, view) : [];
      cycles.forEach((cycle, index) => {
        let ghost = ghosts[index];
        if (!ghost) {
          ghost = element("div", "dialkit-timeline-clip-ghost");
          ghost.setAttribute("aria-hidden", "true");
          lane.insertBefore(ghost, node);
          ghosts.push(ghost);
        }
        ghost.style.left = px((cycle.start - view.viewStart) * view.pxPerSecond + 1);
        ghost.style.width = px(Math.max(1, cycle.duration * view.pxPerSecond - 2));
        ghost.style.background = clip.color;
        setFlag(ghost, "steps", Boolean(steps?.length));
        while (ghost.children.length > (steps?.length ?? 0)) ghost.lastElementChild.remove();
        steps?.forEach((step, stepIndex) => {
          const segment = ghost.children[stepIndex] ?? ghost.appendChild(element("span", "dialkit-timeline-clip-ghost-segment"));
          segment.style.width = px(step.duration * view.pxPerSecond);
        });
      });
      ghosts.splice(cycles.length).forEach((ghost) => ghost.remove());
    }
    function layout() {
      const view = host.view();
      const { at: at2, duration, steps } = model;
      const width = Math.max(duration * view.pxPerSecond, MIN_BAR_WIDTH);
      layoutGhosts(view);
      node.style.left = px((at2 - view.viewStart) * view.pxPerSecond);
      node.style.width = px(width);
      let offset = 0;
      segments.forEach((segment, index) => {
        const step = steps[index];
        const segmentWidth = step.duration * view.pxPerSecond;
        segment.node.style.width = px(segmentWidth);
        segment.label.style.display = segmentWidth > SEGMENT_LABEL_MIN_WIDTH ? "" : "none";
        offset += step.duration;
        const boundary = boundaries[index];
        if (boundary) boundary.style.left = px(offset * view.pxPerSecond - 4);
      });
      if (durationLabel) durationLabel.style.display = width > BAR_LABEL_MIN_WIDTH ? "" : "none";
    }
    function markSelected() {
      setFlag(node, "selected", selected);
      segments.forEach((segment, index) => setFlag(segment.node, "selected", selected && selectedStep === model.steps?.[index]?.key));
    }
    node.addEventListener("keydown", (event) => pressClipFromKey(event, () => host.onPress(model.clip, node)));
    node.addEventListener("pointerdown", (event) => {
      if (event.shiftKey) return;
      event.stopPropagation();
      if (stop) return;
      stop = startClipDrag(event, node, {
        timelineId: host.timelineId,
        clipKey: model.clip.key,
        at: model.at,
        duration: model.duration,
        steps: model.steps,
        fixedDuration: model.fixedDuration,
        baseAt: model.baseAt,
        delayMode: model.delayMode,
        getScale: () => {
          const view = host.view();
          return { pxPerSecond: view.pxPerSecond, timelineDuration: view.duration };
        },
        onDragStart() {
          setFlag(node, "dragging", true);
          host.onDragStart();
        },
        onClick(stepKey, anchor2) {
          if (!gone) host.onPress(model.clip, anchor2, stepKey);
        },
        onEnd() {
          stop = null;
          setFlag(node, "dragging", false);
        }
      });
    });
    return {
      setModel(next) {
        const previous = model;
        model = next;
        texts = barTexts(next);
        const { clip, steps, composite } = next;
        if (previous?.clip.key !== clip.key) node.dataset.clipKey = clip.key;
        if (previous?.clip.label !== clip.label) node.setAttribute("aria-label", `Edit ${clip.label}`);
        if (node.title !== texts.title) node.title = texts.title;
        if (previous?.clip.color !== clip.color || previous.composite !== composite) node.style.background = composite ? `${clip.color}80` : clip.color;
        setFlag(node, "steps", Boolean(steps?.length));
        setFlag(node, "composite", composite);
        buildShape(steps);
        segments.forEach((segment, index) => {
          const text = formatSeconds(steps[index].duration);
          if (segment.label.textContent !== text) segment.label.textContent = text;
        });
        if (durationLabel && durationLabel.textContent !== texts.durationText) durationLabel.textContent = texts.durationText;
        if (!texts.looping) infinity.remove();
        else if (!infinity.isConnected) lane.append(infinity);
        layout();
        markSelected();
      },
      layout,
      setSelected(next, stepKey) {
        if (selected === next && selectedStep === stepKey) return;
        selected = next;
        selectedStep = stepKey;
        markSelected();
      },
      destroy() {
        gone = true;
        stop?.(false);
        ghosts.forEach((ghost) => ghost.remove());
        infinity.remove();
        node.remove();
      }
    };
  }

  // src/vanilla/timeline/popover.ts
  function readViewport() {
    const visual = window.visualViewport;
    return {
      width: visual?.width ?? window.innerWidth,
      height: visual?.height ?? window.innerHeight,
      offsetLeft: visual?.offsetLeft ?? 0,
      offsetTop: visual?.offsetTop ?? 0
    };
  }
  function mountClipPopover(options) {
    const root = element("div", "dialkit-root");
    root.dataset.theme = options.theme;
    const popup = element("div", "dialkit-timeline-popover");
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", `Edit ${options.title}`);
    const header = element("div", "dialkit-timeline-popover-header");
    const close = element("button", "dialkit-timeline-popover-close");
    close.title = "Close editor";
    close.setAttribute("aria-label", close.title);
    close.append(icon(ICON_CLOSE));
    close.addEventListener("click", options.onDismiss);
    header.append(element("span", "dialkit-timeline-popover-title", options.title), close);
    const body = element("div", "dialkit-timeline-popover-body");
    popup.append(header, body);
    root.append(popup);
    options.container.append(root);
    const renderer = mountControlRenderer(body, options.props());
    let anchor2 = options.anchor;
    let naturalHeight = 0;
    let destroyed = false;
    const place = () => {
      const placement = placeClipPopover(anchor2, naturalHeight, readViewport());
      popup.style.left = `${placement.left}px`;
      popup.style.top = `${placement.top}px`;
      popup.style.width = `${placement.width}px`;
      popup.style.maxHeight = `${placement.maxHeight}px`;
      popup.style.visibility = naturalHeight > 0 ? "visible" : "hidden";
      popup.dataset.placement = placement.above ? "above" : "below";
    };
    const measure = () => {
      if (destroyed) return;
      naturalHeight = popup.scrollHeight + 2;
      place();
    };
    const follow = () => {
      const next = options.locate();
      if (!next) return;
      anchor2 = next;
      place();
    };
    place();
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    const onPointerDown = (event) => {
      const target = eventOrigin(event);
      if (eventWithin(event, popup) || isFloatingControlTarget(target)) return;
      if (target?.closest(".dialkit-timeline-clip, .dialkit-timeline-label")) return;
      options.onClose();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) options.onDismiss();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    close.focus({ preventScroll: true });
    return {
      element: popup,
      follow,
      update() {
        const next = options.props();
        popup.style.display = next.controls.length ? "" : "none";
        renderer.update(next);
      },
      setTheme(theme) {
        root.dataset.theme = theme;
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        observer.disconnect();
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("scroll", follow, true);
        window.removeEventListener("resize", follow);
        window.visualViewport?.removeEventListener("resize", place);
        window.visualViewport?.removeEventListener("scroll", place);
        renderer.destroy();
        root.remove();
      }
    };
  }

  // src/vanilla/timeline/section.ts
  function setFlag2(node, name, on) {
    if (on) node.dataset[name] = "";
    else delete node.dataset[name];
  }
  function controlAt(panelId, path) {
    const panel = DialStore.getPanel(panelId);
    return panel ? findControl(panel.controls, path) : null;
  }
  function editorExclusions(clip) {
    return /* @__PURE__ */ new Set([...clip.stepKeys ?? [], ...clip.tracks?.map((track) => track.prop) ?? []]);
  }
  function editorControls(panelId, path, exclude) {
    return controlAt(panelId, path)?.children?.filter((control) => {
      const childKey = control.path.slice(path.length + 1);
      return childKey !== "at" && childKey !== "duration" && !exclude?.has(childKey);
    }) ?? [];
  }
  var NO_CLIPS = /* @__PURE__ */ new Set();
  function mountTimelineSection(dock, initial, defaultOpen, host) {
    let meta = initial;
    let id = meta.id;
    let open = defaultOpen;
    let hidden = false;
    let destroyed = false;
    let zoom = 1;
    let viewStart = 0;
    let laneWidth = 0;
    let view = resolveDockView(zoom, viewStart, meta.duration, laneWidth);
    let drawnView = null;
    const collapsedGroups = /* @__PURE__ */ new Set();
    const expandedTracks = /* @__PURE__ */ new Set();
    let revision = currentRevision(id);
    let panel = DialStore.getPanel(id);
    const stats = /* @__PURE__ */ new Map();
    const rows = /* @__PURE__ */ new Map();
    let editor = null;
    let selectedKey;
    const section = element("div", "dialkit-timeline-section");
    const header = element("div", "dialkit-timeline-header");
    const identity = element("div", "dialkit-timeline-identity");
    const title = element("span", "dialkit-timeline-title", meta.name);
    identity.append(title);
    const overview = element("div", "dialkit-timeline-overview");
    overview.title = "Drag to scrub the full timeline";
    const overviewViewport = element("div", "dialkit-timeline-overview-viewport");
    const overviewProgress = element("div", "dialkit-timeline-overview-progress");
    const overviewPlayhead = element("div", "dialkit-timeline-overview-playhead");
    overview.append(overviewViewport, overviewProgress, overviewPlayhead);
    const actions = element("div", "dialkit-timeline-actions");
    let playing = TimelineStore.getTransport(id).playing;
    let time = TimelineStore.getTransport(id).time;
    const play = element("button", "dialkit-toolbar-add");
    const playIcon = createPlayPauseMorph(play, playing ? "pause" : "play");
    play.addEventListener("click", () => playing ? TimelineStore.pause(id) : TimelineStore.play(id));
    const rewind = element("button", "dialkit-toolbar-add");
    rewind.title = "Rewind to start";
    rewind.setAttribute("aria-label", "Rewind");
    const rewindIcon = icon(ICON_REWIND);
    rewindIcon.setAttribute("fill", "currentColor");
    rewindIcon.setAttribute("stroke-width", "2");
    rewind.append(rewindIcon);
    rewind.addEventListener("click", () => {
      setView(zoom, 0);
      TimelineStore.seek(id, 0);
    });
    actions.append(play, rewind);
    let presetSignature = "";
    const presetProps = () => ({ panelId: id, presets: DialStore.getPresets(id), activePresetId: DialStore.getActivePresetId(id) });
    const presets = mountPresetManager(actions, presetProps());
    const sourceActionsHost = element("span", "dialkit-actions-host");
    actions.append(sourceActionsHost);
    const sourceActionsProps = () => ({
      panelId: id,
      hookName: host.hookName(),
      normalizeCopy: (stored) => normalizeTimelineValuesForCopy(stored, meta.clips),
      layout: "dock"
    });
    const sourceActions = mountSourceActions(sourceActionsHost, sourceActionsProps());
    const reset = element("button", "dialkit-timeline-reset");
    reset.title = "Reset timeline to original values";
    reset.setAttribute("aria-label", "Reset timeline");
    const resetIcon = icon(ICON_RESET, "dialkit-reset-icon");
    reset.append(resetIcon);
    let turns = 0;
    reset.addEventListener("click", () => {
      const defaults = DialStore.getDefaults(id);
      if (!defaults) return;
      resetIcon.style.transform = `rotate(${--turns * 360}deg)`;
      DialStore.updateValues(id, defaults);
    });
    const stopPresses = [pressable(play), pressable(rewind), pressable(reset)];
    actions.append(reset);
    const collapse = element("button", "dialkit-timeline-chevron");
    collapse.append(icon(ICON_CHEVRON));
    collapse.addEventListener("click", () => setOpen(!open));
    actions.append(collapse);
    header.append(identity, overview, actions);
    const body = element("div", "dialkit-timeline-body");
    const grid = element("div", "dialkit-timeline-grid");
    const rulerRow = element("div", "dialkit-timeline-row dialkit-timeline-ruler-row");
    const ruler = element("div", "dialkit-timeline-ruler");
    ruler.title = "Drag to seek \xB7 Option-drag or Cmd-scroll to zoom \xB7 Shift-drag to reset zoom";
    rulerRow.append(element("div", "dialkit-timeline-label"), ruler);
    const playhead = element("div", "dialkit-timeline-playhead-control");
    playhead.style.display = "none";
    playhead.tabIndex = 0;
    playhead.setAttribute("role", "slider");
    playhead.setAttribute("aria-label", "Timeline current time");
    playhead.setAttribute("aria-valuemin", "0");
    playhead.setAttribute("aria-valuemax", String(meta.duration));
    playhead.title = "Drag to scrub the timeline";
    const flag = element("div", "dialkit-timeline-playhead-flag");
    const flagText = document.createTextNode("");
    flag.append(flagText);
    const flagAnchor = element("div", "dialkit-timeline-playhead-anchor");
    flagAnchor.append(flag);
    playhead.append(element("div", "dialkit-timeline-playhead-stem"), flagAnchor);
    grid.append(rulerRow, playhead);
    const scrollRow = element("div", "dialkit-timeline-scroll-row");
    scrollRow.style.display = "none";
    const scroller = element("div", "dialkit-timeline-horizontal-scroll");
    scroller.setAttribute("aria-label", "Timeline horizontal scroll");
    const scrollSpacer = element("div");
    scroller.append(scrollSpacer);
    scrollRow.append(element("div", "dialkit-timeline-label"), scroller);
    body.append(grid, scrollRow);
    section.append(header, body);
    dock.append(section);
    let holdPaint = false;
    let playheadShown = false;
    let paintedX = NaN;
    let paintedFlagOffset = NaN;
    let paintedEdge = "";
    let paintedClock = "";
    let paintedTime = NaN;
    let paintedPercent = NaN;
    function paintPlayhead() {
      const visible = isPlayheadInView(time, view);
      if (visible !== playheadShown) {
        playheadShown = visible;
        playhead.style.display = visible ? "" : "none";
      }
      if (!visible) return;
      const x = playheadX(time, view);
      if (x !== paintedX) {
        paintedX = x;
        playhead.style.left = `calc(var(--dial-timeline-label-w) + ${x}px)`;
      }
      const flagOffset = playheadFlagOffset(x, view.laneWidth);
      if (flagOffset !== paintedFlagOffset) {
        paintedFlagOffset = flagOffset;
        playhead.style.setProperty("--dial-timeline-playhead-flag-offset", `${flagOffset}px`);
        const edge = playheadEdge(flagOffset);
        if (edge !== paintedEdge) playhead.dataset.edge = paintedEdge = edge;
      }
      const clock = time.toFixed(2);
      if (clock !== paintedClock) flagText.data = paintedClock = clock;
      if (time !== paintedTime) {
        paintedTime = time;
        playhead.setAttribute("aria-valuenow", String(time));
      }
    }
    function paintOverview() {
      const percent = meta.duration > 0 ? time / meta.duration * 100 : 0;
      if (percent === paintedPercent) return;
      paintedPercent = percent;
      overviewProgress.style.width = overviewPlayhead.style.left = `${percent}%`;
    }
    function paintTime() {
      if (hidden || holdPaint) return;
      if (open) paintPlayhead();
      else paintOverview();
    }
    function renderPlaying() {
      const label = playing ? "Pause" : "Play";
      play.title = label;
      play.setAttribute("aria-label", label);
      playIcon.set(playing ? "pause" : "play");
    }
    function onTransport() {
      if (destroyed || !TimelineStore.getTimeline(id)) return;
      const transport = TimelineStore.getTransport(id);
      if (transport.playing !== playing) {
        playing = transport.playing;
        renderPlaying();
      }
      if (transport.time !== time) {
        time = transport.time;
        paintTime();
      }
    }
    const tickPool = { fine: [], medium: [], major: [] };
    function placeTicks(pool, times, create, next) {
      while (pool.length > times.length) pool.pop().node.remove();
      while (pool.length < times.length) {
        const tick = create();
        ruler.insertBefore(tick.node, next());
        pool.push(tick);
      }
      times.forEach((time2, index) => {
        const tick = pool[index];
        const left = (time2 - view.viewStart) * view.pxPerSecond;
        if (left !== tick.left) tick.node.style.left = `${tick.left = left}px`;
      });
    }
    function renderTicks() {
      const ticks = computeTimelineTicks(view);
      const minor = (className) => () => ({ node: element("div", `dialkit-timeline-tick ${className}`), left: NaN });
      placeTicks(tickPool.fine, ticks.fine, minor("dialkit-timeline-tick-fine"), () => tickPool.medium[0]?.node ?? tickPool.major[0]?.node ?? null);
      placeTicks(tickPool.medium, ticks.medium, minor("dialkit-timeline-tick-medium"), () => tickPool.major[0]?.node ?? null);
      placeTicks(tickPool.major, ticks.major, () => {
        const node = element("div", "dialkit-timeline-tick");
        const label = element("span", "dialkit-timeline-tick-label");
        node.append(label);
        return { node, label, left: NaN, text: "" };
      }, () => null);
      ticks.major.forEach((time2, index) => {
        const tick = tickPool.major[index];
        const text = formatRulerSeconds(time2, ticks.majorStep);
        if (text !== tick.text) tick.label.textContent = tick.text = text;
      });
    }
    let syncedScrollLeft = 0;
    let spacerWidth = NaN;
    let scrollRowShown = false;
    function renderScroller() {
      const zoomed = view.zoom > 1;
      if (zoomed !== scrollRowShown) {
        scrollRowShown = zoomed;
        scrollRow.style.display = zoomed ? "" : "none";
      }
      const width = view.laneWidth * view.zoom;
      if (width !== spacerWidth) {
        spacerWidth = width;
        scrollSpacer.style.width = `${width}px`;
      }
      if (!zoomed || view.pxPerSecond <= 0) return;
      const scrollLeft = view.viewStart * view.pxPerSecond;
      if (Math.abs(scroller.scrollLeft - scrollLeft) > 0.5) scroller.scrollLeft = scrollLeft;
      syncedScrollLeft = scroller.scrollLeft;
    }
    function renderOverviewViewport() {
      const left = view.duration > 0 ? view.viewStart / view.duration * 100 : 0;
      const width = view.duration > 0 ? (view.viewEnd - view.viewStart) / view.duration * 100 : 100;
      overviewViewport.style.left = `${left}%`;
      overviewViewport.style.width = `${width}%`;
      setFlag2(overviewViewport, "zoomed", width < 99.999);
    }
    function renderView() {
      if (!open) {
        renderOverviewViewport();
        paintTime();
        return;
      }
      if (drawnView && sameDockView(drawnView, view)) return;
      drawnView = view;
      renderTicks();
      rows.forEach((row) => row.bar()?.layout());
      renderScroller();
      paintTime();
      editor?.popover.follow();
    }
    function setView(nextZoom, nextViewStart) {
      const next = resolveDockView(nextZoom, nextViewStart, meta.duration, laneWidth);
      zoom = next.zoom;
      viewStart = next.viewStart;
      if (sameDockView(next, view)) return;
      view = next;
      renderView();
    }
    const centerViewAt = (target) => {
      const start = centeredViewStart(target, view);
      if (start !== null) setView(zoom, start);
    };
    const resetView = () => setView(1, 0);
    function setLaneWidth(width) {
      if (width <= 0 || width === laneWidth) return;
      laneWidth = width;
      setView(zoom, viewStart);
    }
    const laneObserver = new ResizeObserver((entries) => {
      if (open) setLaneWidth(entries[entries.length - 1].contentRect.width);
    });
    laneObserver.observe(ruler);
    const barHost = {
      timelineId: () => id,
      view: () => view,
      onPress: handleBarPress,
      onDragStart: closeEditor
    };
    function statFor(clip) {
      const compiled = compiledClipFor(meta.clips, revision.values, clip);
      if (compiled) return compiled;
      const cached = stats.get(clip.key);
      if (cached?.clip === clip) return cached.stat;
      const stat = computeClipStaticFromValues(revision.values, clip, meta.duration);
      stats.set(clip.key, { clip, stat });
      return stat;
    }
    function mountRow(kind) {
      const root = element("div", kind === "group" ? "dialkit-timeline-row dialkit-timeline-group-row" : kind === "track" ? "dialkit-timeline-row dialkit-timeline-track-row" : "dialkit-timeline-row");
      const caption = element("div", "dialkit-timeline-label");
      const text = document.createTextNode("");
      if (kind === "group") {
        const name = element("span");
        name.append(text);
        caption.append(name);
      } else caption.append(text);
      const lane = element("div", "dialkit-timeline-lane");
      root.append(caption, lane);
      let model;
      let toggle;
      let bar;
      return {
        root,
        kind,
        model: () => model,
        bar: () => bar,
        update(next) {
          const previous = model;
          model = next;
          if (previous?.grouped !== next.grouped) setFlag2(root, "grouped", next.grouped);
          if (previous?.label !== next.label) text.data = next.label;
          if (next.disclosure) {
            if (!toggle) {
              toggle = element("button", "dialkit-timeline-group-toggle");
              toggle.append(icon(ICON_CHEVRON));
              toggle.addEventListener("click", (event) => {
                event.stopPropagation();
                if (model?.group) toggleGroup(model.group);
                else if (model?.source) toggleTracks(model.source.key);
              });
              caption.prepend(toggle);
            }
            if (previous?.disclosure?.title !== next.disclosure.title) {
              toggle.title = next.disclosure.title;
              toggle.setAttribute("aria-label", next.disclosure.title);
            }
            if (previous?.disclosure?.open !== next.disclosure.open) {
              toggle.setAttribute("aria-expanded", String(next.disclosure.open));
              toggle.dataset.open = String(next.disclosure.open);
            }
          } else if (toggle) {
            toggle.remove();
            toggle = void 0;
          }
          if (next.bar) {
            const fresh = !bar;
            bar ?? (bar = mountClipBar(lane, barHost));
            if (fresh || previous?.stat !== next.stat || previous?.source !== next.source) bar.setModel(next.bar);
          } else if (bar) {
            bar.destroy();
            bar = void 0;
          }
        },
        destroy() {
          bar?.destroy();
          root.remove();
        }
      };
    }
    function updateRows(changed) {
      for (const key of changed) {
        const clip = rows.get(key)?.model()?.source;
        if (!clip) continue;
        for (const model of buildRowModels([clip], collapsedGroups, expandedTracks, statFor)) {
          if (model.source) rows.get(model.key)?.update(model);
        }
      }
    }
    function syncRows() {
      const rowModels = buildRowModels(meta.clips, collapsedGroups, expandedTracks, statFor);
      const kinds = new Map(rowModels.map((model) => [model.key, model.kind]));
      for (const [key, row] of rows) {
        if (kinds.get(key) === row.kind) continue;
        row.destroy();
        rows.delete(key);
      }
      let cursor = rulerRow;
      for (const model of rowModels) {
        let row = rows.get(model.key);
        if (!row) {
          row = mountRow(model.kind);
          rows.set(model.key, row);
        }
        row.update(model);
        if (cursor.nextElementSibling !== row.root) grid.insertBefore(row.root, cursor.nextElementSibling);
        cursor = row.root;
      }
      if (stats.size > meta.clips.length) {
        const live2 = new Set(meta.clips.map((clip) => clip.key));
        for (const key of stats.keys()) if (!live2.has(key)) stats.delete(key);
      }
      if (editor && !editorBar()) closeEditor();
      markSelection();
    }
    function toggleTracks(clipKey) {
      if (!expandedTracks.delete(clipKey)) expandedTracks.add(clipKey);
      syncRows();
    }
    function toggleGroup(group) {
      if (!collapsedGroups.delete(group)) collapsedGroups.add(group);
      syncRows();
    }
    function editorBar() {
      if (!editor || !open) return void 0;
      const { clip, stepKey } = editor;
      const model = rows.get(clip.key)?.model();
      if (!model?.bar) return void 0;
      return !stepKey || model.bar.steps?.some((step) => step.key === stepKey) ? model : void 0;
    }
    function markSelection() {
      const key = editor?.clip.key;
      if (selectedKey !== void 0 && selectedKey !== key) rows.get(selectedKey)?.bar()?.setSelected(false);
      selectedKey = key;
      if (key !== void 0) rows.get(key)?.bar()?.setSelected(true, editor.stepKey);
    }
    function closeEditor() {
      if (!editor) return;
      editor.popover.destroy();
      editor = null;
      markSelection();
    }
    function dismissEditor() {
      if (editor) returnFocusToClip(section, editor.clip.key);
      closeEditor();
    }
    function editorFields(clip, stepKey) {
      const path = stepKey ? `${clip.key}.${stepKey}` : clip.key;
      let controls = editorControls(id, path, stepKey ? void 0 : editorExclusions(clip));
      const from = stepKey && stepKey === clip.stepKeys?.[0] ? controlAt(id, `${clip.key}.from`) : null;
      if (from) {
        const toIndex = controls.findIndex((control) => control.path === `${path}.to`);
        controls = toIndex >= 0 ? [...controls.slice(0, toIndex), from, ...controls.slice(toIndex)] : [...controls, from];
      }
      const duration = controlAt(id, `${path}.duration`);
      const paths = [];
      function collect(items) {
        for (const item of items) {
          if (item.children) collect(item.children);
          else paths.push(item.path);
        }
      }
      collect(controls);
      if (duration) paths.push(duration.path);
      if (!stepKey && clip.stepKeys) {
        for (const key of clip.stepKeys) paths.push(`${clip.key}.${key}.duration`);
      }
      return { panel: DialStore.getPanel(id), controls, duration, paths };
    }
    function editorProps(clip, stepKey) {
      let fields = editorFields(clip, stepKey);
      const setDuration = (value) => {
        if (fields.duration) DialStore.updateValue(id, fields.duration.path, value);
      };
      return () => {
        if (fields.panel !== DialStore.getPanel(id)) fields = editorFields(clip, stepKey);
        const { controls, paths, duration } = fields;
        const stored = currentRevision(id).values;
        const visible = {};
        for (const path of paths) visible[path] = stored[path];
        const value = duration && stored[duration.path];
        return {
          panelId: id,
          controls,
          values: timelinePopoverDisplayValues(visible, clip.key, clip.stepKeys, stepKey),
          transitionDuration: duration?.type === "slider" && typeof value === "number" ? {
            value,
            onChange: setDuration,
            min: Math.max(TIMELINE_MIN_CLIP_DURATION, duration.min ?? 0),
            max: duration.max,
            step: duration.step
          } : void 0
        };
      };
    }
    function openEditor(clip, anchor2, stepKey) {
      const path = stepKey ? `${clip.key}.${stepKey}` : clip.key;
      if (!editorControls(id, path, stepKey ? void 0 : editorExclusions(clip)).length) return;
      const same = editor?.clip.key === clip.key && editor.stepKey === stepKey;
      closeEditor();
      if (same) return;
      host.onEditorOpen(api);
      const { left, top, right, bottom, width, height } = anchor2.getBoundingClientRect();
      const source = rows.get(clip.key)?.model()?.source?.key ?? clip.key;
      editor = {
        clip,
        stepKey,
        source,
        popover: mountClipPopover({
          container: getPopupContainer(section),
          theme: host.theme(),
          title: stepKey ? `${clip.label} \xB7 ${formatStepLabel(stepKey)}` : clip.label,
          anchor: { left, top, right, bottom, width, height },
          props: editorProps(clip, stepKey),
          locate: () => clipAnchorRect(section, clip.key, stepKey),
          onClose: closeEditor,
          onDismiss: dismissEditor
        })
      };
      markSelection();
    }
    function handleBarPress(clip, anchor2, stepKey) {
      if (!stepKey && clip.tracks?.length) toggleTracks(clip.key);
      else openEditor(clip, anchor2, stepKey);
    }
    function syncPresets() {
      const defaults = DialStore.getDefaults(id);
      const disabled = !defaults || !hasChanges(currentRevision(id), defaults);
      if (reset.disabled !== disabled) reset.disabled = disabled;
      const props = presetProps();
      let signature = `${props.activePresetId}|${DialStore.getBaseName(id)}`;
      for (const preset of props.presets) signature += `|${preset.id}:${preset.name}`;
      if (signature === presetSignature) return;
      presetSignature = signature;
      presets.update(props);
    }
    function takeValues() {
      const next = currentRevision(id);
      if (next === revision || !DialStore.getPanel(id)) return NO_CLIPS;
      const changed = changedClipKeys(meta.clips, revision, next);
      revision = next;
      changed.forEach((key) => stats.delete(key));
      return changed;
    }
    function onValues() {
      const nextPanel = DialStore.getPanel(id);
      if (destroyed || !nextPanel) return;
      const controlsChanged = nextPanel !== panel;
      panel = nextPanel;
      const changed = takeValues();
      updateRows(changed);
      syncPresets();
      if (editor && (controlsChanged || changed.has(editor.source))) editor.popover.update();
    }
    function scrubber() {
      let stop = null;
      return {
        start(event, handle, seek) {
          if (stop) return false;
          stop = startScrubGesture(id, event, handle, seek, () => {
            stop = null;
          });
          return stop !== null;
        },
        stop() {
          stop?.(false);
        }
      };
    }
    const scrubs = { playhead: scrubber(), overview: scrubber(), ruler: scrubber(), track: scrubber() };
    let stopZoom = null;
    function scrubLane(event, scrub, handle) {
      const rect = ruler.getBoundingClientRect();
      if (rect.width <= 0) return false;
      const shouldReset = event.shiftKey;
      const start = shouldReset ? 0 : view.viewStart;
      const span = shouldReset ? meta.duration : view.visibleDuration;
      const started = scrub.start(event, handle, (clientX) => TimelineStore.seek(id, timeAtPointer(clientX, rect, start, span)));
      if (started && shouldReset) resetView();
      return started;
    }
    playhead.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      scrubLane(event, scrubs.playhead, null);
    });
    playhead.addEventListener("keydown", (event) => {
      holdPaint = true;
      try {
        seekFromKey(id, event, { start: view.viewStart, end: view.viewEnd, pxPerSecond: view.pxPerSecond, reveal: centerViewAt });
      } finally {
        holdPaint = false;
      }
      paintTime();
    });
    overview.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const rect = overview.getBoundingClientRect();
      const duration = meta.duration;
      scrubs.overview.start(event, overview, (clientX) => {
        if (rect.width <= 0 || duration <= 0) return;
        const target = timeAtPointer(clientX, rect, 0, duration);
        TimelineStore.seek(id, target);
        centerViewAt(target);
      });
    });
    ruler.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.altKey) {
        scrubLane(event, scrubs.ruler, ruler);
        return;
      }
      const rect = ruler.getBoundingClientRect();
      if (rect.width <= 0 || stopZoom) return;
      const pointerX = event.clientX;
      const anchor2 = dragZoomAnchor(pointerX, rect, view);
      let moved = false;
      stopZoom = startPointerGesture(event, ruler, {
        move(next) {
          if (meta.duration <= 0) return;
          const dx = next.clientX - pointerX;
          if (!moved && Math.abs(dx) <= DRAG_THRESHOLD_PX) return;
          moved = true;
          const target = zoomTimelineFromDrag(dx, anchor2, meta.duration, view.maxZoom);
          setView(target.zoom, target.viewStart);
        },
        end(cancelled) {
          stopZoom = null;
          if (cancelled && moved) setView(anchor2.zoom, anchor2.viewStart);
        }
      });
    });
    body.addEventListener("pointerdown", (event) => {
      const target = event.target;
      if (target.closest(".dialkit-timeline-label, .dialkit-timeline-scroll-row, button")) return;
      if (!event.shiftKey && target.closest(".dialkit-timeline-clip")) return;
      event.preventDefault();
      if (scrubLane(event, scrubs.track, body)) closeEditor();
    });
    scroller.addEventListener("scroll", () => {
      if (view.pxPerSecond <= 0) return;
      const { scrollLeft } = scroller;
      if (Math.abs(scrollLeft - syncedScrollLeft) <= 0.5) return;
      syncedScrollLeft = scrollLeft;
      setView(zoom, scrollLeft / view.pxPerSecond);
    });
    body.addEventListener("wheel", (event) => {
      wheelTimeline(event, {
        zoom: view.zoom,
        viewStart: view.viewStart,
        duration: meta.duration,
        maxZoom: view.maxZoom,
        lane: ruler,
        scroller: view.zoom > 1 ? scroller : null,
        setView: (next) => setView(next.zoom, next.viewStart)
      });
    }, { passive: false });
    function renderOpen() {
      body.style.display = open ? "" : "none";
      overview.style.display = open ? "none" : "";
      setFlag2(header, "open", open);
      collapse.dataset.open = String(open);
      collapse.setAttribute("aria-expanded", String(open));
      collapse.title = open ? "Collapse timeline" : "Expand timeline";
      collapse.setAttribute("aria-label", collapse.title);
    }
    function redraw() {
      drawnView = null;
      renderView();
      paintTime();
    }
    function setOpen(next) {
      if (open === next) return;
      open = next;
      renderOpen();
      if (!open) closeEditor();
      else setLaneWidth(ruler.getBoundingClientRect().width);
      redraw();
    }
    let stopValues = DialStore.subscribe(id, onValues);
    let stopTransport = TimelineStore.subscribe(id, onTransport);
    const api = {
      element: section,
      setMeta(next) {
        if (destroyed) return;
        const previous = meta;
        meta = next;
        if (next.id !== id) api.rebind(next.id);
        if (previous.name !== next.name) title.textContent = next.name;
        if (previous.duration !== next.duration) {
          playhead.setAttribute("aria-valuemax", String(next.duration));
          paintedPercent = NaN;
        }
        const changed = takeValues();
        if (previous.clips !== next.clips) syncRows();
        else updateRows(changed);
        if (editor && changed.has(editor.source)) editor.popover.update();
        setView(zoom, viewStart);
        onTransport();
        paintTime();
      },
      rebind(next) {
        if (destroyed || next === id) return;
        stopValues();
        stopTransport();
        id = next;
        stopValues = DialStore.subscribe(id, onValues);
        stopTransport = TimelineStore.subscribe(id, onTransport);
        presetSignature = "";
        syncPresets();
        sourceActions.update(sourceActionsProps());
        panel = DialStore.getPanel(id);
        editor?.popover.update();
      },
      refreshOptions() {
        if (destroyed) return;
        editor?.popover.setTheme(host.theme());
        sourceActions.update(sourceActionsProps());
      },
      setHidden(next) {
        if (hidden === next) return;
        hidden = next;
        if (hidden) closeEditor();
        else redraw();
      },
      closeEditor,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        stopValues();
        stopTransport();
        laneObserver.disconnect();
        Object.values(scrubs).forEach((scrub) => scrub.stop());
        stopZoom?.(false);
        closeEditor();
        rows.forEach((row) => row.destroy());
        rows.clear();
        stats.clear();
        stopPresses.forEach((stop) => stop());
        playIcon.destroy();
        sourceActions.destroy();
        presets.destroy();
        section.remove();
      }
    };
    renderPlaying();
    renderOpen();
    syncPresets();
    syncRows();
    if (open) setLaneWidth(ruler.getBoundingClientRect().width);
    renderView();
    return api;
  }

  // src/vanilla/timeline/dock.ts
  function createDialTimelineRoot(initial = {}) {
    let options = initial;
    let destroyed = false;
    let active = null;
    const root = element("div", "dialkit-root dialkit-timeline");
    const theme = () => options.theme ?? DEFAULT_THEME;
    root.hidden = true;
    const visibilityId = /* @__PURE__ */ Symbol("dialkit-timeline-visibility");
    const controller = () => ({ visible: options.visible, defaultVisible: options.defaultVisible ?? true, onVisibilityChange: options.onVisibilityChange });
    function start() {
      const resize = element("div", "dialkit-timeline-resize-handle");
      resize.tabIndex = 0;
      resize.setAttribute("role", "separator");
      resize.setAttribute("aria-label", "Resize timeline height");
      resize.setAttribute("aria-orientation", "horizontal");
      resize.title = "Drag to resize timeline";
      const dock = element("div", "dialkit-timeline-dock");
      root.append(resize, dock);
      const setHeight = (height) => {
        dock.style.maxHeight = `min(${height}px, calc(100vh - 24px))`;
      };
      setHeight(DEFAULT_DOCK_MAX_HEIGHT);
      let stopResize = null;
      resize.addEventListener("pointerdown", (event) => {
        if (stopResize) return;
        event.preventDefault();
        event.stopPropagation();
        const pointerY = event.clientY;
        const startHeight = dock.getBoundingClientRect().height;
        stopResize = startPointerGesture(event, resize, {
          move(next) {
            setHeight(clampDockHeight(startHeight + pointerY - next.clientY));
          },
          end() {
            stopResize = null;
          }
        });
      });
      resize.addEventListener("keydown", (event) => resizeDockFromKey(dock, event, setHeight));
      const sections = /* @__PURE__ */ new Map();
      const leaving = /* @__PURE__ */ new Set();
      const sectionHost = {
        theme,
        hookName: () => options.hookName ?? "createDialTimeline",
        onEditorOpen(opened) {
          sections.forEach((section) => {
            if (section !== opened) section.closeEditor();
          });
        }
      };
      const metas = /* @__PURE__ */ new Map();
      let stopped = false;
      function purge() {
        if (stopped) return;
        for (const id of leaving) {
          if (TimelineStore.getTimeline(id)) continue;
          sections.get(id)?.destroy();
          sections.delete(id);
          metas.delete(id);
        }
        leaving.clear();
        renderVisibility();
      }
      function renderVisibility() {
        const hidden = sections.size === 0 || !TimelineUiStore.getVisible();
        if (root.hidden !== hidden) root.hidden = hidden;
        sections.forEach((section) => section.setHidden(hidden));
      }
      function render() {
        const timelines = TimelineStore.getTimelines();
        for (const id of sections.keys()) {
          if (leaving.has(id) || TimelineStore.getTimeline(id)) continue;
          if (!leaving.size) queueMicrotask(purge);
          leaving.add(id);
        }
        let previous = null;
        for (const meta of timelines) {
          leaving.delete(meta.id);
          let section = sections.get(meta.id);
          if (!section) {
            section = mountTimelineSection(dock, meta, options.defaultOpen ?? true, sectionHost);
            sections.set(meta.id, section);
            dock.insertBefore(section.element, previous ? previous.nextElementSibling : dock.firstElementChild);
          } else if (metas.get(meta.id) !== meta) section.setMeta(meta);
          metas.set(meta.id, meta);
          previous = section.element;
        }
        renderVisibility();
      }
      const stopClearance = keepDockClearOfPanels(root);
      const stopController = TimelineUiStore.registerController(visibilityId, controller());
      const stopTimelines = TimelineStore.subscribeGlobal(render);
      const stopVisibility = TimelineUiStore.subscribe(renderVisibility);
      const stopMoves = DialStore.subscribePanelMoves((from, to) => {
        const section = sections.get(from);
        if (!section || sections.has(to)) return;
        sections.delete(from);
        metas.delete(from);
        sections.set(to, section);
        if (leaving.delete(from)) leaving.add(to);
        section.rebind(to);
      });
      render();
      return {
        refreshOptions() {
          sections.forEach((section) => section.refreshOptions());
        },
        stop() {
          stopped = true;
          stopResize?.(false);
          stopController();
          stopTimelines();
          stopVisibility();
          stopMoves();
          stopClearance();
          leaving.clear();
          sections.forEach((section) => section.destroy());
          sections.clear();
          metas.clear();
          root.replaceChildren();
          root.hidden = true;
        }
      };
    }
    function sync(previous) {
      root.dataset.theme = theme();
      if (options.productionEnabled === false) {
        active?.stop();
        active = null;
        root.remove();
        return;
      }
      const target = options.target ?? document.body;
      if (root.parentNode !== target) target.append(root);
      if (!active) {
        active = start();
        return;
      }
      TimelineUiStore.updateController(visibilityId, controller());
      if (previous?.theme !== options.theme || previous?.hookName !== options.hookName) active.refreshOptions();
    }
    sync();
    return {
      element: root,
      setVisible(visible) {
        if (!destroyed && active) TimelineUiStore.requestVisible(visible);
      },
      update(next) {
        if (destroyed) return;
        const previous = options;
        options = { ...options, ...next };
        sync(previous);
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        active?.stop();
        active = null;
        root.remove();
      }
    };
  }
  var DialTimeline = createDialTimelineRoot;
  return __toCommonJS(vanilla_exports);
})();
//# sourceMappingURL=browser.global.js.map