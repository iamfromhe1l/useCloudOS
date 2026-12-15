"""Compare disposable Core APT registry checkpoints with the known fixture."""

import argparse
import json
from pathlib import Path


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkpoints", nargs="+", type=Path)
    args = parser.parse_args()
    try:
        expected = load(Path(__file__).with_name("apt-registry-fixture.json"))
        for path in args.checkpoints:
            actual = load(path)
            if not isinstance(actual, dict) or actual.keys() != expected.keys():
                parser.exit(1, f"{path.name}: unexpected registry snapshot shape\n")
            for table in expected:
                if canonical(actual[table]) != canonical(expected[table]):
                    parser.exit(1, f"{path.name}: {table} differs from the registry fixture\n")
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Unreadable registry checkpoint: {exc}\n")
    print(f"Registry fixture matched at {len(args.checkpoints)} checkpoint(s).")


if __name__ == "__main__":
    main()
