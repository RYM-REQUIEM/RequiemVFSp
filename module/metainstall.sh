#!/system/bin/sh
# RequiemVFS metainstall hook: standard KSU partition staging + optional install-time EROFS cache
export KSU_HAS_METAMODULE="true"
export KSU_METAMODULE="requiem_vfs"

METADIR="/data/adb/metamodule"
[ -x "$METADIR/bin/reqvfs" ] || METADIR="/data/adb/modules/requiem_vfs"

# run standard module install helper provided by ksud/apd
install_module

# optional install-time erofs packing for large read-only modules (zero boot cost)
if [ -n "${MODID:-}" ] && [ -d "${MODPATH:-}" ] && [ -x "$METADIR/bin/reqvfs" ]; then
    if [ ! -f "$MODPATH/skip_mount" ]; then
        FCNT=$(find "$MODPATH" -type f 2>/dev/null | wc -l)
        if [ "${FCNT:-0}" -ge 48 ] && [ ! -f "$MODPATH/odm.img" ]; then
            ui_print "- RequiemVFS: pre-packing $MODID ($FCNT files) into EROFS cache..."
            "$METADIR/bin/reqvfs" pack "$MODID" --srcdir="$MODPATH" --moddir="$METADIR" >/dev/null 2>&1 || true
        fi
    fi
fi
