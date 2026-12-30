/* Boot-splash rotating phrases — ported from MasterBuilder_FixModule and adapted for RequiemVFS */
(function () {
    'use strict';

    var BOOT_PHRASES_RU = [
        'Точка монтирования — это не место. Это обещание.',
        'Тот, кто ждёт тишины, никогда не услышит ядро.',
        'Никакого резидентного демона. Только чистый VFS.',
        'Сначала атомарная эпоха RCU. Потом вопросы.',
        'Ядро помнит всё. Даже то, что ты хотел скрыть.',
        'Всё, что подменено, можно мгновенно выгрузить.',
        '1024-битный фильтр Блума хранит тишину.',
        'Тишина перед загрузкой — самая честная её часть.'
    ];

    var BOOT_PHRASES_EN = [
        'A mount point is not a place. It is a promise.',
        'Zero resident daemon. Pure VFS.',
        'Atomic RCU epoch first. Questions later.',
        'The kernel remembers everything you try to hide.',
        'Everything redirected can be unloaded in an instant.',
        'A 1024-bit Bloom filter keeps the silence.',
        'Quiet before boot is the truest part of the system.'
    ];

    function getPhrases() {
        var lang = (window.ReqvfsI18n && typeof window.ReqvfsI18n.getLocale === 'function')
            ? window.ReqvfsI18n.getLocale()
            : ((navigator.language || '').toLowerCase().indexOf('ru') === 0 ? 'ru' : 'en');
        return lang === 'ru' ? BOOT_PHRASES_RU : BOOT_PHRASES_EN;
    }

    function startBootPhrases() {
        var el = document.getElementById('boot-phrase');
        if (!el) return;
        var list = getPhrases();
        var index = Math.floor(Math.random() * list.length);
        var timer = null;

        function stop() {
            if (timer) { clearInterval(timer); timer = null; }
        }

        function showNext() {
            if (document.body.classList.contains('app-ready')) { stop(); return; }
            el.classList.remove('show');
            setTimeout(function () {
                if (document.body.classList.contains('app-ready')) { stop(); return; }
                list = getPhrases();
                el.textContent = list[index % list.length];
                index = (index + 1) % list.length;
                el.classList.add('show');
            }, 420);
        }

        el.textContent = list[index % list.length];
        index = (index + 1) % list.length;
        requestAnimationFrame(function () { el.classList.add('show'); });
        timer = setInterval(showNext, 2600);
    }

    var splashList = [];
    var splashIdx = -1;

    function pickSplashText(next) {
        var list = splashList.length ? splashList : getPhrases();
        if (!list.length) return '';
        if (next && splashIdx >= 0) splashIdx = (splashIdx + 1) % list.length;
        else splashIdx = Math.floor(Math.random() * list.length);
        return list[splashIdx];
    }

    function renderSplash(next) {
        var quoteEl = document.getElementById('splash-quote-text');
        if (!quoteEl) return;
        var text = pickSplashText(next);
        if (!text) return;
        if (next) {
            quoteEl.classList.add('rq-splash-swap');
            setTimeout(function () {
                quoteEl.textContent = '«' + text + '»';
                quoteEl.classList.remove('rq-splash-swap');
            }, 160);
        } else {
            quoteEl.textContent = '«' + text + '»';
        }
    }

    async function loadSplashCard() {
        try {
            var resp = await fetch('scr/ui/splashes.txt', { cache: 'no-store' });
            if (resp.ok) {
                var raw = await resp.text();
                var lines = raw.replace(/\r/g, '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
                if (lines.length) splashList = lines;
            }
        } catch (_) {}
        renderSplash(false);
    }

    window.nextSplashQuote = function () { renderSplash(true); };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            startBootPhrases();
            loadSplashCard();
        });
    } else {
        startBootPhrases();
        loadSplashCard();
    }
})();
