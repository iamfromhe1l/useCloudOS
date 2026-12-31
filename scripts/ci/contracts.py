"""Require actual named test outcomes, in addition to the test runner's exit code."""
import json
from pathlib import Path
import re
import sys

REQUIRED = {
    ("internal/platform", "TestFamilyEffectivePermissions"),
    ("internal/platform", "TestFamilyEffectivePermissions/folder_rights"),
    ("internal/platform", "TestStorageHealthContract"),
    ("internal/gateway", "TestFamilyFilesThroughGateway"),
    ("internal/gateway", "TestFilesCopyAndSearchThroughGateway"),
    ("internal/database", "TestPostgresRegistryAndSessions"),
    ("internal/database", "TestPostgresFamilyMigrationAndReopen"),
    ("internal/database", "TestPostgresFamilyMigrationAndProcessRestart"),
    ("internal/database", "TestInstallReceipt"),
    ("internal/platform", "TestCoreUpdatePlanAuthenticatedHTTP"),
    ("internal/platform", "TestInstallReceiptHTTP"),
    ("internal/auth", "TestSameOriginCSRF"),
    ("internal/gateway", "TestSocketProxyPermissionsAndFailure"),
    ("cmd/cloud-core", "TestRootOwnershipConfig"),
    ("internal/manifest", "TestOCIConfigContract"),
}
OPT_IN = {
    ("internal/buildinfo", "TestLiveFixturePackageIdentity"),
}


# Only these literals may cross from the disposable Files test into CI logs.
FAMILY_STEPS = frozenset("""
    fixture prepare start socket socket-too-long login owner-picker reader-picker
    create upload overwrite private-read grant-view view-read view-upload view-mkdir
    view-grants grant-edit edit-mkdir edit-upload edit-overwrite edit-grant edit-revoke
    revoke revoked-read owner-read
""".split())


def check_go(events):
    family_step = None
    passed, complete, errors = set(), set(), set()
    required_terminals = REQUIRED | {(package, None) for package, _ in REQUIRED}
    seen = set()
    for event in events:
        package = event.get("Package", "").removeprefix("usecloudos/backend/")
        name = event.get("Test") or None
        key = (package, name)
        action = event["Action"]
        if action == "output" and key == ("internal/platform", "TestFamilyEffectivePermissions/folder_rights"):
            match = re.fullmatch(
                r"\s*family_permissions_test\.go:[0-9]+: family-step ([a-z-]+) status "
                r"(0|200|201|204|400|401|403|404|405|409|413|422|429|500|502|503|504)\n?",
                event.get("Output", ""),
            )
            if match and match[1] in FAMILY_STEPS:
                family_step = f"Family step: {match[1]}, HTTP {match[2]}" if match[2] != "0" else f"Family step: {match[1]}"
        # Package events omit Test. Keep full subtest names and ignore nonterminal events.
        if key in required_terminals and action in ("pass", "skip", "fail"):
            if key in seen:
                raise ValueError(f"Repeated terminal result: {package} {name or '(package)'}")
            seen.add(key)
        if action in ("fail", "build-fail"):
            if family_step and key == ("internal/platform", "TestFamilyEffectivePermissions/folder_rights"):
                errors.add(family_step)
            errors.add(f"Failed: {package} {name or ''}")
        elif action == "skip":
            if not name:
                print("No test files:", package)
            elif key in OPT_IN:
                print("NOT RUN (separate fixture):", package, name)
            else:
                errors.add(f"Unexpected skip: {package} {name}")
        elif action == "pass":
            if name:
                passed.add(key)
            else:
                complete.add(package)
    for package, name in REQUIRED:
        if (package, name) not in passed or package not in complete:
            errors.add(f"Unconfirmed: {package} {name}")
    if errors:
        raise ValueError("\n".join(sorted(errors)))
    print(f"{len(passed)} Go tests/subtests passed, including all {len(REQUIRED)} required cases")


def check_manifest(report, cases):
    # The shared corpus omits valid for rejection, matching Go's zero value.
    if any(type(case.get("valid", False)) is not bool for case in cases):
        raise ValueError("Invalid vector expectation")
    outcomes = {case.get("valid", False) for case in cases}
    if outcomes != {True, False}:
        raise ValueError("Both positive and negative shared vectors are required")
    required = {
        "shares configured OCI admission vectors with Core and the standalone schema",
        "validates independent Containers and Hello manifests",
    }
    seen = set()
    count = 0
    for suite in report["testResults"]:
        for result in suite["assertionResults"]:
            if result["status"] != "passed":
                raise ValueError("Unconfirmed manifest assertion")
            title = result["title"]
            if title in required:
                if title in seen:
                    raise ValueError("Repeated required manifest assertion")
                seen.add(title)
            count += 1
    if seen != required or report["success"] is not True or count != report["numTotalTests"]:
        raise ValueError("Incomplete manifest results")
    print(f"{count} manifest tests passed with {len(cases)} shared vectors")


if __name__ == "__main__":
    if sys.argv[1:] == ["go"]:
        check_go(json.loads(line) for line in sys.stdin)
    elif len(sys.argv) == 3 and sys.argv[1] == "manifest":
        vectors = Path("packages/manifest/testdata/oci-config.json")
        check_manifest(json.loads(Path(sys.argv[2]).read_text()), json.loads(vectors.read_text())["cases"])
    else:
        sys.exit("Expected go or manifest <report>")
