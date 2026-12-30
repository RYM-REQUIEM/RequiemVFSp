/* RequiemVFS localization engine — ported from MasterBuilder_FixModule (backed by scr/ui/langs.prop) */
(function (global) {
    'use strict';

    var STORAGE_KEY = 'reqvfs_locale';
    var LANGS_PATH = 'scr/ui/langs.prop';
    var KSU_FALLBACK_PATH = '/data/adb/metamodule/webroot/scr/ui/langs.prop';

    var LangEngine = {
        currentLocale: 'ru',
        savedPref: 'auto',
        dict: Object.create(null),
        rawSections: Object.create(null),
        loaded: false,
        initialized: false,
        ready: null,

        parseProp: function (content) {
            var sections = Object.create(null);
            var currentSection = null;
            if (!content) return sections;
            var lines = String(content).replace(/\r/g, '').split('\n');
            for (var i = 0; i < lines.length; i++) {
                var line = lines[i].trim();
                if (!line || line[0] === '#' || line[0] === ';') continue;
                if (line[0] === '[' && line[line.length - 1] === ']') {
                    currentSection = line.substring(1, line.length - 1).trim().toLowerCase();
                    if (!sections[currentSection]) sections[currentSection] = Object.create(null);
                    continue;
                }
                if (currentSection) {
                    var eqIdx = line.indexOf('=');
                    if (eqIdx !== -1) {
                        var keys = line.substring(0, eqIdx).split(',').map(function (k) { return k.trim(); }).filter(Boolean);
                        var val = line.substring(eqIdx + 1).trim();
                        for (var j = 0; j < keys.length; j++) sections[currentSection][keys[j]] = val;
                    }
                }
            }
            return sections;
        },

        fetchPropFile: async function () {
            var self = this;
            var isValid = function (txt) {
                var parsed = self.parseProp(txt);
                return Object.keys(parsed).some(function (k) { return Object.keys(parsed[k]).length > 0; });
            };
            try {
                var ctrl = new AbortController();
                var t = setTimeout(function () { ctrl.abort(); }, 1800);
                var resp = await fetch(LANGS_PATH, { signal: ctrl.signal, cache: 'no-store' });
                clearTimeout(t);
                if (resp.ok) {
                    var text = await resp.text();
                    if (isValid(text)) return text;
                }
            } catch (_) {}
            try {
                if (typeof global.execCmd === 'function') {
                    var res = await global.execCmd('cat "' + KSU_FALLBACK_PATH + '" 2>/dev/null');
                    if (res && res.errno === 0 && isValid(res.stdout)) return res.stdout;
                }
            } catch (_) {}
            return '';
        },

        detectSystemLocale: function () {
            var pref = 'auto';
            try { pref = localStorage.getItem(STORAGE_KEY) || 'auto'; } catch (_) {}
            this.savedPref = (pref === 'ru' || pref === 'en') ? pref : 'auto';
            if (this.savedPref !== 'auto' && this.rawSections[this.savedPref]) return this.savedPref;
            var nav = (navigator.language || navigator.userLanguage || 'en').toLowerCase();
            var code = nav.split('-')[0].split('_')[0];
            if (this.rawSections[code]) return code;
            return this.rawSections.en ? 'en' : (Object.keys(this.rawSections)[0] || 'en');
        },

        init: function () {
            if (!this.ready) {
                this.ready = this.refresh().catch(function () { return null; });
                global.reqvfsLangReady = this.ready;
            }
            return this.ready;
        },

        refresh: async function () {
            var raw = await this.fetchPropFile();
            var sections = this.parseProp(raw);
            var ok = Object.keys(sections).some(function (k) { return Object.keys(sections[k]).length > 0; });
            if (ok) {
                this.rawSections = sections;
                this.currentLocale = this.detectSystemLocale();
                this.dict = this.rawSections[this.currentLocale] || this.rawSections.en || Object.create(null);
                this.loaded = true;
                this.initialized = true;
                this.applyI18n();
            } else {
                this.loaded = false;
                this.initialized = true;
            }
            global.dispatchEvent(new CustomEvent('reqvfs:translations-ready', {
                detail: { locale: this.currentLocale, loaded: this.loaded, source: this.loaded ? 'langs.prop' : 'missing' }
            }));
            return this.loaded ? this.dict : null;
        },

        get: function (key, fallback) {
            if (this.loaded) {
                var val = this.dict[key];
                if (val === undefined && this.rawSections.en) val = this.rawSections.en[key];
                if (val !== undefined) return val;
            }
            return fallback !== undefined ? fallback : key;
        },

        applyI18n: function () {
            if (!this.loaded) return;
            document.documentElement.lang = this.currentLocale;
            var self = this;
            document.querySelectorAll('[data-i18n]').forEach(function (el) {
                var key = el.getAttribute('data-i18n');
                var val = self.get(key, '');
                if (!val) return;
                if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                    el.placeholder = val;
                } else {
                    el.textContent = val;
                }
            });
            document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
                var key = el.getAttribute('data-i18n-title');
                var val = self.get(key, '');
                if (val) el.title = val;
            });
        },

        setLocale: function (pref) {
            this.savedPref = (pref === 'ru' || pref === 'en') ? pref : 'auto';
            try { localStorage.setItem(STORAGE_KEY, this.savedPref); } catch (_) {}
            this.currentLocale = this.detectSystemLocale();
            this.dict = this.rawSections[this.currentLocale] || this.rawSections.en || Object.create(null);
            this.applyI18n();
            global.dispatchEvent(new CustomEvent('reqvfs:locale-changed', {
                detail: { locale: this.currentLocale, pref: this.savedPref }
            }));
        }
    };

    try {
        var initPref = localStorage.getItem(STORAGE_KEY) || 'auto';
        LangEngine.savedPref = (initPref === 'ru' || initPref === 'en') ? initPref : 'auto';
        if (LangEngine.savedPref !== 'auto') LangEngine.currentLocale = LangEngine.savedPref;
        else LangEngine.currentLocale = ((navigator.language || '').toLowerCase().indexOf('ru') === 0) ? 'ru' : 'en';
    } catch (_) {}

    global.LangEngine = LangEngine;
    global.getStr = function (key, fallback) { return LangEngine.get(key, fallback); };
    global.applyI18n = function () { return LangEngine.applyI18n(); };
    // Backwards-compatible alias for ReqvfsApp
    global.ReqvfsI18n = {
        t: function (key, fallback) { return LangEngine.get(key, fallback); },
        applyDom: function () { return LangEngine.applyI18n(); },
        setLocale: function (pref) { return LangEngine.setLocale(pref); },
        getLocale: function () { return LangEngine.currentLocale; },
        getPref: function () { return LangEngine.savedPref; }
    };
    global.t = global.ReqvfsI18n.t;

    LangEngine.init();
})(window);
