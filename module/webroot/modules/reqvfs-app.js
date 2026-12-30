/* RequiemVFS WebUI Controller
 * Talks directly to the `reqvfs` CLI via KernelSU WebUI exec bridge.
 * Falls back to a realistic mock in desktop browsers for instant preview.
 */
(function (global) {
    'use strict';

    var REQVFS_BIN = '/data/adb/metamodule/bin/reqvfs';
    var CONFIG_PATH = '/data/adb/reqvfs/config.toml';
    var MODULES_DIR = '/data/adb/modules';

    var BOOL_KEYS = [
        'prefer_tier0',
        'allow_tier0_lkm',
        'allow_nomount_compat',
        'allow_tier2_fallback',
        'erofs_auto_pack',
        'sync_finasu_umount_uids',
        'register_ksu_umount',
        'register_susfs',
        'stock_times',
        'protect_critical_opaque'
    ];
    var SELECT_KEYS = ['default_backend', 'overlay_storage'];
    var DROPDOWN_OPTIONS = {
        default_backend: [
            { value: 'auto', key: 'opt_backend_auto', shortKey: 'opt_backend_auto_short' },
            { value: 'vfs', key: 'opt_backend_vfs', shortKey: 'opt_backend_vfs_short' },
            { value: 'vfs-erofs', key: 'opt_backend_vfs_erofs', shortKey: 'opt_backend_vfs_erofs_short' },
            { value: 'overlay', key: 'opt_backend_overlay', shortKey: 'opt_backend_overlay_short' },
            { value: 'micro-bind', key: 'opt_backend_micro_bind', shortKey: 'opt_backend_micro_bind_short' },
            { value: 'ignore', key: 'opt_backend_ignore', shortKey: 'opt_backend_ignore_short' }
        ],
        overlay_storage: [
            { value: 'auto', key: 'opt_storage_auto', shortKey: 'opt_storage_auto_short' },
            { value: 'erofs', key: 'opt_storage_erofs', shortKey: 'opt_storage_erofs_short' },
            { value: 'tmpfs', key: 'opt_storage_tmpfs', shortKey: 'opt_storage_tmpfs_short' },
            { value: 'ext4', key: 'opt_storage_ext4', shortKey: 'opt_storage_ext4_short' }
        ]
    };
    var lastHeroCode = '';

    var isMock = false;
    var lastStatus = null;
    var lastProbe = null;
    var lastConfigText = '';
    var lastFinasuMode = '';
    var lastSusfsLive = false;
    var cachedModules = null;
    var moduleScan = 0;
    var sizedModules = null;
    var hasCppModules = false;
    var bannerCache = Object.create(null);
    var bannerFetchPending = false;
    var toastTimer = null;
    var dialogCb = null;

    var MOCK_STATE = {
        status: {
            version: '1.0.0',
            tier0_present: true,
            tier0_builtin: true,
            epoch: 4,
            active_rules: 318,
            active_opaque: 7,
            active_pools: 3,
            active_uids: 2,
            hits_lookup: 18422,
            hits_open: 2914,
            avc_armed: false,
            loop_stealth_armed: false,
            safe_mode: false,
            tier0_tripped: false,
            ledger_phase: 'ready',
            ledger_tier: 'tier0a_builtin'
        },
        probe: {
            uname: '6.1.157-android14-11-g8ab2c1',
            arch: 'aarch64',
            kmi: 'android14-6.1',
            android_sdk: 35,
            root_platform: 'finasu',
            selinux: 'Enforcing',
            reqvfs_driver: true,
            reqvfs_builtin: true,
            nomount_driver: false,
            nomount_api: 0,
            susfs: true,
            overlayfs: true,
            erofs: true,
            erofs_profile: 'lz4hc_64k_frag',
            tmpfs_xattr: true,
            fsopen_api: true,
            kprobes: true,
            partitions_count: 14,
            native_overlays_count: 6
        },
        uids: ['10234', '10311'],
        modules: [
            {
                id: 'ace5dv_fix',
                name: 'Ace5DV Fix Module',
                version: 'v3.1',
                disabled: false,
                backend: 'vfs-erofs',
                parts: 'odm,product',
                size_kb: 23756,
                erofs_size: 12881920,
                has_upper: true,
                rules_live: 244,
                rules_opaque: 5,
                mod_tag: 1001,
                banner: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='220' viewBox='0 0 640 220'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23163b6e'/%3E%3Cstop offset='55%25' stop-color='%231a8cff'/%3E%3Cstop offset='100%25' stop-color='%236f42c1'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='640' height='220' fill='url(%23g)'/%3E%3Ccircle cx='520' cy='50' r='110' fill='%23ffffff' opacity='0.11'/%3E%3Ccircle cx='120' cy='190' r='90' fill='%23ff6b6b' opacity='0.22'/%3E%3C/svg%3E"
            },
            {
                id: 'custom_fonts',
                name: 'System Fonts Pack',
                version: 'v2.4',
                disabled: false,
                backend: 'auto',
                parts: 'system',
                size_kb: 7360,
                erofs_size: 0,
                has_upper: false,
                rules_live: 74,
                rules_opaque: 2,
                mod_tag: 1002,
                banner: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='220' viewBox='0 0 640 220'%3E%3Cdefs%3E%3ClinearGradient id='g2' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23134e4a'/%3E%3Cstop offset='60%25' stop-color='%230d9488'/%3E%3Cstop offset='100%25' stop-color='%2334d399'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='640' height='220' fill='url(%23g2)'/%3E%3Ccircle cx='500' cy='160' r='120' fill='%23ffffff' opacity='0.1'/%3E%3C/svg%3E"
            },
            {
                id: 'zygisk_demo',
                name: 'Legacy Overlay Test',
                version: 'v1.0',
                disabled: true,
                backend: 'overlay',
                parts: 'vendor,system_ext',
                size_kb: 528,
                erofs_size: 0,
                has_upper: false,
                rules_live: 0,
                rules_opaque: 0,
                mod_tag: 1003,
                banner: ''
            }
        ],
        rules: [
            { vpath: '/odm/etc/camera/config', rpath: '/data/adb/modules/ace5dv_fix/upperdir/etc/camera/config', pool_id: 0, mod_tag: 1001, flags: 9, is_dir: true, opaque: true, whiteout: false, symlink: false },
            { vpath: '/odm/etc/camera/config/cam.xml', rpath: 'etc/camera/config/cam.xml', pool_id: 1, mod_tag: 1001, flags: 128, is_dir: false, opaque: false, whiteout: false, symlink: false },
            { vpath: '/product/overlay/Ace5Fix.apk', rpath: 'product/overlay/Ace5Fix.apk', pool_id: 1, mod_tag: 1001, flags: 128, is_dir: false, opaque: false, whiteout: false, symlink: false },
            { vpath: '/system/fonts/Roboto-Regular.ttf', rpath: '/data/adb/modules/custom_fonts/system/fonts/Roboto-Regular.ttf', pool_id: 0, mod_tag: 1002, flags: 128, is_dir: false, opaque: false, whiteout: false, symlink: false }
        ],
        config: [
            '# RequiemVFS configuration (/data/adb/reqvfs/config.toml)',
            '',
            '[global]',
            'default_backend = "auto"',
            'prefer_tier0 = true',
            'allow_tier0_lkm = true',
            'allow_nomount_compat = true',
            'allow_tier2_fallback = true',
            'overlay_storage = "auto"',
            'erofs_auto_pack = true',
            'erofs_pack_threshold_files = 48',
            'isolate_isolated_uids = true',
            'sync_finasu_umount_uids = true',
            'register_ksu_umount = true',
            'register_susfs = true',
            'stock_times = true',
            'protect_critical_opaque = true',
            'mount_source = "KSU"'
        ].join('\n')
    };

    function tr(key, fb) {
        return global.ReqvfsI18n ? global.ReqvfsI18n.t(key, fb) : (fb || key);
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function safeId(id) {
        return /^[a-zA-Z0-9._-]+$/.test(String(id || ''));
    }

    function execCmd(cmd) {
        if (global.ksu && typeof global.ksu.exec === 'function') {
            return new Promise(function (resolve) {
                var cbName = '_rq_cb_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
                global[cbName] = function (errno, stdout, stderr) {
                    try { delete global[cbName]; } catch (_) { global[cbName] = undefined; }
                    resolve({ errno: Number(errno) || 0, stdout: stdout || '', stderr: stderr || '' });
                };
                try {
                    global.ksu.exec(cmd, '{}', cbName);
                } catch (e) {
                    try { delete global[cbName]; } catch (_) {}
                    resolve({ errno: 1, stdout: '', stderr: String(e) });
                }
            });
        }
        return mockExec(cmd);
    }

    function mockExec(cmd) {
        isMock = true;
        var out = '';
        if (cmd.indexOf('status --json') !== -1) {
            out = JSON.stringify(MOCK_STATE.status, null, 2);
        } else if (cmd.indexOf('probe --json') !== -1) {
            out = JSON.stringify(MOCK_STATE.probe, null, 2);
        } else if (cmd.indexOf('uid list') !== -1) {
            out = MOCK_STATE.uids.join('\n');
        } else if (cmd.indexOf('uid add ') !== -1) {
            var uid = (cmd.split('uid add ')[1] || '').replace(/[^0-9].*$/, '');
            if (uid && MOCK_STATE.uids.indexOf(uid) === -1) MOCK_STATE.uids.push(uid);
            MOCK_STATE.status.active_uids = MOCK_STATE.uids.length;
            out = '';
        } else if (cmd.indexOf('uid del ') !== -1) {
            var dUid = (cmd.split('uid del ')[1] || '').replace(/[^0-9].*$/, '');
            MOCK_STATE.uids = MOCK_STATE.uids.filter(function (u) { return u !== dUid; });
            MOCK_STATE.status.active_uids = MOCK_STATE.uids.length;
            out = '';
        } else if (cmd.indexOf('uid clear') !== -1) {
            MOCK_STATE.uids = [];
            MOCK_STATE.status.active_uids = 0;
            out = '';
        } else if (cmd.indexOf('doctor') !== -1) {
            out = 'RequiemVFS v1.0.0 Environment Probe\n  kernel: ' + MOCK_STATE.probe.uname + '\n  tier0 reqvfs: READY (Tier 0A Built-In)\n---\n  Rules: 318 (opaque=7, pools=3, uids=' + MOCK_STATE.uids.length + ')\n---\n  [OK] pstore clean';
        } else if (cmd.indexOf('boot --dry-run') !== -1) {
            out = 'RequiemVFS Dry-Run Plan (4 ms)\n  active_modules: 2\n  vfs_entries: 318\n  overlay_entries: 0\n  conflicts: 0\n  [ACTIVE] ace5dv_fix -> vfs-erofs\n  [ACTIVE] custom_fonts -> vfs';
        } else if (cmd.indexOf('runtime reload') !== -1 || cmd.indexOf('runtime load') !== -1 || cmd.indexOf('runtime unload') !== -1) {
            var action = cmd.match(/runtime (reload|load|unload) ([\w.-]+)/);
            MOCK_STATE.status.active_rules = 0;
            MOCK_STATE.status.active_opaque = 0;
            MOCK_STATE.modules.forEach(function (m) {
                if (action && m.id === action[2]) m.unloaded = action[1] === 'unload' || (action[1] === 'reload' && m.disabled);
                if (!m.unloaded) {
                    MOCK_STATE.status.active_rules += m.rules_live;
                    MOCK_STATE.status.active_opaque += m.rules_opaque;
                }
            });
            MOCK_STATE.status.epoch += 1;
            out = '{"ok":true,"epoch":' + MOCK_STATE.status.epoch + '}';
        } else if (cmd.indexOf('pack ') !== -1) {
            out = '[PACK OK] image -> /data/adb/reqvfs/images/mock.erofs';
        } else if (cmd.indexOf('guard reset') !== -1) {
            MOCK_STATE.status.safe_mode = false;
            MOCK_STATE.status.tier0_tripped = false;
            MOCK_STATE.status.ledger_phase = 'ready';
            out = '';
        } else if (cmd.indexOf('cat ') !== -1 && cmd.indexOf('config.toml') !== -1) {
            out = MOCK_STATE.config;
        } else if (cmd.indexOf('modules --json') !== -1) {
            out = JSON.stringify({
                elapsed_ms: 2,
                tier0_present: true,
                epoch: MOCK_STATE.status.epoch,
                rules_source: 'kernel',
                modules: MOCK_STATE.modules.map(function (m) {
                    return {
                        id: m.id,
                        name: m.name,
                        version: m.version,
                        banner: m.banner || '',
                        backend: m.backend,
                        disabled: !!m.disabled,
                        mounted: !m.unloaded && m.rules_live > 0,
                        skip_mount: false,
                        has_override: false,
                        has_upper: !!m.has_upper,
                        upper_path: m.has_upper ? ('/data/adb/modules/' + m.id + '/upperdir') : '',
                        erofs_path: m.erofs_size ? ('/data/adb/reqvfs/images/' + m.id + '.erofs') : '',
                        erofs_size: m.erofs_size || 0,
                        mod_tag: m.mod_tag || 0,
                        rules_live: m.unloaded ? 0 : m.rules_live,
                        rules_opaque: m.unloaded ? 0 : m.rules_opaque,
                        partitions: m.parts ? m.parts.split(',') : []
                    };
                })
            }, null, 2);
        } else if (cmd.indexOf('rules --json') !== -1) {
            var mm = cmd.match(/--mod=([^\s";]+)/);
            var mid = mm ? mm[1] : '';
            var targetMod = mid ? MOCK_STATE.modules.find(function (m) { return m.id === mid; }) : null;
            var filtered = targetMod && !targetMod.unloaded
                ? MOCK_STATE.rules.filter(function (r) { return r.mod_tag === targetMod.mod_tag; })
                : (mid ? [] : MOCK_STATE.rules);
            out = JSON.stringify({
                tier0_present: true,
                epoch: MOCK_STATE.status.epoch,
                module: mid,
                count: filtered.length,
                rules: filtered
            }, null, 2);
        } else if (cmd.indexOf('du -skx ') !== -1) {
            out = MOCK_STATE.modules.map(function (m) {
                return m.size_kb + '\t' + MODULES_DIR + '/' + m.id;
            }).join('\n');
        } else if (cmd.indexOf('__RQ_MODS__') !== -1) {
            out = MOCK_STATE.modules.map(function (m) {
                return [m.id, m.name, m.version, m.disabled ? '1' : '0', m.backend, m.banner || '', m.parts || ''].join('\t');
            }).join('\n');
        } else if (cmd.indexOf('clear') !== -1 || cmd.indexOf('soft-reboot') !== -1) {
            MOCK_STATE.modules.forEach(function (m) { m.unloaded = true; });
            MOCK_STATE.status.active_rules = 0;
            MOCK_STATE.status.active_opaque = 0;
            MOCK_STATE.status.active_pools = 0;
            out = '';
        }
        return Promise.resolve({ errno: 0, stdout: out, stderr: '' });
    }

    function rqExec(args) {
        return execCmd('if [ -x "' + REQVFS_BIN + '" ]; then "' + REQVFS_BIN + '" ' + args + '; else reqvfs ' + args + '; fi');
    }

    function toast(msg) {
        var el = document.getElementById('rq-toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
    }

    function showDialog(title, text, onConfirm, showCancel) {
        var dlg = document.getElementById('universal-dialog');
        if (!dlg) return;
        document.getElementById('ud-title').textContent = title;
        document.getElementById('ud-text').textContent = text;
        var cancelBtn = document.getElementById('ud-cancel');
        var confirmBtn = document.getElementById('ud-confirm');
        cancelBtn.style.display = showCancel ? '' : 'none';
        dialogCb = onConfirm || null;
        cancelBtn.onclick = function () { closeDialog(); };
        confirmBtn.onclick = function () {
            var cb = dialogCb;
            closeDialog();
            if (cb) cb();
        };
        dlg.classList.add('show');
    }

    var DEV_DATA = {
        rym: { name: 'RyM_REQUIEM', initials: 'RR', avatarClass: 'rym', roleKey: 'role_author', roleClass: 'role-fork', avatar: 'https://github.com/RYM-REQUIEM.png', github: 'https://github.com/RYM-REQUIEM', descKey: 'dev_desc_rym' },
        nicos: { name: 'NicosXRus', initials: 'NX', avatarClass: 'fork', roleKey: 'role_ceo', roleClass: 'role-ceo', avatar: 'https://github.com/NicosXRus.png', github: 'https://github.com/NicosXRus', descKey: 'dev_desc_nicos' }
    };
    var activeDevId = null;

    function openExternal(url) {
        if (!url) return;
        var safeUrl = String(url).replace(/'/g, '');
        if (global.ksu && typeof global.ksu.exec === 'function') {
            execCmd("am start -a android.intent.action.VIEW -d '" + safeUrl + "' 2>&1").then(function (res) {
                var out = ((res && res.stdout) || '') + ((res && res.stderr) || '');
                if (res && res.errno === 0 && !/Error|Exception/i.test(out)) return;
                try { global.open(safeUrl, '_blank', 'noopener'); } catch (_) {}
            });
            return;
        }
        try { global.open(safeUrl, '_blank', 'noopener'); } catch (_) {}
    }

    function openDevModal(id) {
        var dev = DEV_DATA[id];
        if (!dev) return;
        activeDevId = id;
        var popAvatar = document.getElementById('dev-pop-avatar');
        if (popAvatar) {
            popAvatar.className = 'dev-pop-avatar ' + (dev.avatarClass || id);
            var fb = document.createElement('span');
            fb.className = 'rq-dev-fallback';
            fb.setAttribute('aria-hidden', 'true');
            fb.textContent = dev.initials;
            var img = new Image();
            img.className = 'dev-avatar-img';
            img.alt = dev.name;
            img.hidden = true;
            img.onload = function () {
                img.hidden = false;
                popAvatar.classList.add('has-img');
            };
            img.onerror = function () {
                img.hidden = true;
                popAvatar.classList.remove('has-img');
            };
            popAvatar.replaceChildren(fb, img);
            img.src = dev.avatar;
            if (img.complete && img.naturalWidth > 0) {
                img.hidden = false;
                popAvatar.classList.add('has-img');
            }
        }
        document.getElementById('dev-pop-name').textContent = dev.name;
        var roleEl = document.getElementById('dev-pop-role');
        roleEl.textContent = tr(dev.roleKey, dev.roleKey === 'role_ceo' ? 'CEO' : 'Автор');
        roleEl.className = 'dev-role-badge ' + dev.roleClass;
        document.getElementById('dev-pop-desc').textContent = tr(dev.descKey, dev.name).replace(/\\n/g, '\n');
        var closeBtn = document.getElementById('dev-pop-close');
        if (closeBtn) {
            closeBtn.onclick = function (e) {
                if (e && e.stopPropagation) e.stopPropagation();
                closeDevModal();
            };
        }
        var ghBtn = document.getElementById('dev-pop-github');
        if (ghBtn) {
            ghBtn.onclick = function (e) {
                if (e && e.stopPropagation) e.stopPropagation();
                if (dev.github) openExternal(dev.github);
            };
        }
        var dlg = document.getElementById('dev-dialog');
        if (dlg) dlg.classList.add('show');
    }

    function closeDevModal() {
        var dlg = document.getElementById('dev-dialog');
        if (dlg) dlg.classList.remove('show');
        activeDevId = null;
    }

    function closeDialog() {
        var dlg = document.getElementById('universal-dialog');
        if (dlg) dlg.classList.remove('show');
        dialogCb = null;
    }

    function openOpDialog(title) {
        var dlg = document.getElementById('operation-dialog');
        if (!dlg) return;
        document.getElementById('op-title').textContent = title;
        document.getElementById('op-status').textContent = tr('op_running');
        document.getElementById('op-log').textContent = '';
        document.getElementById('op-progress').style.width = '35%';
        document.getElementById('op-close').style.display = 'none';
        dlg.classList.add('show');
    }

    function finishOpDialog(ok, output) {
        document.getElementById('op-progress').style.width = '100%';
        document.getElementById('op-status').textContent = ok ? tr('op_done') : tr('op_error');
        document.getElementById('op-log').textContent = (output || '').trim() || (ok ? 'OK' : 'Error');
        document.getElementById('op-close').style.display = '';
    }

    function closeOpDialog() {
        var dlg = document.getElementById('operation-dialog');
        if (dlg) dlg.classList.remove('show');
    }

    async function runLoggedCmd(title, cmdPromise, afterFn) {
        openOpDialog(title);
        var res = await cmdPromise;
        var text = [res.stdout, res.stderr].filter(Boolean).join('\n');
        finishOpDialog(res.errno === 0, text);
        if (typeof afterFn === 'function') afterFn(res);
    }

    function tierLabel(tier) {
        if (tier === 'tier0a_builtin') return tr('tier_0a');
        if (tier === 'tier0b_lkm') return tr('tier_0b');
        if (tier === 'tier0c_nomount') return tr('tier_0c');
        if (tier === 'tier2a_overlay') return tr('tier_2a');
        return tr('tier_none');
    }

    function phaseLabel(phase) {
        var map = {
            ready: 'phase_ready',
            fallback: 'phase_fallback',
            safe_mode: 'phase_safe_mode',
            applying: 'phase_applying',
            error: 'phase_error',
            none: 'phase_none'
        };
        return tr(map[phase] || 'phase_none');
    }

    function renderStatusAndProbe() {
        var s = lastStatus || {};
        var p = lastProbe || {};

        var activeTier = s.ledger_tier || (s.tier0_present ? (s.tier0_builtin ? 'tier0a_builtin' : 'tier0b_lkm') : 'none');
        document.getElementById('rq-hero-tier').textContent = tierLabel(activeTier);
        document.getElementById('rq-hero-phase').textContent = phaseLabel(s.ledger_phase || 'none');
        var verBadge = document.getElementById('module-version-badge');
        if (verBadge) verBadge.textContent = 'v' + (s.version || '1.0.0');
        var verTitle = document.getElementById('rq-hero-version');
        if (verTitle) verTitle.textContent = 'RequiemVFS v' + (s.version || '1.0.0');
        var osNum = document.getElementById('mount-os-num');
        if (osNum) {
            var big = '0', sm = 'A';
            if (activeTier === 'tier0b_lkm') { big = '0'; sm = 'B'; }
            else if (activeTier === 'tier0c_nomount') { big = '0'; sm = 'C'; }
            else if (activeTier === 'tier2a_overlay') { big = '2'; sm = 'A'; }
            else if (activeTier === 'none') { big = '—'; sm = ''; }
            var code = big + sm;
            var html = '<span class="digit-red">' + big + '</span><span class="digit-glass">' + sm + '</span>';
            if (lastHeroCode && lastHeroCode !== code && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                osNum.classList.remove('digit-dissolve', 'digit-dissolve-in');
                void osNum.offsetWidth;
                osNum.classList.add('digit-dissolve');
                setTimeout(function () {
                    osNum.innerHTML = html;
                    osNum.classList.remove('digit-dissolve');
                    void osNum.offsetWidth;
                    osNum.classList.add('digit-dissolve-in');
                    setTimeout(function () { osNum.classList.remove('digit-dissolve-in'); }, 520);
                }, 260);
            } else {
                osNum.innerHTML = html;
            }
            lastHeroCode = code;
        }
        var metaLine = document.getElementById('rq-hero-meta-line');
        if (metaLine) {
            metaLine.textContent = 'KMI: ' + (p.kmi || '—') + ' • ' + tr('hero_epoch', 'Эпоха') + ': ' + (s.epoch != null ? s.epoch : '—');
        }
        document.getElementById('about-version').textContent = 'v' + (s.version || '1.0.0');
        document.getElementById('rq-hero-kmi').textContent = 'KMI: ' + (p.kmi || '—');
        document.getElementById('rq-hero-epoch').textContent = tr('hero_epoch', 'Эпоха') + ': ' + (s.epoch != null ? s.epoch : '—');
        document.getElementById('rq-hero-root').textContent = tr('hero_root', 'Root') + ': ' + (p.root_platform || '—');

        var dot = document.getElementById('rq-hero-dot');
        if (dot) {
            dot.className = 'rq-dot';
            if (s.safe_mode || s.ledger_phase === 'error') dot.classList.add('err');
            else if (s.tier0_tripped || s.ledger_phase === 'fallback' || activeTier === 'none') dot.classList.add('warn');
        }

        var alertEl = document.getElementById('rq-guard-alert');
        var resetBtn = alertEl ? alertEl.querySelector('button') : null;
        if (s.safe_mode) {
            alertEl.className = 'rq-alert-card show';
            document.getElementById('rq-guard-title').textContent = tr('guard_title_safe');
            document.getElementById('rq-guard-desc').textContent = tr('guard_desc_safe');
            if (resetBtn) {
                resetBtn.onclick = function () { global.ReqvfsApp.resetGuard(); };
                var s1 = resetBtn.querySelector('span');
                if (s1) s1.textContent = tr('guard_reset');
            }
        } else if (s.tier0_tripped) {
            alertEl.className = 'rq-alert-card warn show';
            document.getElementById('rq-guard-title').textContent = tr('guard_title_trip');
            document.getElementById('rq-guard-desc').textContent = tr('guard_desc_trip');
            if (resetBtn) {
                resetBtn.onclick = function () { global.ReqvfsApp.resetGuard(); };
                var s2 = resetBtn.querySelector('span');
                if (s2) s2.textContent = tr('guard_reset');
            }
        } else if (lastFinasuMode === 'off') {
            alertEl.className = 'rq-alert-card warn show';
            document.getElementById('rq-guard-title').textContent = tr('finasu_off_title', 'Folk Mount отключён в FinaSU');
            document.getElementById('rq-guard-desc').textContent = tr('finasu_off_desc', 'Сейчас configured_mode=off, поэтому metamount.sh не запускается при загрузке.');
            if (resetBtn) {
                resetBtn.onclick = function () { global.ReqvfsApp.enableFinasuMetamodule(); };
                var s3 = resetBtn.querySelector('span');
                if (s3) s3.textContent = tr('finasu_enable_btn', 'Включить metamodule');
            }
        } else {
            alertEl.className = 'rq-alert-card';
        }

        document.getElementById('st-rules').textContent = s.active_rules != null ? s.active_rules : 0;
        document.getElementById('st-opaque').textContent = s.active_opaque != null ? s.active_opaque : 0;
        document.getElementById('st-pools').textContent = s.active_pools != null ? s.active_pools : 0;
        document.getElementById('st-uids').textContent = s.active_uids != null ? s.active_uids : 0;
        document.getElementById('st-lookup').textContent = s.hits_lookup != null ? s.hits_lookup : 0;
        document.getElementById('st-open').textContent = s.hits_open != null ? s.hits_open : 0;

        document.getElementById('env-kernel').textContent = p.uname ? (p.uname.split('-')[0] + ' (' + (p.kmi || '?') + ')') : '—';
        document.getElementById('env-root').textContent = (p.root_platform || '—') + (p.android_sdk ? (' • SDK ' + p.android_sdk) : '');
        document.getElementById('env-selinux').textContent = p.selinux || '—';
        document.getElementById('env-susfs').textContent = (p.susfs || lastSusfsLive) ? tr('susfs_active', 'Активен') : tr('susfs_inactive', 'Неактивен');
        document.getElementById('env-erofs').textContent = p.erofs_profile || (p.erofs ? tr('yes') : tr('no'));
        document.getElementById('env-overlay').textContent = (p.overlayfs ? tr('yes') : tr('no')) + ' / ' + (p.fsopen_api ? tr('yes') : tr('no'));
        document.getElementById('env-stealth-loop').textContent = s.loop_stealth_armed ? tr('probe_armed') : tr('probe_idle');
        document.getElementById('env-stealth-avc').textContent = s.avc_armed ? tr('probe_armed') : tr('probe_idle');
        document.getElementById('env-partitions').textContent = p.partitions_count != null ? String(p.partitions_count) : '—';
        document.getElementById('env-epoch').textContent = s.epoch != null ? String(s.epoch) : '—';

        var demo = document.getElementById('rq-demo-banner');
        if (demo) demo.classList.toggle('show', isMock);
    }

    async function refreshStatusAndProbe(forceProbe) {
        var prFlag = forceProbe ? 'probe --json --refresh' : 'probe --json';
        if (global.ksu && typeof global.ksu.exec === 'function') {
            var batch = [
                'B="' + REQVFS_BIN + '"; [ -x "$B" ] || B=reqvfs',
                'printf "__RQ_ST__\\n"; "$B" status --json 2>/dev/null',
                'printf "\\n__RQ_PR__\\n"; "$B" ' + prFlag + ' 2>/dev/null',
                'printf "\\n__RQ_EX__\\n"',
                'if [ -d /sys/module/susfs_guard_lkm ] || [ -e /proc/susfs_path ] || [ -e /proc/susfs_hide_modules ]; then echo "susfs=1"; else echo "susfs=0"; fi',
                'if [ -x /data/adb/ksud ]; then /data/adb/ksud mount status 2>/dev/null | grep -m1 "^configured_mode="; fi'
            ].join('\n');
            var res = await execCmd(batch);
            var out = res.stdout || '';
            var iSt = out.indexOf('__RQ_ST__');
            var iPr = out.indexOf('__RQ_PR__');
            var iEx = out.indexOf('__RQ_EX__');
            if (iSt !== -1 && iPr !== -1) {
                try { lastStatus = JSON.parse(out.slice(iSt + 9, iPr).trim()); } catch (_) {}
            }
            if (iPr !== -1 && iEx !== -1) {
                try { lastProbe = JSON.parse(out.slice(iPr + 9, iEx).trim()); } catch (_) {}
            }
            if (iEx !== -1) {
                var extra = out.slice(iEx + 9);
                lastSusfsLive = extra.indexOf('susfs=1') !== -1;
                var mm = extra.match(/configured_mode=([^\s\r\n]+)/);
                lastFinasuMode = mm ? mm[1].trim() : '';
            }
            renderStatusAndProbe();
            return;
        }
        var stRes = await rqExec('status --json');
        if (stRes.errno === 0 && stRes.stdout.trim()) {
            try { lastStatus = JSON.parse(stRes.stdout); } catch (_) {}
        }
        var prRes = await rqExec(prFlag);
        if (prRes.errno === 0 && prRes.stdout.trim()) {
            try { lastProbe = JSON.parse(prRes.stdout); } catch (_) {}
        }
        renderStatusAndProbe();
    }

    function formatBytes(bytes) {
        if (bytes === undefined) return '…';
        if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
        var locale = global.ReqvfsI18n ? global.ReqvfsI18n.getLocale() : 'ru';
        var units = locale === 'ru' ? ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'] : ['B', 'KB', 'MB', 'GB', 'TB'];
        var i = 0;
        while (bytes >= 1024 && i < units.length - 1) {
            bytes /= 1024;
            i++;
        }
        return bytes.toLocaleString(locale, { maximumFractionDigits: 1 }) + ' ' + units[i];
    }

    // Measure allocated space only when the tab is visible. Keep external EROFS images separate.
    async function loadModuleSizes(items) {
        if (!items || !items.length || items === sizedModules) return;
        sizedModules = items;
        var paths = items.filter(function (m) {
            return safeId(m.id) && m.id !== '.' && m.id !== '..';
        }).map(function (m) { return MODULES_DIR + '/' + m.id; });
        var sizes = Object.create(null);
        if (paths.length) {
            var result = await execCmd('du -skx ' + paths.join(' ') + ' 2>/dev/null');
            if (items !== cachedModules) return;
            result.stdout.split('\n').forEach(function (line) {
                var match = line.match(/^\s*(\d+)\s+(.+?)\s*$/);
                if (match) sizes[match[2]] = Number(match[1]) * 1024;
            });
        }
        var values = document.querySelectorAll('#rq-mod-list .rq-mod-size');
        items.forEach(function (m, i) {
            var size = sizes[MODULES_DIR + '/' + m.id];
            m.sizeBytes = size === undefined ? null : size;
            if (values[i]) values[i].textContent = formatBytes(m.sizeBytes);
        });
    }

    function renderModulesList(items) {
        var list = document.getElementById('rq-mod-list');
        if (!list) return;
        if (!items || !items.length) {
            list.innerHTML = '<div class="rq-empty">' + escapeHtml(tr('modules_empty')) + '</div>';
            return;
        }
        list.innerHTML = items.map(function (m) {
            var sid = escapeHtml(m.id);
            var safeBanner = /^(https?:\/\/|data:image\/)/i.test(m.banner || '') ? m.banner : (bannerCache[m.id] || '');
            var state = m.mounted === true ? 'mounted' : (m.mounted === false ? 'unmounted' : 'mount_unknown');
            var chips = [
                '<span class="rq-mod-chip rq-mod-mount ' + state + '">' + escapeHtml(tr('mod_' + state)) + '</span>',
                '<span class="rq-mod-chip">' + escapeHtml(tr('mod_size')) + ' <span class="rq-mod-size">' + escapeHtml(formatBytes(m.sizeBytes)) + '</span></span>'
            ];
            if (m.rulesLive > 0) chips.push('<span class="rq-mod-chip accent">' + m.rulesLive + ' ' + escapeHtml(tr('mod_rules_fmt', 'правил')) + '</span>');
            if (m.rulesOpaque > 0) chips.push('<span class="rq-mod-chip">' + m.rulesOpaque + ' opaque</span>');
            if (m.erofsSize > 0) chips.push('<span class="rq-mod-chip">EROFS ' + escapeHtml(formatBytes(m.erofsSize)) + '</span>');
            if (m.hasUpper) chips.push('<span class="rq-mod-chip">' + escapeHtml(tr('mod_upper', 'upper')) + '</span>');
            return '' +
                '<div class="rq-mod-item' + (safeBanner ? ' has-banner' : '') + '" data-mod-id="' + sid + '">' +
                    (safeBanner ? '<img class="rq-mod-banner-bg" src="' + escapeHtml(safeBanner) + '" alt="" decoding="async"><div class="rq-mod-banner-scrim" aria-hidden="true"></div>' : '') +
                    '<div class="rq-mod-top">' +
                        '<div>' +
                            '<div class="rq-mod-name">' + escapeHtml(m.name) + '</div>' +
                            '<div class="rq-mod-id">' + sid + (m.ver ? (' • ' + escapeHtml(m.ver)) : '') + ' • ' + escapeHtml(m.bk) + (m.parts ? (' • ' + escapeHtml(m.parts)) : '') + '</div>' +
                        '</div>' +
                        '<span class="rq-badge' + (m.dis ? ' off' : '') + '">' + escapeHtml(m.dis ? tr('mod_disabled') : tr('mod_active')) + '</span>' +
                    '</div>' +
                    '<div class="rq-mod-meta">' + chips.join('') + '</div>' +
                    '<div class="rq-mod-actions">' +
                        '<button type="button" class="rq-btn primary sm has-ripple" onclick="ReqvfsApp.runtimeAct(\'reload\',\'' + sid + '\')">' +
                            '<svg class="rq-btn-ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>' +
                            escapeHtml(tr('mod_reload')) +
                        '</button>' +
                        '<button type="button" class="rq-btn sm has-ripple" onclick="ReqvfsApp.runtimeAct(\'load\',\'' + sid + '\')">' +
                            '<svg class="rq-btn-ico" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>' +
                            escapeHtml(tr('mod_load')) +
                        '</button>' +
                        '<button type="button" class="rq-btn sm has-ripple" onclick="ReqvfsApp.runtimeAct(\'unload\',\'' + sid + '\')">' +
                            '<svg class="rq-btn-ico" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>' +
                            escapeHtml(tr('mod_unload')) +
                        '</button>' +
                        '<button type="button" class="rq-btn sm has-ripple" onclick="ReqvfsApp.packOne(\'' + sid + '\')">' +
                            '<svg class="rq-btn-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.5"/><path d="M5.5 12A6.5 6.5 0 0 1 12 5.5M18.5 12a6.5 6.5 0 0 1-6.5 6.5"/></svg>' +
                            escapeHtml(tr('mod_pack')) +
                        '</button>' +
                        '<button type="button" class="rq-btn sm has-ripple" onclick="ReqvfsApp.showRules(\'' + sid + '\')">' +
                            '<svg class="rq-btn-ico" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>' +
                            escapeHtml(tr('mod_rules', 'Правила')) +
                        '</button>' +
                    '</div>' +
                '</div>';
        }).join('');
        if (document.getElementById('view-updater').classList.contains('active')) loadModuleSizes(items);
    }

    async function loadLocalBannersLazily(items) {
        if (bannerFetchPending || !items || !items.length) return;
        var todo = items.filter(function (m) {
            return m.localBanner && !bannerCache[m.id] && safeId(m.id);
        });
        if (!todo.length) return;
        bannerFetchPending = true;
        try {
            for (var i = 0; i < todo.length; i++) {
                var m = todo[i];
                var bp = m.localBanner.replace(/"/g, '');
                if (bp.indexOf('..') !== -1) continue;
                var cmd = [
                    'p="' + bp + '"',
                    '[ -f "$p" ] || exit 1',
                    'sz=$(wc -c < "$p" 2>/dev/null || echo 9999999)',
                    '[ "$sz" -le 360000 ] 2>/dev/null || exit 1',
                    'case "$p" in',
                    '  *.jpg|*.JPG|*.jpeg|*.JPEG) mime="image/jpeg" ;;',
                    '  *.webp|*.WEBP) mime="image/webp" ;;',
                    '  *.gif|*.GIF) mime="image/gif" ;;',
                    '  *.svg|*.SVG) mime="image/svg+xml" ;;',
                    '  *) mime="image/png" ;;',
                    'esac',
                    'printf "data:%s;base64," "$mime"',
                    'base64 "$p" 2>/dev/null | tr -d "\\n\\r"'
                ].join('\n');
                var r = await execCmd(cmd);
                if (r && r.errno === 0 && r.stdout && r.stdout.indexOf('data:image/') === 0) {
                    bannerCache[m.id] = r.stdout;
                    var card = document.querySelector('.rq-mod-item[data-mod-id="' + m.id + '"]');
                    if (card && !card.querySelector('.rq-mod-banner-bg')) {
                        card.classList.add('has-banner');
                        var img = document.createElement('img');
                        img.className = 'rq-mod-banner-bg';
                        img.alt = '';
                        img.decoding = 'async';
                        img.src = bannerCache[m.id];
                        var scrim = document.createElement('div');
                        scrim.className = 'rq-mod-banner-scrim';
                        scrim.setAttribute('aria-hidden', 'true');
                        card.prepend(scrim);
                        card.prepend(img);
                    }
                }
            }
        } finally {
            bannerFetchPending = false;
        }
    }

    async function refreshModules(force) {
        if (!force && cachedModules) {
            renderModulesList(cachedModules);
            return;
        }
        var scan = ++moduleScan;
        var jRes = await rqExec('modules --json');
        if (scan !== moduleScan) return;
        if (jRes && jRes.errno === 0 && jRes.stdout && jRes.stdout.trim().charAt(0) === '{') {
            try {
                var parsed = JSON.parse(jRes.stdout);
                if (parsed && Array.isArray(parsed.modules)) {
                    hasCppModules = true;
                    cachedModules = parsed.modules.map(function (m) {
                        var bn = (m.banner || '').trim();
                        var isExternal = /^(https?:\/\/|data:image\/)/i.test(bn);
                        var localPath = '';
                        if (bn && !isExternal) {
                            localPath = bn.charAt(0) === '/' ? bn : (MODULES_DIR + '/' + m.id + '/' + bn);
                        }
                        return {
                            id: m.id || '',
                            name: m.name || m.id || '',
                            ver: m.version || '',
                            dis: !!m.disabled,
                            mounted: typeof m.mounted === 'boolean' ? m.mounted : (m.rules_live > 0 ? true : null),
                            bk: m.backend || 'auto',
                            banner: isExternal ? bn : '',
                            localBanner: localPath,
                            parts: Array.isArray(m.partitions) && m.partitions.length ? m.partitions.join(',') : (m.erofs_size > 0 ? 'erofs' : ''),
                            erofsSize: Number(m.erofs_size) || 0,
                            hasUpper: !!m.has_upper,
                            rulesLive: Number(m.rules_live) || 0,
                            rulesOpaque: Number(m.rules_opaque) || 0,
                            modTag: Number(m.mod_tag) || 0
                        };
                    });
                    renderModulesList(cachedModules);
                    setTimeout(function () { loadLocalBannersLazily(cachedModules); }, 180);
                    return;
                }
            } catch (_) {}
        }

        // Fallback POSIX scanner for older reqvfs binaries without `modules --json`
        hasCppModules = false;
        var script = [
            '# __RQ_MODS__',
            'PARTS="system system_ext vendor odm product apex oem optics prism mi_ext my_bigball my_carrier my_company my_engineering my_heytap my_manifest my_preload my_product my_region my_reserve my_stock"',
            'for d in "' + MODULES_DIR + '"/*; do',
            '  [ -d "$d" ] || continue',
            '  [ -f "$d/remove" ] && continue',
            '  id=$(basename "$d")',
            '  [ "$id" = "requiem_vfs" ] && continue',
            '  name="$id"; ver=""; bn=""',
            '  if [ -f "$d/module.prop" ]; then',
            '    grep -qE "^metamodule=(1|true)$" "$d/module.prop" 2>/dev/null && continue',
            '    n=$(grep -m1 "^name=" "$d/module.prop" | cut -d= -f2- | tr -d "\\r")',
            '    v=$(grep -m1 "^version=" "$d/module.prop" | cut -d= -f2- | tr -d "\\r")',
            '    bn=$(grep -m1 "^banner=" "$d/module.prop" | cut -d= -f2- | tr -d "\\r" | sed "s/^ *//;s/ *$//")',
            '    [ -n "$n" ] && name="$n"; [ -n "$v" ] && ver="$v"',
            '  fi',
            '  bk="auto"; has_ovr=0; has_img=0',
            '  if [ -f "$d/reqvfs.toml" ]; then',
            '    b=$(grep -m1 "^[[:space:]]*backend[[:space:]]*=" "$d/reqvfs.toml" | cut -d= -f2- | tr -d " \\"\'\\r")',
            '    if [ -n "$b" ]; then bk="$b"; has_ovr=1; fi',
            '    grep -qE "^[[:space:]]*image_path[[:space:]]*=" "$d/reqvfs.toml" 2>/dev/null && has_img=1',
            '  fi',
            '  [ -f "$d/skip_mount" ] && [ "$has_ovr" -eq 0 ] && continue',
            '  [ -f "/data/adb/reqvfs/images/$id.erofs" ] && has_img=1',
            '  parts=""',
            '  for p in $PARTS; do',
            '    if [ -d "$d/$p" ] && [ -n "$(ls -A "$d/$p" 2>/dev/null)" ]; then',
            '      if [ -z "$parts" ]; then parts="$p"; else parts="$parts,$p"; fi',
            '    fi',
            '  done',
            '  [ -n "$parts" ] || [ "$has_img" -eq 1 ] || continue',
            '  [ -z "$parts" ] && [ "$has_img" -eq 1 ] && parts="erofs"',
            '  dis=0; [ -f "$d/disable" ] && dis=1',
            '  bsrc=""',
            '  if [ -n "$bn" ]; then',
            '    case "$bn" in',
            '      http://*|https://*|data:*) bsrc="$bn" ;;',
            '      /*) bsrc="file:$bn" ;;',
            '      *) bsrc="file:$d/$bn" ;;',
            '    esac',
            '  fi',
            '  printf "%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n" "$id" "$name" "$ver" "$dis" "$bk" "$bsrc" "$parts"',
            'done'
        ].join('\n');

        var res = await execCmd(script);
        if (scan !== moduleScan) return;
        var lines = (res.stdout || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
        cachedModules = lines.map(function (line) {
            var parts = line.split('\t');
            var rawBanner = parts[5] || '';
            var isLocal = rawBanner.indexOf('file:') === 0;
            return {
                id: parts[0] || '',
                name: parts[1] || parts[0] || '',
                ver: parts[2] || '',
                dis: parts[3] === '1',
                bk: parts[4] || 'auto',
                banner: isLocal ? '' : rawBanner,
                localBanner: isLocal ? rawBanner.slice(5) : '',
                parts: parts[6] || ''
            };
        });
        renderModulesList(cachedModules);
        setTimeout(function () { loadLocalBannersLazily(cachedModules); }, 180);
    }

    async function refreshUids() {
        var res = await rqExec('uid list');
        var list = document.getElementById('rq-uid-list');
        if (!list) return;
        var uids = (res.stdout || '').split('\n').map(function (s) { return s.trim(); }).filter(function (s) { return /^\d+$/.test(s); });
        if (!uids.length) {
            list.innerHTML = '<div class="rq-empty" style="width:100%;">' + escapeHtml(tr('uid_empty')) + '</div>';
            return;
        }
        list.innerHTML = uids.map(function (u) {
            return '<span class="rq-uid-chip">' + escapeHtml(u) + '<button type="button" onclick="ReqvfsApp.delUid(\'' + escapeHtml(u) + '\')" aria-label="Remove">×</button></span>';
        }).join('');
    }

    async function refreshModulesAndUids(force) {
        if (force) {
            await Promise.all([refreshModules(true), refreshUids(), refreshStatusAndProbe(false)]);
        } else {
            await refreshModules(false);
        }
    }

    function refreshAfterModuleChange() {
        refreshStatusAndProbe(false);
        refreshModules(true);
    }

    function parseSimpleTomlGlobal(text) {
        var data = {};
        var inGlobal = false;
        (text || '').replace(/\r/g, '').split('\n').forEach(function (line) {
            var trimmed = line.trim();
            if (!trimmed || trimmed[0] === '#') return;
            if (trimmed[0] === '[' && trimmed[trimmed.length - 1] === ']') {
                inGlobal = trimmed.toLowerCase() === '[global]';
                return;
            }
            if (!inGlobal) return;
            var eq = trimmed.indexOf('=');
            if (eq === -1) return;
            var k = trimmed.slice(0, eq).trim();
            var v = trimmed.slice(eq + 1).trim();
            if ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'")) {
                v = v.slice(1, -1);
            }
            data[k] = v;
        });
        return data;
    }

    function patchTomlGlobal(text, updates) {
        var lines = (text || '[global]\n').replace(/\r/g, '').split('\n');
        var inGlobal = false;
        var seen = {};
        var globalEndIdx = -1;

        for (var i = 0; i < lines.length; i++) {
            var t = lines[i].trim();
            if (t[0] === '[' && t[t.length - 1] === ']') {
                if (inGlobal && globalEndIdx === -1) globalEndIdx = i;
                inGlobal = t.toLowerCase() === '[global]';
                continue;
            }
            if (!inGlobal || !t || t[0] === '#') continue;
            var eq = t.indexOf('=');
            if (eq === -1) continue;
            var key = t.slice(0, eq).trim();
            if (Object.prototype.hasOwnProperty.call(updates, key)) {
                var val = updates[key];
                var formatted = (typeof val === 'boolean') ? (val ? 'true' : 'false') : ('"' + val + '"');
                lines[i] = key + ' = ' + formatted;
                seen[key] = true;
            }
        }

        var missing = [];
        Object.keys(updates).forEach(function (k) {
            if (!seen[k]) {
                var val = updates[k];
                var formatted = (typeof val === 'boolean') ? (val ? 'true' : 'false') : ('"' + val + '"');
                missing.push(k + ' = ' + formatted);
            }
        });
        if (missing.length) {
            var idx = globalEndIdx !== -1 ? globalEndIdx : lines.length;
            lines.splice.apply(lines, [idx, 0].concat(missing));
        }
        return lines.join('\n');
    }

    function renderCfgDropdown(key) {
        var input = document.getElementById('cfg-' + key);
        var labelEl = document.getElementById('dd-lbl-' + key);
        var menuEl = document.getElementById('dd-menu-' + key);
        if (!menuEl || !labelEl) return;
        var cur = input ? input.value : 'auto';
        var opts = DROPDOWN_OPTIONS[key] || [];
        var activeOpt = opts.find(function (o) { return o.value === cur; }) || opts[0];
        labelEl.textContent = activeOpt ? tr(activeOpt.shortKey || activeOpt.key, activeOpt.value) : cur;
        menuEl.innerHTML = '<div class="menu-glow" aria-hidden="true"></div>' + opts.map(function (o) {
            var isSel = o.value === cur;
            return '<div class="glass-menu-option rq-dd-opt' + (isSel ? ' active selected' : '') + '" role="option" aria-selected="' + (isSel ? 'true' : 'false') + '" onclick="ReqvfsApp.selectCfgOption(\'' + key + '\',\'' + o.value + '\')">' +
                '<span class="rq-dd-opt-text">' + escapeHtml(tr(o.key, o.value)) + '</span>' +
                (isSel ? '<svg class="rq-dd-check" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>' : '') +
            '</div>';
        }).join('');
        setupElasticMenu(menuEl);
    }

    function renderAllCfgDropdowns() {
        SELECT_KEYS.forEach(renderCfgDropdown);
    }

    function closeAllDropdowns() {
        document.querySelectorAll('.rq-dd.open').forEach(function (el) { el.classList.remove('open'); });
        document.querySelectorAll('.rq-dd-row.dd-open').forEach(function (el) { el.classList.remove('dd-open'); });
        document.querySelectorAll('.rq-card.has-dd-open').forEach(function (el) { el.classList.remove('has-dd-open'); });
        var bd = document.getElementById('dropdown-backdrop');
        if (bd) bd.classList.remove('show');
    }

    function toggleCfgDropdown(key) {
        var dd = document.getElementById('dd-' + key);
        if (!dd) return;
        var willOpen = !dd.classList.contains('open');
        closeAllDropdowns();
        if (willOpen) {
            renderCfgDropdown(key);
            dd.classList.add('open');
            var row = dd.closest('.rq-dd-row');
            if (row) row.classList.add('dd-open');
            var card = dd.closest('.rq-card');
            if (card) card.classList.add('has-dd-open');
            var bd = document.getElementById('dropdown-backdrop');
            if (bd) bd.classList.add('show');
        }
    }

    function selectCfgOption(key, value) {
        var input = document.getElementById('cfg-' + key);
        if (input) input.value = value;
        renderCfgDropdown(key);
        closeAllDropdowns();
    }

    function calculateRubberBand(delta, maxDistance, stiffness) {
        if (!delta) return 0;
        var st = stiffness == null ? 0.75 : stiffness;
        var abs = Math.abs(delta);
        return Math.sign(delta) * (abs * maxDistance) / (abs + maxDistance * st);
    }

    /* Elastic scrubbing + traveling glow menu physics ported from MasterBuilder_FixModule */
    function setupElasticMenu(menu) {
        if (!menu || menu.dataset.elasticInit) return;
        menu.dataset.elasticInit = '1';
        var tracking = null;
        var frame = 0;
        var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        var options = function () { return Array.from(menu.querySelectorAll('.glass-menu-option')); };
        var focus = function (opt) {
            options().forEach(function (it) { it.classList.toggle('scrub-active', it === opt); });
            if (tracking) tracking.candidate = opt;
        };
        var render = function () {
            frame = 0;
            if (!tracking) return;
            var rect = tracking.rect;
            menu.style.setProperty('--m-glow-x', (tracking.x - rect.left) + 'px');
            menu.style.setProperty('--m-glow-y', (tracking.y - rect.top) + 'px');
            if (!motion.matches && !document.body.classList.contains('ui-coui-17')) {
                var dx = tracking.x - tracking.startX;
                var dy = tracking.y - tracking.startY;
                menu.style.setProperty('--menu-pull-x', calculateRubberBand(dx * 0.2, 10) + 'px');
                menu.style.setProperty('--menu-pull-y', calculateRubberBand(dy * 0.2, 8) + 'px');
            }
            var under = document.elementFromPoint(tracking.x, tracking.y);
            var opt = under && under.closest ? under.closest('.glass-menu-option') : null;
            focus(opt && menu.contains(opt) ? opt : null);
        };
        var reset = function () {
            var st = tracking;
            tracking = null;
            cancelAnimationFrame(frame);
            frame = 0;
            menu.classList.remove('touching');
            focus(null);
            menu.style.removeProperty('--menu-pull-x');
            menu.style.removeProperty('--menu-pull-y');
            if (st) {
                try { menu.releasePointerCapture(st.id); } catch (_) {}
            }
        };
        menu.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 || e.isPrimary === false) return;
            var opt = e.target.closest('.glass-menu-option');
            if (!opt) return;
            tracking = { id: e.pointerId, rect: menu.getBoundingClientRect(), x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, candidate: opt };
            menu.classList.add('touching');
            render();
        });
        menu.addEventListener('pointermove', function (e) {
            if (!tracking || e.pointerId !== tracking.id) return;
            tracking.x = e.clientX;
            tracking.y = e.clientY;
            if (!frame) frame = requestAnimationFrame(render);
        });
        menu.addEventListener('pointerup', reset);
        menu.addEventListener('pointercancel', reset);
        menu.addEventListener('lostpointercapture', reset);
    }

    /* Smooth ripple wave effect for .has-ripple elements */
    function initRipples() {
        if (document.body.dataset.rqRippleInit) return;
        document.body.dataset.rqRippleInit = '1';
        var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        document.addEventListener('pointerdown', function (e) {
            if (motion.matches || e.button !== 0) return;
            var host = e.target && e.target.closest ? e.target.closest('.has-ripple') : null;
            if (!host || host.disabled || host.classList.contains('nav-item')) return;
            var rect = host.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var wrap = host.querySelector(':scope > .ripple-container');
            if (!wrap) {
                wrap = document.createElement('span');
                wrap.className = 'ripple-container';
                wrap.setAttribute('aria-hidden', 'true');
                host.appendChild(wrap);
            }
            var size = Math.max(rect.width, rect.height) * 1.85;
            var dot = document.createElement('span');
            dot.className = 'ripple';
            dot.style.width = size + 'px';
            dot.style.height = size + 'px';
            dot.style.left = (e.clientX - rect.left - size / 2) + 'px';
            dot.style.top = (e.clientY - rect.top - size / 2) + 'px';
            wrap.appendChild(dot);
            setTimeout(function () { if (dot.parentNode) dot.parentNode.removeChild(dot); }, 680);
        }, { passive: true });
    }

    async function loadConfig() {
        var res = await execCmd('cat "' + CONFIG_PATH + '" 2>/dev/null');
        lastConfigText = res.stdout || '';
        var parsed = parseSimpleTomlGlobal(lastConfigText);
        SELECT_KEYS.forEach(function (k) {
            var el = document.getElementById('cfg-' + k);
            if (el && parsed[k]) el.value = parsed[k];
        });
        renderAllCfgDropdowns();
        BOOL_KEYS.forEach(function (k) {
            var el = document.getElementById('cfg-' + k);
            if (el && parsed[k] !== undefined) el.checked = (parsed[k] === 'true');
        });
        var isoEl = document.getElementById('uid-isolated-switch');
        if (isoEl && parsed.isolate_isolated_uids !== undefined) {
            isoEl.checked = (parsed.isolate_isolated_uids === 'true');
        }
    }

    async function writeConfigText(text) {
        if (isMock) {
            MOCK_STATE.config = text;
            lastConfigText = text;
            toast(tr('cfg_save_ok'));
            return true;
        }
        var b64 = btoa(unescape(encodeURIComponent(text)));
        var res = await execCmd('mkdir -p /data/adb/reqvfs && printf "%s" "' + b64 + '" | base64 -d > "' + CONFIG_PATH + '.tmp" && mv -f "' + CONFIG_PATH + '.tmp" "' + CONFIG_PATH + '" && chmod 0644 "' + CONFIG_PATH + '"');
        if (res.errno === 0) {
            lastConfigText = text;
            toast(tr('cfg_save_ok'));
            return true;
        }
        toast(tr('op_error'));
        return false;
    }

    function saveConfigForm() {
        var updates = {};
        SELECT_KEYS.forEach(function (k) {
            var el = document.getElementById('cfg-' + k);
            if (el) updates[k] = el.value;
        });
        BOOL_KEYS.forEach(function (k) {
            var el = document.getElementById('cfg-' + k);
            if (el) updates[k] = !!el.checked;
        });
        var nextText = patchTomlGlobal(lastConfigText || '[global]\n', updates);
        return writeConfigText(nextText);
    }

    function openTomlEditor() {
        var area = document.getElementById('toml-editor-area');
        if (area) area.value = lastConfigText || '';
        document.getElementById('toml-dialog').classList.add('show');
    }

    function closeTomlEditor() {
        document.getElementById('toml-dialog').classList.remove('show');
    }

    async function saveRawToml() {
        var area = document.getElementById('toml-editor-area');
        if (!area) return;
        var ok = await writeConfigText(area.value);
        if (ok) {
            closeTomlEditor();
            await loadConfig();
        }
    }

    function syncThemeUi() {
        var langPref = global.ReqvfsI18n ? global.ReqvfsI18n.getPref() : 'auto';
        document.querySelectorAll('#theme-lang-seg .rq-seg-btn').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-lang') === langPref);
        });
        if (!global.ReqvfsTheme) return;
        var p = global.ReqvfsTheme.get();

        document.querySelectorAll('#theme-style-seg .rq-seg-btn').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-style') === p.uiStyle);
        });
        document.querySelectorAll('#theme-mode-seg .rq-seg-btn').forEach(function (btn) {
            btn.classList.toggle('active', (btn.getAttribute('data-light') === '1') === !!p.isLight);
        });
        document.querySelectorAll('#theme-monet-seg .rq-seg-btn').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-monet') === p.monetMode);
        });
        document.querySelectorAll('.rq-swatch').forEach(function (sw) {
            sw.classList.toggle('active', (sw.getAttribute('data-color') || '').toUpperCase() === (p.seed || '').toUpperCase());
        });
        var picker = document.getElementById('theme-seed-picker');
        if (picker && p.seed) picker.value = p.seed;

        var blurRange = document.getElementById('theme-blur-range');
        var blurVal = document.getElementById('theme-blur-val');
        if (blurRange && blurVal) {
            blurRange.value = p.blur != null ? p.blur : 18;
            blurVal.textContent = p.blur != null ? (p.blur + 'px') : 'Auto';
        }
        var radRange = document.getElementById('theme-radius-range');
        var radVal = document.getElementById('theme-radius-val');
        if (radRange && radVal) {
            radRange.value = p.radius != null ? p.radius : 22;
            radVal.textContent = p.radius != null ? (p.radius + 'px') : 'Auto';
        }
    }

    function ensureNavIndicator() {
        var nav = document.getElementById('bottom-nav');
        if (!nav) return null;
        var ind = nav.querySelector(':scope > .rq-nav-indicator');
        if (!ind) {
            ind = document.createElement('div');
            ind.className = 'rq-nav-indicator';
            ind.setAttribute('aria-hidden', 'true');
            nav.prepend(ind);
        }
        return ind;
    }

    function syncNavIndicator(targetItem) {
        var nav = document.getElementById('bottom-nav');
        if (!nav) return;
        var ind = ensureNavIndicator();
        var item = targetItem || nav.querySelector('.nav-item.active');
        if (!ind || !item) return;
        var navRect = nav.getBoundingClientRect();
        var itemRect = item.getBoundingClientRect();
        if (!navRect.width || !itemRect.width) return;
        var pad = 6;
        var w = Math.max(46, Math.round(itemRect.width - pad * 2));
        var x = Math.round(itemRect.left - navRect.left + (itemRect.width - w) / 2);
        ind.style.width = w + 'px';
        nav.style.setProperty('--rq-ind-x', x + 'px');
        nav.classList.add('rq-ind-ready');
    }

    /* Ported navbar drag-scrubbing, icon lift/scale & spring animations */
    function initNavbarAnimations() {
        var nav = document.getElementById('bottom-nav');
        if (!nav || nav.dataset.rqNavInit) return;
        nav.dataset.rqNavInit = '1';
        ensureNavIndicator();
        var items = Array.from(nav.querySelectorAll('.nav-item'));
        var tracking = null;
        var frame = 0;

        function closestItem(x) {
            var rect = nav.getBoundingClientRect();
            return items.reduce(function (best, cur) {
                var r1 = cur.getBoundingClientRect();
                var r2 = best.getBoundingClientRect();
                var d1 = Math.abs(x - (r1.left + r1.width / 2));
                var d2 = Math.abs(x - (r2.left + r2.width / 2));
                return d1 < d2 ? cur : best;
            }, items[0]);
            void rect;
        }

        function rubber(distance, limit) {
            var amount = Math.abs(distance);
            return Math.sign(distance) * amount * limit / (amount + limit * 0.72);
        }

        var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        var lastMoveX = 0;

        function renderScrub() {
            frame = 0;
            if (!tracking) return;
            var cand = closestItem(tracking.x);
            tracking.candidate = cand;
            var rect = nav.getBoundingClientRect();
            var dx = tracking.x - tracking.startX;
            var dy = tracking.y - tracking.startY;
            var velX = tracking.x - lastMoveX;
            lastMoveX = tracking.x;

            if (!motion.matches && rect.width && rect.height) {
                var pullX = rubber(dx * 0.22, 12);
                var pullY = rubber(dy * 0.16, 6);
                var sx = 1 + Math.abs(rubber(dx, rect.width * 0.1)) / rect.width;
                var sy = 1 + Math.abs(rubber(dy, rect.height * 0.22)) / rect.height;
                var ox = 50 - rubber(dx * 0.65, 38);
                var oy = 50 - rubber(dy * 0.65, 32);
                nav.style.setProperty('--rq-pull-x', pullX.toFixed(2) + 'px');
                nav.style.setProperty('--rq-pull-y', pullY.toFixed(2) + 'px');
                nav.style.setProperty('--rq-stretch-x', (sx - (sy - 1) * 0.25).toFixed(4));
                nav.style.setProperty('--rq-stretch-y', (sy - (sx - 1) * 0.25).toFixed(4));
                nav.style.setProperty('--rq-origin-x', ox.toFixed(1) + '%');
                nav.style.setProperty('--rq-origin-y', oy.toFixed(1) + '%');
                nav.style.setProperty('--rq-ind-sx', Math.min(1.26, 1 + Math.abs(velX) * 0.012).toFixed(3));
            }

            items.forEach(function (it) {
                var r = it.getBoundingClientRect();
                var center = r.left + r.width / 2;
                var w = Math.max(0, 1 - Math.abs(tracking.x - center) / (r.width * 1.15));
                it.classList.toggle('rq-nav-preview', it === cand);
                it.style.setProperty('--rq-icon-lift', (-2.4 * w).toFixed(2) + 'px');
                it.style.setProperty('--rq-icon-scale', (1 + 0.12 * w).toFixed(3));
            });
            if (cand) syncNavIndicator(cand);
        }

        var navOriginTimer = null;

        function finishScrub(e) {
            if (!tracking || (e && e.pointerId !== undefined && e.pointerId !== tracking.id)) return;
            cancelAnimationFrame(frame);
            frame = 0;
            var st = tracking;
            tracking = null;
            nav.classList.remove('rq-nav-pressed');
            nav.style.removeProperty('--rq-pull-x');
            nav.style.removeProperty('--rq-pull-y');
            nav.style.removeProperty('--rq-stretch-x');
            nav.style.removeProperty('--rq-stretch-y');
            nav.style.removeProperty('--rq-ind-sx');
            clearTimeout(navOriginTimer);
            navOriginTimer = setTimeout(function () {
                nav.style.removeProperty('--rq-origin-x');
                nav.style.removeProperty('--rq-origin-y');
            }, motion.matches ? 0 : 480);
            items.forEach(function (it) {
                it.classList.remove('rq-nav-preview');
                it.style.removeProperty('--rq-icon-lift');
                it.style.removeProperty('--rq-icon-scale');
            });
            var ok = e && e.type === 'pointerup';
            var target = st.dragged ? st.candidate : st.startItem;
            if (ok && target) {
                switchView(target.getAttribute('data-view'));
                target.classList.remove('rq-nav-pop');
                void target.offsetWidth;
                target.classList.add('rq-nav-pop');
                setTimeout(function () { target.classList.remove('rq-nav-pop'); }, 460);
            } else {
                syncNavIndicator();
            }
        }

        items.forEach(function (item) {
            item.tabIndex = 0;
            item.setAttribute('role', 'button');
            item.addEventListener('keydown', function (e) {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                switchView(item.getAttribute('data-view'));
            });
        });

        nav.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 || e.isPrimary === false) return;
            clearTimeout(navOriginTimer);
            var startItem = closestItem(e.clientX);
            lastMoveX = e.clientX;
            tracking = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, dragged: false, startItem: startItem, candidate: startItem };
            nav.classList.add('rq-nav-pressed');
            renderScrub();
        });
        document.addEventListener('pointermove', function (e) {
            if (!tracking || e.pointerId !== tracking.id) return;
            tracking.x = e.clientX;
            tracking.y = e.clientY;
            if (Math.hypot(e.clientX - tracking.startX, e.clientY - tracking.startY) > 10) tracking.dragged = true;
            if (!frame) frame = requestAnimationFrame(renderScrub);
        }, { passive: true });
        document.addEventListener('pointerup', finishScrub);
        document.addEventListener('pointercancel', finishScrub);
        window.addEventListener('resize', function () { syncNavIndicator(); });
        requestAnimationFrame(function () { syncNavIndicator(); });
    }

    /* Unified elastic rubber-band stretch/pull physics for buttons (no double transform!) */
    function initElasticButtons() {
        if (document.body.dataset.rqElasticInit) return;
        document.body.dataset.rqElasticInit = '1';
        var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        var sel = '.rq-btn, .rq-icon-btn, .rq-seg-btn, .rq-dd-header, .theme-mini-act, .theme-add-btn, .theme-icon-btn, .te-chip, .dialog-actions button, .operation-dialog-actions button';
        var active = null;
        var raf = 0;

        function rubber(d, limit) {
            var a = Math.abs(d);
            return Math.sign(d) * a * limit / (a + limit * 0.72);
        }

        function renderBtn() {
            raf = 0;
            if (!active || motion.matches) return;
            var el = active.el;
            var dx = active.nx - active.sx;
            var dy = active.ny - active.sy;
            var dist = Math.hypot(dx, dy);
            var w = Math.max(36, active.w);
            var h = Math.max(28, active.h);
            var pullX = rubber(dx * 0.2, 8);
            var pullY = rubber(dy * 0.2, 6);
            // Gently compress on tap (dist < 4), smoothly stretch along drag vector otherwise
            var base = dist < 4 ? 0.96 : Math.min(1.0, 0.96 + (dist - 4) * 0.004);
            var ex = Math.abs(rubber(dx, w * 0.085)) / w;
            var ey = Math.abs(rubber(dy, h * 0.11)) / h;
            var sx = base + ex - ey * 0.24;
            var sy = base + ey - ex * 0.24;
            el.style.setProperty('--rq-pull-x', pullX.toFixed(2) + 'px');
            el.style.setProperty('--rq-pull-y', pullY.toFixed(2) + 'px');
            el.style.setProperty('--rq-stretch-x', sx.toFixed(4));
            el.style.setProperty('--rq-stretch-y', sy.toFixed(4));
            el.style.setProperty('--rq-origin-x', (50 - rubber(dx * 0.65, 36)).toFixed(1) + '%');
            el.style.setProperty('--rq-origin-y', (50 - rubber(dy * 0.65, 36)).toFixed(1) + '%');
        }

        function endBtn(e) {
            if (!active || (e && e.pointerId !== undefined && e.pointerId !== active.id)) return;
            cancelAnimationFrame(raf);
            raf = 0;
            var el = active.el;
            active = null;
            el.classList.remove('rq-press');
            el.style.removeProperty('--rq-pull-x');
            el.style.removeProperty('--rq-pull-y');
            el.style.removeProperty('--rq-stretch-x');
            el.style.removeProperty('--rq-stretch-y');
            clearTimeout(el._rqOriginTimer);
            el._rqOriginTimer = setTimeout(function () {
                el.style.removeProperty('--rq-origin-x');
                el.style.removeProperty('--rq-origin-y');
            }, motion.matches ? 0 : 460);
        }

        document.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 || e.isPrimary === false || motion.matches) return;
            var el = e.target && e.target.closest ? e.target.closest(sel) : null;
            if (!el || el.disabled || el.closest('#bottom-nav') || el.closest('#dev-dialog')) return;
            clearTimeout(el._rqOriginTimer);
            if (!el.classList.contains('rq-elastic')) el.classList.add('rq-elastic');
            var r = el.getBoundingClientRect();
            if (!r.width || !r.height) return;
            active = { el: el, id: e.pointerId, sx: e.clientX, sy: e.clientY, nx: e.clientX, ny: e.clientY, w: r.width, h: r.height };
            el.classList.add('rq-press');
            renderBtn();
        }, { passive: true });

        document.addEventListener('pointermove', function (e) {
            if (!active || e.pointerId !== active.id) return;
            active.nx = e.clientX;
            active.ny = e.clientY;
            if (!raf) raf = requestAnimationFrame(renderBtn);
        }, { passive: true });

        document.addEventListener('pointerup', endBtn);
        document.addEventListener('pointercancel', endBtn);
        document.addEventListener('lostpointercapture', endBtn);
        window.addEventListener('blur', endBtn);
    }

    function bindControls() {
        // Bottom nav
        initNavbarAnimations();
        document.querySelectorAll('#bottom-nav .nav-item').forEach(function (item) {
            item.addEventListener('click', function (e) {
                if (e.detail === 0) switchView(item.getAttribute('data-view'));
            });
        });

        // Theme style
        document.querySelectorAll('#theme-style-seg .rq-seg-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var style = btn.getAttribute('data-style');
                global.ReqvfsTheme.update({ uiStyle: style });
                syncThemeUi();
            });
        });

        // Light / Dark
        document.querySelectorAll('#theme-mode-seg .rq-seg-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                global.ReqvfsTheme.update({ isLight: btn.getAttribute('data-light') === '1' });
                syncThemeUi();
            });
        });

        // Monet mode
        document.querySelectorAll('#theme-monet-seg .rq-seg-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var mode = btn.getAttribute('data-monet');
                if (mode === 'device') {
                    await global.ReqvfsTheme.syncDeviceMonet(execCmd);
                } else {
                    global.ReqvfsTheme.update({ monetMode: mode });
                }
                syncThemeUi();
            });
        });

        // Swatches & picker
        document.querySelectorAll('.rq-swatch').forEach(function (sw) {
            sw.addEventListener('click', function () {
                global.ReqvfsTheme.update({ monetMode: 'custom', seed: sw.getAttribute('data-color') });
                syncThemeUi();
            });
        });
        var picker = document.getElementById('theme-seed-picker');
        if (picker) {
            picker.addEventListener('input', function () {
                global.ReqvfsTheme.update({ monetMode: 'custom', seed: picker.value });
                syncThemeUi();
            });
        }

        // Blur / radius sliders
        var blurRange = document.getElementById('theme-blur-range');
        if (blurRange) {
            blurRange.addEventListener('input', function () {
                global.ReqvfsTheme.update({ blur: Number(blurRange.value) });
                syncThemeUi();
            });
        }
        var radRange = document.getElementById('theme-radius-range');
        if (radRange) {
            radRange.addEventListener('input', function () {
                global.ReqvfsTheme.update({ radius: Number(radRange.value) });
                syncThemeUi();
            });
        }

        // Locale
        document.querySelectorAll('#theme-lang-seg .rq-seg-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                global.ReqvfsI18n.setLocale(btn.getAttribute('data-lang'));
                syncThemeUi();
                renderStatusAndProbe();
                refreshModules();
                refreshUids();
                renderAllCfgDropdowns();
                if (activeDevId) openDevModal(activeDevId);
            });
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                closeAllDropdowns();
                closeDialog();
                closeDevModal();
            }
        });
    }

    function replayCardStagger(viewEl) {
        if (!viewEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        var items = viewEl.querySelectorAll(':scope > .split-card, :scope > .splash-card, :scope > .rq-card, :scope > .rq-demo-banner');
        items.forEach(function (el) { el.classList.remove('rq-anim-in'); });
        requestAnimationFrame(function () {
            items.forEach(function (el, idx) {
                el.style.setProperty('--rq-stagger', Math.min(idx * 35, 140) + 'ms');
                el.classList.add('rq-anim-in');
            });
        });
    }

    function switchView(name) {
        closeAllDropdowns();
        if (name === 'home') name = 'mount';
        if (name === 'modules') name = 'updater';
        if (name === 'settings') name = 'about';
        if (['mount', 'updater', 'about'].indexOf(name) === -1) name = 'mount';
        var activeEl = null;
        document.querySelectorAll('.view').forEach(function (v) {
            var match = v.id === 'view-' + name;
            v.classList.toggle('active', match);
            if (match) activeEl = v;
        });
        document.querySelectorAll('#bottom-nav .nav-item').forEach(function (n) {
            n.classList.toggle('active', n.getAttribute('data-view') === name);
        });
        syncNavIndicator();
        if (activeEl) replayCardStagger(activeEl);
        if (name === 'updater') {
            if (!cachedModules) refreshModules(true);
            else {
                loadModuleSizes(cachedModules);
                setTimeout(function () { loadLocalBannersLazily(cachedModules); }, 180);
            }
        }
        if (name === 'about') {
            syncThemeUi();
            if (!lastConfigText) loadConfig();
        }
    }

    async function refreshAll(forceProbe) {
        await Promise.all([refreshStatusAndProbe(!!forceProbe), refreshModules(true), refreshUids(), loadConfig()]);
    }

    function init() {
        if (global.LangEngine && typeof global.LangEngine.init === 'function') {
            global.LangEngine.init().then(function () {
                renderStatusAndProbe();
                renderAllCfgDropdowns();
                refreshModules();
                if (global.ReqvfsEaster) global.ReqvfsEaster.syncUi();
            }).catch(function () {});
        }
        window.addEventListener('reqvfs:translations-ready', function () {
            renderStatusAndProbe();
            renderAllCfgDropdowns();
            refreshModules();
            if (global.ReqvfsEaster) global.ReqvfsEaster.syncUi();
        });
        if (global.ReqvfsI18n) global.ReqvfsI18n.applyDom();
        bindControls();
        initRipples();
        initElasticButtons();
        document.querySelectorAll('.rq-dev-tree .dev-avatar-btn > .dev-avatar-img').forEach(function (img) {
            if (img.complete && img.naturalWidth > 0) img.parentElement.classList.add('has-img');
        });
        renderAllCfgDropdowns();
        syncThemeUi();
        if (global.AceThemeEngine && typeof global.AceThemeEngine.init === 'function') {
            global.AceThemeEngine.init().then(function () { setTimeout(function () { syncNavIndicator(); }, 80); }).catch(function () {});
        }
        refreshAll(false).finally(function () {
            document.body.classList.remove('app-loading');
            document.body.classList.add('app-ready');
            replayCardStagger(document.getElementById('view-mount'));
        });
    }

    global.execCmd = execCmd;
    global.switchView = switchView;
    global.openDevModal = openDevModal;
    global.closeDevModal = closeDevModal;
    global.setupElasticMenu = setupElasticMenu;
    global.initRipples = initRipples;
    global.ReqvfsApp = {
        execCmd: execCmd,
        switchView: switchView,
        refreshAll: refreshAll,
        refreshModulesAndUids: refreshModulesAndUids,
        toggleCfgDropdown: toggleCfgDropdown,
        selectCfgOption: selectCfgOption,
        closeAllDropdowns: closeAllDropdowns,
        previewEasterEgg: function () {
            var editor = document.getElementById('view-theme-editor');
            var tePreview = document.getElementById('te-easter-preview');
            if (editor && editor.classList.contains('open') && tePreview) {
                if (global.ReqvfsEaster) global.ReqvfsEaster.trigger(tePreview);
                return;
            }
            switchView('mount');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            setTimeout(function () {
                if (global.ReqvfsEaster) global.ReqvfsEaster.trigger();
            }, 220);
        },
        closeDialog: closeDialog,
        closeOpDialog: closeOpDialog,
        openTomlEditor: openTomlEditor,
        closeTomlEditor: closeTomlEditor,
        saveConfigForm: saveConfigForm,
        saveRawToml: saveRawToml,
        resetTheme: function () {
            global.ReqvfsTheme.reset();
            syncThemeUi();
        },
        runDoctor: function () {
            runLoggedCmd(tr('act_doctor'), rqExec('doctor'));
        },
        runDryRun: function () {
            runLoggedCmd(tr('act_dryrun'), rqExec('boot --dry-run'));
        },
        runProbeRefresh: function () {
            runLoggedCmd(tr('act_probe_refresh'), rqExec('probe --refresh'), function () {
                refreshStatusAndProbe(false);
            });
        },
        confirmClear: function () {
            showDialog(tr('confirm_clear_title'), tr('confirm_clear_text'), function () {
                runLoggedCmd(tr('act_clear'), rqExec('clear'), refreshAfterModuleChange);
            }, true);
        },
        resetGuard: function () {
            runLoggedCmd(tr('guard_reset'), rqExec('guard reset'), function () {
                refreshStatusAndProbe(false);
            });
        },
        enableFinasuMetamodule: function () {
            runLoggedCmd(tr('finasu_enable_btn', 'Включить metamodule'), execCmd('/data/adb/ksud mount set-mode metamodule 2>&1'), function () {
                refreshStatusAndProbe(false);
            });
        },
        runtimeAct: function (action, id) {
            if (!safeId(id)) return;
            runLoggedCmd('runtime ' + action + ' ' + id, rqExec('runtime ' + action + ' ' + id), refreshAfterModuleChange);
        },
        packOne: function (id) {
            if (!safeId(id)) return;
            runLoggedCmd('pack ' + id, rqExec('pack ' + id), refreshAfterModuleChange);
        },
        showRules: async function (id) {
            if (id && !safeId(id)) return;
            var title = tr('rules_title', 'Живые правила ядра') + (id ? (' • ' + id) : '');
            openOpDialog(title);
            var res = await rqExec('rules --json' + (id ? (' --mod=' + id) : ''));
            if (res && res.errno === 0 && res.stdout && res.stdout.trim().charAt(0) === '{') {
                try {
                    var data = JSON.parse(res.stdout);
                    if (!data.tier0_present) {
                        finishOpDialog(true, tr('rules_inactive', 'Драйвер Tier 0 неактивен — живые правила недоступны'));
                        return;
                    }
                    var list = Array.isArray(data.rules) ? data.rules : [];
                    if (!list.length) {
                        finishOpDialog(true, tr('rules_empty', 'Активные правила для этого модуля не найдены'));
                        return;
                    }
                    var lines = list.map(function (r) {
                        var tags = [];
                        if (r.opaque) tags.push('OPQ');
                        if (r.whiteout) tags.push('WH');
                        if (r.is_dir) tags.push('DIR');
                        if (r.symlink) tags.push('LNK');
                        if (r.writable) tags.push('RW');
                        if (r.pool_id > 0) tags.push('P' + r.pool_id);
                        return (tags.length ? '[' + tags.join(',') + '] ' : '') + r.vpath + (r.rpath ? (' -> ' + r.rpath) : '');
                    });
                    finishOpDialog(true, 'epoch=' + data.epoch + ' | count=' + list.length + '\n\n' + lines.join('\n'));
                    return;
                } catch (_) {}
            }
            finishOpDialog(false, [res && res.stdout, res && res.stderr].filter(Boolean).join('\n') || tr('op_error'));
        },
        packAll: function () {
            runLoggedCmd(tr('modules_pack_all'), rqExec('pack all'), refreshAfterModuleChange);
        },
        confirmSoftReboot: function () {
            showDialog(tr('confirm_soft_title'), tr('confirm_soft_text'), function () {
                runLoggedCmd(tr('modules_soft_reboot'), rqExec('soft-reboot'), refreshAfterModuleChange);
            }, true);
        },
        addUid: async function () {
            var input = document.getElementById('rq-uid-input');
            var val = (input ? input.value : '').trim();
            if (!/^\d+$/.test(val)) return;
            var res = await rqExec('uid add ' + val);
            if (res.errno === 0) {
                if (input) input.value = '';
                await refreshUids();
                await refreshStatusAndProbe(false);
            } else {
                toast(res.stderr || tr('op_error'));
            }
        },
        delUid: async function (uid) {
            if (!/^\d+$/.test(String(uid || ''))) return;
            await rqExec('uid del ' + uid);
            await refreshUids();
            await refreshStatusAndProbe(false);
        },
        confirmUidClear: function () {
            showDialog(tr('confirm_uid_clear_title'), tr('confirm_uid_clear_text'), async function () {
                await rqExec('uid clear');
                await refreshUids();
                await refreshStatusAndProbe(false);
            }, true);
        },
        toggleIsolatedUids: async function (on) {
            await rqExec('uid isolated ' + (on ? '1' : '0'));
            // New C++ `reqvfs uid isolated` already persists to config.toml; keep client write only for mock / legacy binary
            if (isMock || !hasCppModules) {
                var next = patchTomlGlobal(lastConfigText || '[global]\n', { isolate_isolated_uids: !!on });
                await writeConfigText(next);
            } else {
                toast(tr('cfg_save_ok'));
            }
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})(window);
