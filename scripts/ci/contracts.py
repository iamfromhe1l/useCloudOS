"""Require actual named test outcomes, in addition to the test runner's exit code."""
import json
from pathlib import Path
import sys

REQUIRED = {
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
    ("internal/gateway", "TestFamilyFilesThroughGateway"),
    ("internal/gateway", "TestFilesCopyAndSearchThroughGateway"),
}


def check_go(events):
    passed, complete, errors = set(), set(), set()
    for event in events:
        package = event.get("Package", "").removeprefix("usecloudos/backend/")
        name = event.get("Test")
        key = (package, name)
        action = event["Action"]
        if action in ("fail", "build-fail"):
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
    count = 0
    for suite in report["testResults"]:
        for result in suite["assertionResults"]:
            if result["status"] != "passed":
                raise ValueError("Unconfirmed manifest assertion")
            required.discard(result["title"])
            count += 1
    if required or report["success"] is not True or count != report["numTotalTests"]:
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
