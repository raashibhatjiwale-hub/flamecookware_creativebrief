/* ==========================================================================
   Flame Cookware · Creative Brief — scroll choreography
   Vanilla JS, no dependencies. Native scrolling is never hijacked: scroll
   position is read, lightly smoothed, and turned into CSS custom properties
   that the stylesheet consumes.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document.documentElement;
  var body = document.body;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return v < a ? a : v > b ? b : v; };
  var sstep = function (a, b, v) { var t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var fix = function (n, d) { return n.toFixed(d === undefined ? 4 : d); };

  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------------------------------------------------------------- UI --- */
  var sections = $$('[data-nav]');
  var rail = $('.rail');
  var progressBar = $('.progress i');
  var railLinks = sections.map(function (sec) {
    var a = document.createElement('a');
    a.href = '#' + sec.id;
    var s = document.createElement('span');
    s.textContent = sec.getAttribute('data-nav');
    a.appendChild(s);
    rail.appendChild(a);
    return a;
  });

  /* Reduced motion: keep content fully visible, only drive the light UI. */
  if (reduced) {
    doc.classList.add('static');
    var tops = [];
    var measureStatic = function () {
      tops = sections.map(function (s) { return s.getBoundingClientRect().top + window.scrollY; });
    };
    var lastOn = -1;
    var updateStatic = function () {
      var max = doc.scrollHeight - window.innerHeight;
      progressBar.style.transform = 'scaleX(' + fix(max > 0 ? clamp(window.scrollY / max) : 0) + ')';
      var y = window.scrollY + window.innerHeight * 0.45, idx = 0;
      for (var i = 0; i < tops.length; i++) if (y >= tops[i]) idx = i;
      if (idx !== lastOn) { railLinks.forEach(function (a, i) { a.classList.toggle('on', i === idx); }); lastOn = idx; }
    };
    window.addEventListener('load', function () { measureStatic(); updateStatic(); });
    window.addEventListener('scroll', updateStatic, { passive: true });
    window.addEventListener('resize', function () { measureStatic(); updateStatic(); });
    measureStatic(); updateStatic();
    return;
  }

  /* ------------------------------------------------------------- Setup --- */
  try {
    init();
  } catch (err) {
    /* Never leave content hidden if something unexpected happens. */
    doc.classList.remove('fx');
    if (window.console && console.warn) console.warn('Falling back to static layout:', err);
  }

  function init() {
    doc.classList.add('fx');

    /* Split text into word spans (text nodes only, so inline markup survives). */
    function splitWords(el, masked) {
      var words = [];
      (function walk(node) {
        Array.prototype.slice.call(node.childNodes).forEach(function (n) {
          if (n.nodeType === 3) {
            var parts = n.textContent.split(/(\s+)/);
            var frag = document.createDocumentFragment();
            parts.forEach(function (part) {
              if (!part) return;
              if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
              var w = document.createElement('span');
              if (masked) {
                w.className = 'wm';
                var inner = document.createElement('span');
                inner.className = 'wi';
                inner.textContent = part;
                w.appendChild(inner);
                words.push(inner);
              } else {
                w.className = 'w';
                w.textContent = part;
                words.push(w);
              }
              frag.appendChild(w);
            });
            n.parentNode.replaceChild(frag, n);
          } else if (n.nodeType === 1 && n.tagName !== 'BR') {
            walk(n);
          }
        });
      })(el);
      return words;
    }

    /* Headings that emerge from behind a mask */
    $$('[data-split]').forEach(function (el) {
      splitWords(el, true).forEach(function (w, i) { w.style.setProperty('--i', i); });
    });

    /* Scroll-scrubbed word-by-word text */
    var scrubs = [];
    function makeScrub(el, mode) {
      var words = splitWords(el, false);
      var s = { el: el, words: words, vals: words.map(function () { return 0.14; }), mode: mode, p: -1, top: 0, h: 0 };
      scrubs.push(s);
      return s;
    }
    function setScrub(s, p) {
      var n = s.words.length, k = p * (n + 4);
      for (var i = 0; i < n; i++) {
        var v = 0.14 + 0.86 * clamp((k - i) / 4);
        if (Math.abs(v - s.vals[i]) > 0.004) { s.words[i].style.opacity = fix(v, 3); s.vals[i] = v; }
      }
    }
    $$('[data-scrub]').forEach(function (el) { makeScrub(el, 'view'); });

    /* Pinned scenes */
    var pins = $$('[data-pin]').map(function (el) {
      return { el: el, kind: el.getAttribute('data-pin'), stage: $('.pin-stage', el), top: 0, range: 1, p: -1 };
    });
    pins.forEach(function (pin) {
      if (pin.kind === 'brief') pin.scrub = makeScrub($('[data-scrub-pin]', pin.el), 'manual');
      if (pin.kind === 'brand') {
        pin.beats = $$('[data-beat]', pin.el).map(function (el) {
          return { el: el, scrub: makeScrub($('.statement', el), 'manual') };
        });
      }
      if (pin.kind === 'scenes') {
        pin.track = $('.track', pin.el);
        pin.items = $$('.scene', pin.el).map(function (el) { return { el: el, img: $('img', el), left: 0, w: 0 }; });
        pin.maxX = 0;
      }
    });
    var byKind = function (k) { return pins.filter(function (p) { return p.kind === k; })[0]; };

    var views = $$('[data-view]').map(function (el) { return { el: el, top: 0, v: -1 }; });
    var parallax = $$('[data-speed],[data-speedx]').map(function (el) {
      return { el: el, sy: parseFloat(el.getAttribute('data-speed')) || 0, sx: parseFloat(el.getAttribute('data-speedx')) || 0, top: 0, h: 0, ty: 0, tx: 0 };
    });
    var toneBlocks = $$('[data-tone]').map(function (el) { return { el: el, top: 0, bottom: 0 }; });
    var cards = $$('[data-card]').map(function (el) { return { el: el, stick: 0, h: 0, t: -1 }; });
    var stackEl = $('.stack');
    var stackBox = { top: 0, bottom: 0 };

    /* ------------------------------------------------------- Measurement --- */
    var vw = window.innerWidth, vh = window.innerHeight, docH = 0;
    var absTop = function (el) { return el.getBoundingClientRect().top + window.scrollY; };

    function measure() {
      vw = window.innerWidth; vh = window.innerHeight;

      /* horizontal scenes: the section is exactly as tall as it needs to be */
      pins.forEach(function (pin) {
        if (pin.kind !== 'scenes') return;
        pin.maxX = Math.max(0, pin.track.offsetWidth - vw);
        pin.el.style.height = Math.round(pin.maxX + pin.stage.offsetHeight) + 'px';
      });

      pins.forEach(function (pin) {
        pin.top = absTop(pin.el);
        pin.range = Math.max(1, pin.el.offsetHeight - pin.stage.offsetHeight);
        pin.p = -1;
        if (pin.kind === 'scenes') {
          var t0 = pin.track.getBoundingClientRect().left;
          pin.items.forEach(function (it) {
            var r = it.el.getBoundingClientRect();
            it.left = r.left - t0; it.w = r.width;
          });
        }
      });
      scrubs.forEach(function (s) {
        if (s.mode !== 'view') return;
        var r = s.el.getBoundingClientRect();
        s.top = r.top + window.scrollY; s.h = r.height; s.p = -1;
      });
      views.forEach(function (v) { v.top = absTop(v.el); v.v = -1; });
      parallax.forEach(function (it) {
        var r = it.el.getBoundingClientRect();
        it.top = r.top + window.scrollY - it.ty; it.h = r.height; it.last = null;
      });
      toneBlocks.forEach(function (b) {
        var r = b.el.getBoundingClientRect();
        b.top = r.top + window.scrollY; b.bottom = b.top + r.height;
      });
      sections.forEach(function (s) { s._top = absTop(s); });
      cards.forEach(function (c) {
        c.stick = parseFloat(getComputedStyle(c.el).top) || 0;
        c.h = c.el.offsetHeight; c.t = -1;
      });
      if (stackEl) {
        var sr = stackEl.getBoundingClientRect();
        stackBox.top = sr.top + window.scrollY; stackBox.bottom = stackBox.top + sr.height;
      }
      docH = doc.scrollHeight;
    }

    /* ------------------------------------------------- Pinned handlers --- */
    var handlers = {
      cover: function (pin, p) {
        var s = pin.el.style;
        s.setProperty('--ex', fix(easeOut(clamp(p / 0.62))));
        s.setProperty('--sp', fix(p));
        s.setProperty('--fade', fix(1 - sstep(0.45, 0.9, p)));
      },
      brief: function (pin, p) {
        pin.el.style.setProperty('--sun-s', fix(easeOut(clamp(p / 0.2)) * (1 + p * 0.1)));
        setScrub(pin.scrub, clamp((p - 0.1) / 0.74));
      },
      brand: function (pin, p) {
        var s = pin.el.style, start = 0.2, N = pin.beats.length, span = (1 - start) / N;
        /* hold the big title for a beat, then let it settle into a running head */
        s.setProperty('--tt', fix(sstep(0.04, start, p)));
        pin.beats.forEach(function (b, i) {
          var l = (p - start - i * span) / span;
          var inn = sstep(0, 0.2, l);
          var out = i < N - 1 ? sstep(0.84, 1, l) : 0;
          b.el.style.setProperty('--in', fix(inn, 3));
          b.el.style.setProperty('--out', fix(out, 3));
          b.el.style.visibility = (inn <= 0 || out >= 1) ? 'hidden' : 'visible';
          setScrub(b.scrub, clamp((l - 0.1) / 0.55));
        });
        var g = sstep(start + (N - 1) * span - 0.02, start + (N - 1) * span + 0.12, p);
        s.setProperty('--glow-o', fix(0.2 + 0.7 * g, 3));
        s.setProperty('--glow-s', fix(0.6 + 0.5 * g, 3));
      },
      scenes: function (pin, p) {
        var x = -pin.maxX * p;
        pin.track.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
        pin.el.style.setProperty('--sp', fix(p));
        pin.items.forEach(function (it) {
          var n = (it.left + x + it.w / 2 - vw / 2) / vw;
          it.img.style.setProperty('--ix', (-n * 34).toFixed(1) + 'px');
          it.el.style.setProperty('--so', fix(1 - clamp(Math.abs(n) - 0.2, 0, 0.8) * 0.5, 3));
        });
      },
      thanks: function (pin, p) {
        var t = easeOut(clamp(p / 0.6));
        pin.el.style.setProperty('--ex', fix(1 - t));
        pin.el.style.setProperty('--sp', fix(0.4 * (1 - t)));
      }
    };

    /* ------------------------------------------------------- Render loop --- */
    var sy = window.scrollY, ty = sy, raf = 0, lastT = 0;
    var curTone = 'light', chromeOn = null, railOn = -1;

    function render() {
      /* progress line */
      var max = docH - vh;
      progressBar.style.transform = 'scaleX(' + fix(max > 0 ? clamp(sy / max) : 0) + ')';

      /* pinned scenes */
      pins.forEach(function (pin) {
        var p = clamp((sy - pin.top) / pin.range);
        if (p !== pin.p) { pin.p = p; handlers[pin.kind](pin, p); }
      });

      /* scrubbed text */
      scrubs.forEach(function (s) {
        if (s.mode !== 'view') return;
        var top = s.top - sy;
        var p = clamp((vh * 0.88 - top) / (vh * 0.34 + s.h));
        if (p !== s.p) { s.p = p; setScrub(s, p); }
      });

      /* enter progress */
      views.forEach(function (v) {
        var e = clamp((sy + vh * 0.95 - v.top) / (vh * 0.55));
        if (Math.abs(e - v.v) > 0.002) { v.v = e; v.el.style.setProperty('--e', fix(e, 3)); }
      });

      /* parallax */
      parallax.forEach(function (it) {
        var c = sy + vh / 2 - (it.top + it.h / 2);
        if (Math.abs(c) > vh * 2.4) return;
        /* vertical drift is in px; horizontal drift scales with the viewport width */
        var y = it.sy * c, x = (c / vh) * vw * it.sx * (vw < 760 ? 0.4 : 1);
        var key = Math.round(y * 10) + ':' + Math.round(x * 10);
        if (key === it.last) return;
        it.last = key; it.ty = y; it.tx = x;
        it.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      });

      /* film 2 card stack */
      if (cards.length && sy + vh > stackBox.top && sy < stackBox.bottom) {
        for (var i = 0; i < cards.length - 1; i++) {
          var c = cards[i];
          var nextTop = cards[i + 1].el.getBoundingClientRect().top;
          var t = clamp(1 - (nextTop - c.stick) / (c.h * 0.95));
          if (Math.abs(t - c.t) > 0.002) {
            c.t = t;
            c.el.style.setProperty('--cs', fix(1 - 0.05 * t));
            c.el.style.setProperty('--cd', fix(0.32 * t, 3));
          }
        }
      }

      /* tone of the fixed UI, chrome visibility, rail */
      var y = sy + 28, tone = 'light';
      for (var j = 0; j < toneBlocks.length; j++) if (y >= toneBlocks[j].top && y < toneBlocks[j].bottom) { tone = 'dark'; break; }
      if (tone !== curTone) { body.setAttribute('data-tone', tone); curTone = tone; }

      var cover = byKind('cover'), thanks = byKind('thanks');
      var show = sy > cover.top + cover.range * 0.85 && sy < thanks.top - vh * 0.4 ? 1 : 0;
      if (show !== chromeOn) { body.style.setProperty('--chrome-o', show); chromeOn = show; }

      var ry = sy + vh * 0.45, idx = 0;
      for (var k = 0; k < sections.length; k++) if (ry >= sections[k]._top) idx = k;
      if (idx !== railOn) {
        railLinks.forEach(function (a, n) { a.classList.toggle('on', n === idx); });
        railOn = idx;
      }
    }

    function frame(now) {
      raf = 0;
      var dt = Math.min(64, now - (lastT || now)); lastT = now;
      var d = ty - sy;
      if (Math.abs(d) < 0.15) sy = ty;
      else sy += d * (1 - Math.exp(-dt / 85));
      render();
      if (sy !== ty) raf = requestAnimationFrame(frame); else lastT = 0;
    }
    function request() { if (!raf) raf = requestAnimationFrame(frame); }
    function onScroll() { ty = window.scrollY; request(); }

    /* ---------------------------------------------------------- Reveals --- */
    var io = null;
    function startReveals() {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
      $$('[data-reveal],[data-split],.mark,.uline').forEach(function (el) { io.observe(el); });
    }

    /* ------------------------------------------------------------ Boot ---- */
    var resizeTimer = 0, lastW = window.innerWidth, lastH = window.innerHeight;
    function remeasure() {
      measure();
      sy = ty = window.scrollY;
      render();
    }
    function onResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        /* ignore mobile URL-bar show/hide (height-only changes) */
        if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 160) { vh = window.innerHeight; return; }
        lastW = window.innerWidth; lastH = window.innerHeight;
        remeasure();
      }, 150);
    }

    function boot() {
      remeasure();
      doc.classList.add('ready');
      startReveals();
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onResize);
      window.addEventListener('load', remeasure);
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(remeasure, 120); });
        ro.observe($('#main'));
      }
    }

    /* wait for the self-hosted fonts so measurements are final */
    var fontsReady = document.fonts && document.fonts.load
      ? Promise.all([
          document.fonts.load('300 1em "Open Sauce One"'),
          document.fonts.load('400 1em "Open Sauce One"'),
          document.fonts.load('400 1em Montserrat'),
          document.fonts.load('700 1em Montserrat')
        ])
      : Promise.resolve();
    Promise.race([fontsReady, new Promise(function (r) { setTimeout(r, 1800); })]).then(boot, boot);
  }
})();
