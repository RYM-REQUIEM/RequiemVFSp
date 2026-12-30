# RequiemVFS

Universal 3-tier VFS-first Android root metamodule (`C11` kernel + `C++20` userspace + static `mkfs.erofs` + WebUI).  
Zero resident daemon, zero Lua, zero runtime polling.

## Architecture

| Tier | Implementation | Priority | Notes |
|---|---|---|---|
| **Tier 0A** | In-tree kernel driver `CONFIG_REQUIEM_VFS=y` (`kernel/setup.sh`) | 1 (highest) | Built directly into `vmlinux` (e.g. `OnePlus_FinaSU_SUSFS`) |
| **Tier 0B** | Portable GKI LKM `reqvfs_<kmi>.ko` (GKI `5.10`–`6.18`) | 2 | Self-hidden from `/sys/module` & `/proc/modules`, ELF64 vermagic-patching loader |
| **Tier 0C** | Stock `CONFIG_NOMOUNT` v23/v24 compatibility adapter | 3 | Works on third-party kernels carrying stock NoMount |
| **Tier 2A** | Smart OverlayFS + Micro-Bind (`fsopen`/`fsmount`/`OPEN_TREE_CLONE`) | 4 (fallback / per-path hybrid) | ColorOS/Android submount preservation, `>60` lowerdir auto-chaining, zero-copy direct EROFS lowerdirs, sparse `ext4` fallback |

### Core Mechanisms
- **Multipage Keyring ABI**: `add_key("reqvfs", "ctl")` up to 1 MiB per syscall — zero `/dev`, `/proc`, or `/sys` control nodes.
- **Atomic Epoch Transactions**: `TX_BEGIN` -> `SET_SE_TABLE` -> `BIND_POOL` -> `ADD_RULES` / `DEL_RULES` -> `SET_SE_AVC` -> `TX_COMMIT` (single RCU swap + epoch bump). Instant per-module `runtime reload/unload` by `mod_tag` with clean anchor release and zero leaks.
- **Detached Multi-Pool EROFS + Live Upperdir + In-Kernel Copy-Up**: up to 63 detached `fsmount()` read-only pools with `LO_FLAGS_AUTOCLEAR` (invisible in `/proc/mounts`), combined with live `upperdir/` hot-patches (`.wh.<name>`, `.replace`, `trusted.overlay.opaque`) and transparent in-kernel copy-up (`RV_F_COPY_UP`) for writable files over RO EROFS pools without OverlayFS.
- **Zero-Overhead Stealth & Stock Metadata**: `static_key` + 1024-bit Bloom UID isolation synced in a single batch syscall (`RV_CMD_UID_SET_BATCH`) from FinaSU/KSU UAPI 7, lazy-armed loop-stealth (`mounts`/`partitions`/`diskstats`/`sysfs` `size`/`ro`/`stat`/`inflight`/`loop/*`) & SELinux AVC kretprobes (0 active probes when unused), stock `st_ino` + `st_dev` + timestamps + DAC + 3-level SELinux xattr cloning, and zero-inode in-memory inline symlinks (`RV_F_INLINE_SYMLINK`).
- **Live Telemetry**: per-module `lookup`/`open` hit counters (`reqvfs stats`) and per-pool reference inspection (`reqvfs pools`).
- **Custom Static `mkfs.erofs` (`erofs-utils 1.9.4`)**: bundled for `arm64-v8a` and `armeabi-v7a` (Android NDK API 28, `-all-static`, 16K `MAX_BLOCK_SIZE`, multithreaded, all 5 codecs `lz4`/`lz4hc`/`lzma`/`deflate`/`zstd`, auto-matched against kernel capabilities).
- **2-Strike Boot Guard + Panic Marker**: `panic_notifier` emits `requiemvfs: PANIC_MARKER` to pstore; strike 1 falls back to Tier 2A, strike 2 enters Safe Mode; also honors KernelSU hardware volume-key Safe Mode (`KSU_IOCTL_CHECK_SAFEMODE`).

---

## Kernel Configuration Requirements (Full Functionality)

To build a kernel with **Tier 0A Built-In** and unlock **every** RequiemVFS feature (EROFS LZMA/LZ4HC/ZSTD/DEFLATE detached pools, zero-overhead loop stealth, SELinux xattr cloning, AVC hooks, in-kernel copy-up, and Tier 2A fallback), configure the following options in your kernel `defconfig`:

### 1. Required — Core Driver & Transport
```kconfig
# RequiemVFS driver (install sources via kernel/setup.sh first)
CONFIG_REQUIEM_VFS=y
# Optional verbose dmesg tracing (keep disabled for production)
# CONFIG_REQUIEM_VFS_DEBUG is not set

# Mandatory for Keyring ABI (add_key("reqvfs", "ctl")) — zero /dev or /proc nodes
CONFIG_KEYS=y

# Mandatory for detached EROFS/image pools (LO_FLAGS_AUTOCLEAR)
CONFIG_BLK_DEV_LOOP=y
```

### 2. Required for Stealth, Lazy Loop/AVC Probes & Tier 0B LKM
```kconfig
# Lazy-armed loop stealth (/proc/mounts, /proc/partitions, /sys/block/loop*)
# and optional SELinux security_compute_av kretprobe (0 overhead when idle)
CONFIG_KPROBES=y
CONFIG_KRETPROBES=y
CONFIG_KALLSYMS=y
CONFIG_KALLSYMS_ALL=y

# Only needed if loading Tier 0B portable reqvfs_<kmi>.ko LKM instead of Tier 0A built-in
CONFIG_MODULES=y
CONFIG_MODULE_UNLOAD=y
```

### 3. Recommended — EROFS Detached Pools & Compression Codecs
```kconfig
# EROFS core + xattr + SELinux security labels inside EROFS images
CONFIG_EROFS_FS=y
CONFIG_EROFS_FS_XATTR=y
CONFIG_EROFS_FS_POSIX_ACL=y
CONFIG_EROFS_FS_SECURITY=y

# Compression (LZ4/LZ4HC is standard; enable LZMA/DEFLATE/ZSTD for maximum ratio)
CONFIG_EROFS_FS_ZIP=y
CONFIG_EROFS_FS_ZIP_LZMA=y
# Linux >= 6.6 (optional)
CONFIG_EROFS_FS_ZIP_DEFLATE=y
# Linux >= 6.10 (optional)
CONFIG_EROFS_FS_ZIP_ZSTD=y
```

> `reqvfs probe` automatically inspects `/proc/config.gz` and `/sys/fs/erofs` to pick the highest-ratio codec your kernel actually supports (`lz4hc`, `lz4`, `lzma`, `deflate`, `zstd`) — never generating an unmountable image.

### 4. Recommended — SELinux, Tier 2A Fallback & Boot Guard
```kconfig
# SELinux context inheritance & AVC integration
CONFIG_SECURITY=y
CONFIG_SECURITY_SELINUX=y

# Tier 2A Smart OverlayFS + tmpfs xattr staging + sparse ext4 fallback
CONFIG_OVERLAY_FS=y
CONFIG_TMPFS=y
CONFIG_TMPFS_XATTR=y
CONFIG_TMPFS_POSIX_ACL=y
CONFIG_EXT4_FS=y

# Pstore/ramoops capture for 2-strike Boot Guard PANIC_MARKER
CONFIG_PSTORE=y
CONFIG_PSTORE_CONSOLE=y
CONFIG_PSTORE_RAM=y
```

### 5. Conflicts — Must Be Disabled When Using `CONFIG_REQUIEM_VFS=y`
```kconfig
# Disable stock NoMount to avoid superblock hijack conflict (RequiemVFS replaces it)
# CONFIG_NOMOUNT is not set
```

### Quick Reference Table

| Option | Required / Optional | Purpose |
|---|---|---|
| `CONFIG_REQUIEM_VFS=y` | **Required (Tier 0A)** | Built-in zero-mount VFS engine (`kernel/setup.sh`) |
| `CONFIG_KEYS=y` | **Required** | Multipage keyring transport (`add_key`) |
| `CONFIG_BLK_DEV_LOOP=y` | **Required** | Detached EROFS/image backing pools |
| `CONFIG_KPROBES=y` + `CONFIG_KRETPROBES=y` | **Recommended** | Lazy loop stealth & optional SELinux AVC hooks |
| `CONFIG_KALLSYMS=y` + `CONFIG_KALLSYMS_ALL=y` | **Recommended** | Symbol resolution for stealth, SELinux & LKM |
| `CONFIG_EROFS_FS=y` + `CONFIG_EROFS_FS_XATTR=y` + `CONFIG_EROFS_FS_SECURITY=y` | **Recommended** | Read-only compressed module pools with SELinux labels |
| `CONFIG_EROFS_FS_ZIP=y` + `CONFIG_EROFS_FS_ZIP_LZMA=y` (+ `DEFLATE`/`ZSTD`) | **Recommended** | LZ4/LZ4HC/LZMA/DEFLATE/ZSTD EROFS compression |
| `CONFIG_OVERLAY_FS=y` + `CONFIG_TMPFS_XATTR=y` | **Recommended** | Tier 2A OverlayFS hybrid/fallback & Safe Mode strike-1 |
| `CONFIG_PSTORE=y` + `CONFIG_PSTORE_RAM=y` | **Optional** | Automatic panic recovery via `PANIC_MARKER` |
| `CONFIG_NOMOUNT=n` | **Must disable** | Prevents double superblock hijack with Tier 0A |

---

## In-Tree Integration (Tier 0A — e.g. `OnePlus_FinaSU_SUSFS`)

```bash
# Inside kernel source root (where fs/Kconfig and fs/Makefile live):
bash /path/to/RequiemVFS/kernel/setup.sh
```

Then enable `CONFIG_REQUIEM_VFS=y` (and the recommended EROFS/KPROBES/TMPFS options above) in your defconfig.

## CLI (`reqvfs`)

```text
reqvfs boot [--dry-run] [--moddir=DIR]
reqvfs probe [--json] [--refresh] [--no-cache]
reqvfs status [--json]
reqvfs modules [--json] [--all]
reqvfs rules [--json] [--mod=ID]
reqvfs pools [--json]
reqvfs stats [--json]
reqvfs doctor [--moddir=DIR]
reqvfs runtime <status|load|reload|unload> [mod_id]
reqvfs pack <mod_id|all> [--force] [--algo=ALGO] [--level=N] [--srcdir=DIR] [--moddir=DIR]
reqvfs unpack <mod_id|all>
reqvfs uid <add|del|list|clear|isolated> [arg]
reqvfs soft-reboot
reqvfs boot-completed
reqvfs guard reset
reqvfs clear [--detach]
```

## Configuration

- Main config: `/data/adb/reqvfs/config.toml` (template: [`module/config.default.toml`](module/config.default.toml))
- Drop-in presets: `/data/adb/reqvfs/rules.d/*.toml` (example: [`module/rules.ace5dv.example.toml`](module/rules.ace5dv.example.toml))
- Module-local override: `/data/adb/modules/<id>/reqvfs.toml`
