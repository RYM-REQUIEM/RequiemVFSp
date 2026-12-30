#!/usr/bin/env python3
"""pack requiemvfs metamodule zip with unix lf and exact unix permissions"""
import argparse
import hashlib
import os
import pathlib
import sys
import zipfile

TEXT_EXTS = {".sh", ".prop", ".toml", ".txt", ".md", ".json", ".html", ".css", ".js", ".svg", ".xml"}
EXEC_NAMES = {
    "customize.sh", "metamount.sh", "metainstall.sh", "metauninstall.sh",
    "boot-completed.sh", "emulated-soft-reboot.sh", "uninstall.sh",
    "reqvfs", "mkfs.erofs",
}


def read_prop(prop_path: pathlib.Path, key: str, default: str = "") -> str:
    if not prop_path.is_file():
        return default
    for line in prop_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip()
    return default


def add_file(zf: zipfile.ZipFile, src: pathlib.Path, arcname: str, force_exec: bool = False):
    raw = src.read_bytes()
    if src.suffix.lower() in TEXT_EXTS:
        raw = raw.replace(b"\r\n", b"\n").replace(b"\r", b"\n")

    zi = zipfile.ZipInfo(arcname)
    zi.compress_type = zipfile.ZIP_DEFLATED
    zi.date_time = (2026, 1, 1, 0, 0, 0)
    is_exec = force_exec or (src.name in EXEC_NAMES) or (src.suffix == ".sh")
    mode = 0o755 if is_exec else 0o644
    zi.external_attr = (mode & 0xFFFF) << 16
    zf.writestr(zi, raw)


def main() -> int:
    ap = argparse.ArgumentParser(description="Pack RequiemVFS metamodule ZIP")
    ap.add_argument("--root", default=str(pathlib.Path(__file__).resolve().parents[1]))
    ap.add_argument("--out", default="")
    ap.add_argument("--ko-dir", default="")
    ap.add_argument("--module-prop", type=pathlib.Path, help="Override module.prop in the archive only")
    ap.add_argument("--mkfs-erofs", default="")
    ap.add_argument("--version-suffix", default="")
    args = ap.parse_args()

    root = pathlib.Path(args.root).resolve()
    mod_dir = root / "module"
    out_dir = root / "out"
    dist_dir = root / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)

    prop = args.module_prop or mod_dir / "module.prop"
    ver = read_prop(prop, "version", "v1.0.0")
    suffix = f"-{args.version_suffix}" if args.version_suffix else ""
    zip_path = pathlib.Path(args.out) if args.out else (dist_dir / f"RequiemVFS-{ver}{suffix}.zip")
    zip_path.parent.mkdir(parents=True, exist_ok=True)

    added = []
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        # 1) module root scripts, defaults, and webroot
        for p in sorted(mod_dir.rglob("*")):
            if p.is_dir():
                continue
            rel = p.relative_to(mod_dir).as_posix()
            add_file(zf, prop if rel == "module.prop" else p, rel)
            added.append(rel)

        # 2) userspace reqvfs + per-abi custom mkfs.erofs binaries (out/<abi>/* -> bins/<abi>/*)
        abi_count = 0
        mkfs_abis = set()
        if out_dir.is_dir():
            for abi_dir in sorted(out_dir.iterdir()):
                if not abi_dir.is_dir():
                    continue
                b = abi_dir / "reqvfs"
                if b.is_file():
                    arc = f"bins/{abi_dir.name}/reqvfs"
                    add_file(zf, b, arc, force_exec=True)
                    added.append(arc)
                    abi_count += 1
                mk_abi = abi_dir / "mkfs.erofs"
                if mk_abi.is_file():
                    arc_mk = f"bins/{abi_dir.name}/mkfs.erofs"
                    add_file(zf, mk_abi, arc_mk, force_exec=True)
                    added.append(arc_mk)
                    mkfs_abis.add(abi_dir.name)
        if abi_count == 0:
            print("ERROR: no out/<abi>/reqvfs binaries found", file=sys.stderr)
            return 1

        # 3) optional fallback arm64 mkfs.erofs if not already bundled from out/arm64-v8a
        if args.mkfs_erofs and "arm64-v8a" not in mkfs_abis:
            mk = pathlib.Path(args.mkfs_erofs)
            if mk.is_file():
                add_file(zf, mk, "bins/arm64-v8a/mkfs.erofs", force_exec=True)
                added.append("bins/arm64-v8a/mkfs.erofs")
                mkfs_abis.add("arm64-v8a")

        # 4) optional prebuilt GKI LKM modules (ko/reqvfs_<kmi>.ko)
        ko_dirs = []
        if args.ko_dir:
            ko_dirs.append(pathlib.Path(args.ko_dir))
        default_ko = root / "kernel" / "prebuilt"
        if default_ko.is_dir():
            ko_dirs.append(default_ko)

        ko_seen = set()
        for kd in ko_dirs:
            if not kd.is_dir():
                continue
            for ko in sorted(kd.rglob("*.ko")):
                if ko.name in ko_seen:
                    continue
                ko_seen.add(ko.name)
                arc = f"ko/{ko.name}"
                add_file(zf, ko, arc, force_exec=False)
                added.append(arc)

    sha256 = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    print(f"[ZIP] {zip_path} ({zip_path.stat().st_size} bytes, {len(added)} files, {abi_count} ABIs, {len(mkfs_abis)} mkfs.erofs, {len(ko_seen)} LKMs)")
    print(f"      sha256={sha256}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
