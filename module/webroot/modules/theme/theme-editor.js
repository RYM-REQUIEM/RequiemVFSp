// Theme Carousel Page (#view-themes), Theme Editor (#view-theme-editor), and Live Real-Page Editor (#te-live-fab).
(function (global) {
    'use strict';

    var ed = {
        open: false,
        liveEditing: false,
        liveMenuOpen: false,
        draft: null,
        originalId: '',
        tab: 'mount', // mount | updater | about | wallpapers
        selectedEl: '',
        scale: 0.65,
        cardUrls: [],
        previewAssets: new Map(),
        previewRevision: 0,
        liveTempUrls: []
    };

    function $(id) { return document.getElementById(id); }

    function ensureBusyOverlay() {
        var el = $('theme-busy-scrim');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'theme-busy-scrim';
        el.className = 'theme-busy-scrim';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.innerHTML =
            '<div class="theme-busy-box">' +
                '<div class="theme-busy-ring" aria-hidden="true"></div>' +
                '<div class="theme-busy-label" id="theme-busy-label">Применение темы…</div>' +
            '</div>';
        document.body.appendChild(el);
        return el;
    }

    async function withThemeLoading(label, taskFn) {
        var scrim = ensureBusyOverlay();
        var lbl = $('theme-busy-label');
        if (lbl) lbl.textContent = label || 'Загрузка…';
        scrim.classList.add('open');
        await new Promise(function (resolve) {
            requestAnimationFrame(function () {
                requestAnimationFrame(resolve);
            });
        });
        try {
            return await taskFn();
        } finally {
            scrim.classList.remove('open');
        }
    }

    function revokeUrls(arr) {
        while (arr.length) {
            try { URL.revokeObjectURL(arr.pop()); } catch (_) {}
        }
    }

    function escapeHtml(s) {
        return String(s || '').replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /* ---------------- Themes Carousel Screen (#000 Black) ---------------- */
    async function openThemesScreen() {
        if (!global.AceThemeEngine) return;
        await global.AceThemeEngine.init();
        var scr = $('view-themes');
        if (!scr) return;
        await renderCarousel();
        scr.classList.add('open');
        scr.setAttribute('aria-hidden', 'false');
    }

    function closeThemesScreen() {
        var scr = $('view-themes');
        if (!scr) return;
        scr.classList.remove('open');
        scr.setAttribute('aria-hidden', 'true');
        revokeUrls(ed.cardUrls);
    }

    function nativePreview(theme, tab, hero) {
        var m3 = theme.uiStyle === 'm3e';
        var glass = theme.uiStyle === 'glass';
        var custom = theme.monet && theme.monet.mode !== 'off';
        var seed = custom && theme.monet.seed ? theme.monet.seed : (glass || m3 ? global.AceThemeMonet.DEFAULT_SEED : (theme.isLight ? '#0080FF' : '#1A8CFF'));
        var colors = glass
            ? global.AceThemeMonet.buildMonetTokens(seed, theme.isLight).cssVars
            : m3 ? global.AceThemeMonet.buildExpressiveTokens(seed, theme.isLight).cssVars
                : global.AceThemeMonet.buildCouiTokens(seed, theme.isLight, custom).cssVars;
        var ui = document.createElement('div');
        ui.className = 'native-preview ' + (glass ? 'preview-stock' : m3 ? 'preview-material' : 'preview-coui');
        var updater = tab === 'updater';
        if (updater) ui.classList.add('mini-updater', theme.updaterStyle === 'card' ? 'mini-card' : 'mini-fullscreen');
        ui.setAttribute('aria-hidden', 'true');
        ui.style.setProperty('--mini-paper', colors['--md-sys-color-background']);
        ui.style.setProperty('--mini-ink', colors['--md-sys-color-on-background']);
        ui.style.setProperty('--mini-panel', colors[glass ? '--md-sys-color-surface' : m3 ? '--m3e-surface-container' : '--coui-surface']);
        ui.style.setProperty('--mini-accent', colors['--md-sys-color-primary']);
        ui.style.setProperty('--mini-button', colors['--m3e-on-primary'] || '#fff');

        function add(parent, cls, text) {
            var node = document.createElement('div');
            node.className = 'mini-' + cls;
            if (text) node.textContent = text;
            parent.appendChild(node);
            return node;
        }
        var title = document.querySelector('#nav-' + tab + ' .nav-label');
        add(ui, 'title', title && title.textContent);
        if (tab !== 'about') {
            var banner = add(ui, 'banner');
            banner.appendChild(hero);
            var os = $(updater ? 'updater-os-name' : 'mount-os-name') || $('rq-hero-tier');
            if (updater && $('updater-os-num')) add(banner, 'number', $('updater-os-num').textContent.trim());
            if (os && os.querySelector('img')) {
                var logo = os.querySelector('img').cloneNode();
                logo.removeAttribute('class');
                logo.removeAttribute('onerror');
                banner.appendChild(logo);
            } else if (os) add(banner, 'os', os.textContent);
            var num = $('mount-os-num');
            var devEl = updater ? $('updater-device-name') : ($('mount-device-name') || $('rq-hero-kmi'));
            add(banner, 'device', updater ? (devEl ? devEl.textContent : '') : [num ? num.textContent.trim() : '', (num && num.dataset.deviceName) || (devEl ? devEl.textContent : '')].filter(Boolean).join('  |  '));
            var ddEl = $('dropdown-selected-text');
            if (tab === 'mount' && ddEl && ddEl.dataset.mode) add(banner, 'mode', ddEl.dataset.mode);
        }
        if (tab === 'mount') {
            var list = add(ui, 'rows');
            document.querySelectorAll('[data-theme-el="mount-info-card"] .info-row').forEach(function (row) {
                if (list.childElementCount >= 4) return;
                var entry = add(list, 'row');
                var sysIco = row.querySelector('.system-icon');
                if (!glass && sysIco) entry.appendChild(sysIco.cloneNode(true));
                var lblEl = row.querySelector('.info-label');
                var valEl = row.querySelector('.info-val');
                var label = add(entry, 'label', lblEl ? lblEl.textContent : '');
                add(m3 ? label : entry, 'value', valEl ? valEl.textContent : '');
            });
        } else if (updater) {
            var summary = add(ui, 'summary');
            var stEl = $('cos-status-title');
            var cvEl = $('current-version-text');
            var btEl = $('btn-text');
            var bnEl = $('btn-view-notes');
            add(summary, 'status', stEl ? stEl.textContent.trim() : 'RequiemVFS');
            add(summary, 'version', cvEl ? cvEl.textContent.trim() : '');
            add(summary, 'action', btEl ? btEl.textContent.trim() : 'Модули');
            add(summary, 'notes', bnEl ? bnEl.textContent.trim() : '');
        } else {
            var infoList = document.querySelector('.module-info-list');
            var themeTitle = document.querySelector('.theme-entry-title');
            add(ui, 'summary', infoList ? infoList.innerText.trim() : 'RequiemVFS');
            add(ui, 'action', themeTitle ? themeTitle.textContent : 'Темы');
        }
        var nav = add(ui, 'nav');
        document.querySelectorAll('#bottom-nav .nav-item').forEach(function (item) {
            var coui = theme.uiStyle === 'coui';
            var icoEl = item.querySelector(coui ? '.coui-tab-icon' : '.nav-icon');
            if (!icoEl) return;
            var icon = icoEl.cloneNode(true);
            if (!coui) icon.removeAttribute('class');
            var button = add(nav, item.dataset.view === tab ? 'current' : 'other');
            button.appendChild(icon);
            var navLbl = item.querySelector('.nav-label');
            if (coui && navLbl && localStorage.getItem('ace5_navbar_text') !== '0') add(button, 'caption', navLbl.textContent);
        });
        return ui;
    }

    async function renderCarousel() {
        var track = $('theme-carousel-track');
        if (!track) return;
        revokeUrls(ed.cardUrls);
        track.innerHTML = '';

        var themes = global.AceThemeEngine.getThemes();
        var active = global.AceThemeEngine.getActiveTheme();

        themes.sort(function (a, b) {
            if (a.id === active.id) return -1;
            if (b.id === active.id) return 1;
            if (a.builtin && !b.builtin) return -1;
            if (!a.builtin && b.builtin) return 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
        });

        for (var i = 0; i < themes.length; i++) {
            var t = themes[i];
            var isActive = t.id === active.id;
            var uiStyle = t.uiStyle === 'm3e' ? 'm3e' : 'coui';
            var useMonet = t.monet && t.monet.mode && t.monet.mode !== 'off';
            var monDefault = (global.AceThemeMonet && global.AceThemeMonet.DEFAULT_SEED) || '#76B383';
            var defaultAccent = (uiStyle === 'coui') ? (t.isLight ? '#0080FF' : '#1A8CFF') : monDefault;
            var seed = (useMonet && t.monet.seed) ? t.monet.seed : defaultAccent;

            var card = document.createElement('div');
            card.className = 'theme-card' + (isActive ? ' is-active' : '') + (uiStyle === 'm3e' ? ' is-m3e' : (uiStyle === 'coui' ? ' is-coui' : ''));
            card.setAttribute('data-theme-id', t.id);

            var hero = document.createElement('div');
            hero.className = 'mini-media';
            var screen = nativePreview(t, 'mount', hero);
            var wallpaper = document.createElement('div');
            wallpaper.className = 'mini-surface';
            screen.prepend(wallpaper);
            await Promise.all(['cardHero', 'appBg'].map(async function (slot) {
                try {
                    var asset = await global.AceThemeEngine.getAsset(t.id, slot);
                    if (!asset || !asset.blob || String(asset.type || '').startsWith('video/')) return;
                    var image = document.createElement('img');
                    image.src = URL.createObjectURL(asset.blob);
                    ed.cardUrls.push(image.src);
                    image.alt = '';
                    if (global.ace5ApplyTransformToElement && t.mediaTransforms && t.mediaTransforms[slot]) {
                        global.ace5ApplyTransformToElement(image, t.mediaTransforms[slot]);
                    }
                    (slot === 'cardHero' ? hero : wallpaper).appendChild(image);
                } catch (_) {}
            }));
            var modeText = (t.isLight ? 'Светлая' : 'Тёмная') + (useMonet ? ' · Monet' : '');

            card.innerHTML =
                '<div class="theme-card-preview">' +
                    '<span class="theme-card-badge">' + (isActive ? 'Текущая' : (t.builtin ? 'Встроенная' : 'Тема')) + '</span>' +
                '</div>' +
                '<div class="theme-card-meta">' +
                    '<div style="min-width:0;">' +
                        '<div class="theme-card-name">' + escapeHtml(t.name) + '</div>' +
                        '<div class="theme-card-sub">' + escapeHtml(t.author + ' · ' + modeText) + '</div>' +
                    '</div>' +
                    '<span class="theme-card-swatch" style="background:' + escapeHtml(seed) + ';"></span>' +
                '</div>' +
                '<div class="theme-card-actions">' +
                    (isActive
                        ? '<button type="button" class="theme-mini-act primary" data-act="edit">Настроить</button>'
                        : '<button type="button" class="theme-mini-act primary" data-act="apply">Применить</button>') +
                    '<button type="button" class="theme-mini-act" data-act="export" title="Экспорт .qfluid">Экспорт</button>' +
                    (t.builtin ? '' : '<button type="button" class="theme-mini-act danger" data-act="delete" title="Удалить">✕</button>') +
                '</div>';

            card.querySelector('.theme-card-preview').appendChild(screen);

            (function (themeObj) {
                card.addEventListener('click', function (ev) {
                    var btn = ev.target.closest('[data-act]');
                    if (btn) {
                        ev.stopPropagation();
                        var act = btn.getAttribute('data-act');
                        if (act === 'apply') {
                            withThemeLoading('Применение темы…', function () {
                                return global.AceThemeEngine.activateTheme(themeObj.id).then(renderCarousel);
                            });
                        } else if (act === 'edit') {
                            openThemeEditor(themeObj.id);
                        } else if (act === 'export') {
                            withThemeLoading('Экспорт темы…', function () {
                                return global.AceThemeEngine.exportThemeZip(themeObj.id);
                            }).catch(function (err) {
                                if (global.showDialog) global.showDialog('Ошибка', String(err && err.message || err), false);
                            });
                        } else if (act === 'delete') {
                            if (global.showDialog) {
                                global.showDialog('Удалить тему', 'Удалить «' + themeObj.name + '»?', true, function () {
                                    global.AceThemeEngine.deleteTheme(themeObj.id).then(renderCarousel);
                                });
                            } else {
                                global.AceThemeEngine.deleteTheme(themeObj.id).then(renderCarousel);
                            }
                        }
                        return;
                    }
                    openThemeEditor(themeObj.id);
                });
            })(t);

            track.appendChild(card);
            if (isActive) track.scrollLeft = 0;
        }
    }

    function openAddThemeDialog() {
        var dlg = $('theme-add-dialog');
        if (dlg) dlg.classList.add('show');
    }

    function closeAddThemeDialog() {
        var dlg = $('theme-add-dialog');
        if (dlg) dlg.classList.remove('show');
    }

    async function handleCreateNewTheme() {
        closeAddThemeDialog();
        var count = global.AceThemeEngine.getThemes().length;
        var created = await global.AceThemeEngine.createTheme('Тема #' + count, global.AceThemeEngine.getActiveTheme().id);
        await renderCarousel();
        openThemeEditor(created.id);
    }

    function triggerImportThemeZip() {
        closeAddThemeDialog();
        var inp = $('theme-import-input');
        if (inp) {
            inp.value = '';
            inp.click();
        }
    }

    async function handleImportThemeZip(e) {
        var file = e && e.target && e.target.files && e.target.files[0];
        if (!file) return;
        try {
            var imported = await withThemeLoading('Импорт темы…', function () {
                return global.AceThemeEngine.importThemeZip(file, false);
            });
            await renderCarousel();
            if (global.showDialog) {
                global.showDialog('Тема импортирована', 'Тема «' + imported.name + '» добавлена в карусель.', false);
            }
        } catch (err) {
            if (global.showDialog) {
                global.showDialog('Ошибка импорта', String(err && err.message || err), false);
            }
        }
    }

    /* ---------------- Theme Editor Screen (Pure Wallpaper Previews) ---------------- */
    async function openThemeEditor(themeId) {
        var orig = global.AceThemeEngine.getTheme(themeId) || global.AceThemeEngine.getActiveTheme();
        if (!orig) return;
        clearPreview();
        ed.open = true;
        ed.liveEditing = false;
        ed.liveMenuOpen = false;
        ed.originalId = orig.id;
        ed.draft = global.AceThemeEngine.normalizeTheme(JSON.parse(JSON.stringify(orig)));
        ed.tab = 'mount';
        ed.selectedEl = '';

        var scr = $('view-theme-editor');
        if (!scr) return;
        var nameInp = $('te-theme-name');
        if (nameInp) nameInp.value = ed.draft.name;
        var sysInp = $('te-sysprop-input');
        if (sysInp) sysInp.value = ed.draft.sysprop || '';

        scr.classList.add('open');
        scr.setAttribute('aria-hidden', 'false');
        syncEditorControls();
        await global.AceThemeEngine.previewDraft(ed.draft);
        await renderEditorTab();
    }

    async function closeThemeEditor(saveAndApply) {
        if (!ed.open) return;
        if (ed.liveEditing) {
            exitLiveEditDomOnly();
        }
        if (saveAndApply && ed.draft) {
            var nameInp = $('te-theme-name');
            if (nameInp && nameInp.value.trim()) ed.draft.name = nameInp.value.trim().slice(0, 48);
            var sysInp = $('te-sysprop-input');
            if (sysInp) ed.draft.sysprop = sysInp.value.trim().slice(0, 64);

            await withThemeLoading('Применение темы…', async function () {
                await global.AceThemeEngine.saveTheme(ed.draft);
                await global.AceThemeEngine.activateTheme(ed.draft.id);
            });
        } else {
            var active = global.AceThemeEngine.getActiveTheme();
            await global.AceThemeEngine.previewDraft(active);
            if (typeof global.restoreAce5Media === 'function') {
                await global.restoreAce5Media();
            }
        }

        ed.open = false;
        if (global.ReqvfsEaster && typeof global.ReqvfsEaster.stop === 'function') global.ReqvfsEaster.stop();
        clearPreview();
        ed.selectedEl = '';
        var scr = $('view-theme-editor');
        if (scr) {
            scr.classList.remove('open');
            scr.setAttribute('aria-hidden', 'true');
        }
        await renderCarousel();
    }

    function setEditorTab(tab) {
        ed.tab = tab;
        renderEditorTab();
    }

    function syncEditorControls() {
        if (!ed.draft) return;
        document.querySelectorAll('#te-tabs .te-tab').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-tab') === ed.tab);
        });
        document.querySelectorAll('[data-te-monet]').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-te-monet') === (ed.draft.monet && ed.draft.monet.mode));
        });
        var curUiStyle = ed.draft.uiStyle === 'm3e' ? 'm3e' : 'coui';
        document.querySelectorAll('[data-te-uistyle]').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-te-uistyle') === curUiStyle);
        });
        var presetRow = $('te-glass-preset-row');
        if (presetRow) {
            presetRow.style.display = (curUiStyle === 'glass') ? 'flex' : 'none';
        }
        document.querySelectorAll('[data-te-preset]').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-te-preset') === ed.draft.glassPreset);
        });
        document.querySelectorAll('[data-te-upd]').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-te-upd') === (ed.draft.updaterStyle || 'fullscreen'));
        });
        var lightBtn = $('te-light-toggle');
        if (lightBtn) {
            lightBtn.classList.toggle('active', !!ed.draft.isLight);
            lightBtn.setAttribute('aria-pressed', String(!!ed.draft.isLight));
        }

        var updTitle = $('te-wp-updaterHero-title');
        if (updTitle) {
            updTitle.textContent = (ed.draft.updaterStyle === 'card')
                ? 'Обои карточки апдейтера (2.8)'
                : 'Обои апдейтера (3.0)';
        }

        var cp = $('te-color-picker');
        var defSeed = (global.AceThemeMonet && global.AceThemeMonet.DEFAULT_SEED) || '#76B383';
        if (cp) cp.value = (ed.draft.monet && ed.draft.monet.seed) || defSeed;

        var controlsBar = $('te-controls-bar');
        if (controlsBar) {
            controlsBar.style.display = (ed.tab === 'wallpapers' || ed.tab === 'easter') ? 'none' : 'flex';
        }
    }

    async function renderEditorTab() {
        syncEditorControls();
        var prevPane = $('te-preview-pane');
        var wpPane = $('te-wallpapers-pane');
        var eePane = $('te-easter-pane');
        if (!prevPane || !wpPane) return;

        if (global.ReqvfsEaster && typeof global.ReqvfsEaster.stop === 'function') global.ReqvfsEaster.stop();

        if (ed.tab === 'easter' && eePane) {
            ed.previewRevision++;
            prevPane.querySelectorAll('video').forEach(function (video) { video.pause(); });
            prevPane.style.display = 'none';
            wpPane.classList.remove('active');
            eePane.classList.add('active');
            if (global.ReqvfsEaster && typeof global.ReqvfsEaster.syncUi === 'function') global.ReqvfsEaster.syncUi();
            return;
        }
        if (eePane) eePane.classList.remove('active');

        if (ed.tab === 'wallpapers') {
            ed.previewRevision++;
            prevPane.querySelectorAll('video').forEach(function (video) { video.pause(); });
            prevPane.style.display = 'none';
            wpPane.classList.add('active');
            await refreshThemeWallpaperStatuses();
            return;
        }
        wpPane.classList.remove('active');
        prevPane.style.display = 'flex';
        await renderWallpaperPreview();
    }

    function stripDuplicateIds(node) {
        if (node.id) {
            node.setAttribute('data-orig-id', node.id);
            node.removeAttribute('id');
        }
        node.querySelectorAll('[id]').forEach(function (el) {
            el.setAttribute('data-orig-id', el.id);
            el.removeAttribute('id');
        });
        node.querySelectorAll('button, input, select').forEach(function (ctrl) {
            ctrl.removeAttribute('onclick');
            ctrl.removeAttribute('onchange');
        });
    }

    async function resolveSlotRecord(slot) {
        if (!ed.draft) return null;
        var asset = await global.AceThemeEngine.getAsset(ed.draft.id, slot);
        if (!asset && typeof global.ace5MediaGet === 'function') {
            asset = await global.ace5MediaGet(slot);
        }
        return asset;
    }

    function discardAsset(slot) {
        var entry = ed.previewAssets.get(slot);
        if (!entry) return;
        ed.previewAssets.delete(slot);
        if (entry.media && entry.media.tagName === 'VIDEO') entry.media.pause();
        if (entry.url) URL.revokeObjectURL(entry.url);
    }

    function clearPreview() {
        ed.previewRevision++;
        ed.previewAssets.forEach(function (_, slot) { discardAsset(slot); });
        var stage = $('te-preview-scale');
        if (stage) stage.replaceChildren();
    }

    function makeMedia(asset, entry) {
        if (!asset || (!asset.blob && !asset.sourceUrl && !asset.legacySrc)) return null;
        var url = asset.blob ? URL.createObjectURL(asset.blob) : (asset.sourceUrl || asset.legacySrc);
        if (asset.blob) entry.url = url;
        var isVid = String(asset.type || '').indexOf('video/') === 0;
        var media = document.createElement(isVid ? 'video' : 'img');
        media.alt = '';
        if (isVid) { media.muted = true; media.loop = true; media.playsInline = true; }
        media.src = url;
        entry.media = media;
        return media;
    }

    function previewAsset(slot) {
        if (ed.previewAssets.has(slot)) return ed.previewAssets.get(slot).ready;
        var entry = {};
        ed.previewAssets.set(slot, entry);
        entry.ready = resolveSlotRecord(slot).then(async function (asset) {
            if (ed.previewAssets.get(slot) !== entry) return null;
            var media = makeMedia(asset, entry);
            if (media && media.decode) await media.decode();
            return media;
        }).catch(function () {
            if (ed.previewAssets.get(slot) === entry) discardAsset(slot);
            return null;
        });
        return entry.ready;
    }

    function attachMedia(container, slot, media) {
        if (!media) return;
        var tr = (ed.draft.mediaTransforms && ed.draft.mediaTransforms[slot]) ||
                 (typeof global.ace5GetMediaTransform === 'function' ? global.ace5GetMediaTransform(slot) : { scale: 1, x: 50, y: 50 });
        container.style.display = 'block';
        container.replaceChildren(media);
        if (media.tagName === 'VIDEO') media.play().catch(function () {});
        if (typeof global.ace5ApplyTransformToElement === 'function') {
            global.ace5ApplyTransformToElement(media, tr);
        }
    }

    function resizePreview() {
        var pane = $('te-preview-pane');
        var frame = $('te-phone-frame');
        var stage = $('te-preview-scale');
        if (!pane || !frame || !stage || !ed.draft) return;

        var paneRect = pane.getBoundingClientRect();
        var availW = Math.max(200, paneRect.width - 24);
        var availH = Math.max(125, paneRect.height - 68);
        var baseW = 390;
        var baseH = 740;
        var scale = Math.min(availW / baseW, availH / baseH);
        scale = Math.min(0.82, scale);
        ed.scale = scale;

        frame.style.width = Math.round(baseW * scale) + 'px';
        frame.style.height = Math.round(baseH * scale) + 'px';

        stage.style.width = baseW + 'px';
        stage.style.height = baseH + 'px';
        stage.style.transform = 'scale(' + scale + ')';
    }

    async function renderWallpaperPreview() {
        var stage = $('te-preview-scale');
        if (!stage || !ed.draft || !ed.open || ed.liveEditing || ed.tab === 'wallpapers') return;
        var revision = ++ed.previewRevision;
        var slot = ed.tab === 'mount' ? 'cardHero' : 'updaterHero';
        var assets = await Promise.all([
            ed.tab === 'updater' && ed.draft.updaterStyle !== 'card' ? null : previewAsset('appBg'),
            ed.tab === 'about' ? null : previewAsset(slot)
        ]);
        if (ed.previewRevision !== revision || !ed.open || ed.liveEditing) return;
        resizePreview();
        var hero = document.createElement('div');
        hero.className = 'mini-media';
        var preview = nativePreview(ed.draft, ed.tab, hero);
        var tokens = getComputedStyle(document.body);
        preview.style.setProperty('--mini-accent', tokens.getPropertyValue('--md-sys-color-primary'));
        preview.style.setProperty('--mini-ink', tokens.getPropertyValue('--md-sys-color-on-background'));
        preview.style.setProperty('--mini-panel', tokens.getPropertyValue(ed.draft.uiStyle === 'glass' ? '--md-sys-color-surface' : '--panel'));
        preview.style.setProperty('--mini-paper', tokens.getPropertyValue('--md-sys-color-background'));
        var surface = document.createElement('div');
        surface.className = 'mini-surface';
        preview.prepend(surface);
        var bgLayer = $('te-preview-bg');
        if (bgLayer) bgLayer.style.display = 'none';
        stage.querySelectorAll('video').forEach(function (video) { video.pause(); });
        stage.replaceChildren(preview);
        attachMedia(surface, 'appBg', assets[0]);
        attachMedia(hero, slot, assets[1]);
    }

    /* ---------------- Live Edit Mode on Real WebUI Pages ---------------- */
    async function mountDraftMediaToLivePages() {
        revokeUrls(ed.liveTempUrls);
        var map = [
            ['appBg', 'app-custom-bg-media'],
            ['cardHero', 'main-card-media'],
            ['updaterHero', 'updater-card-media']
        ];
        for (var i = 0; i < map.length; i++) {
            var slot = map[i][0];
            var layer = document.getElementById(map[i][1]);
            if (!layer) continue;
            var asset = await global.AceThemeEngine.getAsset(ed.draft.id, slot);
            if (asset && asset.blob) {
                var entry = {};
                attachMedia(layer, slot, makeMedia(asset, entry));
                ed.liveTempUrls.push(entry.url);
                if (slot === 'appBg' && $('app-custom-bg')) $('app-custom-bg').style.opacity = '1';
            }
        }
    }

    async function enterLiveEditMode() {
        if (!ed.draft) return;
        clearPreview();
        ed.returnView = document.body.dataset.view || 'mount';
        ed.returnScroll = window.scrollY;
        ed.liveEditing = true;
        ed.liveMenuOpen = false;
        ed.selectedEl = '';

        var themesScr = $('view-themes');
        var edScr = $('view-theme-editor');
        if (themesScr) themesScr.classList.remove('open');
        if (edScr) edScr.classList.remove('open');

        document.body.classList.add('te-live-editing');
        if (typeof global.switchView === 'function') {
            var targetView = (ed.tab === 'wallpapers') ? 'mount' : ed.tab;
            global.switchView(targetView);
        }
        await global.AceThemeEngine.previewDraft(ed.draft);
        await mountDraftMediaToLivePages();
        syncLiveMenuUi();
        hideSelectionOverlay();
    }

    function exitLiveEditDomOnly() {
        ed.liveEditing = false;
        ed.liveMenuOpen = false;
        ed.selectedEl = '';
        if (ed.returnView && global.switchView) global.switchView(ed.returnView);
        window.scrollTo(0, ed.returnScroll || 0);
        document.body.classList.remove('te-live-editing');
        revokeUrls(ed.liveTempUrls);
        hideSelectionOverlay();
        var menu = $('te-live-menu');
        if (menu) menu.classList.remove('open');
    }

    async function finishLiveEdit(saveAndExit) {
        if (!ed.liveEditing) return;
        exitLiveEditDomOnly();
        if (saveAndExit) {
            await closeThemeEditor(true);
            return;
        }
        // Return to Theme Editor keeping draft intact
        var themesScr = $('view-themes');
        var edScr = $('view-theme-editor');
        if (themesScr) themesScr.classList.add('open');
        if (edScr) edScr.classList.add('open');
        await renderEditorTab();
    }

    function toggleLiveMenu() {
        if (!ed.liveEditing) return;
        ed.liveMenuOpen = !ed.liveMenuOpen;
        syncLiveMenuUi();
    }

    function syncLiveMenuUi() {
        var menu = $('te-live-menu');
        var insp = $('te-inspector');
        var hint = $('te-live-hint');
        if (menu) menu.classList.toggle('open', !!ed.liveMenuOpen);
        var hasSel = !!ed.selectedEl;
        if (insp) insp.classList.toggle('open', hasSel);
        if (hint) hint.style.display = hasSel ? 'none' : 'block';
        if (hasSel) syncInspectorFields(findLiveEl(ed.selectedEl));
    }

    function hideSelectionOverlay() {
        var box = $('te-sel-box');
        if (box) box.classList.remove('active');
    }

    function findLiveEl(elId) {
        if (!elId) return null;
        return document.querySelector('#view-' + (global.document.body.dataset.view || 'mount') + ' [data-theme-el="' + elId + '"]') ||
               document.querySelector('[data-theme-el="' + elId + '"]');
    }

    function updateSelectionOverlay() {
        var box = $('te-sel-box');
        var lbl = $('te-sel-label');
        if (!box || !ed.liveEditing || !ed.selectedEl) {
            hideSelectionOverlay();
            return;
        }
        var target = findLiveEl(ed.selectedEl);
        if (!target) {
            hideSelectionOverlay();
            return;
        }
        var r = target.getBoundingClientRect();
        if (!r.width && !r.height) {
            hideSelectionOverlay();
            return;
        }
        box.style.left = r.left + 'px';
        box.style.top = r.top + 'px';
        box.style.width = Math.max(24, r.width) + 'px';
        box.style.height = Math.max(24, r.height) + 'px';
        if (lbl) lbl.textContent = target.getAttribute('data-theme-label') || ed.selectedEl;
        box.classList.add('active');
        syncInspectorFields(target);
    }

    function selectElement(elId) {
        ed.selectedEl = elId;
        updateSelectionOverlay();
        syncLiveMenuUi();
    }

    function ensureElStyle(elId) {
        if (!ed.draft.layout) ed.draft.layout = {};
        if (!ed.draft.layout[elId]) ed.draft.layout[elId] = {};
        return ed.draft.layout[elId];
    }

    function syncInspectorFields(target) {
        if (!ed.draft || !ed.selectedEl) return;
        var st = (ed.draft.layout && ed.draft.layout[ed.selectedEl]) || {};
        var inspTitle = $('te-insp-title');
        if (inspTitle) inspTitle.textContent = (target && target.getAttribute('data-theme-label')) || ed.selectedEl;

        var computed = target ? getComputedStyle(target) : null;
        var curW = st.w || (target ? Math.round(target.offsetWidth) : 300);
        var curH = st.h || (target ? Math.round(target.offsetHeight) : 120);
        var curR = (st.radius != null) ? st.radius : (computed ? parseInt(computed.borderRadius, 10) || 20 : 20);
        var curOp = (st.opacity != null) ? Math.round(st.opacity * 100) : 100;
        var curBw = (st.borderWidth != null) ? st.borderWidth : 0;

        if ($('te-inp-w')) $('te-inp-w').value = String(curW);
        if ($('te-inp-h')) $('te-inp-h').value = String(curH);
        if ($('te-inp-radius')) $('te-inp-radius').value = String(curR);
        if ($('te-inp-opacity')) $('te-inp-opacity').value = String(curOp);
        if ($('te-inp-border')) $('te-inp-border').value = String(curBw);
        if ($('te-inp-bg')) $('te-inp-bg').value = (st.bg && st.bg[0] === '#') ? st.bg : '#1E2420';
    }

    function updateSelectedStyle(patch) {
        if (!ed.draft || !ed.selectedEl) return;
        var st = ensureElStyle(ed.selectedEl);
        Object.keys(patch).forEach(function (k) {
            if (patch[k] == null) delete st[k];
            else st[k] = patch[k];
        });
        global.AceThemeEngine.previewDraft(ed.draft).then(updateSelectionOverlay);
    }

    function resetSelectedElement() {
        if (!ed.draft || !ed.selectedEl || !ed.draft.layout) return;
        delete ed.draft.layout[ed.selectedEl];
        global.AceThemeEngine.previewDraft(ed.draft).then(function () {
            updateSelectionOverlay();
            syncLiveMenuUi();
        });
    }

    function bindLivePageGestures() {
        var corner = $('te-sel-corner');

        document.addEventListener('click', function (e) {
            if (!ed.liveEditing) return;
            if (e.target.closest('#te-live-fab') || e.target.closest('#te-live-menu') || e.target.closest('#te-sel-box')) {
                return;
            }
            var navItem = e.target.closest('#bottom-nav .nav-item');
            if (navItem && navItem.dataset.view && typeof global.switchView === 'function') {
                e.preventDefault();
                e.stopPropagation();
                ed.tab = navItem.dataset.view;
                ed.selectedEl = '';
                global.switchView(navItem.dataset.view);
                hideSelectionOverlay();
                syncLiveMenuUi();
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            var hit = e.target.closest('[data-theme-el]');
            if (hit) {
                selectElement(hit.getAttribute('data-theme-el'));
            } else {
                ed.selectedEl = '';
                hideSelectionOverlay();
                syncLiveMenuUi();
            }
        }, true);

        var dragState = null;
        document.addEventListener('pointerdown', function (e) {
            if (!ed.liveEditing || !ed.selectedEl) return;
            if (e.target.closest('#te-live-fab') || e.target.closest('#te-live-menu') || e.target.closest('#te-sel-corner')) return;
            var hit = e.target.closest('[data-theme-el]');
            if (!hit || hit.getAttribute('data-theme-el') !== ed.selectedEl) return;
            var st = (ed.draft.layout && ed.draft.layout[ed.selectedEl]) || {};
            dragState = {
                id: e.pointerId,
                x0: e.clientX,
                y0: e.clientY,
                tx0: Number(st.tx) || 0,
                ty0: Number(st.ty) || 0,
                moved: false
            };
        }, true);

        document.addEventListener('pointermove', function (e) {
            if (!dragState || dragState.id !== e.pointerId) return;
            var dx = e.clientX - dragState.x0;
            var dy = e.clientY - dragState.y0;
            if (!dragState.moved && Math.hypot(dx, dy) < 6) return;
            dragState.moved = true;
            updateSelectedStyle({
                tx: Math.round(dragState.tx0 + dx),
                ty: Math.round(dragState.ty0 + dy)
            });
        }, true);

        var endDrag = function (e) {
            if (dragState && dragState.id === e.pointerId) dragState = null;
        };
        document.addEventListener('pointerup', endDrag, true);
        document.addEventListener('pointercancel', endDrag, true);

        if (corner) {
            var resizeState = null;
            corner.addEventListener('pointerdown', function (e) {
                if (!ed.liveEditing || !ed.selectedEl) return;
                e.preventDefault();
                e.stopPropagation();
                var target = findLiveEl(ed.selectedEl);
                if (!target) return;
                var st = ensureElStyle(ed.selectedEl);
                resizeState = {
                    id: e.pointerId,
                    x0: e.clientX,
                    y0: e.clientY,
                    w0: st.w || Math.round(target.offsetWidth),
                    h0: st.h || Math.round(target.offsetHeight)
                };
                try { corner.setPointerCapture(e.pointerId); } catch (_) {}
            });

            corner.addEventListener('pointermove', function (e) {
                if (!resizeState || resizeState.id !== e.pointerId) return;
                var dw = e.clientX - resizeState.x0;
                var dh = e.clientY - resizeState.y0;
                updateSelectedStyle({
                    w: Math.max(48, Math.min(window.innerWidth - 16, Math.round(resizeState.w0 + dw))),
                    wUnit: 'px',
                    h: Math.max(32, Math.min(window.innerHeight - 80, Math.round(resizeState.h0 + dh)))
                });
            });

            var endResize = function (e) {
                if (resizeState && resizeState.id === e.pointerId) resizeState = null;
            };
            corner.addEventListener('pointerup', endResize);
            corner.addEventListener('pointercancel', endResize);
        }

        window.addEventListener('scroll', function () {
            if (ed.liveEditing && ed.selectedEl) updateSelectionOverlay();
        }, true);
    }

    /* ---------------- Monet & Preset & Wallpapers Bindings ---------------- */
    function refreshDraftPreviewIfVisible() {
        if (ed.open && !ed.liveEditing && ed.tab !== 'wallpapers') {
            renderWallpaperPreview();
        }
    }

    async function setMonetMode(mode) {
        if (!ed.draft) return;
        var defSeed = (global.AceThemeMonet && global.AceThemeMonet.DEFAULT_SEED) || '#76B383';
        ed.draft.monet = ed.draft.monet || { mode: 'off', seed: defSeed, webuiSlot: 'appBg' };
        ed.draft.monet.mode = mode;
        var seed = await global.AceThemeEngine.resolveThemeSeed(ed.draft);
        syncEditorControls();
        await global.AceThemeEngine.previewDraft(ed.draft);
        var cp = $('te-color-picker');
        if (cp) cp.value = seed;
        refreshDraftPreviewIfVisible();
    }

    function setCustomColor(hex) {
        if (!ed.draft) return;
        ed.draft.monet = ed.draft.monet || {};
        ed.draft.monet.mode = 'custom';
        ed.draft.monet.seed = global.AceThemeMonet.normalizeHex(hex);
        syncEditorControls();
        global.AceThemeEngine.previewDraft(ed.draft);
        refreshDraftPreviewIfVisible();
    }

    async function setUiStyle(style) {
        if (!ed.draft) return;
        ed.draft.uiStyle = (style === 'm3e') ? 'm3e' : 'coui';
        syncEditorControls();
        await global.AceThemeEngine.previewDraft(ed.draft);
        refreshDraftPreviewIfVisible();
    }

    function setThemePreset(presetId) {
        if (!ed.draft) return;
        ed.draft.glassPreset = presetId;
        syncEditorControls();
        global.AceThemeEngine.previewDraft(ed.draft);
    }

    async function setUpdaterStyle(style) {
        if (!ed.draft) return;
        ed.draft.updaterStyle = (style === 'card') ? 'card' : 'fullscreen';
        if (!ed.liveEditing) ed.tab = 'updater';
        syncEditorControls();
        await global.AceThemeEngine.previewDraft(ed.draft);
        if (ed.open && ed.tab === 'updater' && !ed.liveEditing) {
            await renderEditorTab();
        }
    }

    function toggleLightTheme() {
        if (!ed.draft) return;
        ed.draft.isLight = !ed.draft.isLight;
        syncEditorControls();
        global.AceThemeEngine.previewDraft(ed.draft);
        refreshDraftPreviewIfVisible();
    }

    async function refreshThemeWallpaperStatuses() {
        if (!ed.draft) return;
        var slots = [
            ['appBg', 'te-wp-appBg-status', 'te-wp-appBg-reset'],
            ['cardHero', 'te-wp-cardHero-status', 'te-wp-cardHero-reset'],
            ['updaterHero', 'te-wp-updaterHero-status', 'te-wp-updaterHero-reset'],
            ['easterEgg', 'te-wp-easterEgg-status', 'te-wp-easterEgg-reset']
        ];
        for (var i = 0; i < slots.length; i++) {
            var s = slots[i];
            var asset = await global.AceThemeEngine.getAsset(ed.draft.id, s[0]);
            var stEl = $(s[1]);
            var rstEl = $(s[2]);
            if (stEl) {
                stEl.textContent = asset
                    ? (String(asset.type || '').indexOf('video/') === 0 ? 'Видео в теме' : 'Изображение в теме')
                    : 'Стандартные / по умолчанию';
            }
            if (rstEl) rstEl.style.display = asset ? 'inline-flex' : 'none';
        }
    }

    function pickThemeWallpaper(slot) {
        var inp = $('te-wp-file-input');
        if (!inp) return;
        inp.setAttribute('data-slot', slot);
        inp.value = '';
        inp.click();
    }

    async function handleThemeWallpaperFile(e) {
        var inp = e && e.target;
        var file = inp && inp.files && inp.files[0];
        var slot = inp && inp.getAttribute('data-slot');
        if (!file || !slot || !ed.draft) return;
        await global.AceThemeEngine.putAsset(ed.draft.id, slot, file, file.type || 'image/jpeg');
        discardAsset(slot);
        if (!ed.draft.mediaTransforms) ed.draft.mediaTransforms = {};
        ed.draft.mediaTransforms[slot] = { scale: 1, x: 50, y: 50 };
        if (ed.draft.id === global.AceThemeEngine.getActiveTheme().id && typeof global.ace5ApplyMediaRecord === 'function') {
            var layerMap = {
                appBg: 'app-custom-bg-media',
                cardHero: 'main-card-media',
                updaterHero: 'updater-card-media',
                easterEgg: 'easter-egg-preview-media'
            };
            await global.ace5ApplyMediaRecord(slot, layerMap[slot], file, false);
        }
        if (ed.draft.monet && ed.draft.monet.mode === 'webui') {
            await setMonetMode('webui');
        }
        await refreshThemeWallpaperStatuses();
        if (ed.open && slot === 'updaterHero' && !ed.liveEditing) setEditorTab('updater');
    }

    async function cropThemeWallpaper(slot) {
        if (!ed.draft || typeof global.openMediaEditor !== 'function') return;
        var asset = await global.AceThemeEngine.getAsset(ed.draft.id, slot);
        if (asset && asset.blob && typeof global.ace5MediaPut === 'function') {
            await global.ace5MediaPut(slot, asset.blob);
            var tr = (ed.draft.mediaTransforms && ed.draft.mediaTransforms[slot]) || { scale: 1, x: 50, y: 50 };
            if (typeof global.ace5SetMediaTransform === 'function') {
                global.ace5SetMediaTransform(slot, tr, false);
            }
        }
        global.openMediaEditor(slot);
    }

    function onCropSaved(slot, transform) {
        if (!ed.open || !ed.draft) return;
        if (!ed.draft.mediaTransforms) ed.draft.mediaTransforms = {};
        ed.draft.mediaTransforms[slot] = {
            scale: Number(transform.scale) || 1,
            x: Number(transform.x) || 50,
            y: Number(transform.y) || 50
        };
    }

    async function resetThemeWallpaper(slot) {
        if (!ed.draft) return;
        await global.AceThemeEngine.deleteAsset(ed.draft.id, slot);
        discardAsset(slot);
        if (ed.draft.mediaTransforms) delete ed.draft.mediaTransforms[slot];
        if (ed.draft.id === global.AceThemeEngine.getActiveTheme().id && typeof global.ace5MediaDelete === 'function') {
            await global.ace5MediaDelete(slot);
            if (slot === 'appBg' && typeof global.applyCustomBackground === 'function') global.applyCustomBackground(null);
            if (slot === 'cardHero' && typeof global.applyCardHeroBackground === 'function') global.applyCardHeroBackground(null);
            if (slot === 'updaterHero' && typeof global.applyUpdaterCardHeroBackground === 'function') global.applyUpdaterCardHeroBackground(null);
            if (slot === 'easterEgg' && typeof global.resetEasterEggMedia === 'function') await global.resetEasterEggMedia();
        }
        await refreshThemeWallpaperStatuses();
    }

    async function loadSyspropToEditor() {
        var inp = $('te-sysprop-input');
        var hint = $('te-sysprop-hint');
        if (!inp || typeof global.execCmd !== 'function') return;
        var modId = (global.ACE_DEVICE_CONFIG && global.ACE_DEVICE_CONFIG.moduleId) || 'ace5fix';
        var script = '/data/adb/modules/' + modId + '/webroot/scr/fs/sysprop.sh';
        var res = await global.execCmd('sh "' + script + '" get').catch(function () { return { errno: -1 }; });
        if (res && res.errno === 0 && res.stdout) {
            var lines = res.stdout.trim().split(/\r?\n/);
            if (ed.draft && !ed.draft.sysprop && lines[0]) inp.value = lines[0];
            if (hint) hint.textContent = lines[2] === 'custom' ? 'Своё в системе' : 'Системное';
        }
    }

    async function saveSyspropFromEditor() {
        var inp = $('te-sysprop-input');
        if (!inp) return;
        var val = inp.value.trim().slice(0, 64);
        if (ed.draft) ed.draft.sysprop = val;
        if (!val) return;
        if (typeof global.execCmd === 'function') {
            var modId = (global.ACE_DEVICE_CONFIG && global.ACE_DEVICE_CONFIG.moduleId) || 'ace5fix';
            var script = '/data/adb/modules/' + modId + '/webroot/scr/fs/sysprop.sh';
            var q = "'" + val.replace(/'/g, "'\\''") + "'";
            await global.execCmd('sh "' + script + '" set ' + q + ' && sh "' + script + '" apply').catch(function () {});
            await loadSyspropToEditor();
            if (global.showDialog) global.showDialog('Готово', 'Маркетинговое имя применено и привязано к теме.', false);
        }
    }

    async function resetSyspropFromEditor() {
        var inp = $('te-sysprop-input');
        if (inp) inp.value = '';
        if (ed.draft) ed.draft.sysprop = '';
        if (typeof global.execCmd === 'function') {
            var modId = (global.ACE_DEVICE_CONFIG && global.ACE_DEVICE_CONFIG.moduleId) || 'ace5fix';
            var script = '/data/adb/modules/' + modId + '/webroot/scr/fs/sysprop.sh';
            await global.execCmd('sh "' + script + '" reset && sh "' + script + '" apply').catch(function () {});
            await loadSyspropToEditor();
        }
    }

    function initEditorDom() {
        bindLivePageGestures();
        var wpInp = $('te-wp-file-input');
        if (wpInp) wpInp.addEventListener('change', handleThemeWallpaperFile);
        var impInp = $('theme-import-input');
        if (impInp) impInp.addEventListener('change', handleImportThemeZip);

        window.addEventListener('resize', function () {
            if (ed.open && !ed.liveEditing && ed.tab !== 'wallpapers') resizePreview();
            if (ed.liveEditing && ed.selectedEl) updateSelectionOverlay();
        });
    }

    function bootThemeEditor() {
        initEditorDom();
        if (global.AceThemeEngine) {
            global.AceThemeEngine.init().then(loadSyspropToEditor).catch(function () {});
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootThemeEditor);
    else bootThemeEditor();

    global.AceThemeUI = {
        openThemesScreen: openThemesScreen,
        closeThemesScreen: closeThemesScreen,
        openAddThemeDialog: openAddThemeDialog,
        closeAddThemeDialog: closeAddThemeDialog,
        handleCreateNewTheme: handleCreateNewTheme,
        triggerImportThemeZip: triggerImportThemeZip,
        openThemeEditor: openThemeEditor,
        closeThemeEditor: closeThemeEditor,
        setEditorTab: setEditorTab,
        enterLiveEditMode: enterLiveEditMode,
        toggleLiveMenu: toggleLiveMenu,
        finishLiveEdit: finishLiveEdit,
        selectElement: selectElement,
        setMonetMode: setMonetMode,
        setCustomColor: setCustomColor,
        setUiStyle: setUiStyle,
        setThemePreset: setThemePreset,
        setUpdaterStyle: setUpdaterStyle,
        toggleLightTheme: toggleLightTheme,
        updateSelectedStyle: updateSelectedStyle,
        resetSelectedElement: resetSelectedElement,
        pickThemeWallpaper: pickThemeWallpaper,
        cropThemeWallpaper: cropThemeWallpaper,
        onCropSaved: onCropSaved,
        resetThemeWallpaper: resetThemeWallpaper,
        saveSyspropFromEditor: saveSyspropFromEditor,
        resetSyspropFromEditor: resetSyspropFromEditor
    };
})(window);
