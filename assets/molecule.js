/* ===========================================================================
   Melitrix, interactive molecule
   ---------------------------------------------------------------------------
   A real 3D conformer, drawn on a 2D canvas with perspective projection and
   painter's-algorithm depth sorting. Drag to turn it.

   No library. The site makes zero third-party requests and that property was
   worth more than the few hundred lines saved by pulling in three.js.

   The coordinates are genuine PubChem 3D conformers, not invented geometry, so
   a chemist reading this page sees the correct shape. Each structure is
   labelled as an illustration of an asset class, never as a Melitrix product.

   Element colours follow the chemical convention, which happens to land almost
   exactly on the Melitrix palette: nitrogen is the brand blue, sulfur the
   brand gold, carbon the brand navy. That is luck, and it is worth using.
   =========================================================================== */
(function () {
  'use strict';

  var ELEMENT = {
    C: { color: '#24364d', radius: 0.74, name: 'Carbon' },
    N: { color: '#0071ce', radius: 0.71, name: 'Nitrogen' },
    O: { color: '#d4594a', radius: 0.66, name: 'Oxygen' },
    S: { color: '#c9a84c', radius: 1.04, name: 'Sulfur' },
    H: { color: '#c3d4e4', radius: 0.42, name: 'Hydrogen' }
  };
  var FALLBACK = { color: '#7a8999', radius: 0.7, name: 'Atom' };
  function el(sym) { return ELEMENT[sym] || FALLBACK; }

  function Viewer(canvas, data, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts || {};
    this.rotX = -0.35;
    this.rotY = 0.6;
    this.spin = 0.0022;
    this.dragging = false;
    this.velocity = 0;
    this.reduced = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.setData(data);
    this.resize();
    this.bind();
  }

  Viewer.prototype.setData = function (data) {
    this.data = data;
    // Scale so the molecule fills a consistent fraction of the frame whatever
    // its size: omeprazole is twice the span of metformin.
    var max = 0;
    for (var i = 0; i < data.atoms.length; i++) {
      var a = data.atoms[i];
      var d = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
      if (d > max) max = d;
    }
    this.span = max || 1;
  };

  Viewer.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = this.canvas.getBoundingClientRect();
    this.w = rect.width;
    this.h = rect.height;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  Viewer.prototype.project = function (x, y, z) {
    var cx = Math.cos(this.rotX), sx = Math.sin(this.rotX);
    var cy = Math.cos(this.rotY), sy = Math.sin(this.rotY);
    // yaw then pitch
    var x1 = x * cy - z * sy;
    var z1 = x * sy + z * cy;
    var y1 = y * cx - z1 * sx;
    var z2 = y * sx + z1 * cx;
    var scale = Math.min(this.w, this.h) / (this.span * 1.85);
    var depth = 1 + z2 / (this.span * 7);          // gentle perspective
    return {
      x: this.w / 2 + x1 * scale * depth,
      y: this.h / 2 - y1 * scale * depth,
      z: z2,
      s: scale * depth
    };
  };

  Viewer.prototype.draw = function () {
    var ctx = this.ctx, d = this.data;
    ctx.clearRect(0, 0, this.w, this.h);

    var pts = [];
    for (var i = 0; i < d.atoms.length; i++) {
      var a = d.atoms[i];
      var p = this.project(a[0], a[1], a[2]);
      p.el = el(a[3]);
      p.sym = a[3];
      pts.push(p);
    }

    // One draw list for atoms and bond halves, sorted back to front, so a bond
    // passing behind an atom is actually occluded by it.
    var items = [];
    for (var b = 0; b < d.bonds.length; b++) {
      var p1 = pts[d.bonds[b][0]], p2 = pts[d.bonds[b][1]];
      if (!p1 || !p2) continue;
      var mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, z: (p1.z + p2.z) / 2 };
      items.push({ t: 'bond', z: (p1.z + mid.z) / 2, a: p1, b: mid, order: d.bonds[b][2] });
      items.push({ t: 'bond', z: (p2.z + mid.z) / 2, a: p2, b: mid, order: d.bonds[b][2] });
    }
    for (var k = 0; k < pts.length; k++) items.push({ t: 'atom', z: pts[k].z, p: pts[k] });
    items.sort(function (m, n) { return m.z - n.z; });

    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      if (it.t === 'bond') {
        var width = Math.max(1.4, it.a.s * (it.order > 1 ? 0.21 : 0.165));
        ctx.strokeStyle = it.a.el.color;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(it.a.x, it.a.y);
        ctx.lineTo(it.b.x, it.b.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        var p = it.p;
        var r = Math.max(2, p.el.radius * p.s * 0.52);
        var g = ctx.createRadialGradient(
          p.x - r * 0.38, p.y - r * 0.42, r * 0.08,
          p.x, p.y, r
        );
        g.addColorStop(0, this.lighten(p.el.color, 0.55));
        g.addColorStop(0.55, p.el.color);
        g.addColorStop(1, this.darken(p.el.color, 0.42));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        // a single small specular, so the sphere reads as a sphere
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x - r * 0.34, p.y - r * 0.38, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  };

  Viewer.prototype.mix = function (hex, target, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (target - r) * amt);
    g = Math.round(g + (target - g) * amt);
    b = Math.round(b + (target - b) * amt);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  };
  Viewer.prototype.lighten = function (hex, amt) { return this.mix(hex, 255, amt); };
  Viewer.prototype.darken = function (hex, amt) { return this.mix(hex, 0, amt); };

  Viewer.prototype.bind = function () {
    var self = this;
    var last = null;

    var touchStart = null;
    var claimed = false;      // has this gesture been taken over for rotation?

    function down(e) {
      self.dragging = true;
      self.canvas.classList.add('grabbing');
      last = point(e);
      if (e.touches) {
        // On a touch screen the page must keep scrolling until we are sure the
        // person meant to turn the model. Claiming the gesture on contact
        // traps vertical scrolling on the largest element of the first screen.
        touchStart = last;
        claimed = false;
      } else {
        e.preventDefault();   // mouse: safe to claim at once
      }
    }

    function move(e) {
      if (!self.dragging) return;
      var p = point(e);

      if (e.touches && !claimed) {
        if (!touchStart) { touchStart = p; last = p; return; }
        var dx = Math.abs(p.x - touchStart.x);
        var dy = Math.abs(p.y - touchStart.y);
        if (dy > dx && dy > 6) {      // a scroll: let go of it entirely
          self.dragging = false;
          self.canvas.classList.remove('grabbing');
          last = null; touchStart = null;
          return;
        }
        if (dx > 6 && dx > dy) { claimed = true; }
        else { last = p; return; }    // still ambiguous, do not preventDefault
      }

      if (last) {
        self.rotY += (p.x - last.x) * 0.0095;
        self.rotX += (p.y - last.y) * 0.0095;
        self.rotX = Math.max(-1.45, Math.min(1.45, self.rotX));
        self.velocity = (p.x - last.x) * 0.0009;
      }
      last = p;
      if (!e.touches || claimed) e.preventDefault();
    }
    function up() {
      self.dragging = false;
      self.canvas.classList.remove('grabbing');
      last = null; touchStart = null; claimed = false;
    }
    function point(e) {
      var t = e.touches ? e.touches[0] : e;
      return { x: t.clientX, y: t.clientY };
    }

    this.canvas.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    this.canvas.addEventListener('touchstart', down, { passive: false });
    this.canvas.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', up);

    // Keyboard: the structure is content, so it must be reachable without a mouse.
    this.canvas.addEventListener('keydown', function (e) {
      var step = 0.16;
      if (e.key === 'ArrowLeft') { self.rotY -= step; }
      else if (e.key === 'ArrowRight') { self.rotY += step; }
      else if (e.key === 'ArrowUp') { self.rotX -= step; }
      else if (e.key === 'ArrowDown') { self.rotX += step; }
      else return;
      self.rotX = Math.max(-1.45, Math.min(1.45, self.rotX));
      e.preventDefault();
      self.draw();
    });

    window.addEventListener('resize', function () { self.resize(); self.draw(); });
  };

  Viewer.prototype.start = function () {
    var self = this;
    if (this.reduced) { this.draw(); return; }   // no idle motion if asked
    (function loop() {
      if (!self.dragging) {
        self.rotY += self.spin + self.velocity;
        self.velocity *= 0.94;
      }
      self.draw();
      self._raf = requestAnimationFrame(loop);
    })();
  };

  // ---- wiring -------------------------------------------------------------
  function init() {
    var host = document.getElementById('molecule');
    if (!host) return;
    var canvas = host.querySelector('canvas');
    if (!canvas || !canvas.getContext) return;

    var raw = document.getElementById('molecule-data');
    if (!raw) return;
    var sets;
    try { sets = JSON.parse(raw.textContent); } catch (err) { return; }

    var keys = Object.keys(sets);
    // Lead with the specialty structure: it is the one a licensing reader cares about.
    var first = sets.omeprazole ? 'omeprazole' : keys[0];
    var viewer = new Viewer(canvas, sets[first]);
    host.classList.add('ready');

    var nameEl = host.querySelector('[data-mol-name]');
    var metaEl = host.querySelector('[data-mol-meta]');

    function show(key, btn) {
      var m = sets[key];
      viewer.setData(m);
      if (nameEl) nameEl.textContent = m.name;
      // Formula only. Naming an asset class next to a published molecule
      // implied a product claim, and omeprazole is an off-patent OTC drug,
      // not a specialty pharmaceutical.
      if (metaEl) metaEl.textContent = m.formula;
      var all = host.querySelectorAll('[data-mol]');
      for (var i = 0; i < all.length; i++) {
        all[i].setAttribute('aria-pressed', all[i] === btn ? 'true' : 'false');
      }
      canvas.setAttribute('aria-label',
        'Rotatable three-dimensional structure of ' + m.name + ', ' + m.formula +
        '. Use the arrow keys to turn it.');
      viewer.draw();
    }

    var buttons = host.querySelectorAll('[data-mol]');
    for (var i = 0; i < buttons.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { show(btn.getAttribute('data-mol'), btn); });
      })(buttons[i]);
    }

    show(first, host.querySelector('[data-mol="' + first + '"]'));

    // Only animate while it is on screen.
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { if (!viewer._raf) viewer.start(); }
          else if (viewer._raf) { cancelAnimationFrame(viewer._raf); viewer._raf = null; }
        });
      }, { threshold: 0.05 }).observe(host);
    } else {
      viewer.start();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
