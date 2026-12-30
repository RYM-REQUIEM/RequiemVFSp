/* COUI 17 (ColorOS 17) Physics & Interaction Port:
 * - COUISpringEasing(response, bounce) from COUISpringEasing.kt
 * - COUIPressScale (Jelly / Candy press & release springs) from COUIPressScale.kt
 * - COUITouchMotion (rubberBand, area-conserving deformScale, handUpSpring) from COUITouchMotion.kt
 * - PopupSpotLight & PopupListMask (traveling menu highlight) from PopupMaterial.kt / ListPopup.kt
 * - Thick capsule slider progress fill sync from Slider.kt
 */
(function (global) {
    'use strict';

    var TWO_PI = Math.PI * 2;
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* ---- COUITouchMotion constants (OlivelinkDefault) ---- */
    var ASPECT_THRESHOLD = 2.0;
    var DEFORM_MAX_SCALE = 1.2;
    var K1 = 350000;
    var K2 = 15;
    var K_MIN_AREA = 38416;
    var K_MIN_SCALE = 1.03;
    var MAX_STRETCH_DIST = 28;
    var RUBBER_CURVE_RATIO = 0.05;
    var MAX_DEFORM_DIST = 150;
    var DEFORM_CURVE_RATIO = 0.55;
    var HAND_UP_RESPONSE = 0.42;
    var HAND_UP_BOUNCE = 0.65;
    var HAND_UP_LARGE_RESPONSE = 0.45;
    var HAND_UP_SMALL_AREA = 56 * 56;
    var HAND_UP_LARGE_AREA = 100 * 100;

    var touchMotionSelector = '.cos-header-btn, .cos-btn-primary, .cos-btn-secondary, .expandable-mount-box';
    var spotlightSelector = '.glass-menu-list, .cos-menu-dropdown, #bottom-nav, button, .glass-dropdown-header, .expandable-mount-box';

    function isCouiActive() {
        return document.body && document.body.classList.contains('ui-coui-17');
    }

    /** Exact port of COUISpringEasing(response, bounce) */
    function createSpringEasing(response, bounce) {
        var r = (!response || response === 0) ? 1.0 : Number(response);
        var b = Number(bounce) || 0;
        var omega = TWO_PI / r;
        var zeta = 1.0 - b;
        if (zeta <= 0) zeta = 1.15;
        var dampedOmega = zeta < 1.0 ? Math.sqrt(1.0 - zeta * zeta) * omega : 0.0;
        var impulse = zeta < 1.0 ? (zeta * omega / dampedOmega) : (zeta === 1.0 ? omega : zeta * omega);

        function raw(t) {
            var decay = Math.exp(-zeta * omega * t);
            if (zeta < 1.0) {
                return 1.0 - decay * (Math.cos(dampedOmega * t) + impulse * Math.sin(dampedOmega * t));
            }
            if (zeta === 1.0) {
                return 1.0 - (impulse * t + 1.0) * Math.exp(-omega * t);
            }
            var s = omega * Math.sqrt(zeta * zeta - 1.0);
            return 1.0 - decay / s * (zeta * omega * Math.sinh(s * t) + s * Math.cosh(s * t));
        }

        var end = raw(1.0);
        if (!end || isNaN(end)) end = 1.0;

        return function (progress) {
            if (progress <= 0) return 0;
            if (progress >= 1) return 1;
            return raw(progress) / end;
        };
    }

    function createSpring(response, bounce, eps) {
        return {
            val: 0,
            vel: 0,
            target: 0,
            omega: TWO_PI / response,
            zeta: Math.max(0.01, Math.min(1.0, 1.0 - bounce)),
            eps: eps,
            configure: function (r, b) {
                this.omega = TWO_PI / r;
                this.zeta = Math.max(0.01, Math.min(1.0, 1.0 - b));
            },
            snap: function (v) {
                this.val = this.target = v;
                this.vel = 0;
            },
            settled: function () {
                return Math.abs(this.val - this.target) < this.eps && Math.abs(this.vel) < this.eps * 62.5;
            },
            step: function (dt) {
                if (dt <= 0) return;
                var d0 = this.val - this.target;
                var v0 = this.vel;
                if (this.zeta >= 1.0) {
                    var b = v0 + this.omega * d0;
                    var e = Math.exp(-this.omega * dt);
                    this.val = this.target + (d0 + b * dt) * e;
                    this.vel = (b - this.omega * (d0 + b * dt)) * e;
                } else {
                    var wd = this.omega * Math.sqrt(1.0 - this.zeta * this.zeta);
                    var b2 = (v0 + this.zeta * this.omega * d0) / wd;
                    var e2 = Math.exp(-this.zeta * this.omega * dt);
                    var c = Math.cos(wd * dt);
                    var s = Math.sin(wd * dt);
                    this.val = this.target + e2 * (d0 * c + b2 * s);
                    this.vel = e2 * ((b2 * wd - this.zeta * this.omega * d0) * c - (d0 * wd + this.zeta * this.omega * b2) * s);
                }
                if (this.settled()) this.snap(this.target);
            }
        };
    }

    /* ---- COUITouchMotion math ---- */
    function rubberBand(offset, curveRatio, maxDist) {
        if (maxDist <= 0) return 0;
        var abs = Math.abs(offset);
        return (1 - 1 / (curveRatio * abs / maxDist + 1)) * maxDist * Math.sign(offset);
    }

    function deformMaxScale(w, h) {
        var area = w * h;
        var longSide = Math.max(w, h);
        var shortSide = Math.min(w, h);
        if (area <= K_MIN_AREA || shortSide <= 0) return DEFORM_MAX_SCALE;
        var decay = Math.min(K1 / 1000000 * Math.log(area / K_MIN_AREA) + K2 / 1000 * (longSide / shortSide - 1), 1.0);
        return Math.max((DEFORM_MAX_SCALE - K_MIN_SCALE) * (1.0 - decay) + K_MIN_SCALE, K_MIN_SCALE);
    }

    function dirScale(dist, maxDist, maxScale, alongX) {
        if (dist <= 0 || maxDist <= 0) return [1, 1];
        var stretch = rubberBand(dist, DEFORM_CURVE_RATIO, maxDist) / maxDist * (maxScale - 1) + 1;
        var squeeze = stretch > 0 ? 1 / stretch : 1;
        return alongX ? [stretch, squeeze] : [squeeze, stretch];
    }

    function deformScale(dx, dy, maxDist, maxScale) {
        var ax = Math.abs(dx), ay = Math.abs(dy);
        var total = ax + ay;
        if (total <= 0) return [1, 1];
        if (ay <= 0) return dirScale(ax, maxDist, maxScale, true);
        if (ax <= 0) return dirScale(ay, maxDist, maxScale, false);
        var hx = dirScale(ax, maxDist, maxScale, true);
        var vy = dirScale(ay, maxDist, maxScale, false);
        var wx = ax / total, wy = ay / total;
        return [
            Math.exp(Math.log(hx[0]) * wx + Math.log(vy[0]) * wy),
            Math.exp(Math.log(hx[1]) * wx + Math.log(vy[1]) * wy)
        ];
    }

    function pressTargetScale(width, height) {
        var area = Math.max(1, width * height);
        if (area < 3600) return 0.915;
        if (area < 18000) return 0.945;
        if (area < 45000) return 0.965;
        return 0.98;
    }

    function getPressSpec(width, height, pressed) {
        var aspect = Math.max(width, height) / Math.max(1, Math.min(width, height));
        var candy = aspect > ASPECT_THRESHOLD;
        if (candy && pressed) return { response: 0.30, bounce: 0.0 };
        if (candy) return { response: 0.50, bounce: 0.50 };
        if (pressed) return { response: 0.25, bounce: 0.0 };
        return { response: 0.50, bounce: 0.60 };
    }

    function handUpSpec(width, height) {
        var area = width * height;
        var t = Math.max(0, Math.min(1, (area - HAND_UP_SMALL_AREA) / (HAND_UP_LARGE_AREA - HAND_UP_SMALL_AREA)));
        return {
            response: HAND_UP_RESPONSE + (HAND_UP_LARGE_RESPONSE - HAND_UP_RESPONSE) * t,
            bounce: HAND_UP_BOUNCE
        };
    }

    /* ---- Touch Motion Animator per Element (PressScale + RubberBand + Area-conserving Deform) ---- */
    var motionMap = new WeakMap();
    var activeMotion = null;

    function getOrCreateMotionState(el) {
        var st = motionMap.get(el);
        if (!st) {
            st = {
                el: el,
                scale: createSpring(0.25, 0, 0.0005),
                tx: createSpring(0.15, 0.15, 0.25),
                ty: createSpring(0.15, 0.15, 0.25),
                dx: createSpring(0.15, 0.15, 0.0005),
                dy: createSpring(0.15, 0.15, 0.0005),
                raf: 0,
                lastTime: 0,
                w: 0,
                h: 0,
                startX: 0,
                startY: 0,
                down: false,
                usePressScale: true
            };
            st.scale.snap(1);
            st.dx.snap(1);
            st.dy.snap(1);
            motionMap.set(el, st);
        }
        return st;
    }

    function runMotionLoop(st) {
        if (st.raf) return;
        st.lastTime = performance.now();
        function step(now) {
            if (!isCouiActive() || !st.el.isConnected || motion.matches) {
                motionMap.delete(st.el);
                st.el.style.removeProperty('--coui-press-scale');
                st.el.style.removeProperty('--coui-pull-x');
                st.el.style.removeProperty('--coui-pull-y');
                st.el.style.removeProperty('--coui-deform-x');
                st.el.style.removeProperty('--coui-deform-y');
                st.raf = 0;
                return;
            }
            var dt = Math.min(0.032, Math.max(0.001, (now - st.lastTime) / 1000));
            st.lastTime = now;

            st.scale.step(dt);
            st.tx.step(dt);
            st.ty.step(dt);
            st.dx.step(dt);
            st.dy.step(dt);

            st.el.style.setProperty('--coui-press-scale', st.scale.val.toFixed(4));
            st.el.style.setProperty('--coui-pull-x', st.tx.val.toFixed(2) + 'px');
            st.el.style.setProperty('--coui-pull-y', st.ty.val.toFixed(2) + 'px');
            st.el.style.setProperty('--coui-deform-x', st.dx.val.toFixed(4));
            st.el.style.setProperty('--coui-deform-y', st.dy.val.toFixed(4));

            var settled = st.scale.settled() && st.tx.settled() && st.ty.settled() && st.dx.settled() && st.dy.settled();
            if (settled && !st.down && st.scale.target === 1) {
                st.el.style.removeProperty('--coui-press-scale');
                st.el.style.removeProperty('--coui-pull-x');
                st.el.style.removeProperty('--coui-pull-y');
                st.el.style.removeProperty('--coui-deform-x');
                st.el.style.removeProperty('--coui-deform-y');
                st.raf = 0;
                return;
            }
            st.raf = requestAnimationFrame(step);
        }
        st.raf = requestAnimationFrame(step);
    }

    function beginElementMotion(el, x, y, usePressScale) {
        if (!el || motion.matches || !isCouiActive()) return null;
        var rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        var st = getOrCreateMotionState(el);
        st.nav = el.id === 'bottom-nav';
        st.w = st.nav ? el.offsetWidth : rect.width;
        st.h = st.nav ? el.offsetHeight : rect.height;
        if (st.nav) st.travelX = Math.min(34, Math.max(0, (window.innerWidth - st.w) / 2 - 17));
        st.startX = x;
        st.startY = y;
        st.down = true;
        st.usePressScale = usePressScale !== false;

        if (st.usePressScale) {
            var ps = getPressSpec(rect.width, rect.height, true);
            st.scale.configure(ps.response, ps.bounce);
            st.scale.target = st.nav ? 0.975 : pressTargetScale(st.w, st.h);
        } else {
            st.scale.snap(1);
        }
        st.tx.configure(0.15, 0.15);
        st.ty.configure(0.15, 0.15);
        st.dx.configure(0.15, 0.15);
        st.dy.configure(0.15, 0.15);
        runMotionLoop(st);
        return st;
    }

    function moveElementMotion(st, x, y) {
        if (!st || !st.down) return;
        var rawDx = x - st.startX;
        var rawDy = y - st.startY;
        if (Math.hypot(rawDx, rawDy) < 4) rawDx = rawDy = 0;
        st.tx.target = st.nav ? rubberBand(rawDx, 0.24, st.travelX) : rubberBand(rawDx, RUBBER_CURVE_RATIO, MAX_STRETCH_DIST);
        st.ty.target = st.nav ? rubberBand(rawDy, 0.32, rawDy > 0 ? 11 : 38) : rubberBand(rawDy, RUBBER_CURVE_RATIO, MAX_STRETCH_DIST);
        var maxS = deformMaxScale(st.w, st.h);
        var ds = deformScale(rawDx, rawDy, st.nav ? 92 : MAX_DEFORM_DIST, maxS);
        st.dx.target = ds[0];
        st.dy.target = ds[1];
        runMotionLoop(st);
    }

    function endElementMotion(st) {
        if (!st) return;
        st.down = false;
        if (st.usePressScale) {
            var ps = getPressSpec(st.w, st.h, false);
            st.scale.configure(ps.response, ps.bounce);
            st.scale.target = 1;
        }
        var hs = handUpSpec(st.w, st.h);
        st.tx.configure(hs.response, hs.bounce);
        st.ty.configure(hs.response, hs.bounce);
        st.dx.configure(hs.response, hs.bounce);
        st.dy.configure(hs.response, hs.bounce);
        st.tx.target = 0;
        st.ty.target = 0;
        st.dx.target = 1;
        st.dy.target = 1;
        runMotionLoop(st);
    }

    /* ---- PopupSpotLight (PopupMaterial.kt) ---- */
    var activeSpot = null;

    function startSpotlight(surface, clientX, clientY) {
        if (!surface || motion.matches || !isCouiActive()) return;
        var rect = surface.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        if (activeSpot) {
            cancelAnimationFrame(activeSpot.raf);
            activeSpot.el.style.removeProperty('--coui-spot-alpha');
        }

        var glow = createSpring(0.15, 0.0, 0.0005);
        var fx = createSpring(0.35, 0.15, 0.25);
        var fy = createSpring(0.35, 0.15, 0.25);
        fx.snap(clientX - rect.left);
        fy.snap(clientY - rect.top);
        glow.target = 1;

        var spot = { el: surface, rect: rect, glow: glow, fx: fx, fy: fy, lastTime: performance.now(), raf: 0 };

        function tick(now) {
            if (!isCouiActive()) {
                surface.style.removeProperty('--coui-spot-alpha');
                return;
            }
            var dt = Math.min(0.032, Math.max(0.001, (now - spot.lastTime) / 1000));
            spot.lastTime = now;
            spot.glow.step(dt);
            spot.fx.step(dt);
            spot.fy.step(dt);

            surface.style.setProperty('--coui-spot-x', spot.fx.val.toFixed(1) + 'px');
            surface.style.setProperty('--coui-spot-y', spot.fy.val.toFixed(1) + 'px');
            surface.style.setProperty('--coui-spot-alpha', spot.glow.val.toFixed(3));

            if (spot.glow.settled() && spot.fx.settled() && spot.fy.settled() && spot.glow.target === 0) {
                surface.style.removeProperty('--coui-spot-alpha');
                if (activeSpot === spot) activeSpot = null;
                return;
            }
            spot.raf = requestAnimationFrame(tick);
        }

        spot.raf = requestAnimationFrame(tick);
        activeSpot = spot;
    }

    /* ---- Shared Traveling Highlight Mask for COUI 17 Popup Menus (PopupListMask) ---- */
    var activePopupMask = null;

    function ensurePopupMask(menu) {
        var mask = menu.querySelector(':scope > .coui-popup-travel-mask');
        if (!mask) {
            mask = document.createElement('div');
            mask.className = 'coui-popup-travel-mask';
            mask.setAttribute('aria-hidden', 'true');
            menu.prepend(mask);
        }
        return mask;
    }

    function movePopupMaskTo(menu, option) {
        if (!menu || !option) return;
        var mask = ensurePopupMask(menu);
        var origin = menu.getBoundingClientRect();
        var box = option.getBoundingClientRect();
        var top = (box.top - origin.top) * menu.offsetHeight / origin.height + menu.scrollTop - menu.clientTop;
        var left = (box.left - origin.left) * menu.offsetWidth / origin.width + menu.scrollLeft - menu.clientLeft;
        var width = option.offsetWidth;
        var height = option.offsetHeight;
        mask.style.transform = 'translate3d(' + left + 'px, ' + top + 'px, 0)';
        mask.style.width = width + 'px';
        mask.style.height = height + 'px';
        mask.classList.add('visible');
        activePopupMask = mask;
    }

    function hidePopupMask() {
        if (!activePopupMask) return;
        activePopupMask.classList.remove('visible');
        activePopupMask = null;
    }

    /* ---- Thick Capsule Slider Fill Sync (Slider.kt) ---- */
    function syncSliderProgress(input) {
        if (!input || input.type !== 'range') return;
        var min = Number(input.min || 0);
        var max = Number(input.max || 100);
        var val = Number(input.value || 0);
        var pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
        input.style.setProperty('--coui-range-pct', Math.max(0, Math.min(100, pct)).toFixed(2) + '%');
    }

    function syncAllSliders() {
        document.querySelectorAll('input[type="range"]').forEach(syncSliderProgress);
    }

    /* ---- CardListGroup Adjacent Divider Fade (CardListGroup.kt) ---- */
    function setCardRowPressing(row, on) {
        if (!row) return;
        var prev = row.previousElementSibling;
        var next = row.nextElementSibling;
        if (prev && prev.classList.contains('info-divider')) prev.classList.toggle('coui-divider-faded', on);
        if (next && next.classList.contains('info-divider')) next.classList.toggle('coui-divider-faded', on);
    }

    /* ---- Global Event Wiring ---- */
    var currentPressedEl = null;
    var activePopupPanel = null;
    var activeCardRow = null;

    document.addEventListener('pointerdown', function (e) {
        if (!isCouiActive()) return;
        if (e.button !== 0 || e.isPrimary === false) return;
        var target = e.target;
        if (!target || !target.closest) return;
        if (target.closest('#btn-open-themes, #camera-options, .camera-grip, [disabled], [aria-disabled="true"]') || document.body.classList.contains('te-live-editing')) return;

        var popup = target.closest('#kebab-menu');
        if (popup) {
            activePopupPanel = beginElementMotion(popup, e.clientX, e.clientY, false);
            return;
        }

        var spotHit = target.closest(spotlightSelector);
        if (spotHit) startSpotlight(spotHit, e.clientX, e.clientY);

        var menu = target.closest('.glass-menu-list, .cos-menu-dropdown');
        if (menu && !target.closest('button') && !menu.classList.contains('native-scroll')) {
            var opt = target.closest('.glass-menu-option');
            if (opt && !opt.classList.contains('soon')) movePopupMaskTo(menu, opt);
            // PopupTouchMotion: deformation + rubberBand ON, pressScale OFF
            activePopupPanel = beginElementMotion(menu, e.clientX, e.clientY, false);
        }

        var row = target.closest('.unified-info-card .info-row, .unified-info-card .expandable-mount-box');
        if (row) {
            activeCardRow = row;
            setCardRowPressing(row, true);
        }

        var hit = target.closest(touchMotionSelector);
        if (hit && !hit.disabled && hit.getAttribute('aria-disabled') !== 'true') {
            currentPressedEl = hit;
            hit.classList.add('coui-pressed');
            activeMotion = beginElementMotion(hit, e.clientX, e.clientY, !hit.classList.contains('expandable-mount-box'));
        }
    }, { passive: true, capture: true });

    document.addEventListener('pointermove', function (e) {
        if (!isCouiActive() || e.isPrimary === false) return;
        if (activeSpot && activeSpot.glow.target) {
            activeSpot.fx.target = e.clientX - activeSpot.rect.left;
            activeSpot.fy.target = e.clientY - activeSpot.rect.top;
        }
        if (activeMotion) moveElementMotion(activeMotion, e.clientX, e.clientY);
        if (activePopupPanel) {
            moveElementMotion(activePopupPanel, e.clientX, e.clientY);
            if (activePopupPanel.el.id === 'kebab-menu') return;
            var under = document.elementFromPoint(e.clientX, e.clientY);
            var opt = under && under.closest ? under.closest('.glass-menu-option') : null;
            if (opt && activePopupPanel.el.contains(opt) && !opt.classList.contains('soon')) {
                movePopupMaskTo(activePopupPanel.el, opt);
            } else {
                hidePopupMask();
            }
        }
    }, { passive: true, capture: true });

    function releaseAll(e) {
        if (e && e.isPrimary === false) return;
        if (activeSpot) {
            activeSpot.glow.configure(0.40, 0.0);
            activeSpot.glow.target = 0;
        }
        hidePopupMask();
        if (activeCardRow) {
            setCardRowPressing(activeCardRow, false);
            activeCardRow = null;
        }
        if (activePopupPanel) {
            endElementMotion(activePopupPanel);
            activePopupPanel = null;
        }
        if (activeMotion) {
            endElementMotion(activeMotion);
            activeMotion = null;
        }
        if (currentPressedEl) {
            currentPressedEl.classList.remove('coui-pressed');
            currentPressedEl = null;
        }
    }

    document.addEventListener('pointerup', releaseAll, true);
    document.addEventListener('pointercancel', releaseAll, true);
    document.addEventListener('lostpointercapture', function (e) {
        if (activeMotion && activeMotion.nav && e.target === activeMotion.el) releaseAll(e);
    }, true);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) releaseAll();
    });
    window.addEventListener('blur', releaseAll);
    document.addEventListener('input', function (e) {
        if (e.target && e.target.type === 'range') syncSliderProgress(e.target);
    }, true);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncAllSliders);
    else syncAllSliders();

    global.AceThemeCoui = {
        createSpringEasing: createSpringEasing,
        pressTargetScale: pressTargetScale,
        getPressSpec: getPressSpec,
        rubberBand: rubberBand,
        deformScale: deformScale,
        syncAllSliders: syncAllSliders
    };
})(window);
