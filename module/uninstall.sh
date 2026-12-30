#!/system/bin/sh
MODDIR="${0%/*}"
if [ -x "$MODDIR/bin/reqvfs" ]; then
    "$MODDIR/bin/reqvfs" clear --detach >/dev/null 2>&1 || true
fi
rm -f /data/adb/ksu/bin/reqvfs 2>/dev/null || true
rm -rf /data/adb/reqvfs/state /data/adb/reqvfs/images 2>/dev/null || true
exit 0
