(() => {
  const api = typeof browser !== 'undefined' ? browser : chrome;
  let state = { rot: 0, flipX: false, flipY: false, full: false };
  let saved = null;
  let ancSaved = [];
  let hidden = [];
  let speed = 1, speedBox, speedLbl;
  // حفظ السرعة بين تحديثات الصفحة
  try { const sv = parseFloat(localStorage.getItem('fyt_speed')); if (sv >= 0.5 && sv <= 4) speed = Math.round(sv * 100) / 100; } catch (e) {}
  let root, bar, ctr, slider, timeLbl, elapsedLbl, flipBtn, fsBtn, dragging = false;
  let overlay, flashEl, barVisible = false, barTimer = null, lastTap = 0, tapTimer = null;
  const CHROME_SEL = 'ytm-mobile-topbar-renderer, ytm-pivot-bar-renderer, header, ytm-searchbox, ytm-chip-cloud-renderer';

  function hidePageChrome(p) {
    hidden = [];
    const walk = (parent, depth) => {
      for (const el of parent.children) {
        if (el === p) continue;
        if (el.contains(p)) { if (depth < 8) walk(el, depth + 1); continue; }
        let hide = el.matches(CHROME_SEL);
        if (!hide) { const pos = getComputedStyle(el).position; hide = pos === 'fixed' || pos === 'sticky'; }
        if (hide) {
          hidden.push({ el, v: el.style.getPropertyValue('visibility') });
          el.style.setProperty('visibility', 'hidden', 'important');
        } else if (depth < 4 && el.children.length) walk(el, depth + 1);
      }
    };
    walk(document.body, 0);
  }
  function restorePageChrome() {
    hidden.forEach(({ el, v }) => { el.style.removeProperty('visibility'); if (v) el.style.setProperty('visibility', v); });
    hidden = [];
  }
  const ANC_PROPS = ['transform', 'perspective', 'filter', 'backdrop-filter', 'contain', 'will-change', 'content-visibility'];
  const NEUTRAL = { transform: 'none', perspective: 'none', filter: 'none', 'backdrop-filter': 'none', contain: 'none', 'will-change': 'auto', 'content-visibility': 'visible' };

  function neutralizeAncestors(p) {
    ancSaved = [];
    for (let el = p.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const rec = { el, props: {} };
      ANC_PROPS.forEach((k) => {
        const val = cs.getPropertyValue(k);
        if (val && val !== NEUTRAL[k] && val !== 'normal' && val !== 'auto') {
          rec.props[k] = el.style.getPropertyValue(k);
          el.style.setProperty(k, NEUTRAL[k], 'important');
        }
      });
      if (Object.keys(rec.props).length) ancSaved.push(rec);
    }
  }
  function restoreAncestors() {
    ancSaved.forEach(({ el, props }) => {
      Object.keys(props).forEach((k) => {
        el.style.removeProperty(k);
        if (props[k]) el.style.setProperty(k, props[k]);
      });
    });
    ancSaved = [];
  }

  const getVideo = () =>
    document.querySelector('video.html5-main-video') || document.querySelector('video');
  const getPlayer = (v) => v.closest('.html5-video-player') || v.parentElement;
  const imp = (el, k, val) => el.style.setProperty(k, val, 'important');

  function apply() {
    const v = getVideo();
    if (!v) return;
    const p = getPlayer(v);

    // وضع "ملء الشاشة المزيّف": يبقى داخل الصفحة فيمكن تدويره (ملء الشاشة الأصلي في iOS لا يمكن التحكم به)
    if (state.full) {
      const W = window.innerWidth + 'px', H = window.innerHeight + 'px';
      const c = v.parentElement;
      if (!saved) {
        saved = { w: v.style.width, h: v.style.height, l: v.style.left, t: v.style.top };
        neutralizeAncestors(p);
        hidePageChrome(p);
      }
      imp(p, 'position', 'fixed');
      imp(p, 'top', '0'); imp(p, 'left', '0');
      imp(p, 'width', W); imp(p, 'height', H);
      imp(p, 'z-index', '2147483000');
      imp(p, 'background', '#000');
      if (c && c !== p) {
        imp(c, 'position', 'absolute');
        imp(c, 'top', '0'); imp(c, 'left', '0');
        imp(c, 'width', W); imp(c, 'height', H);
      }
      imp(v, 'position', 'absolute');
      imp(v, 'width', W); imp(v, 'height', H);
      imp(v, 'left', '0'); imp(v, 'top', '0');
      imp(v, 'object-fit', 'contain');
      document.documentElement.style.setProperty('overflow', 'hidden', 'important');
    } else if (saved) {
      ['position', 'top', 'left', 'width', 'height', 'z-index', 'background'].forEach((k) => p.style.removeProperty(k));
      const c = v.parentElement;
      if (c && c !== p) ['position', 'top', 'left', 'width', 'height'].forEach((k) => c.style.removeProperty(k));
      ['position', 'width', 'height', 'left', 'top', 'object-fit'].forEach((k) => v.style.removeProperty(k));
      restoreAncestors();
      restorePageChrome();
      v.style.width = saved.w; v.style.height = saved.h; v.style.left = saved.l; v.style.top = saved.t;
      document.documentElement.style.removeProperty('overflow');
      saved = null;
      window.dispatchEvent(new Event('resize'));
    }

    if (speed !== 1 && v.playbackRate !== speed) v.playbackRate = speed;
    const vw = v.clientWidth, vh = v.clientHeight;
    const pw = p.clientWidth, ph = p.clientHeight;
    let scale = 1;
    if ((state.rot === 90 || state.rot === 270) && vw && vh) scale = Math.min(pw / vh, ph / vw);
    const fx = state.flipX ? -1 : 1, fy = state.flipY ? -1 : 1;
    const isDefault = state.rot === 0 && !state.flipX && !state.flipY;
    imp(v, 'transform', isDefault ? 'none' : `scale(${scale}) scaleX(${fx}) scaleY(${fy}) rotate(${state.rot}deg)`);
    if (isDefault) v.style.removeProperty('transform');
    syncBar();
  }

  function handle(action) {
    switch (action) {
      case 'rotateRight': state.rot = (state.rot + 90) % 360; break;
      case 'rotateLeft':  state.rot = (state.rot + 270) % 360; break;
      case 'rotate180':   state.rot = (state.rot + 180) % 360; break;
      case 'flipX':       state.flipX = !state.flipX; break;
      case 'flipY':       state.flipY = !state.flipY; break;
      case 'fullscreen':  state.full = !state.full; break;
      case 'reset':       state = { rot: 0, flipX: false, flipY: false, full: false }; break;
    }
    apply();
    if (action === 'fullscreen' && state.full) showBar();
  }

  api.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg && msg.action) handle(msg.action);
    sendResponse({ state });
  });

  // ===== واجهة عائمة داخل الصفحة (تظهر حتى في وضع ملء الشاشة المزيّف) =====
  const NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    rotateLeft: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
    rotateRight: ['M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8', 'M21 3v5h-5'],
    flipX: ['M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3', 'M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3', 'M12 20v2', 'M12 14v2', 'M12 8v2', 'M12 2v2'],
    flipY: ['M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3', 'M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3', 'M4 12H2', 'M10 12H8', 'M16 12h-2', 'M22 12h-2'],
    fullscreen: ['M8 3H5a2 2 0 0 0-2 2v3', 'M21 8V5a2 2 0 0 0-2-2h-3', 'M3 16v3a2 2 0 0 0 2 2h3', 'M16 21h3a2 2 0 0 0 2-2v-3'],
    reset: ['M18 6 6 18', 'M6 6l12 12'],
    play: ['M7 4.5v15l13-7.5z'],
    pause: ['M8 5v14', 'M16 5v14'],
    plus: ['M12 5v14', 'M5 12h14'],
    minus: ['M5 12h14'],
  };
  function icon(name, size = 20) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size); svg.setAttribute('height', size);
    svg.setAttribute('fill', name === 'play' ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', name === 'pause' ? '3' : '2');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    ICONS[name].forEach((d) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.appendChild(p); });
    return svg;
  }

  function skipIcon(dir) {
    const svg = icon(dir < 0 ? 'rotateLeft' : 'rotateRight', 40);
    svg.style.width = '58%'; svg.style.height = '58%';
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', '12'); t.setAttribute('y', '15.6'); t.setAttribute('text-anchor', 'middle');
    t.setAttribute('font-size', '8.6'); t.setAttribute('font-weight', '700');
    t.setAttribute('font-family', 'system-ui,sans-serif');
    t.setAttribute('fill', 'currentColor'); t.setAttribute('stroke', 'none');
    t.textContent = '10';
    svg.appendChild(t);
    return svg;
  }
  function bigIcon(name) {
    const svg = icon(name, 40);
    svg.style.width = '48%'; svg.style.height = '48%';
    if (name === 'play') svg.style.marginLeft = '5%';
    return svg;
  }

  const css = document.createElement('style');
  css.textContent = `
    .fyt-btn{all:unset;box-sizing:border-box;width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#fff;font:600 12px system-ui,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s ease,background .15s ease}
    .fyt-btn:active{transform:scale(.88);background:rgba(255,255,255,.22)}
    .fyt-btn.accent{background:linear-gradient(135deg,#ff2d55,#ff0033);box-shadow:0 4px 14px rgba(255,0,51,.45)}
    .fyt-btn.danger{color:#ff6b81}
    .fyt-glass{background:rgba(58,58,62,.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.16);box-shadow:0 4px 18px rgba(0,0,0,.25)}
    .fyt-circle{all:unset;box-sizing:border-box;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent;background:rgba(58,58,62,.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.16);box-shadow:0 4px 18px rgba(0,0,0,.25);transition:transform .12s ease,background .15s ease}
    .fyt-circle:active{transform:scale(.9);background:rgba(255,255,255,.28)}
    .fyt-circle.on{background:rgba(255,255,255,.34)}
    .fyt-range{-webkit-appearance:none;appearance:none;height:4px;border-radius:2px;outline:none;margin:0 8px;flex:1;min-width:0}
    .fyt-range::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}
    .fyt-flat{background:transparent!important;box-shadow:none!important;opacity:.8;filter:drop-shadow(0 1px 3px rgba(0,0,0,.85))}
    .fyt-flat:active{background:transparent!important;transform:scale(.85);opacity:1}
    .fyt-flat.on{color:#ff5a76;opacity:1;filter:drop-shadow(0 0 6px rgba(255,45,85,.85)) drop-shadow(0 1px 3px rgba(0,0,0,.85))}
    @keyframes fytIn{from{opacity:0;transform:translateX(12px) scale(.96)}to{opacity:1;transform:none}}
  `;
  document.documentElement.appendChild(css);

  let playBtn;
  function buildUI() {
    // الزر في اليمين، أنزل قليلاً من الأعلى؛ القائمة تفتح إلى يساره
    root = document.createElement('div');
    root.style.cssText =
      'position:fixed;z-index:2147483647;right:calc(env(safe-area-inset-right,0px) + 22px);top:48%;transform:translateY(-50%);display:none;flex-direction:column;direction:ltr;align-items:center;gap:10px;transition:opacity .25s ease;';

    const circle = (child, size, action, auto) => {
      const b = document.createElement('button');
      b.className = 'fyt-circle';
      b.style.width = b.style.height = size;
      if (auto) b.style.pointerEvents = 'auto';
      b.appendChild(child);
      b.addEventListener('pointerdown', () => { if (state.full) showBar(); });
      b.addEventListener('click', (e) => { e.stopPropagation(); action(); });
      return b;
    };

    flipBtn = circle(icon('flipX', 24), '48px', () => handle('flipX'));
    fsBtn = circle(icon('fullscreen', 24), '48px', () => handle('fullscreen'));
    root.appendChild(flipBtn);
    root.appendChild(fsBtn);

    // زر السرعة (يظهر في ملء الشاشة فقط): + / قيمة / −  (الخطوة 0.1 والحد الأقصى 4x)
    speedBox = document.createElement('div');
    speedBox.className = 'fyt-glass';
    speedBox.style.cssText = 'display:none;flex-direction:column;align-items:center;width:48px;border-radius:24px;color:#fff;';
    const sBtn = (name, d) => {
      const b = document.createElement('button');
      b.className = 'fyt-btn';
      b.style.cssText += 'width:48px;height:42px;';
      b.appendChild(icon(name, 22));
      b.addEventListener('pointerdown', () => showBar());
      b.addEventListener('click', (e) => { e.stopPropagation(); setSpeed(speed + d); });
      return b;
    };
    speedLbl = document.createElement('button');
    speedLbl.className = 'fyt-btn';
    speedLbl.style.cssText += 'width:48px;height:26px;font:700 12px system-ui,sans-serif;font-variant-numeric:tabular-nums;';
    speedLbl.textContent = '1x';
    speedLbl.addEventListener('pointerdown', () => showBar());
    speedLbl.addEventListener('click', (e) => { e.stopPropagation(); setSpeed(1); }); // لمسة على الرقم = رجوع 1x
    speedBox.appendChild(sBtn('plus', 0.1));
    speedBox.appendChild(speedLbl);
    speedBox.appendChild(sBtn('minus', -0.1));
    root.appendChild(speedBox);
    document.documentElement.appendChild(root);

    // شريط التقدم السفلي (كبسولة زجاجية مثل مشغّل الآيفون)
    bar = document.createElement('div');
    bar.className = 'fyt-glass';
    bar.style.cssText =
      'position:fixed;z-index:2147483647;left:14px;right:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);display:none;direction:ltr;align-items:center;gap:10px;padding:10px 20px;border-radius:30px;color:rgba(255,255,255,.9);font:600 14px system-ui,sans-serif;';
    const seek = (d) => { const v = getVideo(); if (v) v.currentTime = Math.max(0, Math.min(v.duration || 1e9, v.currentTime + d)); };
    const playPause = () => { const v = getVideo(); if (v) (v.paused ? v.play() : v.pause()); };

    // أزرار منتصف الشاشة: -10 | تشغيل/إيقاف | +10
    ctr = document.createElement('div');
    ctr.style.cssText =
      'position:fixed;z-index:2147483647;top:50%;left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:clamp(24px,17vmin,120px);direction:ltr;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .25s ease,visibility .25s ease;';
    const SIDE = 'clamp(46px,15vmin,72px)', MID = 'clamp(64px,22vmin,100px)';
    ctr.appendChild(circle(skipIcon(-1), SIDE, () => seek(-10), true));
    playBtn = circle(bigIcon('pause'), MID, playPause, true);
    ctr.appendChild(playBtn);
    ctr.appendChild(circle(skipIcon(1), SIDE, () => seek(10), true));
    document.documentElement.appendChild(ctr);

    slider = document.createElement('input');
    slider.type = 'range'; slider.min = 0; slider.max = 1000; slider.value = 0;
    slider.className = 'fyt-range'; slider.style.margin = '0';
    slider.addEventListener('input', () => {
      dragging = true; paintSlider();
      const v = getVideo();
      if (v && v.duration) setTimes((slider.value / 1000) * v.duration, v.duration);
    });
    slider.addEventListener('change', () => {
      const v = getVideo();
      if (v && v.duration) v.currentTime = (slider.value / 1000) * v.duration;
      dragging = false;
    });
    elapsedLbl = document.createElement('span');
    elapsedLbl.style.cssText = 'min-width:46px;text-align:left;opacity:.95;font-variant-numeric:tabular-nums;white-space:nowrap;';
    bar.appendChild(elapsedLbl);
    bar.appendChild(slider);
    timeLbl = document.createElement('span');
    timeLbl.style.cssText = 'min-width:52px;text-align:right;opacity:.95;font-variant-numeric:tabular-nums;white-space:nowrap;';
    bar.appendChild(timeLbl);
    document.documentElement.appendChild(bar);
    bar.addEventListener('pointerdown', showBar);
    slider.addEventListener('input', showBar);

    // طبقة شفافة فوق الفيديو في ملء الشاشة: تمنع اللمس من إيقاف الفيديو
    // لمسة = إظهار/إخفاء التحكم | لمستان يسار = -10 | لمستان يمين = +10
    overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483200;display:none;background:transparent;touch-action:manipulation;-webkit-tap-highlight-color:transparent;';
    overlay.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const left = e.clientX < window.innerWidth / 2;
      const now = Date.now();
      if (now - lastTap < 320) {
        clearTimeout(tapTimer); lastTap = 0;
        seek(left ? -10 : 10);
        doFlash(left, left ? '−10' : '+10');
        showBar();
      } else {
        lastTap = now;
        tapTimer = setTimeout(() => {
          if (barVisible) { barVisible = false; clearTimeout(barTimer); syncBar(); } else showBar();
        }, 320);
      }
    });
    document.documentElement.appendChild(overlay);

    flashEl = document.createElement('div');
    flashEl.className = 'fyt-glass';
    flashEl.style.cssText =
      'position:fixed;z-index:2147483300;top:50%;transform:translateY(-50%);padding:14px 22px;border-radius:40px;color:#fff;font:700 20px system-ui,sans-serif;opacity:0;display:none;pointer-events:none;transition:opacity .2s ease;';
    document.documentElement.appendChild(flashEl);
    paintSlider();
  }

  function setSpeed(x) {
    speed = Math.min(4, Math.max(0.5, Math.round(x * 100) / 100));
    try { localStorage.setItem('fyt_speed', String(speed)); } catch (e) {}
    const v = getVideo();
    if (v) v.playbackRate = speed;
    if (speedLbl) speedLbl.textContent = speed + 'x';
  }
  function paintSlider() {
    if (!slider) return;
    const pct = slider.value / 10;
    slider.style.background = `linear-gradient(to right,#fff ${pct}%,rgba(255,255,255,.3) ${pct}%)`;
  }
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return h ? h + ':' + pad2(m) + ':' + pad2(sec) : m + ':' + pad2(sec); };
  function setTimes(cur, dur) {
    elapsedLbl.textContent = fmt(cur);
    timeLbl.textContent = isFinite(dur) && dur > 0 ? '\u2212' + fmt(dur - cur) : '';
  }
  function doFlash(left, text) {
    if (!flashEl) return;
    flashEl.textContent = text;
    flashEl.style.left = left ? '16%' : 'auto';
    flashEl.style.right = left ? 'auto' : '16%';
    flashEl.style.display = 'block';
    requestAnimationFrame(() => { flashEl.style.opacity = '1'; });
    clearTimeout(flashEl._t);
    flashEl._t = setTimeout(() => {
      flashEl.style.opacity = '0';
      setTimeout(() => { flashEl.style.display = 'none'; }, 220);
    }, 550);
  }
  function showBar() {
    barVisible = true;
    syncBar();
    clearTimeout(barTimer);
    barTimer = setTimeout(() => {
      if (dragging) { showBar(); return; }
      barVisible = false; syncBar();
    }, 4000);
  }
  function syncBar() {
    if (!state.full) barVisible = false;
    if (bar) bar.style.display = state.full && barVisible ? 'flex' : 'none';
    if (overlay) overlay.style.display = state.full ? 'block' : 'none';
    if (ctr) {
      const on = state.full && barVisible;
      ctr.style.opacity = on ? '1' : '0';
      ctr.style.visibility = on ? 'visible' : 'hidden';
    }
    if (fsBtn) fsBtn.classList.toggle('on', state.full);
    if (flipBtn) flipBtn.classList.toggle('on', state.flipX);
    if (speedBox) speedBox.style.display = state.full ? 'flex' : 'none';
    if (speedLbl) speedLbl.textContent = speed + 'x';
    if (root) {
      root.style.top = state.full ? '48%' : '73%';
      const show = !state.full || barVisible;
      root.style.opacity = show ? '1' : '0';
      root.style.pointerEvents = show ? 'auto' : 'none';
    }
  }
  function tickBar() {
    const v = getVideo();
    if (document.hidden || !state.full || !v || !bar || bar.style.display === 'none') return;
    if (!dragging && v.duration) slider.value = Math.round((v.currentTime / v.duration) * 1000);
    paintSlider();
    if (!dragging) setTimes(v.currentTime, v.duration);
    const want = v.paused ? 'play' : 'pause';
    if (playBtn.dataset.s !== want) {
      playBtn.dataset.s = want;
      playBtn.replaceChildren(bigIcon(want));
    }
  }
  setInterval(tickBar, 400);


  const ro = new ResizeObserver(apply);
  let obsV = null;
  function enforceSpeed() {
    const v = getVideo();
    if (v && speed !== 1 && Math.abs(v.playbackRate - speed) > 0.001) v.playbackRate = speed;
  }
  function observe() {
    const v = getVideo();
    if (!v || v === obsV) return;
    obsV = v;
    ro.observe(v); ro.observe(getPlayer(v));
    v.addEventListener('ratechange', enforceSpeed);
    v.addEventListener('loadedmetadata', enforceSpeed);
    enforceSpeed();
  }

  function updateUI() {
    if (document.hidden) return;
    if (!root) buildUI();
    observe();
    const show = !!getVideo() && /^\/(watch|shorts|live)/.test(location.pathname);
    root.style.display = show ? 'flex' : 'none';
    if (!show && state.full) handle('reset');
  }
  setInterval(updateUI, 1000);
  updateUI();

  window.addEventListener('orientationchange', () => setTimeout(apply, 300));

  window.addEventListener('yt-navigate-start', () => handle('reset'));

})();
