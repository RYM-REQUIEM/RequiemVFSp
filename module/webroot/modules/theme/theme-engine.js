// Core theme engine: storage, ZIP bundle import/export, CSS token + layout injection, and media binding.
(function (global) {
    'use strict';

    var DB_NAME = 'reqvfs_theme_db';
    var DB_VER = 1;
    var STORE_THEMES = 'themes';
    var STORE_ASSETS = 'assets';
    var ACTIVE_ID_KEY = 'reqvfs_active_theme_id';
    var BOOT_CACHE_KEY = 'reqvfs_theme_boot_cache_v1';
    var OWNED_SLOTS_KEY = 'reqvfs_theme_owned_slots_v1';
    var ROOT_THEMES_DIR = '/data/adb/reqvfs/themes';
    var SLOTS = ['appBg', 'cardHero', 'updaterHero', 'easterEgg'];
    var BUILD_OS_MAJOR = (global.ACE_BUILD_OS && Number(global.ACE_BUILD_OS.major)) || 17;
    var IS_RED_MONET_OS = false;
    var BUILD_UPDATER_STYLE = 'card';
    var DEFAULT_MONET_SEED = '#8A74F9';
    var DEFAULT_M3E_SEED = '#8A74F9';
    var DEFAULT_STOCK_MONET = { mode: 'custom', seed: '#8A74F9', webuiSlot: 'appBg' };

    var DEFAULT_THEMES = [
        {
            id: 'm3_expressive',
            builtin: true,
            name: 'MD3 Expressive',
            author: 'RequiemVFS',
            version: '1.0',
            uiStyle: 'm3e',
            glassPreset: 'realistic',
            updaterStyle: BUILD_UPDATER_STYLE,
            isLight: false,
            monet: { mode: 'custom', seed: DEFAULT_M3E_SEED, webuiSlot: 'appBg' },
            surfaces: { blur: null, cardAlpha: null, radius: null },
            sysprop: '',
            mediaMeta: {},
            mediaTransforms: {},
            layout: {},
            createdAt: 1700000001000,
            updatedAt: 1700000001000
        },
        {
            id: 'coui17',
            builtin: true,
            name: 'COUI',
            author: 'RequiemVFS',
            version: '1.0',
            uiStyle: 'coui',
            glassPreset: 'realistic',
            updaterStyle: BUILD_UPDATER_STYLE,
            isLight: false,
            monet: { mode: 'off', seed: '#1A8CFF', webuiSlot: 'appBg' },
            surfaces: { blur: null, cardAlpha: null, radius: null },
            sysprop: '',
            mediaMeta: {},
            mediaTransforms: {},
            layout: {},
            createdAt: 1700000002000,
            updatedAt: 1700000002000
        }
    ];

    var state = {
        themes: [],
        activeId: 'coui17',
        ready: false,
        readyPromise: null
    };

    function clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function normalizeTheme(raw) {
        var base = clone(DEFAULT_THEMES[0]);
        var t = raw && typeof raw === 'object' ? raw : {};
        base.id = String(t.id || ('theme_' + Date.now().toString(36))).replace(/[^a-zA-Z0-9_-]/g, '_');
        base.builtin = !!t.builtin;
        base.name = String(t.name || 'Моя тема').slice(0, 48);
        base.author = String(t.author || 'User').slice(0, 40);
        base.version = String(t.version || '1.0').slice(0, 16);
        base.uiStyle = (t.uiStyle === 'coui' || t.uiStyle === 'coui17') ? 'coui' : 'm3e';
        base.glassPreset = (t.glassPreset === 'natural' || t.glassPreset === 'soft') ? t.glassPreset : 'realistic';
        base.updaterStyle = (t.updaterStyle === 'card' || t.updaterStyle === 'fullscreen') ? t.updaterStyle : BUILD_UPDATER_STYLE;
        base.isLight = !!t.isLight;
        if (t.monet && typeof t.monet === 'object') {
            base.monet.mode = (['off', 'webui', 'device', 'custom'].indexOf(t.monet.mode) !== -1) ? t.monet.mode : 'off';
            base.monet.seed = global.AceThemeMonet ? global.AceThemeMonet.normalizeHex(t.monet.seed) : (t.monet.seed || DEFAULT_MONET_SEED);
            base.monet.webuiSlot = (SLOTS.indexOf(t.monet.webuiSlot) !== -1) ? t.monet.webuiSlot : 'appBg';
        }
        if (t.surfaces && typeof t.surfaces === 'object') {
            base.surfaces = {
                blur: (t.surfaces.blur != null) ? Number(t.surfaces.blur) : null,
                cardAlpha: (t.surfaces.cardAlpha != null) ? Number(t.surfaces.cardAlpha) : null,
                radius: (t.surfaces.radius != null) ? Number(t.surfaces.radius) : null
            };
        }
        base.sysprop = typeof t.sysprop === 'string' ? t.sysprop.slice(0, 64) : '';
        base.mediaMeta = (t.mediaMeta && typeof t.mediaMeta === 'object') ? clone(t.mediaMeta) : {};
        base.mediaTransforms = (t.mediaTransforms && typeof t.mediaTransforms === 'object') ? clone(t.mediaTransforms) : {};
        base.layout = (t.layout && typeof t.layout === 'object') ? clone(t.layout) : {};
        base.createdAt = Number(t.createdAt) || Date.now();
        base.updatedAt = Number(t.updatedAt) || Date.now();
        return base;
    }

    function openDb() {
        return new Promise(function (resolve, reject) {
            var req = indexedDB.open(DB_NAME, DB_VER);
            req.onupgradeneeded = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains(STORE_THEMES)) db.createObjectStore(STORE_THEMES, { keyPath: 'id' });
                if (!db.objectStoreNames.contains(STORE_ASSETS)) db.createObjectStore(STORE_ASSETS);
            };
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { reject(req.error); };
        });
    }

    async function dbGetAllThemes() {
        var db = await openDb();
        try {
            return await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_THEMES, 'readonly');
                var req = tx.objectStore(STORE_THEMES).getAll();
                req.onsuccess = function () { resolve(req.result || []); };
                req.onerror = function () { reject(req.error); };
            });
        } finally {
            db.close();
        }
    }

    async function dbPutTheme(theme) {
        var clean = normalizeTheme(theme);
        clean.updatedAt = Date.now();
        var db = await openDb();
        try {
            await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_THEMES, 'readwrite');
                tx.objectStore(STORE_THEMES).put(clean);
                tx.oncomplete = resolve;
                tx.onerror = tx.onabort = function () { reject(tx.error); };
            });
        } finally {
            db.close();
        }
        return clean;
    }

    async function dbDeleteTheme(id) {
        var db = await openDb();
        try {
            await new Promise(function (resolve, reject) {
                var tx = db.transaction([STORE_THEMES, STORE_ASSETS], 'readwrite');
                tx.objectStore(STORE_THEMES).delete(id);
                var assets = tx.objectStore(STORE_ASSETS);
                SLOTS.forEach(function (slot) { assets.delete(id + ':' + slot); });
                tx.oncomplete = resolve;
                tx.onerror = tx.onabort = function () { reject(tx.error); };
            });
        } finally {
            db.close();
        }
    }

    async function dbPutAsset(themeId, slot, blob, type) {
        var db = await openDb();
        try {
            await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_ASSETS, 'readwrite');
                tx.objectStore(STORE_ASSETS).put({ blob: blob, type: type || blob.type || 'application/octet-stream' }, themeId + ':' + slot);
                tx.oncomplete = resolve;
                tx.onerror = tx.onabort = function () { reject(tx.error); };
            });
        } finally {
            db.close();
        }
    }

    async function dbGetAsset(themeId, slot) {
        var db = await openDb();
        try {
            return await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_ASSETS, 'readonly');
                var req = tx.objectStore(STORE_ASSETS).get(themeId + ':' + slot);
                req.onsuccess = function () { resolve(req.result || null); };
                req.onerror = function () { reject(req.error); };
            });
        } finally {
            db.close();
        }
    }

    async function dbDeleteAsset(themeId, slot) {
        var db = await openDb();
        try {
            await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_ASSETS, 'readwrite');
                tx.objectStore(STORE_ASSETS).delete(themeId + ':' + slot);
                tx.oncomplete = resolve;
                tx.onerror = tx.onabort = function () { reject(tx.error); };
            });
        } finally {
            db.close();
        }
    }

    function sanitizeColor(v) {
        if (typeof v !== 'string') return '';
        var s = v.trim();
        if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
        if (/^rgba?\(\s*[0-9.,\s%]+\)$/.test(s)) return s;
        if (s === 'transparent' || s === 'none') return s;
        return '';
    }

    function buildLayoutCss(layout) {
        if (!layout || typeof layout !== 'object') return '';
        var chunks = [];
        Object.keys(layout).forEach(function (elId) {
            if (!/^[a-zA-Z0-9_-]+$/.test(elId)) return;
            var st = layout[elId];
            if (!st || typeof st !== 'object') return;
            var rules = [];
            var tx = Number(st.tx) || 0;
            var ty = Number(st.ty) || 0;
            if (tx !== 0 || ty !== 0) {
                rules.push('translate:' + tx + 'px ' + ty + 'px !important');
            }
            if (st.w != null && st.w !== '' && Number(st.w) > 0) {
                var unit = st.wUnit === '%' ? '%' : 'px';
                rules.push('width:' + Number(st.w) + unit + ' !important');
                rules.push('max-width:none !important');
            }
            if (st.h != null && st.h !== '' && Number(st.h) > 0) {
                rules.push('height:' + Number(st.h) + 'px !important');
                rules.push('min-height:' + Number(st.h) + 'px !important');
            }
            if (st.radius != null && st.radius !== '') {
                rules.push('border-radius:' + Math.max(0, Number(st.radius)) + 'px !important');
            }
            if (st.bg) {
                var cbg = sanitizeColor(st.bg);
                if (cbg) rules.push('background:' + cbg + ' !important');
            }
            if (st.textColor) {
                var ctc = sanitizeColor(st.textColor);
                if (ctc) rules.push('color:' + ctc + ' !important');
            }
            if (st.borderWidth != null && st.borderWidth !== '') {
                var bw = Math.max(0, Math.min(8, Number(st.borderWidth)));
                if (bw === 0) {
                    rules.push('border:0 !important');
                } else {
                    var bc = sanitizeColor(st.borderColor) || 'rgba(255,255,255,0.28)';
                    rules.push('border:' + bw + 'px solid ' + bc + ' !important');
                }
            }
            if (st.opacity != null && st.opacity !== '') {
                var op = Math.max(0.15, Math.min(1, Number(st.opacity)));
                rules.push('opacity:' + op + ' !important');
            }
            if (rules.length) {
                chunks.push('[data-theme-el="' + elId + '"]{' + rules.join(';') + ';}');
            }
        });
        return chunks.join('\n');
    }

    function injectDynamicCss(cssText) {
        var el = document.getElementById('ace5-theme-dynamic-css');
        if (!el) {
            el = document.createElement('style');
            el.id = 'ace5-theme-dynamic-css';
            document.head.appendChild(el);
        }
        el.textContent = cssText || '';
    }

    function applyTokenVars(theme, resolvedSeed) {
        var rootStyle = document.documentElement.style;
        function setRgbToken(key, hex) {
            var match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
            if (!match) {
                rootStyle.removeProperty(key);
                return;
            }
            var n = parseInt(match[1], 16);
            rootStyle.setProperty(key, [n >> 16, (n >> 8) & 255, n & 255].join(', '));
        }

        function applyPalette(palette) {
            var vars = palette.cssVars;
            Object.keys(vars).forEach(function (k) { rootStyle.setProperty(k, vars[k]); });
            // Transparent accents must use the same light/dark tone as solid controls.
            setRgbToken('--rq-accent-rgb', vars['--md-sys-color-primary']);
            document.body.classList.toggle('theme-light', !!theme.isLight);
            document.body.classList.toggle('light-mode', !!theme.isLight);
        }

        var monKeys = [
            '--md-sys-color-primary',
            '--rq-accent-rgb',
            '--md-sys-color-primary-container',
            '--md-sys-color-on-primary-container',
            '--md-sys-color-background',
            '--md-sys-color-on-background',
            '--md-sys-color-surface',
            '--md-sys-color-on-surface-variant',
            '--md-sys-color-outline',
            '--nav-bg',
            '--docked-btn-bg'
        ];
        var m3eKeys = [
            '--m3e-on-primary',
            '--m3e-secondary',
            '--m3e-on-secondary',
            '--m3e-secondary-container',
            '--m3e-on-secondary-container',
            '--m3e-tertiary',
            '--m3e-on-tertiary',
            '--m3e-tertiary-container',
            '--m3e-on-tertiary-container',
            '--m3e-outline-variant',
            '--m3e-surface-container-lowest',
            '--m3e-surface-container-low',
            '--m3e-surface-container',
            '--m3e-surface-container-high',
            '--m3e-surface-container-highest',
            '--m3e-surface-dim',
            '--m3e-surface-bright',
            '--m3e-inverse-surface',
            '--m3e-inverse-on-surface',
            '--m3e-inverse-primary',
            '--m3e-error',
            '--m3e-on-error',
            '--m3e-error-container',
            '--m3e-on-error-container',
            '--nm-nav-background'
        ];
        var couiKeys = [
            '--coui-primary',
            '--coui-on-primary',
            '--coui-secondary',
            '--coui-primary-text',
            '--coui-focus-outline',
            '--coui-bg',
            '--coui-surface',
            '--coui-surface-top',
            '--coui-bar',
            '--coui-card',
            '--coui-card-pressed',
            '--coui-secondary-button',
            '--coui-dialog-button',
            '--coui-transparent-button',
            '--coui-on-transparent-button',
            '--coui-label-primary',
            '--coui-label-secondary',
            '--coui-label-tertiary',
            '--coui-controls',
            '--coui-divider',
            '--coui-press',
            '--coui-slider-bg',
            '--coui-error',
            '--coui-error-container',
            '--coui-on-error-container',
            '--coui-success'
        ];

        var isM3e = theme.uiStyle === 'm3e';
        var isCoui = theme.uiStyle === 'coui';
        var isCustomUi = isM3e || isCoui;

        if (!isCustomUi && typeof global.applyPreset === 'function') {
            global.applyPreset(theme.glassPreset || 'realistic', false);
        }

        document.body.classList.toggle('ui-m3-expressive', isM3e);
        document.body.classList.toggle('ui-coui-17', isCoui);
        document.body.classList.toggle('ui-native', isCustomUi);
        if (global.initNavbarTextPreference) global.initNavbarTextPreference();
        if (isCustomUi) {
            document.body.classList.remove('glass-refract-active', 'glass-disabled');
        }

        var isCardUpdater = theme.updaterStyle === 'card';
        document.body.classList.toggle('theme-updater-card', isCardUpdater);
        var upView = document.getElementById('view-updater');
        if (upView) {
            upView.classList.toggle('updater-card-mode', isCardUpdater);
        }

        if (!isCustomUi && theme.surfaces) {
            if (theme.surfaces.blur != null && !isNaN(theme.surfaces.blur)) {
                rootStyle.setProperty('--glass-blur', Math.max(0, Math.min(48, Number(theme.surfaces.blur))) + 'px');
            }
            if (theme.surfaces.cardAlpha != null && !isNaN(theme.surfaces.cardAlpha)) {
                var ca = Math.max(0.02, Math.min(0.85, Number(theme.surfaces.cardAlpha)));
                var baseRgb = theme.isLight ? '255, 255, 255' : '12, 15, 13';
                rootStyle.setProperty('--card-surface', 'rgba(' + baseRgb + ', ' + ca.toFixed(2) + ')');
            }
        }

        var useMonet = theme.monet && theme.monet.mode && theme.monet.mode !== 'off';
        var pulseHex = useMonet
            ? (resolvedSeed || theme.monet.seed || DEFAULT_MONET_SEED)
            : (isCoui ? '#1A8CFF' : (isM3e ? DEFAULT_M3E_SEED : ''));
        setRgbToken('--boot-pulse-rgb', pulseHex);
        if (isM3e && global.AceThemeMonet && typeof global.AceThemeMonet.buildExpressiveTokens === 'function') {
            couiKeys.forEach(function (k) { rootStyle.removeProperty(k); });
            var m3Seed = useMonet ? (resolvedSeed || theme.monet.seed || DEFAULT_M3E_SEED) : DEFAULT_MONET_SEED;
            applyPalette(global.AceThemeMonet.buildExpressiveTokens(m3Seed, !!theme.isLight));
            return;
        }

        if (isCoui && global.AceThemeMonet && typeof global.AceThemeMonet.buildCouiTokens === 'function') {
            m3eKeys.forEach(function (k) { rootStyle.removeProperty(k); });
            var couiSeed = useMonet ? (resolvedSeed || theme.monet.seed || '#1A8CFF') : (theme.isLight ? '#0080FF' : '#1A8CFF');
            applyPalette(global.AceThemeMonet.buildCouiTokens(couiSeed, !!theme.isLight, useMonet));
            if (global.AceThemeCoui && typeof global.AceThemeCoui.syncAllSliders === 'function') {
                global.AceThemeCoui.syncAllSliders();
            }
            return;
        }

        m3eKeys.forEach(function (k) { rootStyle.removeProperty(k); });
        couiKeys.forEach(function (k) { rootStyle.removeProperty(k); });

        if ((useMonet || theme.isLight) && global.AceThemeMonet) {
            var seed = useMonet ? (resolvedSeed || (theme.monet && theme.monet.seed) || DEFAULT_MONET_SEED) : DEFAULT_MONET_SEED;
            applyPalette(global.AceThemeMonet.buildMonetTokens(seed, !!theme.isLight));
        } else {
            monKeys.forEach(function (k) { rootStyle.removeProperty(k); });
            document.body.classList.remove('theme-light');
            document.body.classList.remove('light-mode');
        }
    }

    function applyThemeVisualsSync(theme, resolvedSeed) {
        applyTokenVars(theme, resolvedSeed);
        var layoutCss = buildLayoutCss(theme.layout);
        if (theme.surfaces && theme.surfaces.radius != null && !isNaN(theme.surfaces.radius)) {
            var rad = Math.max(0, Math.min(48, Number(theme.surfaces.radius)));
            layoutCss += '\n.unified-info-card,.about-card,.glass-dialog,.glass-control-panel,.cos-updater-bottom-card{border-radius:' + rad + 'px !important;}';
        }
        injectDynamicCss(layoutCss);
        try {
            var pMode = theme.monet ? theme.monet.mode : 'off';
            var pSeed = resolvedSeed || (theme.monet && theme.monet.seed) || DEFAULT_MONET_SEED;
            var pHex = (pMode && pMode !== 'off') ? pSeed : ((theme.uiStyle === 'coui') ? '#1A8CFF' : ((theme.uiStyle === 'm3e') ? DEFAULT_M3E_SEED : ''));
            localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify({
                id: theme.id,
                osMajor: BUILD_OS_MAJOR,
                uiStyle: theme.uiStyle || 'glass',
                glassPreset: theme.glassPreset,
                updaterStyle: theme.updaterStyle || 'fullscreen',
                isLight: theme.isLight,
                seed: pSeed,
                monetMode: pMode,
                pulseHex: pHex,
                surfaces: theme.surfaces,
                layoutCss: layoutCss
            }));
        } catch (_) {}
    }

    async function resolveThemeSeed(theme) {
        if (!theme || !theme.monet || theme.monet.mode === 'off') return DEFAULT_MONET_SEED;
        if (theme.monet.mode === 'custom') return global.AceThemeMonet.normalizeHex(theme.monet.seed);
        if (theme.monet.mode === 'device') {
            var res = await global.AceThemeMonet.fetchDeviceMonetSeed(global.execCmd);
            theme.monet.seed = res.seed;
            return res.seed;
        }
        if (theme.monet.mode === 'webui') {
            var slot = theme.monet.webuiSlot || 'appBg';
            var asset = await dbGetAsset(theme.id, slot);
            if (asset && asset.blob) {
                theme.monet.seed = await global.AceThemeMonet.extractSeedFromBlob(asset.blob, asset.type || '');
                return theme.monet.seed;
            }
            var fallbackSeed = await global.AceThemeMonet.extractSeedFromMediaKey(slot);
            if (fallbackSeed === global.AceThemeMonet.DEFAULT_SEED && slot === 'appBg') {
                fallbackSeed = await global.AceThemeMonet.extractSeedFromMediaKey('cardHero');
            }
            theme.monet.seed = fallbackSeed;
            return fallbackSeed;
        }
        return '#76B383';
    }

    async function syncThemeMediaToActive(theme) {
        if (typeof global.ace5MediaPut !== 'function' || typeof global.ace5MediaDelete !== 'function') return;
        var ownedPrev = [];
        try { ownedPrev = JSON.parse(localStorage.getItem(OWNED_SLOTS_KEY) || '[]'); } catch (_) {}
        var ownedNext = [];
        var layerMap = {
            appBg: 'app-custom-bg-media',
            cardHero: 'main-card-media',
            updaterHero: 'updater-card-media',
            easterEgg: 'easter-egg-preview-media'
        };

        for (var i = 0; i < SLOTS.length; i++) {
            var slot = SLOTS[i];
            var asset = await dbGetAsset(theme.id, slot);
            var tr = (theme.mediaTransforms && theme.mediaTransforms[slot]) || { scale: 1, x: 50, y: 50 };
            if (asset && asset.blob) {
                ownedNext.push(slot);
                var fileObj;
                try {
                    fileObj = new File([asset.blob], slot + extForMime(asset.type), { type: asset.type });
                } catch (_) {
                    fileObj = asset.blob;
                }
                if (typeof global.ace5SetMediaTransform === 'function') {
                    global.ace5SetMediaTransform(slot, tr, false);
                }
                await global.ace5ApplyMediaRecord(slot, layerMap[slot], fileObj, false);
                if (typeof global.ace5SetMediaTransform === 'function') {
                    global.ace5SetMediaTransform(slot, tr, true);
                }
            } else if (ownedPrev.indexOf(slot) !== -1) {
                await global.ace5MediaDelete(slot);
                if (slot === 'appBg' && typeof global.applyCustomBackground === 'function') global.applyCustomBackground(null);
                if (slot === 'cardHero' && typeof global.applyCardHeroBackground === 'function') global.applyCardHeroBackground(null);
                if (slot === 'updaterHero' && typeof global.applyUpdaterCardHeroBackground === 'function') global.applyUpdaterCardHeroBackground(null);
                if (slot === 'easterEgg' && typeof global.resetEasterEggMedia === 'function') await global.resetEasterEggMedia();
            }
        }
        try { localStorage.setItem(OWNED_SLOTS_KEY, JSON.stringify(ownedNext)); } catch (_) {}
    }

    async function applyThemeSysprop(theme) {
        if (!theme || !theme.sysprop || typeof global.execCmd !== 'function') return;
        var val = String(theme.sysprop).trim();
        if (!val || val.length > 64) return;
        var modId = (global.ACE_DEVICE_CONFIG && global.ACE_DEVICE_CONFIG.moduleId) || 'ace5fix';
        var script = '/data/adb/modules/' + modId + '/webroot/scr/fs/sysprop.sh';
        var q = "'" + val.replace(/'/g, "'\\''") + "'";
        await global.execCmd('sh "' + script + '" set ' + q + ' && sh "' + script + '" apply').catch(function () {});
        if (typeof global.loadSysprop === 'function') global.loadSysprop().catch(function () {});
    }

    var _zipLoadPromise = null;
    async function ensureZip() {
        if (global.AceThemeZip) return global.AceThemeZip;
        if (!_zipLoadPromise && typeof global.ace5LoadScript === 'function') {
            _zipLoadPromise = global.ace5LoadScript('modules/theme/theme-zip.js').catch(function () { _zipLoadPromise = null; });
        }
        if (_zipLoadPromise) await _zipLoadPromise;
        return global.AceThemeZip || null;
    }

    async function persistThemeRootZip(theme) {
        if (typeof global.execCmd !== 'function') return;
        var zip = await ensureZip();
        if (!zip) return;
        try {
            var blob = await buildThemeZipBlob(theme);
            var bytes = new Uint8Array(await blob.arrayBuffer());
            if (bytes.length > 16 * 1024 * 1024) return; // safety cap 16 MB for shell sync
            var dirQ = "'" + ROOT_THEMES_DIR + "'";
            var safeId = theme.id.replace(/[^a-zA-Z0-9_-]/g, '_');
            var stage = ROOT_THEMES_DIR + '/.tmp_' + safeId + '_' + Date.now();
            var stageQ = "'" + stage + "'";
            await global.execCmd('mkdir -p ' + dirQ + ' ' + stageQ);
            var chunkSize = 24576;
            var chunks = Math.ceil(bytes.length / chunkSize);
            for (var i = 0; i < chunks; i++) {
                var slice = bytes.subarray(i * chunkSize, Math.min(bytes.length, (i + 1) * chunkSize));
                var bin = '';
                for (var k = 0; k < slice.length; k++) bin += String.fromCharCode(slice[k]);
                var b64 = btoa(bin);
                await global.execCmd("printf '%s' '" + b64 + "' | base64 -d > " + stageQ + "/" + i);
            }
            var parts = [];
            for (var j = 0; j < chunks; j++) parts.push(stageQ + '/' + j);
            await global.execCmd('cat ' + parts.join(' ') + ' > ' + dirQ + '/' + safeId + '.qfluid && rm -rf ' + stageQ);
        } catch (_) {}
    }

    async function restoreThemesFromRootIfEmpty(existing) {
        if (existing.length > 0 || typeof global.execCmd !== 'function') return existing;
        try {
            var res = await global.execCmd('ls -1 "' + ROOT_THEMES_DIR + '"/*.qfluid "' + ROOT_THEMES_DIR + '"/*.ace5theme "' + ROOT_THEMES_DIR + '"/*.zip 2>/dev/null');
            if (!res || res.errno !== 0 || !res.stdout) return existing;
            var zip = await ensureZip();
            if (!zip) return existing;
            var paths = res.stdout.trim().split(/\r?\n/).filter(Boolean);
            for (var i = 0; i < paths.length; i++) {
                try {
                    var b64Res = await global.execCmd('base64 "' + paths[i].replace(/"/g, '\\"') + '" 2>/dev/null');
                    if (b64Res && b64Res.errno === 0 && b64Res.stdout) {
                        var raw = atob(b64Res.stdout.replace(/\s+/g, ''));
                        var arr = new Uint8Array(raw.length);
                        for (var n = 0; n < raw.length; n++) arr[n] = raw.charCodeAt(n);
                        var imported = await importThemeZip(arr, true);
                        existing.push(imported);
                    }
                } catch (_) {}
            }
        } catch (_) {}
        return existing;
    }

    function extForMime(mime) {
        if (!mime) return '.bin';
        if (mime.indexOf('png') !== -1) return '.png';
        if (mime.indexOf('webp') !== -1) return '.webp';
        if (mime.indexOf('gif') !== -1) return '.gif';
        if (mime.indexOf('mp4') !== -1) return '.mp4';
        if (mime.indexOf('webm') !== -1) return '.webm';
        return '.jpg';
    }

    function mimeForName(name) {
        var l = String(name).toLowerCase();
        if (l.endsWith('.png')) return 'image/png';
        if (l.endsWith('.webp')) return 'image/webp';
        if (l.endsWith('.gif')) return 'image/gif';
        if (l.endsWith('.mp4')) return 'video/mp4';
        if (l.endsWith('.webm')) return 'video/webm';
        return 'image/jpeg';
    }

    async function buildThemeZipBlob(theme) {
        var manifest = clone(normalizeTheme(theme));
        var entries = [];
        for (var i = 0; i < SLOTS.length; i++) {
            var slot = SLOTS[i];
            var asset = await dbGetAsset(manifest.id, slot);
            if (asset && asset.blob) {
                var fname = 'media/' + slot + extForMime(asset.type);
                manifest.mediaMeta[slot] = { file: fname, type: asset.type };
                entries.push({ name: fname, data: asset.blob });
            } else {
                delete manifest.mediaMeta[slot];
            }
        }
        manifest.format = 'qfluid';
        manifest.engine = 'QuintFluid Engine';
        entries.unshift({
            name: 'manifest.json',
            data: JSON.stringify(manifest, null, 2)
        });
        var zip = await ensureZip();
        if (!zip) throw new Error('Theme ZIP module unavailable');
        return await zip.packZip(entries);
    }

    async function exportThemeZip(themeId) {
        var theme = getTheme(themeId);
        if (!theme) throw new Error('Theme not found');
        var blob = await buildThemeZipBlob(theme);
        var fileName = (theme.name || theme.id).replace(/[^a-zA-Z0-9_\u0400-\u04FF-]+/g, '_') + '.qfluid';
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
        return fileName;
    }

    async function importThemeZip(fileOrBytes, preserveId) {
        var zip = await ensureZip();
        if (!zip) throw new Error('Theme ZIP module unavailable');
        var files = await zip.unpackZip(fileOrBytes);
        var manifestBytes = files['manifest.json'];
        if (!manifestBytes) throw new Error('manifest.json missing in theme ZIP');
        var manifestText = new TextDecoder('utf-8').decode(manifestBytes);
        var rawManifest = JSON.parse(manifestText);
        var theme = normalizeTheme(rawManifest);
        theme.builtin = false;
        if (!preserveId || state.themes.some(function (t) { return t.id === theme.id; })) {
            theme.id = 'theme_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        }

        for (var i = 0; i < SLOTS.length; i++) {
            var slot = SLOTS[i];
            var meta = theme.mediaMeta && theme.mediaMeta[slot];
            var assetBytes = null;
            var mime = 'image/jpeg';
            if (meta && meta.file && files[meta.file]) {
                assetBytes = files[meta.file];
                mime = meta.type || mimeForName(meta.file);
            } else {
                var prefix = 'media/' + slot + '.';
                var matchedKey = Object.keys(files).find(function (k) { return k.indexOf(prefix) === 0; });
                if (matchedKey) {
                    assetBytes = files[matchedKey];
                    mime = mimeForName(matchedKey);
                }
            }
            if (assetBytes) {
                var blob = new Blob([assetBytes], { type: mime });
                await dbPutAsset(theme.id, slot, blob, mime);
            }
        }
        theme = await dbPutTheme(theme);
        upsertLocalTheme(theme);
        persistThemeRootZip(theme).catch(function () {});
        return theme;
    }

    function upsertLocalTheme(theme) {
        var idx = state.themes.findIndex(function (t) { return t.id === theme.id; });
        if (idx >= 0) state.themes[idx] = theme;
        else state.themes.push(theme);
    }

    function getTheme(id) {
        return state.themes.find(function (t) { return t.id === id; }) || null;
    }

    function getActiveTheme() {
        return getTheme(state.activeId) || state.themes[0] || normalizeTheme(DEFAULT_THEMES[0]);
    }

    function getThemes() {
        return state.themes.filter(function (theme) { return theme.id !== 'stock'; });
    }

    async function saveTheme(theme) {
        var saved = await dbPutTheme(theme);
        upsertLocalTheme(saved);
        persistThemeRootZip(saved).catch(function () {});
        if (saved.id === state.activeId) {
            var seed = await resolveThemeSeed(saved);
            applyThemeVisualsSync(saved, seed);
            if (saved.sysprop) await applyThemeSysprop(saved);
        }
        return saved;
    }

    async function createTheme(name, sourceThemeId) {
        var src = sourceThemeId ? getTheme(sourceThemeId) : getActiveTheme();
        var next = normalizeTheme(src ? clone(src) : DEFAULT_THEMES[0]);
        next.id = 'theme_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
        next.builtin = false;
        next.name = name || 'Новая тема';
        next.createdAt = Date.now();
        next.updatedAt = Date.now();
        if (src) {
            for (var i = 0; i < SLOTS.length; i++) {
                var slot = SLOTS[i];
                var a = await dbGetAsset(src.id, slot);
                if (a && a.blob) await dbPutAsset(next.id, slot, a.blob, a.type);
            }
        }
        var saved = await dbPutTheme(next);
        upsertLocalTheme(saved);
        persistThemeRootZip(saved).catch(function () {});
        return saved;
    }

    async function deleteTheme(id) {
        var t = getTheme(id);
        if (!t || t.builtin) return false;
        await dbDeleteTheme(id);
        state.themes = state.themes.filter(function (x) { return x.id !== id; });
        if (typeof global.execCmd === 'function') {
            var sId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
            global.execCmd('rm -f "' + ROOT_THEMES_DIR + '/' + sId + '.qfluid" "' + ROOT_THEMES_DIR + '/' + sId + '.ace5theme" "' + ROOT_THEMES_DIR + '/' + sId + '.zip"').catch(function () {});
        }
        if (state.activeId === id) {
            await activateTheme('coui17');
        }
        return true;
    }

    async function activateTheme(id) {
        var theme = getTheme(id === 'stock' ? 'coui17' : id) || getTheme('coui17');
        if (!theme) return null;
        state.activeId = theme.id;
        try { localStorage.setItem(ACTIVE_ID_KEY, theme.id); } catch (_) {}
        await syncThemeMediaToActive(theme);
        var seed = await resolveThemeSeed(theme);
        applyThemeVisualsSync(theme, seed);
        if (theme.sysprop) await applyThemeSysprop(theme);
        return theme;
    }

    async function previewDraft(draft) {
        var seed = await resolveThemeSeed(draft);
        applyThemeVisualsSync(draft, seed);
    }

    async function captureCurrentGlobalMediaIntoStock() {
        var stock = getTheme('stock');
        if (!stock || stock.mediaMeta._migratedGlobal) return;
        if (typeof global.ace5MediaGet !== 'function') return;
        for (var i = 0; i < SLOTS.length; i++) {
            var slot = SLOTS[i];
            var rec = await global.ace5MediaGet(slot);
            if (rec && rec.blob) {
                await dbPutAsset('stock', slot, rec.blob, rec.type || 'image/jpeg');
                if (typeof global.ace5GetMediaTransform === 'function') {
                    stock.mediaTransforms[slot] = global.ace5GetMediaTransform(slot);
                }
            }
        }
        stock.mediaMeta._migratedGlobal = true;
        await dbPutTheme(stock);
    }

    function applyBootCacheImmediate() {
        try {
            var raw = localStorage.getItem(BOOT_CACHE_KEY);
            if (!raw) return;
            var cached = JSON.parse(raw);
            if (cached.id === 'stock') return;
            if (cached.osMajor && Number(cached.osMajor) !== BUILD_OS_MAJOR) return;
            applyThemeVisualsSync(normalizeTheme({
                id: cached.id,
                uiStyle: cached.uiStyle,
                glassPreset: cached.glassPreset,
                updaterStyle: cached.updaterStyle,
                isLight: cached.isLight,
                monet: { mode: cached.monetMode || DEFAULT_STOCK_MONET.mode, seed: cached.seed || DEFAULT_MONET_SEED },
                surfaces: cached.surfaces
            }), cached.seed);
            if (cached.layoutCss) injectDynamicCss(cached.layoutCss);
        } catch (_) {}
    }

    async function init() {
        if (state.readyPromise) return state.readyPromise;
        state.readyPromise = (async function () {
            var list = [];
            try {
                list = await dbGetAllThemes();
            } catch (_) {
                list = [];
            }
            if (!list.length) {
                await restoreThemesFromRootIfEmpty(list);
            }
            var prevOsMajor = '';
            try { prevOsMajor = localStorage.getItem('ace5_last_build_major') || ''; } catch (_) {}
            var osChanged = !prevOsMajor || Number(prevOsMajor) !== BUILD_OS_MAJOR;
            try { localStorage.setItem('ace5_last_build_major', String(BUILD_OS_MAJOR)); } catch (_) {}

            for (var d = 0; d < DEFAULT_THEMES.length; d++) {
                var def = DEFAULT_THEMES[d];
                var existing = list.find(function (t) { return t.id === def.id; });
                if (!existing) {
                    var seeded = normalizeTheme(def);
                    if (def.id === 'stock') {
                        // Preserve user's previously chosen preset on first migration
                        try {
                            var oldPreset = localStorage.getItem('ace5_current_preset');
                            if (oldPreset === 'natural' || oldPreset === 'soft' || oldPreset === 'realistic') {
                                seeded.glassPreset = oldPreset;
                            }
                        } catch (_) {}
                    }
                    await dbPutTheme(seeded);
                    list.push(seeded);
                } else if (existing.builtin) {
                    var isUntouched = Number(existing.updatedAt || 0) <= 1700000002000;
                    var exSeed = (existing.monet && existing.monet.seed || '').toUpperCase();
                    var exMode = existing.monet ? existing.monet.mode : 'off';
                    var isBuiltinMonet = (def.id === 'stock' && ((exMode === 'off' && (exSeed === '#76B383' || exSeed === '#EB0028' || exSeed === '#E5141F')) || (exMode === 'custom' && (exSeed === '#EB0028' || exSeed === '#E5141F')))) ||
                        (def.id === 'm3_expressive' && exMode === 'custom' && (exSeed === '#8A74F9' || exSeed === '#EB0028' || exSeed === '#E5141F'));
                    var shouldSyncMonet = isUntouched || (osChanged && isBuiltinMonet);
                    var changed = (isUntouched && existing.updaterStyle !== def.updaterStyle) ||
                        (shouldSyncMonet && (!existing.monet || existing.monet.mode !== def.monet.mode || existing.monet.seed !== def.monet.seed));
                    if (changed) {
                        if (isUntouched) existing.updaterStyle = def.updaterStyle;
                        if (shouldSyncMonet) existing.monet = clone(def.monet);
                        await dbPutTheme(existing);
                    }
                }
            }
            state.themes = list.map(normalizeTheme);
            var savedActive = '';
            try { savedActive = localStorage.getItem(ACTIVE_ID_KEY) || ''; } catch (_) {}
            await captureCurrentGlobalMediaIntoStock();
            var coui = getTheme('coui17');
            if (coui && coui.name === 'COUI 17') {
                coui.name = 'COUI';
                await dbPutTheme(coui);
            }
            for (var ti = 0; ti < state.themes.length; ti++) {
                var th = state.themes[ti];
                if (th.id !== 'stock' && th.uiStyle === 'glass') {
                    th.uiStyle = 'coui';
                    await dbPutTheme(th);
                }
            }
            state.activeId = savedActive !== 'stock' && getTheme(savedActive) ? savedActive : 'coui17';
            if (!savedActive || savedActive === 'stock') {
                var legacy = getTheme('stock');
                for (var slot of SLOTS) {
                    var asset = await dbGetAsset('stock', slot);
                    if (asset && asset.blob && !(await dbGetAsset(coui.id, slot))) {
                        await dbPutAsset(coui.id, slot, asset.blob, asset.type);
                        if (legacy.mediaTransforms[slot]) coui.mediaTransforms[slot] = clone(legacy.mediaTransforms[slot]);
                    }
                }
                await dbPutTheme(coui);
                try { localStorage.setItem(ACTIVE_ID_KEY, coui.id); } catch (_) {}
            }

            var active = getActiveTheme();
            var seed = await resolveThemeSeed(active);
            applyThemeVisualsSync(active, seed);
            state.ready = true;
            return active;
        })();
        return state.readyPromise;
    }

    function reapplyActiveTheme() {
        if (!state.ready) {
            applyBootCacheImmediate();
            return;
        }
        var active = getActiveTheme();
        if (!active) return;
        applyThemeVisualsSync(active, (active.monet && active.monet.seed) || DEFAULT_MONET_SEED);
    }

    global.AceThemeEngine = {
        SLOTS: SLOTS,
        init: init,
        applyBootCacheImmediate: applyBootCacheImmediate,
        reapplyActiveTheme: reapplyActiveTheme,
        getThemes: getThemes,
        getTheme: getTheme,
        getActiveTheme: getActiveTheme,
        createTheme: createTheme,
        saveTheme: saveTheme,
        deleteTheme: deleteTheme,
        activateTheme: activateTheme,
        previewDraft: previewDraft,
        resolveThemeSeed: resolveThemeSeed,
        exportThemeZip: exportThemeZip,
        importThemeZip: importThemeZip,
        putAsset: dbPutAsset,
        getAsset: dbGetAsset,
        deleteAsset: dbDeleteAsset,
        normalizeTheme: normalizeTheme
    };

    // Инициализируем движок тем напрямую при загрузке без ожидания theme-editor.js.
    var _startEngine = function () { init().catch(function () {}); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _startEngine, { once: true });
    else _startEngine();

    // Ленивая заглушка UI редактора тем: загружает theme-zip.js и theme-editor.js только по клику.
    if (!global.AceThemeUI) {
        var _edPromise = null;
        var ensureEditor = function () {
            if (_edPromise) return _edPromise;
            _edPromise = (async function () {
                await ensureZip();
                if (typeof global.ace5LoadScript === 'function') {
                    await global.ace5LoadScript('modules/theme/theme-editor.js');
                }
                if (typeof global.initElasticButtons === 'function') global.initElasticButtons();
                return global.AceThemeUI;
            })().catch(function (e) { _edPromise = null; throw e; });
            return _edPromise;
        };
        var stubUi = {
            openThemesScreen: async function () { await ensureEditor(); if (global.AceThemeUI !== stubUi) return global.AceThemeUI.openThemesScreen(); },
            closeThemesScreen: function () {},
            openThemeEditor: async function (id) { await ensureEditor(); if (global.AceThemeUI !== stubUi) return global.AceThemeUI.openThemeEditor(id); },
            openAddThemeDialog: async function () { await ensureEditor(); if (global.AceThemeUI !== stubUi) return global.AceThemeUI.openAddThemeDialog(); },
            triggerImportThemeZip: async function () { await ensureEditor(); if (global.AceThemeUI !== stubUi) return global.AceThemeUI.triggerImportThemeZip(); }
        };
        global.AceThemeUI = stubUi;
    }
})(window);
