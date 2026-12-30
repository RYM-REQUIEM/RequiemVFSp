#!/system/bin/sh
# RequiemVFS metauninstall hook: live-unload VFS tag + drop cached EROFS image
MODDIR="${0%/*}"
if [ -n "${MODULE_ID:-}" ]; then
    if [ -x "$MODDIR/bin/reqvfs" ]; then
        "$MODDIR/bin/reqvfs" runtime unload "$MODULE_ID" --moddir="$MODDIR" >/dev/null 2>&1 || true
    fi
    rm -f "/data/adb/reqvfs/images/${MODULE_ID}.erofs" \
          "/data/adb/reqvfs/images/${MODULE_ID}.erofs.sig" 2>/dev/null || true
fi
exit 0
