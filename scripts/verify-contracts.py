#!/usr/bin/env python3
"""Verify every shared contract in this repository against contracts.lock.json.

The lock file is the single pin for the shared contract set: each entry records the
`sha256`, the byte length and the `$id` of one file. A contract copy that drifted by a
single byte fails this check, so a consumer can trust the bytes it fetches from here.

Standard library only, no network: the check runs on the checkout itself.

    python3 scripts/verify-contracts.py
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

CONTRACT_DIR = Path("schemas/contracts")
LOCK = CONTRACT_DIR / "contracts.lock.json"


def sha256(path: Path) -> str:
    return "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    if not LOCK.is_file():
        print(f"FAIL lock file missing: {LOCK}", file=sys.stderr)
        return 1

    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    failures = 0
    checked = 0

    for name, meta in lock.get("contracts", {}).items():
        path = CONTRACT_DIR / name
        if not path.is_file():
            print(f"FAIL {path} is missing (locked by contracts.lock.json)")
            failures += 1
            continue
        checked += 1
        digest = sha256(path)
        size = path.stat().st_size
        if digest != meta.get("sha256"):
            print(f"FAIL {path} sha256 {digest} != locked {meta.get('sha256')}")
            failures += 1
        elif size != meta.get("bytes"):
            print(f"FAIL {path} size {size} != locked {meta.get('bytes')}")
            failures += 1
        else:
            doc = json.loads(path.read_text(encoding="utf-8"))
            if doc.get("$id") != meta.get("id"):
                print(f"FAIL {path} $id {doc.get('$id')!r} != locked {meta.get('id')!r}")
                failures += 1
            else:
                print(f"ok   {path} {digest}")

    for rel, meta in lock.get("wire_schemas", {}).items():
        path = Path(rel)
        if not path.is_file():
            print(f"note {path} is not shipped by this repository (shared_by {meta.get('shared_by')})")
            continue
        checked += 1
        digest = sha256(path)
        if digest != meta.get("sha256"):
            print(f"FAIL {path} sha256 {digest} != locked {meta.get('sha256')}")
            failures += 1
        elif path.stat().st_size != meta.get("bytes"):
            print(f"FAIL {path} size {path.stat().st_size} != locked {meta.get('bytes')}")
            failures += 1
        else:
            doc = json.loads(path.read_text(encoding="utf-8"))
            if doc.get("$id") != meta.get("id"):
                print(f"FAIL {path} $id {doc.get('$id')!r} != locked {meta.get('id')!r}")
                failures += 1
            else:
                print(f"ok   {path} {digest}")

    print(
        f"\ncontract_version {lock.get('contract_version')} / lock_version {lock.get('lock_version')}: "
        f"{checked} file(s) verified, {failures} failure(s)"
    )
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
