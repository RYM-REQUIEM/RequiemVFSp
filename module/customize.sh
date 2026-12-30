#!/system/bin/sh
# RequiemVFS install-time heavy environment probe & arch/kmi pruning

[ -z "$MODPATH" ] && exit 1

ui_print "- Installing RequiemVFS (Universal 3-Tier VFS Metamodule)"

ABI=$(getprop ro.product.cpu.abi 2>/dev/null)
case "$ABI" in
    arm64-v8a)   BIN_ARCH="arm64-v8a" ;;
    armeabi-v7a) BIN_ARCH="armeabi-v7a" ;;
    *)           BIN_ARCH="arm64-v8a" ;;
esac

mkdir -p "$MODPATH/bin"
if [ -f "$MODPATH/bins/$BIN_ARCH/reqvfs" ]; then
    mv -f "$MODPATH/bins/$BIN_ARCH/reqvfs" "$MODPATH/bin/reqvfs"
    chmod 0755 "$MODPATH/bin/reqvfs"
elif [ ! -x "$MODPATH/bin/reqvfs" ]; then
    abort "! Missing reqvfs binary for ABI $BIN_ARCH"
fi
if [ -f "$MODPATH/bins/$BIN_ARCH/mkfs.erofs" ]; then
    mv -f "$MODPATH/bins/$BIN_ARCH/mkfs.erofs" "$MODPATH/bin/mkfs.erofs"
    chmod 0755 "$MODPATH/bin/mkfs.erofs"
fi
rm -rf "$MODPATH/bins"

# prune non-aarch64 ko payloads on non-arm64 targets
if [ "$BIN_ARCH" != "arm64-v8a" ]; then
    rm -rf "$MODPATH/ko"
fi

# ensure persistent config & data dirs
DATA_DIR="/data/adb/reqvfs"
mkdir -p "$DATA_DIR/rules.d" "$DATA_DIR/images" "$DATA_DIR/upper" "$DATA_DIR/state"
chmod 0700 "$DATA_DIR" "$DATA_DIR/state"
chcon u:object_r:system_file:s0 "$DATA_DIR/images" 2>/dev/null || true

if [ ! -f "$DATA_DIR/config.toml" ] && [ -f "$MODPATH/config.default.toml" ]; then
    cp -f "$MODPATH/config.default.toml" "$DATA_DIR/config.toml"
    chmod 0644 "$DATA_DIR/config.toml"
fi

chmod 0755 "$MODPATH/metamount.sh" "$MODPATH/metainstall.sh" "$MODPATH/metauninstall.sh" \
           "$MODPATH/boot-completed.sh" "$MODPATH/emulated-soft-reboot.sh" "$MODPATH/uninstall.sh" 2>/dev/null

# heavy probe happens ONCE here at install time -> writes env.cache for 0-cost boot
ui_print "- Probing kernel, EROFS profile, SUSFS, and partitions..."
"$MODPATH/bin/reqvfs" probe --refresh 2>&1 | while IFS= read -r line; do
    ui_print "  $line"
done

# keep only matching KMI .ko to minimize /data footprint
KREL=$(uname -r 2>/dev/null)
if [ -d "$MODPATH/ko" ]; then
    KMI=$(printf '%s' "$KREL" | sed -n 's/^\([0-9]*\.[0-9]*\)\..*-\(android[0-9]*\)-.*/\2-\1/p')
    KEEP=""
    for cand in "reqvfs_${KMI}.ko" "reqvfs_${KMI}-kg6.ko" "reqvfs_${KMI}-kg5.ko"; do
        [ -f "$MODPATH/ko/$cand" ] && KEEP="$KEEP $cand"
    done
    if [ -n "$KEEP" ]; then
        for f in "$MODPATH/ko"/*.ko; do
            [ -f "$f" ] || continue
            bn="${f##*/}"
            case " $KEEP " in
                *" $bn "*) ;;
                *) rm -f "$f" ;;
            esac
        done
    fi
fi

# install convenient cli symlink for root shells
mkdir -p /data/adb/ksu/bin 2>/dev/null
ln -sf /data/adb/metamodule/bin/reqvfs /data/adb/ksu/bin/reqvfs 2>/dev/null || true

ui_print "- RequiemVFS ready (Tier 0 priority enabled)"
