// Dynamic Monet palette generator (WebUI wallpaper, device wallpaper/overlay, or custom seed).
(function (global) {
    'use strict';

    var IS_RED_MONET_OS = !!(global.ACE_BUILD_OS && (Number(global.ACE_BUILD_OS.major) === 15 || Number(global.ACE_BUILD_OS.major) === 16));
    var DEFAULT_SEED = IS_RED_MONET_OS ? '#E5141F' : '#76B383';

    function clamp(v, min, max) {
        return Math.min(max, Math.max(min, v));
    }

    function normalizeHex(input) {
        if (!input) return DEFAULT_SEED;
        var s = String(input).trim().replace(/^#/, '');
        if (/^[0-9a-fA-F]{8}$/.test(s)) s = s.slice(2);
        if (/^[0-9a-fA-F]{3}$/.test(s)) {
            s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
        }
        if (!/^[0-9a-fA-F]{6}$/.test(s)) return DEFAULT_SEED;
        return '#' + s.toUpperCase();
    }

    function hexToRgb(hex) {
        var h = normalizeHex(hex).slice(1);
        var n = parseInt(h, 16);
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }

    function rgbToHex(r, g, b) {
        var to2 = function (n) { return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0'); };
        return ('#' + to2(r) + to2(g) + to2(b)).toUpperCase();
    }

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        var h = 0, s = 0, l = (max + min) / 2;
        if (max !== min) {
            var d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }
        return { h: h * 360, s: s * 100, l: l * 100 };
    }

    function hslToRgb(h, s, l) {
        h = ((h % 360) + 360) % 360 / 360;
        s = clamp(s, 0, 100) / 100;
        l = clamp(l, 0, 100) / 100;
        if (s === 0) {
            var v = Math.round(l * 255);
            return { r: v, g: v, b: v };
        }
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        var p = 2 * l - q;
        function hue2rgb(t) {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        }
        return {
            r: Math.round(hue2rgb(h + 1 / 3) * 255),
            g: Math.round(hue2rgb(h) * 255),
            b: Math.round(hue2rgb(h - 1 / 3) * 255)
        };
    }

    function toneHex(h, s, l) {
        var rgb = hslToRgb(h, s, l);
        return rgbToHex(rgb.r, rgb.g, rgb.b);
    }

    function buildMonetTokens(seedHex, isLight) {
        var rgb = hexToRgb(seedHex);
        var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
        var hue = hsl.h;
        var sat = hsl.s < 8 ? 14 : clamp(hsl.s, 28, 78);
        var neutralSat = clamp(sat * 0.22, 4, 16);

        if (isLight) {
            var p = toneHex(hue, sat, 36);
            var pc = toneHex(hue, clamp(sat * 0.85, 24, 72), 88);
            var opc = toneHex(hue, clamp(sat, 30, 80), 16);
            var bg = toneHex(hue, neutralSat, 96);
            var sf = toneHex(hue, neutralSat, 91);
            var drg = hslToRgb(hue, neutralSat, 18);
            return {
                seed: normalizeHex(seedHex),
                isLight: true,
                cssVars: {
                    '--md-sys-color-primary': p,
                    '--md-sys-color-primary-container': pc,
                    '--md-sys-color-on-primary-container': opc,
                    '--md-sys-color-background': bg,
                    '--md-sys-color-on-background': '#161A16',
                    '--md-sys-color-surface': sf,
                    '--md-sys-color-on-surface-variant': '#414940',
                    '--md-sys-color-outline': '#6E776D',
                    '--nav-bg': 'rgba(' + drg.r + ', ' + drg.g + ', ' + drg.b + ', 0.14)',
                    '--docked-btn-bg': 'rgba(' + hexToRgb(pc).r + ', ' + hexToRgb(pc).g + ', ' + hexToRgb(pc).b + ', 0.90)'
                }
            };
        }

        var darkPrimary = toneHex(hue, clamp(sat, 32, 82), 68);
        var darkContainer = toneHex(hue, clamp(sat * 0.72, 22, 62), 20);
        var darkOnContainer = toneHex(hue, clamp(sat * 0.9, 36, 86), 84);
        var darkBg = toneHex(hue, neutralSat, 7);
        var darkSurf = toneHex(hue, neutralSat, 12);
        var darkText = toneHex(hue, clamp(neutralSat, 4, 14), 89);
        var darkSub = toneHex(hue, clamp(neutralSat, 4, 16), 76);
        var darkOut = toneHex(hue, clamp(neutralSat, 4, 14), 56);
        var navRgb = hslToRgb(hue, neutralSat, 10);
        var dockRgb = hexToRgb(darkContainer);

        return {
            seed: normalizeHex(seedHex),
            isLight: false,
            cssVars: {
                '--md-sys-color-primary': darkPrimary,
                '--md-sys-color-primary-container': darkContainer,
                '--md-sys-color-on-primary-container': darkOnContainer,
                '--md-sys-color-background': darkBg,
                '--md-sys-color-on-background': darkText,
                '--md-sys-color-surface': darkSurf,
                '--md-sys-color-on-surface-variant': darkSub,
                '--md-sys-color-outline': darkOut,
                '--nav-bg': 'rgba(' + navRgb.r + ', ' + navRgb.g + ', ' + navRgb.b + ', 0.88)',
                '--docked-btn-bg': 'rgba(' + dockRgb.r + ', ' + dockRgb.g + ', ' + dockRgb.b + ', 0.90)'
            }
        };
    }

    function buildExpressiveTokens(seedHex, isLight) {
        var rgb = hexToRgb(seedHex);
        var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
        var hue = hsl.h;
        var sat = hsl.s < 8 ? 24 : clamp(hsl.s, 36, 82);
        var neutralSat = clamp(sat * 0.22, 5, 16);
        var neutralHue = (hue + 8) % 360;
        var secHue = (hue + 356) % 360;
        var terHue = (hue + 56) % 360;

        if (isLight) {
            var lp = toneHex(hue, clamp(sat * 1.05, 42, 85), 40);
            var lpc = toneHex(hue, clamp(sat * 0.90, 32, 78), 90);
            var lopc = toneHex(hue, clamp(sat, 36, 84), 16);
            var lsec = toneHex(secHue, clamp(sat * 0.50, 18, 44), 40);
            var lsc = toneHex(secHue, clamp(sat * 0.55, 22, 52), 89);
            var losc = toneHex(secHue, clamp(sat * 0.55, 22, 52), 18);
            var lter = toneHex(terHue, clamp(sat * 0.75, 30, 70), 42);
            var ltc = toneHex(terHue, clamp(sat * 0.72, 28, 66), 90);
            var lotc = toneHex(terHue, clamp(sat * 0.78, 32, 74), 17);
            var lbg = toneHex(neutralHue, clamp(neutralSat, 6, 16), 97);
            var lfg = toneHex(neutralHue, clamp(neutralSat, 6, 14), 11);
            var losv = toneHex(neutralHue, clamp(neutralSat * 1.1, 6, 16), 31);
            var lout = toneHex(neutralHue, clamp(neutralSat, 5, 14), 50);
            var loutV = toneHex(neutralHue, clamp(neutralSat, 6, 16), 82);
            var lLow = toneHex(neutralHue, clamp(neutralSat * 1.05, 6, 18), 95);
            var lMid = toneHex(neutralHue, clamp(neutralSat * 1.15, 7, 19), 93);
            var lHigh = toneHex(neutralHue, clamp(neutralSat * 1.25, 8, 21), 90);
            var lHighest = toneHex(neutralHue, clamp(neutralSat * 1.35, 9, 23), 87);
            var lInvSurf = toneHex(neutralHue, clamp(neutralSat, 6, 16), 20);
            var lInvOnSurf = toneHex(neutralHue, clamp(neutralSat, 6, 16), 95);
            var lInvPri = toneHex(hue, clamp(sat * 1.05, 42, 86), 80);
            var lSurfDim = toneHex(neutralHue, clamp(neutralSat * 1.2, 7, 20), 87);
            var lSurfBright = toneHex(neutralHue, clamp(neutralSat, 5, 14), 98);
            var lNavRgb = hexToRgb(lMid);

            return {
                seed: normalizeHex(seedHex),
                isLight: true,
                cssVars: {
                    '--md-sys-color-primary': lp,
                    '--m3e-on-primary': '#FFFFFF',
                    '--md-sys-color-primary-container': lpc,
                    '--md-sys-color-on-primary-container': lopc,
                    '--m3e-secondary': lsec,
                    '--m3e-on-secondary': '#FFFFFF',
                    '--m3e-secondary-container': lsc,
                    '--m3e-on-secondary-container': losc,
                    '--m3e-tertiary': lter,
                    '--m3e-on-tertiary': '#FFFFFF',
                    '--m3e-tertiary-container': ltc,
                    '--m3e-on-tertiary-container': lotc,
                    '--md-sys-color-background': lbg,
                    '--md-sys-color-on-background': lfg,
                    '--md-sys-color-surface': lMid,
                    '--md-sys-color-on-surface-variant': losv,
                    '--md-sys-color-outline': lout,
                    '--m3e-outline-variant': loutV,
                    '--m3e-surface-container-lowest': '#FFFFFF',
                    '--m3e-surface-container-low': lLow,
                    '--m3e-surface-container': lMid,
                    '--m3e-surface-container-high': lHigh,
                    '--m3e-surface-container-highest': lHighest,
                    '--m3e-surface-dim': lSurfDim,
                    '--m3e-surface-bright': lSurfBright,
                    '--m3e-inverse-surface': lInvSurf,
                    '--m3e-inverse-on-surface': lInvOnSurf,
                    '--m3e-inverse-primary': lInvPri,
                    '--m3e-error': '#B3261E',
                    '--m3e-on-error': '#FFFFFF',
                    '--m3e-error-container': '#F9DEDC',
                    '--m3e-on-error-container': '#410E0B',
                    '--nm-nav-background': 'rgba(' + lNavRgb.r + ', ' + lNavRgb.g + ', ' + lNavRgb.b + ', 0.80)',
                    '--nav-bg': lMid,
                    '--docked-btn-bg': lp
                }
            };
        }

        var dp = toneHex(hue, clamp(sat * 0.80, 34, 72), 78);
        var dop = toneHex(hue, clamp(sat * 0.75, 28, 70), 20);
        var dpc = toneHex(hue, clamp(sat * 0.72, 28, 65), 28);
        var dopc = toneHex(hue, clamp(sat * 0.80, 38, 86), 88);
        var dsec = toneHex(secHue, clamp(sat * 0.52, 20, 48), 76);
        var dos = toneHex(secHue, clamp(sat * 0.45, 18, 42), 20);
        var dsc = toneHex(secHue, clamp(sat * 0.48, 18, 46), 24);
        var dosc = toneHex(secHue, clamp(sat * 0.55, 22, 54), 88);
        var dter = toneHex(terHue, clamp(sat * 0.80, 34, 74), 78);
        var dot = toneHex(terHue, clamp(sat * 0.70, 28, 66), 19);
        var dtc = toneHex(terHue, clamp(sat * 0.65, 28, 60), 27);
        var dotc = toneHex(terHue, clamp(sat * 0.80, 38, 84), 91);
        var dbg = toneHex(neutralHue, clamp(neutralSat * 0.85, 4, 14), 6);
        var dfg = toneHex(neutralHue, clamp(neutralSat, 4, 10), 90);
        var dosv = toneHex(neutralHue, clamp(neutralSat * 1.1, 6, 16), 74);
        var dout = toneHex(neutralHue, clamp(neutralSat, 4, 14), 56);
        var doutV = toneHex(neutralHue, clamp(neutralSat, 6, 16), 26);
        var dLowest = toneHex(neutralHue, neutralSat, 4);
        var dLow = toneHex(neutralHue, clamp(neutralSat * 0.90, 4, 15), 10);
        var dMid = toneHex(neutralHue, clamp(neutralSat * 0.95, 5, 16), 12);
        var dHigh = toneHex(neutralHue, clamp(neutralSat * 1.05, 6, 18), 17);
        var dHighest = toneHex(neutralHue, clamp(neutralSat * 1.15, 7, 20), 21);
        var dInvSurf = toneHex(neutralHue, clamp(neutralSat, 6, 16), 90);
        var dInvOnSurf = toneHex(neutralHue, clamp(neutralSat, 6, 16), 20);
        var dInvPri = toneHex(hue, clamp(sat * 1.05, 38, 82), 40);
        var dSurfDim = toneHex(neutralHue, neutralSat, 6);
        var dSurfBright = toneHex(neutralHue, clamp(neutralSat * 1.35, 8, 22), 24);
        var dNavRgb = hexToRgb(dMid);

        return {
            seed: normalizeHex(seedHex),
            isLight: false,
            cssVars: {
                '--md-sys-color-primary': dp,
                '--m3e-on-primary': dop,
                '--md-sys-color-primary-container': dpc,
                '--md-sys-color-on-primary-container': dopc,
                '--m3e-secondary': dsec,
                '--m3e-on-secondary': dos,
                '--m3e-secondary-container': dsc,
                '--m3e-on-secondary-container': dosc,
                '--m3e-tertiary': dter,
                '--m3e-on-tertiary': dot,
                '--m3e-tertiary-container': dtc,
                '--m3e-on-tertiary-container': dotc,
                '--md-sys-color-background': dbg,
                '--md-sys-color-on-background': dfg,
                '--md-sys-color-surface': dMid,
                '--md-sys-color-on-surface-variant': dosv,
                '--md-sys-color-outline': dout,
                '--m3e-outline-variant': doutV,
                '--m3e-surface-container-lowest': dLowest,
                '--m3e-surface-container-low': dLow,
                '--m3e-surface-container': dMid,
                '--m3e-surface-container-high': dHigh,
                '--m3e-surface-container-highest': dHighest,
                '--m3e-surface-dim': dSurfDim,
                '--m3e-surface-bright': dSurfBright,
                '--m3e-inverse-surface': dInvSurf,
                '--m3e-inverse-on-surface': dInvOnSurf,
                '--m3e-inverse-primary': dInvPri,
                '--m3e-error': '#F27C75',
                '--m3e-on-error': '#490E0C',
                '--m3e-error-container': '#8C1D18',
                '--m3e-on-error-container': '#FFDAD6',
                '--nm-nav-background': 'rgba(' + dNavRgb.r + ', ' + dNavRgb.g + ', ' + dNavRgb.b + ', 0.78)',
                '--nav-bg': dMid,
                '--docked-btn-bg': dp
            }
        };
    }

    function buildCouiTokens(seedHex, isLight, useMonet) {
        var accentHex = useMonet ? normalizeHex(seedHex) : (isLight ? '#0080FF' : '#1A8CFF');
        var rgb = hexToRgb(accentHex);
        var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
        var hue = hsl.h;
        var sat = hsl.s < 8 ? 22 : clamp(hsl.s, 42, 92);

        if (isLight) {
            var lp = useMonet ? toneHex(hue, sat, 48) : '#0080FF';
            var lRgb = hexToRgb(lp);
            var lText = useMonet ? toneHex(hue, sat, 44) : '#0080FF';
            return {
                seed: accentHex,
                isLight: true,
                cssVars: {
                    '--md-sys-color-primary': lp,
                    '--md-sys-color-primary-container': 'rgba(' + lRgb.r + ', ' + lRgb.g + ', ' + lRgb.b + ', 0.15)',
                    '--md-sys-color-on-primary-container': lText,
                    '--md-sys-color-background': '#F0F1F2',
                    '--md-sys-color-on-background': 'rgba(0, 0, 0, 0.90)',
                    '--md-sys-color-surface': '#FFFFFF',
                    '--md-sys-color-on-surface-variant': 'rgba(0, 0, 0, 0.54)',
                    '--md-sys-color-outline': 'rgba(0, 0, 0, 0.26)',
                    '--nav-bg': 'rgba(250, 250, 250, 0.86)',
                    '--docked-btn-bg': lp,
                    '--coui-primary': lp,
                    '--coui-on-primary': '#FFFFFF',
                    '--coui-secondary': 'rgba(' + lRgb.r + ', ' + lRgb.g + ', ' + lRgb.b + ', 0.15)',
                    '--coui-primary-text': lText,
                    '--coui-focus-outline': 'rgba(' + lRgb.r + ', ' + lRgb.g + ', ' + lRgb.b + ', 0.40)',
                    '--coui-bg': '#F0F1F2',
                    '--coui-surface': '#FFFFFF',
                    '--coui-surface-top': '#FFFFFF',
                    '--coui-bar': 'rgba(250, 250, 250, 0.86)',
                    '--coui-card': '#FFFFFF',
                    '--coui-card-pressed': '#E6E6E6',
                    '--coui-secondary-button': '#EBEBEB',
                    '--coui-dialog-button': 'rgba(0, 0, 0, 0.05)',
                    '--coui-transparent-button': 'rgba(0, 0, 0, 0.06)',
                    '--coui-on-transparent-button': 'rgba(0, 0, 0, 0.90)',
                    '--coui-label-primary': 'rgba(0, 0, 0, 0.90)',
                    '--coui-label-secondary': 'rgba(0, 0, 0, 0.54)',
                    '--coui-label-tertiary': 'rgba(0, 0, 0, 0.26)',
                    '--coui-controls': 'rgba(0, 0, 0, 0.16)',
                    '--coui-divider': 'rgba(0, 0, 0, 0.12)',
                    '--coui-press': 'rgba(0, 0, 0, 0.08)',
                    '--coui-slider-bg': 'rgba(0, 0, 0, 0.12)',
                    '--coui-error': '#EB3B2F',
                    '--coui-error-container': '#EEDADC',
                    '--coui-on-error-container': '#B3261E',
                    '--coui-success': '#00BD13'
                }
            };
        }

        var dp = useMonet ? toneHex(hue, sat, 55) : '#1A8CFF';
        var dRgb = hexToRgb(dp);
        var dText = useMonet ? toneHex(hue, clamp(sat, 40, 88), 68) : '#5C9DFF';
        return {
            seed: accentHex,
            isLight: false,
            cssVars: {
                '--md-sys-color-primary': dp,
                '--md-sys-color-primary-container': 'rgba(' + dRgb.r + ', ' + dRgb.g + ', ' + dRgb.b + ', 0.25)',
                '--md-sys-color-on-primary-container': dText,
                '--md-sys-color-background': '#000000',
                '--md-sys-color-on-background': 'rgba(255, 255, 255, 0.90)',
                '--md-sys-color-surface': '#1E1E1E',
                '--md-sys-color-on-surface-variant': 'rgba(255, 255, 255, 0.54)',
                '--md-sys-color-outline': 'rgba(255, 255, 255, 0.30)',
                '--nav-bg': 'rgba(30, 30, 30, 0.84)',
                '--docked-btn-bg': dp,
                '--coui-primary': dp,
                '--coui-on-primary': '#FFFFFF',
                '--coui-secondary': 'rgba(' + dRgb.r + ', ' + dRgb.g + ', ' + dRgb.b + ', 0.25)',
                '--coui-primary-text': dText,
                '--coui-focus-outline': 'rgba(' + dRgb.r + ', ' + dRgb.g + ', ' + dRgb.b + ', 0.40)',
                '--coui-bg': '#000000',
                '--coui-surface': '#1E1E1E',
                '--coui-surface-top': '#2C2C2E',
                '--coui-bar': 'rgba(30, 30, 30, 0.84)',
                '--coui-card': 'rgba(255, 255, 255, 0.10)',
                '--coui-card-pressed': 'rgba(255, 255, 255, 0.20)',
                '--coui-secondary-button': '#353535',
                '--coui-dialog-button': 'rgba(255, 255, 255, 0.10)',
                '--coui-transparent-button': 'rgba(255, 255, 255, 0.20)',
                '--coui-on-transparent-button': '#FFFFFF',
                '--coui-label-primary': 'rgba(255, 255, 255, 0.90)',
                '--coui-label-secondary': 'rgba(255, 255, 255, 0.54)',
                '--coui-label-tertiary': 'rgba(255, 255, 255, 0.30)',
                '--coui-controls': 'rgba(255, 255, 255, 0.25)',
                '--coui-divider': 'rgba(255, 255, 255, 0.16)',
                '--coui-press': 'rgba(255, 255, 255, 0.15)',
                '--coui-slider-bg': 'rgba(255, 255, 255, 0.20)',
                '--coui-error': '#FF6C61',
                '--coui-error-container': '#3A3030',
                '--coui-on-error-container': '#FFB4AB',
                '--coui-success': '#24B232'
            }
        };
    }

    function extractSeedFromCanvasSource(source) {
        var canvas = document.createElement('canvas');
        var size = 36;
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return DEFAULT_SEED;
        ctx.drawImage(source, 0, 0, size, size);
        var data = ctx.getImageData(0, 0, size, size).data;

        var buckets = new Float64Array(24);
        var rSum = new Float64Array(24);
        var gSum = new Float64Array(24);
        var bSum = new Float64Array(24);
        var wSum = new Float64Array(24);

        for (var i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 128) continue;
            var r = data[i], g = data[i + 1], b = data[i + 2];
            var hsl = rgbToHsl(r, g, b);
            if (hsl.l < 10 || hsl.l > 92) continue;
            var chromaWeight = Math.pow(hsl.s / 100, 1.35) + 0.08;
            var lumWeight = 1 - Math.abs(hsl.l - 52) / 60;
            var score = chromaWeight * Math.max(0.2, lumWeight);
            var idx = Math.floor((hsl.h % 360) / 15) % 24;
            buckets[idx] += score;
            rSum[idx] += r * score;
            gSum[idx] += g * score;
            bSum[idx] += b * score;
            wSum[idx] += score;
        }

        var best = -1, bestScore = -1;
        for (var j = 0; j < 24; j++) {
            if (buckets[j] > bestScore) {
                bestScore = buckets[j];
                best = j;
            }
        }
        if (best < 0 || wSum[best] <= 0) return DEFAULT_SEED;
        return rgbToHex(rSum[best] / wSum[best], gSum[best] / wSum[best], bSum[best] / wSum[best]);
    }

    function loadImageUrl(url) {
        return new Promise(function (resolve, reject) {
            var img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = function () { resolve(img); };
            img.onerror = function () { reject(new Error('Image load failed')); };
            img.src = url;
        });
    }

    function grabVideoFrame(url) {
        return new Promise(function (resolve, reject) {
            var v = document.createElement('video');
            v.muted = true;
            v.playsInline = true;
            var done = false;
            var timer = setTimeout(function () {
                if (done) return;
                done = true;
                reject(new Error('Video frame timeout'));
            }, 3500);
            v.addEventListener('loadeddata', function () {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(v);
            }, { once: true });
            v.addEventListener('error', function () {
                if (done) return;
                done = true;
                clearTimeout(timer);
                reject(new Error('Video load failed'));
            }, { once: true });
            v.src = url;
            try { v.load(); } catch (_) {}
        });
    }

    async function extractSeedFromBlob(blob, mime) {
        if (!blob) return DEFAULT_SEED;
        var url = URL.createObjectURL(blob);
        try {
            var src = (mime && mime.indexOf('video/') === 0)
                ? await grabVideoFrame(url)
                : await loadImageUrl(url);
            return extractSeedFromCanvasSource(src);
        } catch (_) {
            return DEFAULT_SEED;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function extractSeedFromMediaKey(slotKey) {
        if (typeof global.ace5MediaGet === 'function') {
            var rec = await global.ace5MediaGet(slotKey);
            if (rec) {
                if (rec.blob) return await extractSeedFromBlob(rec.blob, rec.type || '');
                var url = rec.sourceUrl || rec.legacySrc;
                if (url) {
                    try {
                        var resp = await fetch(url, { cache: 'no-store' });
                        if (resp.ok) {
                            var blob = await resp.blob();
                            return await extractSeedFromBlob(blob, rec.type || blob.type || '');
                        }
                    } catch (_) {}
                }
            }
        }
        return DEFAULT_SEED;
    }

    async function fetchDeviceMonetSeed(execCmdFn) {
        if (typeof execCmdFn !== 'function') return { seed: DEFAULT_SEED, source: 'fallback' };
        try {
            var res = await execCmdFn(
                'settings get secure theme_customization_overlay_packages 2>/dev/null; ' +
                'printf "\\n__PROP__\\n"; ' +
                'getprop persist.sys.oplus.theme_color 2>/dev/null; ' +
                'getprop persist.sys.theme.accentcolor 2>/dev/null'
            );
            var out = (res && res.stdout) ? String(res.stdout) : '';
            var jsonMatch = out.match(/\{[\s\S]*?\}/);
            if (jsonMatch) {
                try {
                    var parsed = JSON.parse(jsonMatch[0]);
                    var rawHex = parsed['android.theme.customization.system_palette'] ||
                        parsed['android.theme.customization.accent_color'] || '';
                    if (rawHex) return { seed: normalizeHex(rawHex), source: 'system_palette' };
                } catch (_) {}
            }
            var propLine = out.split('__PROP__')[1] || '';
            var hexProp = propLine.match(/(?:#|0x)?([0-9a-fA-F]{6,8})/);
            if (hexProp) {
                return { seed: normalizeHex(hexProp[1]), source: 'system_prop' };
            }
        } catch (_) {}

        try {
            // Try sampling system wallpaper file (up to ~3 MB) when overlay settings are unset.
            var wpRes = await execCmdFn(
                'for P in /data/system/users/0/wallpaper_orig /data/system/users/0/wallpaper; do ' +
                'if [ -f "$P" ] && [ "$(wc -c < "$P" 2>/dev/null)" -le 4194304 ]; then ' +
                'base64 "$P" 2>/dev/null; exit 0; ' +
                'fi; done; exit 1'
            );
            if (wpRes && wpRes.errno === 0 && wpRes.stdout) {
                var clean = wpRes.stdout.replace(/\s+/g, '');
                if (clean.length > 64) {
                    var binStr = atob(clean);
                    var bytes = new Uint8Array(binStr.length);
                    for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
                    var blob = new Blob([bytes], { type: 'image/jpeg' });
                    var seed = await extractSeedFromBlob(blob, 'image/jpeg');
                    return { seed: seed, source: 'device_wallpaper' };
                }
            }
        } catch (_) {}

        return { seed: DEFAULT_SEED, source: 'fallback' };
    }

    global.AceThemeMonet = {
        DEFAULT_SEED: DEFAULT_SEED,
        normalizeHex: normalizeHex,
        buildMonetTokens: buildMonetTokens,
        buildExpressiveTokens: buildExpressiveTokens,
        buildCouiTokens: buildCouiTokens,
        extractSeedFromBlob: extractSeedFromBlob,
        extractSeedFromMediaKey: extractSeedFromMediaKey,
        fetchDeviceMonetSeed: fetchDeviceMonetSeed
    };
})(window);
