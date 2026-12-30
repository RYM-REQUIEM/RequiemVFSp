#!/usr/bin/env bash
# custom static android mkfs.erofs builder (erofs-utils v1.9.4 + lz4/lz4hc/lzma/deflate/zstd + 16k + mt)
set -euo pipefail

ABI="${1:-arm64-v8a}"
API="${2:-28}"
OUT_BIN="${3:-}"
NDK="${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-}}"

EROFS_VER="v1.9.4"
ZLIB_VER="1.3.1"
LZ4_VER="v1.10.0"
XZ_VER="v5.6.4"
ZSTD_VER="v1.5.7"
DEFLATE_VER="v1.23"

[ -n "$NDK" ] && [ -d "$NDK" ] || { echo "ERROR: ANDROID_NDK_HOME not set or missing" >&2; exit 1; }

case "$ABI" in
    arm64-v8a)
        TRIPLE="aarch64-linux-android"
        HOST_TRIPLE="aarch64-linux-android"
        ELF_MACH="AArch64"
        EXTRA_CFLAGS=""
        ;;
    armeabi-v7a)
        TRIPLE="armv7a-linux-androideabi"
        HOST_TRIPLE="arm-linux-androideabi"
        ELF_MACH="ARM"
        EXTRA_CFLAGS="-D_FILE_OFFSET_BITS=64"
        ;;
    *)
        echo "ERROR: unsupported ABI: $ABI" >&2
        exit 1
        ;;
esac

[ -n "$OUT_BIN" ] || OUT_BIN="$(pwd)/out/${ABI}/mkfs.erofs"
OUT_BIN="$(realpath -m "$OUT_BIN")"
mkdir -p "$(dirname "$OUT_BIN")"

BIN="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"
export CC="$BIN/${TRIPLE}${API}-clang"
export CXX="$BIN/${TRIPLE}${API}-clang++"
export AR="$BIN/llvm-ar"
export RANLIB="$BIN/llvm-ranlib"
export STRIP="$BIN/llvm-strip"
export NM="$BIN/llvm-nm"
export READELF="$BIN/llvm-readelf"
export LD="$BIN/ld.lld"

NPROC="$(nproc)"
WORK="$(mktemp -d "${RUNNER_TEMP:-/tmp}/reqvfs-erofs-${ABI}.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

PREFIX="$WORK/prefix"
SRC="$WORK/src"
mkdir -p "$PREFIX/lib/pkgconfig" "$PREFIX/include" "$SRC"

# empty libpthread.a shim because android bionic bundles pthread into libc.a
"$AR" rcs "$PREFIX/lib/libpthread.a"

BASE_CFLAGS="-O2 -ffunction-sections -fdata-sections -fPIC ${EXTRA_CFLAGS}"
export PKG_CONFIG_DIR=""
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig"
export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig"
export PKG_CONFIG_SYSROOT_DIR=""

fetch_tar() {
    local url="$1" dest="$2"
    mkdir -p "$dest"
    curl -fsSL --retry 4 --retry-delay 3 "$url" | tar -xz --strip-components=1 -C "$dest"
}

echo "=== [1/6] zlib ${ZLIB_VER} (${ABI}) ==="
fetch_tar "https://github.com/madler/zlib/releases/download/v${ZLIB_VER}/zlib-${ZLIB_VER}.tar.gz" "$SRC/zlib"
(
    cd "$SRC/zlib"
    CHOST="$HOST_TRIPLE" CFLAGS="$BASE_CFLAGS" ./configure --prefix="$PREFIX" --static
    make -j"$NPROC" libz.a zlib.pc
    cp -f libz.a "$PREFIX/lib/"
    cp -f zlib.h zconf.h "$PREFIX/include/"
    cp -f zlib.pc "$PREFIX/lib/pkgconfig/"
)

echo "=== [2/6] libdeflate ${DEFLATE_VER} (${ABI}) ==="
fetch_tar "https://github.com/ebiggers/libdeflate/archive/refs/tags/${DEFLATE_VER}.tar.gz" "$SRC/libdeflate"
cmake -S "$SRC/libdeflate" -B "$WORK/build-deflate" -G Ninja \
    -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="$ABI" \
    -DANDROID_PLATFORM="android-${API}" \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_FLAGS="$BASE_CFLAGS" \
    -DLIBDEFLATE_BUILD_SHARED_LIB=OFF \
    -DLIBDEFLATE_BUILD_STATIC_LIB=ON \
    -DLIBDEFLATE_BUILD_GZIP=OFF \
    -DLIBDEFLATE_BUILD_TESTS=OFF \
    -DCMAKE_INSTALL_PREFIX="$PREFIX" \
    -DCMAKE_INSTALL_LIBDIR=lib
cmake --build "$WORK/build-deflate" -j"$NPROC"
cmake --install "$WORK/build-deflate"

echo "=== [3/6] lz4 ${LZ4_VER} (${ABI}) ==="
fetch_tar "https://github.com/lz4/lz4/archive/refs/tags/${LZ4_VER}.tar.gz" "$SRC/lz4"
(
    cd "$SRC/lz4/lib"
    make -j"$NPROC" CC="$CC" AR="$AR" CFLAGS="$BASE_CFLAGS" BUILD_SHARED=no PREFIX="$PREFIX" liblz4.a liblz4.pc
    cp -f liblz4.a "$PREFIX/lib/"
    cp -f lz4.h lz4hc.h lz4frame.h "$PREFIX/include/"
    cp -f liblz4.pc "$PREFIX/lib/pkgconfig/"
)

echo "=== [4/6] xz/liblzma ${XZ_VER} (${ABI}) ==="
fetch_tar "https://github.com/tukaani-project/xz/releases/download/${XZ_VER}/xz-${XZ_VER#v}.tar.gz" "$SRC/xz"
(
    cd "$SRC/xz"
    CFLAGS="$BASE_CFLAGS" ./configure \
        --host="$HOST_TRIPLE" \
        --prefix="$PREFIX" \
        --enable-static \
        --disable-shared \
        --disable-xz \
        --disable-xzdec \
        --disable-lzmadec \
        --disable-lzmainfo \
        --disable-scripts \
        --disable-doc \
        --disable-nls \
        --disable-rpath
    make -j"$NPROC"
    make install
)

echo "=== [5/6] zstd ${ZSTD_VER} (${ABI}) ==="
fetch_tar "https://github.com/facebook/zstd/archive/refs/tags/${ZSTD_VER}.tar.gz" "$SRC/zstd"
(
    cd "$SRC/zstd/lib"
    make -j"$NPROC" CC="$CC" AR="$AR" CFLAGS="$BASE_CFLAGS" PREFIX="$PREFIX" LIBDIR="$PREFIX/lib" INCLUDEDIR="$PREFIX/include" libzstd.a libzstd.pc
    cp -f libzstd.a "$PREFIX/lib/"
    cp -f zstd.h zstd_errors.h zdict.h "$PREFIX/include/"
    cp -f libzstd.pc "$PREFIX/lib/pkgconfig/"
)

echo "=== [6/6] erofs-utils ${EROFS_VER} custom static mkfs.erofs (${ABI}, API ${API}) ==="
fetch_tar "https://github.com/erofs/erofs-utils/archive/refs/tags/${EROFS_VER}.tar.gz" "$SRC/erofs-utils"
(
    cd "$SRC/erofs-utils"
    ./autogen.sh

    CFLAGS="-O2 -ffunction-sections -fdata-sections ${EXTRA_CFLAGS} -I$PREFIX/include" \
    CPPFLAGS="-I$PREFIX/include" \
    LDFLAGS="-L$PREFIX/lib -Wl,--gc-sections" \
    MAX_BLOCK_SIZE=16384 \
    ./configure \
        --host="$HOST_TRIPLE" \
        --prefix="$PREFIX" \
        --enable-multithreading \
        --enable-lz4 \
        --enable-lzma \
        --with-zlib \
        --with-libdeflate \
        --with-libzstd \
        --without-uuid \
        --without-selinux \
        --without-xxhash \
        --without-libcurl \
        --without-openssl \
        --without-libxml2 \
        --without-json-c \
        --without-libnl3 \
        --disable-fuse \
        --disable-ublk \
        --disable-s3 \
        --disable-oci \
        --disable-fanotify \
        --disable-debug \
        --disable-werror

    make -C lib -j"$NPROC"
    make -C mkfs -j"$NPROC" LDFLAGS="-L$PREFIX/lib -all-static -Wl,--gc-sections"
    cp -f mkfs/mkfs.erofs "$OUT_BIN"
)

"$STRIP" --strip-all "$OUT_BIN"
chmod 0755 "$OUT_BIN"

echo "=== verify custom mkfs.erofs ==="
"$READELF" -h "$OUT_BIN" | grep -E "Machine:|Class:"
"$READELF" -h "$OUT_BIN" | grep -q "$ELF_MACH" || { echo "ERROR: unexpected ELF machine for $ABI" >&2; exit 1; }
if "$READELF" -l "$OUT_BIN" | grep -qE "INTERP|DYNAMIC"; then
    echo "ERROR: mkfs.erofs is not fully static" >&2
    "$READELF" -l "$OUT_BIN"
    exit 1
fi
ls -lh "$OUT_BIN"
sha256sum "$OUT_BIN"
