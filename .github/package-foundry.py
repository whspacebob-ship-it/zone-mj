#!/usr/bin/env python3
"""Build the two files that Foundry downloads from a GitHub release."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile


def package(output_dir):
    source_manifest = Path("module.json")
    manifest = json.loads(source_manifest.read_bytes())
    module_id = manifest["id"]
    version = manifest["version"]
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", module_id):
        raise SystemExit("Invalid module ID in module.json.")
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise SystemExit("module.json must contain a stable version such as 1.3.0.")

    tag = os.environ["GITHUB_REF_NAME"]
    if tag != f"v{version}":
        raise SystemExit(f"Tag {tag!r} does not match module.json version {version!r}.")

    repository = os.environ["GITHUB_REPOSITORY"]
    server_url = os.environ.get("GITHUB_SERVER_URL", "https://github.com").rstrip("/")
    project_url = f"{server_url}/{repository}"
    archive_name = f"{module_id}-{version}.zip"
    manifest.update(
        url=project_url,
        manifest=f"{project_url}/releases/latest/download/module.json",
        download=f"{project_url}/releases/download/{tag}/{archive_name}",
    )

    tracked = subprocess.check_output(["git", "ls-files", "-z", "--cached", "--deduplicate"])
    files = []
    for raw in tracked.split(b"\0"):
        if not raw:
            continue
        path = Path(os.fsdecode(raw))
        if any(part.startswith(".") for part in path.parts):
            continue
        if path.parts[0] in {"dist", "node_modules"}:
            continue
        if path.is_symlink() or not path.is_file():
            raise SystemExit(f"Expected a regular module file at {path}")
        files.append(path)

    for name in ("esmodules", "scripts", "styles"):
        for asset in manifest.get(name, []):
            if Path(asset) not in files:
                raise SystemExit(f"Missing tracked module file {asset!r}")

    output_dir.mkdir(parents=True, exist_ok=False)
    manifest_content = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()
    (output_dir / "module.json").write_bytes(manifest_content)
    with ZipFile(output_dir / archive_name, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(f"{module_id}/module.json", manifest_content)
        for path in files:
            if path != source_manifest:
                archive.write(path, f"{module_id}/{path.as_posix()}")


if __name__ == "__main__":
    package(Path(sys.argv[1]))
