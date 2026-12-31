"""Check the complete go test -json stream for the isolated upgrade rehearsal."""
import json
import sys

ROOT = "TestCoreUpgradeRecovery"
GROUP = ROOT + "/existing_target"
REQUIRED = {ROOT, GROUP, GROUP + "/already_empty", GROUP + "/other_schema", GROUP + "/public_function"}


def check_upgrade(events):
    passed = set()
    complete = False
    for event in events:
        action = event["Action"]
        name = event.get("Test")
        if complete or event.get("Package") != "usecloudos/backend/internal/database":
            raise ValueError("Unexpected event or package")
        if action in ("skip", "fail", "build-fail"):
            raise ValueError(f"Rehearsal {action}: {name}")
        if action == "output" and name:
            print(event["Output"], end="")
        if action == "pass":
            if "Test" not in event:
                complete = True
            elif name in passed:
                raise ValueError(f"Duplicate pass: {name}")
            else:
                passed.add(name)
    if not complete:
        raise ValueError("Missing database package PASS")
    if REQUIRED - passed:
        raise ValueError("Unconfirmed: " + ", ".join(sorted(REQUIRED - passed)))
    print("Verified database package and all five required rehearsal results")


if __name__ == "__main__":
    check_upgrade(json.loads(line) for line in sys.stdin)
