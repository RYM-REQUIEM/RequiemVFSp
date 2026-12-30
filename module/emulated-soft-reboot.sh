#!/system/bin/sh
MODDIR="${0%/*}"
exec "$MODDIR/bin/reqvfs" soft-reboot --moddir="$MODDIR"
