#!/system/bin/sh
# thin zero-overhead boot mount entry
MODDIR="${0%/*}"
exec "$MODDIR/bin/reqvfs" boot --moddir="$MODDIR"
