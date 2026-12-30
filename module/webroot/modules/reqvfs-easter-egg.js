/* RequiemVFS Hero Card Easter Egg — ported from MasterBuilder_FixModule
 * Long-press (280ms) on #main-split-top triggers Fireworks, Cascade, or custom image/GIF/video.
 */
(function (global) {
    'use strict';

    var HOLD_MS = 280;
    var PREFS_KEY = 'reqvfs_easter_prefs_v1';
    var DB_NAME = 'reqvfs_easter_db';
    var STORE = 'media';

    var PALETTES = {
        auto: null, // derived from active accent color
        neon: ['#ff4fd8', '#3cf2ff', '#a855f7', '#ffffff', '#6366f1'],
        gold: ['#ffd166', '#ff9f1c', '#fff3b0', '#ff6b35', '#ffffff'],
        emerald: ['#34d399', '#10b981', '#a7f3d0', '#38bdf8', '#ffffff']
    };

    var prefs = {
        mode: 'fireworks', // 'fireworks' | 'cascade' | 'custom'
        palette: 'auto',   // 'auto' | 'neon' | 'gold' | 'emerald'
        hideTitle: false
    };

    var holdTimer = 0;
    var active = false;
    var raf = 0;
    var endTimer = 0;
    var layer = null;
    var customMeta = null;
    var customObjUrl = '';
    var startX = 0;
    var startY = 0;

    function loadPrefs() {
        try {
            var raw = localStorage.getItem(PREFS_KEY);
            if (!raw) return;
            var p = JSON.parse(raw);
            if (p && typeof p === 'object') {
                if (['fireworks', 'cascade', 'custom'].indexOf(p.mode) !== -1) prefs.mode = p.mode;
                if (['auto', 'neon', 'gold', 'emerald'].indexOf(p.palette) !== -1) prefs.palette = p.palette;
                prefs.hideTitle = !!p.hideTitle;
            }
        } catch (_) {}
    }

    function savePrefs() {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {}
    }

    function openDb() {
        return new Promise(function (resolve, reject) {
            if (!global.indexedDB) { reject(new Error('no indexedDB')); return; }
            var req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = function (e) {
                var db = e.target.result;
                if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
            };
            req.onsuccess = function (e) { resolve(e.target.result); };
            req.onerror = function (e) { reject(e.target.error); };
        });
    }

    async function saveMediaBlob(file) {
        var db = await openDb();
        return new Promise(function (resolve, reject) {
            var tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put({ blob: file, name: file.name, type: file.type }, 'hero');
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function (e) { reject(e.target.error); };
        });
    }

    async function loadMediaBlob() {
        try {
            var db = await openDb();
            return new Promise(function (resolve) {
                var tx = db.transaction(STORE, 'readonly');
                var req = tx.objectStore(STORE).get('hero');
                req.onsuccess = function () { resolve(req.result || null); };
                req.onerror = function () { resolve(null); };
            });
        } catch (_) {
            return null;
        }
    }

    async function deleteMediaBlob() {
        try {
            var db = await openDb();
            return new Promise(function (resolve) {
                var tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).delete('hero');
                tx.oncomplete = function () { resolve(true); };
                tx.onerror = function () { resolve(false); };
            });
        } catch (_) {
            return false;
        }
    }

    function getPalette() {
        if (prefs.palette !== 'auto' && PALETTES[prefs.palette]) return PALETTES[prefs.palette];
        var accent = getComputedStyle(document.documentElement).getPropertyValue('--rq-accent').trim() || '#1A8CFF';
        return [accent, '#ffffff', '#ff6b6b', '#ffd166', '#38bdf8'];
    }

    var activeCard = null;

    function getCard() {
        return document.getElementById('main-split-top');
    }

    function ensureLayer(card) {
        if (!card) return null;
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'coloros-easter-layer';
            layer.setAttribute('aria-hidden', 'true');
            layer.addEventListener('click', function (e) {
                if (active) {
                    if (e && e.stopPropagation) e.stopPropagation();
                    stop();
                }
            });
        }
        if (layer.parentElement !== card) card.appendChild(layer);
        return layer;
    }

    function stop() {
        clearTimeout(holdTimer);
        clearTimeout(endTimer);
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        holdTimer = 0;
        endTimer = 0;
        active = false;
        if (customObjUrl) {
            try { URL.revokeObjectURL(customObjUrl); } catch (_) {}
            customObjUrl = '';
        }
        if (layer) {
            layer.classList.remove('show');
            layer.innerHTML = '';
        }
        var card = activeCard || getCard();
        if (card) card.classList.remove('coloros-easter-active', 'rq-easter-hide-title');
        var mainCard = getCard();
        if (mainCard) mainCard.classList.remove('coloros-easter-active', 'rq-easter-hide-title');
        activeCard = null;
    }

    function makeCanvas(container) {
        var r = container.getBoundingClientRect();
        var w = Math.max(200, Math.round(r.width || 360));
        var h = Math.max(120, Math.round(r.height || 180));
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var c = document.createElement('canvas');
        c.id = 'coloros-easter-canvas';
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        var ctx = c.getContext('2d');
        if (ctx) ctx.scale(dpr, dpr);
        container.appendChild(c);
        return { ctx: ctx, w: w, h: h };
    }

    function drawFourPointStar(ctx, x, y, r, color, alpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.quadraticCurveTo(0, 0, 0, r);
        ctx.quadraticCurveTo(0, 0, -r, 0);
        ctx.quadraticCurveTo(0, 0, 0, -r);
        ctx.fill();
        ctx.restore();
    }

    function playFireworks(container) {
        var info = makeCanvas(container);
        var ctx = info.ctx, w = info.w, h = info.h;
        if (!ctx) return;
        var colors = getPalette();
        var duration = 2600;
        var start = performance.now();
        var bursts = [
            { x: w * 0.24, y: h * 0.42, t0: 0, count: 22 },
            { x: w * 0.72, y: h * 0.36, t0: 260, count: 24 },
            { x: w * 0.5, y: h * 0.5, t0: 640, count: 28 },
            { x: w * 0.32, y: h * 0.64, t0: 1080, count: 20 },
            { x: w * 0.78, y: h * 0.62, t0: 1320, count: 20 }
        ];
        bursts.forEach(function (b) {
            b.parts = [];
            for (var i = 0; i < b.count; i++) {
                var a = (Math.PI * 2 * i) / b.count + (Math.random() - 0.5) * 0.2;
                var sp = 45 + Math.random() * 95;
                b.parts.push({
                    vx: Math.cos(a) * sp,
                    vy: Math.sin(a) * sp,
                    r: 2 + Math.random() * 3.5,
                    c: colors[i % colors.length],
                    star: i % 4 === 0
                });
            }
        });

        function tick(now) {
            if (!active) return;
            var elapsed = now - start;
            ctx.clearRect(0, 0, w, h);
            bursts.forEach(function (b) {
                var dt = (elapsed - b.t0) / 1000;
                if (dt < 0 || dt > 1.35) return;
                var p = dt / 1.35;
                var alpha = Math.max(0, 1 - p * p);
                var ease = 1 - Math.pow(1 - p, 2.4);
                b.parts.forEach(function (pt) {
                    var x = b.x + pt.vx * ease;
                    var y = b.y + pt.vy * ease + 26 * dt * dt;
                    if (pt.star) {
                        drawFourPointStar(ctx, x, y, pt.r * 1.9 * (1 - p * 0.4), pt.c, alpha);
                    } else {
                        ctx.globalAlpha = alpha;
                        ctx.fillStyle = pt.c;
                        ctx.beginPath();
                        ctx.arc(x, y, pt.r * (1 - p * 0.45), 0, Math.PI * 2);
                        ctx.fill();
                    }
                });
            });
            ctx.globalAlpha = 1;
            if (elapsed < duration) raf = requestAnimationFrame(tick);
            else stop();
        }
        raf = requestAnimationFrame(tick);
    }

    function playCascade(container) {
        var info = makeCanvas(container);
        var ctx = info.ctx, w = info.w, h = info.h;
        if (!ctx) return;
        var colors = getPalette();
        var duration = 2400;
        var start = performance.now();
        var bars = [];
        for (var i = 0; i < 14; i++) {
            bars.push({
                delay: i * 95,
                y: (h / 14) * i,
                thick: 8 + Math.random() * 16,
                c: colors[i % colors.length],
                dir: i % 2 === 0 ? 1 : -1
            });
        }

        function tick(now) {
            if (!active) return;
            var elapsed = now - start;
            ctx.clearRect(0, 0, w, h);
            bars.forEach(function (b) {
                var p = (elapsed - b.delay) / 950;
                if (p <= 0 || p >= 1.2) return;
                var clamped = Math.min(1, p);
                var alpha = clamped < 0.7 ? clamped * 0.85 : (1 - (clamped - 0.7) / 0.3) * 0.85;
                var x = b.dir > 0 ? (-w * 0.4 + w * 1.6 * clamped) : (w * 1.4 - w * 1.6 * clamped);
                ctx.save();
                ctx.globalAlpha = Math.max(0, alpha);
                ctx.translate(x, b.y);
                ctx.rotate(-0.22);
                ctx.fillStyle = b.c;
                ctx.fillRect(-w * 0.25, -b.thick / 2, w * 0.5, b.thick);
                ctx.restore();
            });
            for (var s = 0; s < 7; s++) {
                var sp = (elapsed - s * 180) / 800;
                if (sp > 0 && sp < 1) {
                    drawFourPointStar(ctx, w * (0.12 + s * 0.13), h * (0.25 + ((s * 37) % 50) / 100), 10 * Math.sin(sp * Math.PI), colors[s % colors.length], Math.sin(sp * Math.PI));
                }
            }
            if (elapsed < duration) raf = requestAnimationFrame(tick);
            else stop();
        }
        raf = requestAnimationFrame(tick);
    }

    async function trigger(targetCard) {
        var card = targetCard || getCard();
        if (!card) return;
        stop();
        active = true;
        activeCard = card;
        var el = ensureLayer(card);
        card.classList.add('coloros-easter-active');
        if (prefs.hideTitle) card.classList.add('rq-easter-hide-title');
        el.classList.add('show');

        if (prefs.mode === 'custom') {
            var rec = await loadMediaBlob();
            if (rec && rec.blob) {
                customObjUrl = URL.createObjectURL(rec.blob);
                var isVid = (rec.type || '').indexOf('video/') === 0;
                if (isVid) {
                    var v = document.createElement('video');
                    v.src = customObjUrl;
                    v.className = 'rq-easter-media';
                    v.autoplay = true;
                    v.muted = true;
                    v.playsInline = true;
                    v.onended = stop;
                    el.appendChild(v);
                    v.play().catch(function () { endTimer = setTimeout(stop, 2800); });
                } else {
                    var img = document.createElement('img');
                    img.src = customObjUrl;
                    img.className = 'rq-easter-media';
                    img.alt = '';
                    el.appendChild(img);
                    endTimer = setTimeout(stop, 2800);
                }
                return;
            }
        }

        if (prefs.mode === 'cascade') {
            playCascade(el);
        } else {
            playFireworks(el);
        }
    }

    function syncUi() {
        document.querySelectorAll('#easter-mode-seg .rq-seg-btn').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-emode') === prefs.mode);
        });
        document.querySelectorAll('#easter-palette-seg .rq-seg-btn').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-epal') === prefs.palette);
        });
        var hideBox = document.getElementById('easter-hide-title');
        if (hideBox) hideBox.checked = !!prefs.hideTitle;
        var st = document.getElementById('easter-media-status');
        var rst = document.getElementById('easter-media-reset');
        if (st) {
            if (customMeta && customMeta.name) st.textContent = customMeta.name;
            else st.textContent = global.getStr ? global.getStr('easter_media_default', 'Не выбрано') : 'Не выбрано';
        }
        if (rst) rst.style.display = (customMeta && customMeta.name) ? '' : 'none';
    }

    function bindCardHold() {
        var card = getCard();
        if (!card || card.dataset.rqEasterBound) return;
        card.dataset.rqEasterBound = '1';

        card.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 || active) return;
            startX = e.clientX;
            startY = e.clientY;
            clearTimeout(holdTimer);
            holdTimer = setTimeout(function () {
                holdTimer = 0;
                trigger();
            }, HOLD_MS);
        });
        card.addEventListener('pointermove', function (e) {
            if (!holdTimer) return;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 12) {
                clearTimeout(holdTimer);
                holdTimer = 0;
            }
        }, { passive: true });
        var cancel = function () {
            if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
        };
        card.addEventListener('pointerup', cancel);
        card.addEventListener('pointercancel', cancel);
    }

    function init() {
        loadPrefs();
        bindCardHold();
        loadMediaBlob().then(function (rec) {
            customMeta = rec ? { name: rec.name || 'media', type: rec.type || '' } : null;
            syncUi();
        });
        syncUi();
    }

    global.ReqvfsEaster = {
        trigger: trigger,
        stop: stop,
        syncUi: syncUi,
        setMode: function (mode) {
            if (['fireworks', 'cascade', 'custom'].indexOf(mode) === -1) return;
            prefs.mode = mode;
            savePrefs();
            syncUi();
        },
        setPalette: function (pal) {
            if (['auto', 'neon', 'gold', 'emerald'].indexOf(pal) === -1) return;
            prefs.palette = pal;
            savePrefs();
            syncUi();
        },
        setHideTitle: function (val) {
            prefs.hideTitle = !!val;
            savePrefs();
            syncUi();
        },
        pickMedia: function () {
            var inp = document.getElementById('rq-easter-file');
            if (inp) inp.click();
        },
        onFileSelected: async function (e) {
            var file = e && e.target && e.target.files && e.target.files[0];
            if (!file) return;
            try {
                await saveMediaBlob(file);
                customMeta = { name: file.name, type: file.type };
                prefs.mode = 'custom';
                savePrefs();
                syncUi();
            } catch (_) {}
            if (e.target) e.target.value = '';
        },
        resetMedia: async function () {
            await deleteMediaBlob();
            customMeta = null;
            if (prefs.mode === 'custom') prefs.mode = 'fireworks';
            savePrefs();
            syncUi();
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})(window);
