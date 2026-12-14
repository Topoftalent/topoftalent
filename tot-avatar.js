// ─────────────────────────────────────────────────────────────────
// TOP OF TALENT · Motor de avatares generativos (vanilla, sin build)
// Dos estilos deterministas a partir de un "seed" (nombre de usuario):
//   style 'aura'  → gradiente de blobs vivos (WebGL, opción 1)
//   style 'pixel' → rejilla de píxeles con brillo y movimiento (Canvas 2D, opción 2)
// El PATRÓN se deriva del seed (siempre igual para la misma persona);
// el COLOR lo elige el usuario de una paleta con el morado de marca primero.
// Opcional: iniciales (p. ej. "CS") superpuestas.
// API global: window.TotAvatar
// ─────────────────────────────────────────────────────────────────
(function () {
  'use strict';

  // ── Paleta de tonos (HSL hue). El morado de marca (#c86cff ≈ 282) va primero ──
  var HUES = [282, 315, 260, 222, 198, 168, 140, 100, 45, 25, 8, 340];
  var HUE_NAMES = ['Morado', 'Fucsia', 'Violeta', 'Azul', 'Cian', 'Verde azulado',
                   'Verde', 'Lima', 'Ámbar', 'Naranja', 'Rojo', 'Rosa'];

  // ── Tipografías para las iniciales (incluye las bases de la marca) ──
  var FONTS = {
    helv:    { label: 'Helvética', css: 'Helvetica,"Helvetica Neue",Arial,sans-serif', weight: 700, scale: 0.40 },
    archivo: { label: 'Archivo',   css: '"Archivo Black","Arial Black",Helvetica,sans-serif', weight: 400, scale: 0.34 },
    mono:    { label: 'Mono',      css: '"JetBrains Mono","Courier New",monospace', weight: 700, scale: 0.36 },
    serif:   { label: 'Serif',     css: 'Georgia,"Times New Roman",serif', weight: 700, scale: 0.40 },
    impact:  { label: 'Impacto',   css: 'Impact,"Arial Narrow",Helvetica,sans-serif', weight: 400, scale: 0.42 }
  };
  var FONT_KEYS = ['helv', 'archivo', 'mono', 'serif', 'impact'];

  // ── Hash determinista (de FallbackAvatar) ──
  function hashString(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return [h1 >>> 0, h2 >>> 0];
  }
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashSeed(str) {
    var hash = 0;
    for (var i = 0; i < str.length; i++) hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    return Math.abs(hash);
  }

  // ── Color ──
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2, r = 0, g = 0, b = 0;
    if (h < 60)       { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else              { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function hueFor(variant) { return HUES[((variant | 0) % HUES.length + HUES.length) % HUES.length]; }

  // ─────────────────────────────────────────────────────────────────
  // ESTILO 1 · AURA (WebGL, blobs vivos) — un contexto GL compartido
  // ─────────────────────────────────────────────────────────────────
  var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}';
  // Humo suave en un contenedor: 4 manchas que derivan lento, mezcla suave
  // (smoothstep) y un tinte base del tono para que nunca haya negro ni pulsos.
  var FRAG = [
    'precision mediump float;',
    'uniform vec2 R;uniform vec4 P,Q;uniform vec3 C1,C2;uniform float T;',
    '#define UV (gl_FragCoord.xy/R)',
    'void main(){',
    ' vec2 uv=UV;',
    ' float t=T*0.0016;',
    ' vec2 b1=vec2(P.x,P.y),b2=vec2(P.z,P.w),b3=vec2(Q.x,Q.y),b4=vec2(Q.z,Q.w);',
    ' vec2 c1=b1+vec2(sin(t*.60+b1.x*5.)*.10,cos(t*.50+b1.y*5.)*.10);',
    ' vec2 c2=b2+vec2(sin(t*.45+2.1)*.11,cos(t*.55+1.3)*.09);',
    ' vec2 c3=b3+vec2(sin(t*.50+4.2)*.09,cos(t*.40+3.7)*.11);',
    ' vec2 c4=b4+vec2(sin(t*.40+1.7)*.10,cos(t*.60+2.9)*.10);',
    ' float d1=smoothstep(.70,.0,length(uv-c1));',
    ' float d2=smoothstep(.72,.0,length(uv-c2));',
    ' float d3=smoothstep(.68,.0,length(uv-c3));',
    ' float d4=smoothstep(.74,.0,length(uv-c4));',
    ' vec3 base=C2*0.40;',
    ' vec3 col=base;',
    ' col=mix(col,C1,d1*.85);',
    ' col=mix(col,mix(C1,C2,.5),d2*.80);',
    ' col=mix(col,C2,d3*.68);',
    ' col=mix(col,C1,d4*.52);',
    ' gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  var _glCanvas = null, _gl = null, _prog = null, _qBuf = null, _glFailed = false;
  function ensureGL() {
    if (_gl || _glFailed) return;
    try {
      _glCanvas = document.createElement('canvas');
      _glCanvas.width = 64; _glCanvas.height = 64;
      _gl = _glCanvas.getContext('webgl', { antialias: false, depth: false, preserveDrawingBuffer: true })
         || _glCanvas.getContext('experimental-webgl', { antialias: false, depth: false, preserveDrawingBuffer: true });
      if (!_gl) { _glFailed = true; return; }
      var vs = _gl.createShader(_gl.VERTEX_SHADER);
      _gl.shaderSource(vs, VERT); _gl.compileShader(vs);
      _qBuf = _gl.createBuffer();
      _gl.bindBuffer(_gl.ARRAY_BUFFER, _qBuf);
      _gl.bufferData(_gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), _gl.STATIC_DRAW);
      var fs = _gl.createShader(_gl.FRAGMENT_SHADER);
      _gl.shaderSource(fs, FRAG); _gl.compileShader(fs);
      _prog = _gl.createProgram();
      _gl.attachShader(_prog, vs); _gl.attachShader(_prog, fs); _gl.linkProgram(_prog);
    } catch (e) { _glFailed = true; _gl = null; }
  }

  function auraUniforms(seed, hue) {
    var hash = hashString(seed), rng = mulberry32(hash[0]);
    var p = [];
    for (var i = 0; i < 8; i++) p.push(rng());
    // Menos saturado y más suave que antes (look humo, no vibrante).
    var c1 = hslToRgb(hue, 56, 66), c2 = hslToRgb(hue, 48, 40);
    return {
      P: [p[0], p[1], p[2], p[3]], Q: [p[4], p[5], p[6], p[7]],
      C1: [c1[0] / 255, c1[1] / 255, c1[2] / 255],
      C2: [c2[0] / 255, c2[1] / 255, c2[2] / 255]
    };
  }

  function drawAura(canvas, u, time) {
    ensureGL();
    var ctx2d = canvas.getContext('2d');
    if (_glFailed || !_gl || !_glCanvas || !_prog) {
      // Fallback sin WebGL: gradiente radial simple de la familia del tono.
      if (ctx2d) {
        var w = canvas.width, h = canvas.height;
        var g = ctx2d.createRadialGradient(w * 0.38, h * 0.34, w * 0.05, w * 0.5, h * 0.5, w * 0.62);
        g.addColorStop(0, 'rgb(' + (u._c1 || [200,108,255]).join(',') + ')');
        g.addColorStop(1, 'rgb(' + (u._c2 || [124,58,237]).join(',') + ')');
        ctx2d.fillStyle = g; ctx2d.fillRect(0, 0, w, h);
      }
      return;
    }
    var pxW = canvas.width, pxH = canvas.height;
    if (_glCanvas.width !== pxW || _glCanvas.height !== pxH) { _glCanvas.width = pxW; _glCanvas.height = pxH; }
    _gl.viewport(0, 0, pxW, pxH);
    _gl.useProgram(_prog);
    _gl.bindBuffer(_gl.ARRAY_BUFFER, _qBuf);
    var pos = _gl.getAttribLocation(_prog, 'a');
    _gl.enableVertexAttribArray(pos);
    _gl.vertexAttribPointer(pos, 2, _gl.FLOAT, false, 0, 0);
    _gl.uniform2f(_gl.getUniformLocation(_prog, 'R'), pxW, pxH);
    _gl.uniform4fv(_gl.getUniformLocation(_prog, 'P'), u.P);
    _gl.uniform4fv(_gl.getUniformLocation(_prog, 'Q'), u.Q);
    _gl.uniform3fv(_gl.getUniformLocation(_prog, 'C1'), u.C1);
    _gl.uniform3fv(_gl.getUniformLocation(_prog, 'C2'), u.C2);
    _gl.uniform1f(_gl.getUniformLocation(_prog, 'T'), time);
    _gl.drawArrays(_gl.TRIANGLES, 0, 6);
    if (ctx2d) { ctx2d.clearRect(0, 0, pxW, pxH); ctx2d.drawImage(_glCanvas, 0, 0); }
  }

  // ─────────────────────────────────────────────────────────────────
  // ESTILO 2 · PIXEL (Canvas 2D)
  // ─────────────────────────────────────────────────────────────────
  var GRID = 6, HUE_SPREAD = 45;
  function pixelPalette(hash, hue) {
    var rng = mulberry32(hash);
    var sat = 78 + rng() * 14;
    return [
      [hue, sat, 55 + rng() * 10],
      [((hue - HUE_SPREAD + rng() * HUE_SPREAD * 2) % 360 + 360) % 360, sat - 5 + rng() * 10, 40 + rng() * 15],
      [((hue - HUE_SPREAD + rng() * HUE_SPREAD * 2) % 360 + 360) % 360, sat - 10 + rng() * 15, 60 + rng() * 15]
    ];
  }
  function pixelGrid(hash) {
    var rng = mulberry32(hash + 1), g = [];
    for (var y = 0; y < GRID; y++) { g[y] = []; for (var x = 0; x < GRID; x++) g[y][x] = {
      brightness: 0.3 + rng() * 0.7, colorIndex: Math.floor(rng() * 3),
      phase: rng() * Math.PI * 2, sparklePhase: rng() * Math.PI * 2
    }; }
    return g;
  }
  function drawPixel(canvas, cfg, time) {
    var ctx = canvas.getContext('2d'); if (!ctx) return;
    var size = cfg.size, dpr = cfg.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    var pal = cfg.pal, grid = cfg.grid, cell = size / GRID, half = size / 2;
    var anim = cfg.anim;
    var scale = anim ? 1 + Math.sin(time * 0.0008) * 0.03 : 1;
    ctx.save();
    ctx.translate(half, half); ctx.scale(scale, scale); ctx.translate(-half, -half);
    ctx.beginPath(); ctx.arc(half, half, half, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#08080f'; ctx.fillRect(0, 0, size, size);
    var breathe = anim ? Math.sin(time * 0.001) * 10 : 0;
    for (var y = 0; y < GRID; y++) for (var x = 0; x < GRID; x++) {
      var c = grid[y][x], p = pal[c.colorIndex], h = p[0], s = p[1], l = p[2];
      var pulse = anim ? Math.sin(time * 0.002 + c.phase) * 22 : 0;
      var wave = anim ? Math.sin(time * 0.0015 + (x + y) / 3) * 15 : 0;
      var sv = anim ? Math.sin(time * 0.004 + c.sparklePhase) : 0;
      var sparkle = sv > 0.92 ? ((sv - 0.92) / 0.08) * 25 : 0;
      var fl = Math.min(90, Math.max(20, (l + pulse + breathe + wave + sparkle) * c.brightness));
      var fs = Math.min(100, s + 5);
      ctx.shadowColor = 'hsl(' + h + ',' + fs + '%,' + fl + '%)';
      ctx.shadowBlur = cell * 0.45;
      ctx.fillStyle = 'hsl(' + h + ',' + fs + '%,' + fl + '%)';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
    ctx.shadowBlur = 0; ctx.restore();
    // Anillo de brillo exterior
    var g0 = pal[0];
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.shadowColor = 'hsla(' + g0[0] + ',' + g0[1] + '%,' + g0[2] + '%,0.6)';
    ctx.shadowBlur = size * 0.25;
    ctx.beginPath(); ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'hsla(' + g0[0] + ',' + g0[1] + '%,' + g0[2] + '%,0.15)';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  // ── Iniciales superpuestas ──
  function drawInitials(canvas, cfg) {
    var text = cfg.initials; if (!text) return;
    var ctx = canvas.getContext('2d'); if (!ctx) return;
    var px = canvas.width; // espacio en píxeles de dispositivo
    var f = cfg.font || FONTS.helv;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.save();
    ctx.font = f.weight + ' ' + Math.round(px * f.scale) + 'px ' + f.css;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = px * 0.07;
    ctx.fillStyle = '#fff';
    ctx.fillText(text, px / 2, px / 2 + px * 0.02);
    ctx.restore();
    if (cfg.dpr) ctx.setTransform(cfg.dpr, 0, 0, cfg.dpr, 0, 0);
  }

  // ── Preparar config de render para un canvas ──
  function prep(canvas, opts) {
    var size = opts.size || 44;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    var seed = String(opts.seed || 'TOT');
    var hue = hueFor(opts.variant);
    var cfg = { style: opts.style === 'pixel' ? 'pixel' : 'aura', size: size, dpr: dpr,
                initials: (opts.initials || '').toString().slice(0, 3).toUpperCase(),
                font: FONTS[opts.font] || FONTS.helv };
    if (cfg.style === 'aura') {
      cfg.u = auraUniforms(seed, hue);
      cfg.u._c1 = hslToRgb(hue, 56, 66); cfg.u._c2 = hslToRgb(hue, 48, 34);
    } else {
      var hs = hashSeed(seed);
      cfg.pal = pixelPalette(hs, hue);
      cfg.grid = pixelGrid(hs);
    }
    return cfg;
  }

  function paint(canvas, cfg, time, animate) {
    if (cfg.style === 'aura') drawAura(canvas, cfg.u, animate ? time : 0);
    else { cfg.anim = !!animate; drawPixel(canvas, cfg, time); }
    drawInitials(canvas, cfg);
  }

  // ── API: renderiza en un canvas existente; devuelve un handle con stop() ──
  // opts: { seed, style:'aura'|'pixel', variant:int, initials, size, animate:'hover'|'always'|false }
  function render(canvas, opts) {
    if (!canvas) return null;
    if (canvas._totAvatarStop) canvas._totAvatarStop();
    var cfg = prep(canvas, opts);
    var raf = 0, t = 0, running = false, start = 0;
    function loop(ts) {
      if (!running) return;
      if (!start) start = ts - t;
      t = ts - start;
      paint(canvas, cfg, t, true);
      raf = requestAnimationFrame(loop);
    }
    function play() { if (running) return; running = true; start = 0; raf = requestAnimationFrame(loop); }
    function pause() { running = false; cancelAnimationFrame(raf); paint(canvas, cfg, t, false); }
    // Render estático inicial
    paint(canvas, cfg, 0, opts.animate === 'always');
    var mode = opts.animate === undefined ? 'hover' : opts.animate;
    if (mode === 'always') { play(); }
    else if (mode === 'hover') {
      canvas.addEventListener('mouseenter', play);
      canvas.addEventListener('mouseleave', pause);
    }
    var stop = function () {
      running = false; cancelAnimationFrame(raf);
      canvas.removeEventListener('mouseenter', play);
      canvas.removeEventListener('mouseleave', pause);
      canvas._totAvatarStop = null;
    };
    canvas._totAvatarStop = stop;
    return { play: play, pause: pause, stop: stop };
  }

  // ── API: crea un <canvas> listo para insertar ──
  function create(opts) {
    var c = document.createElement('canvas');
    c.className = 'tot-avatar-canvas' + (opts.className ? ' ' + opts.className : '');
    c.style.borderRadius = '50%';
    c.style.display = 'block';
    render(c, opts);
    return c;
  }

  // ── Iniciales por defecto desde nombre + apellido (p. ej. "Camila Solano" → "CS") ──
  function initialsFrom(first, last) {
    first = (first || '').trim(); last = (last || '').trim();
    var a = first ? first[0] : '';
    var b = last ? last[0] : (first.split(/\s+/)[1] ? first.split(/\s+/)[1][0] : '');
    return (a + b).toUpperCase().slice(0, 2);
  }

  window.TotAvatar = {
    render: render,
    create: create,
    initialsFrom: initialsFrom,
    hueFor: hueFor,
    HUES: HUES,
    HUE_NAMES: HUE_NAMES,
    FONTS: FONTS,
    FONT_KEYS: FONT_KEYS,
    hslToRgb: hslToRgb
  };
})();
