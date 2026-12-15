"""Check or reinstall the two accepted PDF renditions of each selected written unit."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
sys.path[:0] = [str(ROOT), str(BASE / "tools")]
from generated_files import write_changed_files
from public_paths import renderer_pdf, site_pdf
from release_contract import checked_owner, contract
from unit_identity import canonical_unit


def prepare(units):
    inventory = json.loads((BASE / "contracts/installed-pdfs.json").read_bytes())
    updates = {}
    for unit in dict.fromkeys(canonical_unit(u) for u in units):
        owner = checked_owner(unit)
        regular = owner["public_output"]["complete_path"]
        for variant in ("regular", "norubi"):
            output = regular if variant == "regular" else regular.replace("output/", "outputnorubi/", 1)
            source = BASE / renderer_pdf(unit, output, variant)
            result = json.loads((BASE / "work" / unit / variant / "result.json").read_bytes())
            data = source.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            expected = {"unit": unit, "variant": variant, "path": source.relative_to(ROOT).as_posix(), "sha256": digest}
            if result != expected:
                raise ValueError(f"{unit} {variant}: compiled PDF does not match its renderer receipt")
            path = ROOT / "astraJLPT" / site_pdf(unit, variant)
            if inventory[path.relative_to(ROOT).as_posix()] != {"sha256": digest, "bytes": len(data)}:
                raise ValueError(f"{unit} {variant}: compiled PDF differs from the accepted installation")
            if not path.is_file() or path.read_bytes() != data:
                updates[path] = data
            print(f"{unit} {variant}: {digest}")
    return updates


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--unit", action="append")
    group.add_argument("--all", action="store_true", help="Check both renditions of every accepted unit")
    parser.add_argument("--write", action="store_true", help="Install verified build outputs if missing or stale")
    args = parser.parse_args()
    updates = prepare(contract()["owners"] if args.all else args.unit)
    if args.write:
        write_changed_files(updates)
    print(f"{len(updates)} {'updated' if args.write else 'stale'} installed PDFs")
    raise SystemExit(bool(updates) and not args.write)
