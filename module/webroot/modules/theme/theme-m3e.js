/* Material Design 3 Expressive Runtime Helper
 * Syncs range slider active-track percentage (--m3e-range-pct),
 * interactive spatial-spring press state (.m3e-pressed),
 * and Bento row span balance on body.ui-m3-expressive.
 */
(function (global) {
    'use strict';

    var pressSelector = [
        'button',
        '.glass-btn',
        '.glass-dropdown-header',
        '.cos-header-btn',
        '.cos-btn-primary',
        '.cos-btn-secondary',
        '.kebab-btn',
        '.expandable-mount-box',
        '.glass-menu-option',
        '.cos-menu-item',
        '.nav-item',
        '.theme-entry-btn',
        '.theme-icon-btn'
    ].join(', ');

    function isM3eActive() {
        return !!(document.body && document.body.classList.contains('ui-m3-expressive'));
    }

    function syncRangeInput(el) {
        if (!el || el.type !== 'range') return;
        var min = parseFloat(el.min);
        var max = parseFloat(el.max);
        var val = parseFloat(el.value);
        if (isNaN(min)) min = 0;
        if (isNaN(max)) max = 100;
        if (isNaN(val)) val = min;
        var span = max - min;
        var pct = span > 0 ? ((val - min) / span) * 100 : 0;
        pct = Math.max(0, Math.min(100, pct));
        var valStr = pct.toFixed(2) + '%';
        if (el.style.getPropertyValue('--m3e-range-pct') !== valStr) {
            el.style.setProperty('--m3e-range-pct', valStr);
        }
    }

    var sliderRafPending = false;
    function scheduleSliderSync() {
        if (sliderRafPending) return;
        sliderRafPending = true;
        requestAnimationFrame(function () {
            sliderRafPending = false;
            syncAllSliders();
        });
    }

    function syncAllSliders() {
        var ranges = document.querySelectorAll('input[type="range"]');
        for (var i = 0; i < ranges.length; i++) {
            syncRangeInput(ranges[i]);
        }
    }

    var cardObs = null;
    var syncingBento = false;

    function setClassFlag(el, cls, enabled) {
        if (!el || el.classList.contains(cls) === !!enabled) return;
        if (enabled) el.classList.add(cls);
        else el.classList.remove(cls);
    }

    function syncSegmentedRows() {
        if (syncingBento) return;
        syncingBento = true;
        try {
            var card = document.querySelector('#view-mount [data-theme-el="mount-info-card"]');
            if (!card) return;
            var rows = card.querySelectorAll('.info-row, .expandable-mount-box');
            var visible = [];
            for (var i = 0; i < rows.length; i++) {
                if (getComputedStyle(rows[i]).display !== 'none') {
                    visible.push(rows[i]);
                }
            }
            var firstVisible = visible.length > 0 ? visible[0] : null;
            var lastVisible = visible.length > 0 ? visible[visible.length - 1] : null;

            for (var j = 0; j < rows.length; j++) {
                rows[j].classList.remove('m3e-row-hero', 'm3e-row-span2');
                setClassFlag(rows[j], 'nm-seg-first', rows[j] === firstVisible);
                setClassFlag(rows[j], 'nm-seg-last', rows[j] === lastVisible);
            }
        } finally {
            if (cardObs && typeof cardObs.takeRecords === 'function') {
                cardObs.takeRecords();
            }
            syncingBento = false;
        }
    }

    function clearPressState() {
        var active = document.querySelectorAll('.m3e-pressed');
        for (var i = 0; i < active.length; i++) {
            active[i].classList.remove('m3e-pressed');
        }
    }

    function bindEvents() {
        document.addEventListener('input', function (e) {
            if (e.target && e.target.type === 'range') syncRangeInput(e.target);
        }, true);

        document.addEventListener('change', function (e) {
            if (e.target && e.target.type === 'range') syncRangeInput(e.target);
        }, true);

        document.addEventListener('pointerdown', function (e) {
            if (!isM3eActive()) return;
            var target = e.target && e.target.closest ? e.target.closest(pressSelector) : null;
            if (!target || target.disabled) return;
            target.classList.add('m3e-pressed');
        }, { passive: true });

        ['pointerup', 'pointercancel', 'pointerleave', 'dragend'].forEach(function (evName) {
            document.addEventListener(evName, clearPressState, { passive: true });
        });

        document.addEventListener('click', function (e) {
            if (!isM3eActive()) return;
            var inLiveEdit = document.body && document.body.classList.contains('te-live-editing');
            if (inLiveEdit || (e.target && e.target.closest && e.target.closest('.theme-screen, #te-live-menu, #te-live-fab, #btn-open-themes, #mount-dropdown'))) {
                scheduleSliderSync();
                setTimeout(syncAllSliders, 60);
            }
            var dd = document.getElementById('mount-dropdown');
            var split = document.getElementById('main-split-card');
            if (dd && split) setClassFlag(split, 'm3e-dd-open', dd.classList.contains('open'));
        }, true);

        if (typeof MutationObserver === 'function' && document.body) {
            var bodyObs = new MutationObserver(function (muts) {
                for (var i = 0; i < muts.length; i++) {
                    if (muts[i].attributeName === 'class') {
                        scheduleSliderSync();
                        setTimeout(syncAllSliders, 60);
                        syncSegmentedRows();
                        break;
                    }
                }
            });
            bodyObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });

            var themeScreens = document.querySelectorAll('.theme-screen, #te-live-menu');
            for (var ts = 0; ts < themeScreens.length; ts++) {
                var themeObs = new MutationObserver(function () {
                    if (isM3eActive()) {
                        scheduleSliderSync();
                        setTimeout(syncAllSliders, 60);
                    }
                });
                themeObs.observe(themeScreens[ts], {
                    attributes: true,
                    childList: true,
                    subtree: true,
                    attributeFilter: ['class', 'style']
                });
            }

            var ddEl = document.getElementById('mount-dropdown');
            if (ddEl) {
                var ddObs = new MutationObserver(function () {
                    var split = document.getElementById('main-split-card');
                    if (split) setClassFlag(split, 'm3e-dd-open', ddEl.classList.contains('open'));
                });
                ddObs.observe(ddEl, { attributes: true, attributeFilter: ['class'] });
            }

            var mountCard = document.querySelector('#view-mount [data-theme-el="mount-info-card"]');
            if (mountCard) {
                cardObs = new MutationObserver(function () {
                    if (!syncingBento && isM3eActive()) syncSegmentedRows();
                });
                cardObs.observe(mountCard, {
                    attributes: true,
                    subtree: true,
                    attributeFilter: ['style', 'class']
                });
            }
        }
    }

    function init() {
        syncAllSliders();
        syncSegmentedRows();
        bindEvents();
    }

    global.AceM3E = {
        sync: function () {
            syncAllSliders();
            syncSegmentedRows();
        },
        syncRange: syncRangeInput
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})(window);
