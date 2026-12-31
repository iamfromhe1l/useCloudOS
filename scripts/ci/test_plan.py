import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

import plan


CHECKS = plan.load_checks()
IDENTITY = dict(repository="iamfromhe1l/useCloudOS", pr=777, base="a"*40, head="b"*40, merge="c"*40)


def classify(*paths):
    return plan.classify(paths, CHECKS)


def required(result):
    return sorted(key for key, status in result["checks"].items() if status == "UNVERIFIED")


class Matrix(unittest.TestCase):
    def test_upgrade_rehearsal(self):
        runner = "scripts/core-upgrade-rehearsal.sh"
        self.assertEqual(required(classify(runner)), ["core-backend.yml/native"])
        self.assertEqual(required(classify("scripts/core-upgrade-results.py")), ["core-backend.yml/native"])
        for file in ("rehearsal_checks", "rehearsal_cluster", "upgrade_rehearsal"):
            result = classify(runner, f"core/backend/internal/database/{file}_test.go")
            self.assertEqual(result["gaps"], [])
            self.assertEqual(required(result), ["core-backend.yml/native", "snapshot-bridge.yml/snapshot"])
        with self.assertRaises(ValueError):
            classify("scripts/core-unrelated.sh")

    def test_docs_and_ci(self):
        result = classify("docs/users/read me.md", "scripts/ci/plan.py", ".github/workflows/pr-plan.yml")
        self.assertEqual(result, dict(areas=["ci", "documentation"], path_count=3, gaps=[],
                                     checks={f"{name}/{r['job']}": "NOT_EXPECTED"
                                             for name, r in CHECKS.items()}))
        self.assertEqual(plan.verify(result, []), "NO_EXTERNAL_CHECKS")
        self.assertEqual(required(classify("README.md")), [])

    def test_all_known_workflows_select_themselves(self):
        self.assertEqual(len(CHECKS), 13)
        for name, rule in CHECKS.items():
            expected = [name + "/" + rule["job"]]
            if name == "oci-frontend.yml":
                expected.append("core-containers-frontend.yml/browser")
            self.assertEqual(required(classify(".github/workflows/" + name)), sorted(expected))

    def test_jellyfin_build_contract(self):
        job = "jellyfin-build-contract.yml/evidence"
        for path in (
            "scripts/build/README.md",
            "scripts/build/jellyfin-inputs.json.bytes",
            "scripts/build/jellyfin-plan.mjs",
            "scripts/build/jellyfin-plan.test.mjs",
            "scripts/build/jellyfin-synthetic.json.bytes",
        ):
            with self.subTest(path=path):
                result = classify(path)
                self.assertEqual(required(result), [job])
                self.assertEqual(result["gaps"], [])
        for path in ["core/backend/internal/apppackage/upstreamlock/jellyfin_build.go",
                     "core/backend/internal/apppackage/upstreamlock/jellyfin_build_test.go",
                     "core/backend/internal/apppackage/upstreamlock/testdata/jellyfin-12.4/source.json",
                     "core/backend/internal/manifest/oci_config.go", "core/backend/go.mod",
                     "core/backend/go.sum", "go.work", "go.work.sum"]:
            self.assertIn(job, required(classify(path)))
        self.assertNotIn(job, required(classify("core/frontend/src/widgets/store/StoreApp.tsx")))
        with self.assertRaises(ValueError):
            classify("scripts/build/unreviewed.mjs")

    def test_snapshot_bridge(self):
        job = "snapshot-bridge.yml/snapshot"
        for path in ["scripts/ci/snapshot-bridge/run.sh", "scripts/ci/snapshot-bridge/gateway.go.txt",
                     "scripts/ci/snapshot-bridge/backup.go.txt",
                     "apps/backup/backend/cmd/backup-service/restore_entry_copy.go",
                     "scripts/ci/snapshot-bridge/folder-export.mjs",
                     "scripts/ci/snapshot-bridge/folder_export.py",
                     "apps/files/backend/internal/files/folder_archive_linux.go",
                     "apps/files/frontend/src/features/download-selection/folder-archive.ts",
                     "apps/files/frontend/e2e/folder-export.spec.ts",
                     "apps/files/frontend/e2e/duplicate-insights.spec.ts",
                     "apps/files/frontend/src/style.css",
                     "core/backend/internal/platform/files_duplicate_test.go",
                     "scripts/ci/snapshot-bridge/identical-files.mjs",
                     "scripts/ci/snapshot-bridge/identical-files.test.mjs",
                     "apps/files/frontend/e2e/compare-fixture.ts",
                     "apps/files/frontend/e2e/folder-compare.spec.ts",
                     "apps/files/frontend/e2e/tree-search.spec.ts",
                     "scripts/ci/snapshot-bridge/tree-search.sh",
                     "scripts/ci/snapshot-bridge/tree_search.go.txt",
                     "apps/files/backend/internal/files/tree_search_linux.go",
                     "apps/files/backend/internal/files/tree_search_linux_test.go",
                     "core/backend/internal/gateway/tree_search.go",
                     "core/backend/internal/gateway/tree_search_test.go",
                     "apps/files/frontend/src/features/entry-actions/tree-search.ts",
                     "apps/files/frontend/src/features/entry-actions/tree-search.test.ts",
                     "apps/files/frontend/src/features/entry-actions/TreeSearch.tsx",
                     "apps/files/frontend/src/entities/file-entry/Destination.tsx",
                     "apps/files/frontend/src/features/entry-actions/FolderCompare.tsx",
                     "apps/files/backend/internal/files/folder_compare_linux.go",
                     "core/backend/internal/gateway/folder_compare.go",
                     "scripts/ci/snapshot-bridge/integrity.sh",
                     "scripts/ci/snapshot-bridge/integrity-browser.mjs",
                     "apps/files/frontend/e2e/integrity.spec.ts",
                     "apps/files/frontend/src/features/entry-actions/FileIntegrity.tsx",
                     "apps/files/frontend/src/features/entry-actions/integrity.ts",
                     "apps/files/frontend/src/features/entry-actions/integrity.test.ts",
                     "apps/files/frontend/src/features/entry-actions/entry-report.ts",
                     "scripts/ci/snapshot-bridge/integrity.go.txt",
                     "apps/files/backend/internal/files/integrity_linux.go",
                     "apps/files/backend/internal/files/integrity_linux_test.go",
                     "core/backend/internal/gateway/files_integrity.go",
                     "core/backend/internal/gateway/files_integrity_test.go",
                     "scripts/ci/snapshot-bridge/folder-compare.sh",
                     "scripts/ci/snapshot-bridge/folder_compare.go.txt",
                     "scripts/ci/snapshot-bridge/folder-compare-browser.mjs",
                     "scripts/ci/snapshot-bridge/duplicate-browser.mjs",
                     "apps/files/backend/internal/duplicateinsights/compare.go",
                     "apps/files/backend/internal/files/duplicate_insights_linux.go",
                     "apps/files/frontend/src/features/entry-actions/FolderMatches.tsx",
                     "apps/files/frontend/src/features/entry-actions/folder-matches.ts",
                     "core/backend/internal/auth/files_read.go",
                     "core/backend/internal/database/files_duplicate.go",
                     "core/backend/internal/gateway/files_duplicate.go",
                     "core/backend/internal/gateway/duplicate_body.go",
                     "scripts/ci/snapshot-bridge/compare.mjs",
                     "scripts/ci/snapshot-bridge/compare_fixture.py",
                     "apps/backup/backend/cmd/backup-service/restore_compare.go",
                     "core/backend/internal/database/backup_compare.go",
                     "apps/backup/frontend/acceptance/nested-compare.pw.ts",
                     "apps/backup/frontend/src/pages/backup/SnapshotComparison.tsx",
                     "apps/backup/frontend/src/pages/backup/comparePage.ts",
                     "apps/backup/frontend/src/pages/backup/comparePage.test.ts",
                     "apps/backup/frontend/src/pages/backup/comparePage.test.tsx",
                     "apps/backup/frontend/src/pages/backup/compareContents.ts",
                     "apps/backup/frontend/src/pages/backup/compareContents.test.ts",
                     "apps/backup/frontend/acceptance/compare-fixture.ts",
                     "core/backend/internal/platform/http.go",
                     "scripts/ci/snapshot-bridge/usage-tree.mjs",
                     "apps/files/backend/internal/files/usage_linux.go",
                     "core/backend/internal/gateway/folder_usage_linux_test.go",
                     "apps/files/frontend/src/features/entry-actions/FolderUsage.tsx",
                     "apps/files/frontend/e2e/folder-usage.spec.ts",
                     "apps/files/frontend/e2e/folder-usage-zoom.spec.ts",
                     "apps/files/backend/internal/files/restore_copy_linux.go",
                     "apps/backup/manifest/manifest.yaml", "apps/files/manifest/manifest.yaml",
                     "apps/backup/frontend/src/features/restore-copy/transfer.ts",
                     "apps/backup/frontend/src/pages/backup/SnapshotBrowser.tsx",
                     "apps/backup/frontend/src/pages/backup/SnapshotDiff.tsx",
                     "apps/backup/frontend/src/pages/backup/SnapshotDiff.test.tsx",
                     "apps/backup/frontend/src/pages/backup/DiffResults.tsx",
                     "apps/backup/frontend/src/pages/backup/DiffResults.test.tsx",
                     "apps/backup/frontend/src/pages/backup/SnapshotSearch.tsx",
                     "apps/backup/frontend/src/pages/backup/searchReport.ts",
                     "apps/backup/frontend/src/pages/backup/searchReport.test.ts",
                     "apps/backup/frontend/src/pages/backup/snapshotJson.ts",
                     "apps/backup/frontend/acceptance/nested-search.pw.ts",
                     "apps/backup/backend/cmd/backup-service/restore_search.go",
                     "core/backend/internal/gateway/backup_search.go",
                     "scripts/ci/snapshot-bridge/search.sh",
                     "scripts/ci/snapshot-bridge/search_fixture.py",
                     "scripts/ci/snapshot-bridge/test_search_fixture.py",
                     "scripts/ci/snapshot-bridge/search_gateway.go.txt",
                     "scripts/ci/snapshot-bridge/search_legacy.go.txt",
                     "scripts/ci/snapshot-bridge/search-browser.mjs",
                     "scripts/ci/snapshot-bridge/restore-browser.mjs",
                     "apps/backup/frontend/src/pages/backup/entryBudget.test.tsx",
                     "core/backend/internal/platform/backup_entry_test.go",
                     "apps/backup/frontend/acceptance/nested-recovery.pw.ts",
                     "apps/backup/frontend/acceptance/nested-recovery-zoom.pw.ts",
                     "scripts/ci/snapshot-bridge/diff-recovery.mjs",
                     "core/backend/internal/gateway/backup_entry.go",
                     "apps/backup/frontend/src/features/restore-copy/CopySession.tsx",
                     "apps/backup/frontend/src/pages/backup/diffReport.ts",
                     "apps/backup/frontend/src/pages/backup/diffReport.test.ts",
                     "apps/backup/frontend/acceptance/diff-fixture.ts",
                     "apps/backup/frontend/acceptance/nested-diff.pw.ts",
                     "scripts/ci/snapshot-bridge/diff-browser.mjs",
                     "apps/backup/frontend/acceptance/nested-subtree.pw.ts",
                     "core/backend/internal/gateway/backup_subtree.go",
                     "core/backend/internal/gateway/backup_subtree_linux_test.go",
                     "apps/backup/backend/cmd/backup-service/restore_subtree.go",
                     "apps/backup/backend/cmd/backup-service/restore_subtree_test.go",
                     "scripts/ci/snapshot-bridge/subtree-browser.mjs",
                     "apps/backup/backend/cmd/backup-service/restore_diff.go",
                     "apps/backup/backend/cmd/backup-service/restore_diff_test.go",
                     "apps/backup/backend/cmd/backup-service/trial_restore.go",
                     "apps/backup/backend/cmd/backup-service/main.go",
                     "core/backend/internal/gateway/backup_diff.go",
                     "core/backend/internal/gateway/backup_diff_linux_test.go",
                     "core/backend/internal/gateway/gateway.go",
                     "core/backend/internal/gateway/backup_compare_linux_test.go",
                     "scripts/ci/snapshot-bridge/diff.sh",
                     "scripts/ci/snapshot-bridge/diff_core_legacy.go.txt",
                     "scripts/ci/snapshot-bridge/diff_legacy.go.txt",
                     "scripts/ci/snapshot-bridge/diff_gateway.go.txt",
                     "scripts/ci/snapshot-bridge/diff_fixture.py",
                     "scripts/ci/snapshot-bridge/test_diff_fixture.py",
                     "scripts/ci/snapshot-bridge/subtree_fixture.py",
                     "apps/backup/frontend/src/pages/backup/SnapshotFolder.tsx",
                     "apps/backup/frontend/src/pages/backup/subtree.ts",
                     "apps/backup/frontend/src/pages/backup/subtree.test.tsx",
                     "apps/backup/frontend/src/pages/backup/SnapshotEntries.tsx",
                     "apps/files/frontend/src/widgets/file-browser/FileListEntries.tsx",
                     "scripts/ci/snapshot-bridge/browser.mjs", "package-lock.json",
                     "apps/backup/frontend/src/pages/backup/BackupRestore.tsx",
                     "core/backend/internal/auth/auth.go", "core/backend/internal/gateway/gateway.go",
                     "core/backend/internal/database/database.go", "core/backend/migrations/007_session_generation.sql",
                     "go.work", "core/backend/go.mod"]:
            with self.subTest(path=path):
                self.assertIn(job, required(classify(path)))
        for path in ["apps/backup/docs/guide.md", "core/frontend/src/widgets/home/Home.tsx",
                     "apps/containers/backend/cmd/example.go", "scripts/ci/store-archive-contract.sh"]:
            self.assertNotIn(job, required(classify(path)))
        with self.assertRaises(ValueError):
            plan.verify(classify("scripts/ci/snapshot-bridge/run.sh"), [])

    def test_backup_folder_preview(self):
        bridge = "snapshot-bridge.yml/snapshot"
        self.assertEqual(required(classify("apps/backup/frontend/acceptance/nested-folder-plan.pw.ts")),
                         ["backup-frontend.yml/frontend", bridge, "storage-frontend.yml/frontend"])
        self.assertEqual(required(classify("scripts/ci/snapshot-bridge/run.sh")), [bridge])
        for suffix in (".go", "_test.go"):
            self.assertEqual(required(classify("apps/backup/backend/cmd/backup-service/restore_folder_plan" + suffix)),
                             ["backup-smoke.yml/runner-tests", bridge])
            self.assertEqual(required(classify("core/backend/internal/gateway/backup_folder_plan" + suffix)),
                             ["core-backend.yml/native", "files-backend.yml/native", bridge])

    def test_store_archive_contract(self):
        job = "store-archive-contract.yml/archive"
        for path in ["core/frontend/src/features/release-review/Review.tsx",
                     "core/backend/internal/platform/release_archive.go",
                     "core/backend/internal/auth/generation.go",
                     "core/backend/internal/database/releasepins/release_pins.go",
                     "core/backend/internal/apppackage/release_browser_test.go",
                     "core/frontend/tests/store-archive-contract.mjs"]:
            self.assertIn(job, required(classify(path)))
        for path in ["core/frontend/src/widgets/home/Home.tsx", "apps/files/frontend/src/main.tsx"]:
            self.assertNotIn(job, required(classify(path)))

    def test_supply_evidence_contract(self):
        for path in ["core/frontend/tests/store-supply.cases.ts",
                     "core/frontend/src/entities/store-candidate/SupplyEvidence.tsx",
                     "core/frontend/src/entities/store-candidate/supply.ts",
                     "core/frontend/src/entities/store-candidate/supply.test.ts"]:
            with self.subTest(path=path):
                self.assertIn("store-archive-contract.yml/archive", required(classify(path)))

        for name in ["supply_evidence.go", "supply_evidence_linux_test.go",
                     "supply_evidence_test.go", "supply_browser_fixture.go",
                     "supply_browser_fixture_test.go", "supply_adapter.go",
                     "supply_adapter_test.go", "jellyfin_test.go"]:
            with self.subTest(name=name):
                self.assertIn("store-archive-contract.yml/archive",
                              required(classify("core/backend/internal/platform/" + name)))

        for name in ["native.go", "report.go", "testdata/grype.json", "testdata/syft.json"]:
            with self.subTest(name=name):
                self.assertIn("store-archive-contract.yml/archive",
                              required(classify("core/backend/internal/supplychain/" + name)))

    def test_store_candidate_process_contract(self):
        for path in ["core/frontend/src/features/syncthing-review/index.tsx",
                     "core/frontend/src/features/syncthing-review/snapshot.ts",
                     "core/frontend/src/features/paperless-review/snapshot.ts",
                     "core/frontend/src/entities/store-candidate/CandidateReview.tsx",
                     "core/frontend/src/entities/store-candidate/index.ts",
                     "core/backend/internal/platform/syncthing.go",
                     "core/backend/internal/platform/paperless.go",
                     "core/backend/internal/platform/paperless.md",
                     "core/backend/internal/platform/syncthing_review.go",
                     "core/backend/internal/apppackage/upstreamlock/syncthing_snapshot.go"]:
            self.assertIn("store-archive-contract.yml/archive", required(classify(path)))

    def test_memos_process_contract(self):
        for path in [
            "core/backend/internal/apppackage/upstreamlock/memos.md",
            "core/backend/internal/apppackage/upstreamlock/memos_snapshot.go",
            "core/backend/internal/apppackage/upstreamlock/memos_snapshot_test.go",
            "core/backend/internal/apppackage/upstreamlock/testdata/memos-26.11.3/amd64.json.bytes",
            "core/backend/internal/apppackage/upstreamlock/testdata/memos-26.11.3/index.json.bytes",
            "core/backend/internal/apppackage/upstreamlock/testdata/memos-26.11.3/linked.json.bytes",
            "core/backend/internal/apppackage/upstreamlock/testdata/memos-26.11.3/release.json",
            "core/backend/internal/platform/http.go",
            "core/backend/internal/platform/memos.go",
            "core/backend/internal/platform/memos.md",
            "core/backend/internal/platform/memos_test.go",
            "core/frontend/src/entities/store-candidate/index.ts",
            "core/frontend/src/features/catalog-recipes/upstream.ts",
            "core/frontend/src/features/memos-review/index.tsx",
            "core/frontend/src/features/memos-review/snapshot.test.ts",
            "core/frontend/src/features/memos-review/snapshot.ts",
            "core/frontend/src/widgets/store/UpstreamProjects.tsx",
            "core/frontend/tests/memos-browser.mjs",
            "core/frontend/tests/memos-oracle.mjs",
            "core/frontend/tests/memos-response.json",
            "core/frontend/tests/store-memos.cases.ts",
            "core/frontend/tests/store-recipes.spec.ts",
            "core/frontend/tests/store-upstream.cases.ts",
            "core/backend/internal/platform/memos_browser_linux.go",
            "core/backend/internal/apppackage/release_browser_test.go",
        ]:
            with self.subTest(path=path):
                self.assertIn("store-archive-contract.yml/archive", required(classify(path)))

    def test_jellyfin_process_contract(self):
        job = "store-archive-contract.yml/archive"
        for path in ["core/frontend/src/features/jellyfin-review/snapshot.ts",
                     "core/frontend/src/features/catalog-recipes/index.ts",
                     "core/frontend/src/features/catalog-recipes/upstream.ts",
                     "core/frontend/src/widgets/store/UpstreamProjects.tsx",
                     "core/backend/internal/platform/jellyfin.go",
                     "core/backend/internal/apppackage/upstreamlock/jellyfin_snapshot.go",
                     "core/frontend/src/features/jellyfin-review/index.tsx",
                     "core/backend/internal/apppackage/upstreamlock/testdata/jellyfin-12.4/amd64.json.bytes",
                     "core/backend/internal/apppackage/release_browser_test.go"]:
            with self.subTest(path=path):
                self.assertIn(job, required(classify(path)))
        self.assertNotIn(job, required(classify("core/frontend/tests/jellyfin-response.json")))

    def test_archive_pipeline_inputs(self):
        job = "store-archive-contract.yml/archive"
        for path in ["core/backend/migrations/007_session_generation.sql",
                     "core/backend/migrations/008_trusted_release_pins.sql", "core/backend/migrations/migrations.go",
                     "core/backend/internal/database/database.go", "core/backend/internal/apppackage/package.go",
                     "go.work", "go.work.sum", "core/backend/go.mod", "core/backend/go.sum",
                     "package.json", "package-lock.json", ".npmrc", "core/frontend/package.json",
                     "core/frontend/tsconfig.app.json", "core/frontend/vite.config.ts", "core/frontend/index.html",
                     "packages/tooling/bin/build.mjs", "packages/ui/vite.config.ts", "packages/theme/styles/theme.css"]:
            with self.subTest(path=path):
                self.assertIn(job, required(classify(path)))
        for package in ["ui", "theme", "manifest", "app-sdk"]:
            for suffix in ["src/index.ts", "package.json", "tsconfig.json"]:
                self.assertIn(job, required(classify(f"packages/{package}/{suffix}")))
        for path in ["packages/ui/stories/button.tsx", "packages/theme/README.md", "core/backend/internal/system/x.go"]:
            self.assertNotIn(job, required(classify(path)))

    def test_protected_health_matrix(self):
        verify = runpy.run_path(str(Path(__file__).with_name("storage-health-report.py")))["verify"]
        specs = [
            {"title": title + theme, "tests": [
                {"projectName": project, "expectedStatus": "passed", "status": "expected",
                 "results": [{"status": "passed"}]}]}
            for title in ("Protected drive health ", "Protected UPS evidence ", "Protected storage backing ")
            for project in ("compact", "desktop") for theme in ("dark", "light")
        ]
        verify({"specs": specs, "errors": []})
        for partial in [specs[:4], specs[:8], specs[4:], specs[:-1], specs + [specs[-1]]]:
            with self.assertRaises(ValueError):
                verify({"specs": partial, "errors": []})
        for outcomes in [("skipped",), ("failed", "passed"), ("passed", "passed")]:
            specs[-1]["tests"][0]["results"] = [{"status": status} for status in outcomes]
            with self.assertRaises(ValueError):
                verify({"specs": specs, "errors": []})

    def test_protected_power(self):
        for path in ["core/backend/internal/upshealth/normalize.go",
                     "core/backend/internal/upshealth/normalize_test.go",
                     "core/backend/internal/system/ups_capture.go",
                     "core/backend/internal/system/ups_capture_test.go",
                     "core/backend/internal/api/ups.go", "core/backend/internal/api/ups_test.go",
                     "core/backend/internal/system/ups.go", "core/backend/internal/system/ups_test.go",
                     "core/backend/internal/platform/power_contract_test.go",
                     "core/frontend/tests/power-contract.ts", "core/frontend/tests/power-contract.spec.ts",
                     "core/frontend/tests/settings-power.ts",
                     "core/frontend/tests/settings-friendly-ux.spec.ts",
                     "core/frontend/src/entities/system/index.ts",
                     "core/frontend/src/entities/system/power.ts",
                     "core/frontend/src/entities/system/power.test.ts",
                     "core/frontend/src/widgets/settings-shell/PowerEvidence.tsx",
                     "core/frontend/src/widgets/settings-shell/SystemSettings.tsx"]:
            with self.subTest(path=path):
                self.assertIn("storage-health.yml/health", required(classify(path)))

    def test_protected_storage_health(self):
        job = "storage-health.yml/health"
        for path in [
            "scripts/ci/storage-health.sh", "scripts/ci/storage-health.config.ts",
            "scripts/ci/storage-health-report.py", "core/backend/cmd/cloud-core/main.go",
            "core/backend/internal/diskhealth/normalize.go", "core/backend/internal/diskhealth/normalize_test.go",
            "core/backend/internal/system/health_capture.go", "core/backend/internal/system/health_linux.go",
            "core/backend/internal/system/health_linux_test.go", "core/backend/internal/system/inventory.go",
            "core/backend/internal/system/inventory_linux.go", "core/backend/internal/system/provider_linux.go",
            "core/backend/internal/system/service.go", "core/backend/internal/api/api.go",
            "core/backend/internal/api/device_health.go", "core/backend/internal/api/device_health_test.go",
            "core/backend/internal/api/health_capture_test.go", "core/backend/internal/platform/http.go",
            "core/backend/internal/platform/storage_health_contract_test.go",
            "core/backend/internal/platform/jellyfin_test.go", "core/backend/internal/auth/auth.go",
            "core/backend/internal/auth/generation.go", "core/backend/internal/database/database.go",
            "core/backend/migrations/007_session_generation.sql", "core/backend/migrations/migrations.go",
            "core/frontend/tests/storage-backing.ts", "core/frontend/src/entities/storage/backing.ts",
            "core/frontend/src/widgets/settings-shell/StoragePaths.tsx",
            "core/frontend/tests/storage-health-contract.ts", "core/frontend/tests/storage-health.ts",
            "core/frontend/tests/storage-overview.spec.ts", "core/frontend/tests/helpers.ts",
            "core/frontend/playwright.config.ts", "core/frontend/src/entities/storage/devices.ts",
            "core/frontend/src/entities/storage/health.ts", "core/frontend/src/entities/storage/health.test.ts",
            "core/frontend/src/entities/storage/index.ts", "core/frontend/src/shared/api/client.ts",
            "core/frontend/src/widgets/settings-shell/DeviceHealth.tsx",
            "core/frontend/src/widgets/settings-shell/DeviceHealth.test.tsx",
            "core/frontend/src/widgets/settings-shell/StorageInventory.tsx",
            "core/frontend/src/widgets/settings-shell/StorageSettings.tsx",
            "core/frontend/src/widgets/settings-shell/SettingsApp.tsx",
            "go.work", "go.work.sum", "core/backend/go.mod", "core/backend/go.sum",
            "package.json", "package-lock.json", ".npmrc", "core/frontend/package.json",
            "core/frontend/tsconfig.node.json", "core/frontend/vite.config.ts", "core/frontend/index.html",
            "packages/tooling/bin/build.mjs", "packages/theme/styles/theme.css", "packages/ui/src/index.ts",
        ]:
            with self.subTest(path=path):
                self.assertIn(job, required(classify(path)))
        for path in ["core/frontend/tests/store-recipes.spec.ts", "core/backend/internal/system/core_update_plan.go",
                     "apps/files/frontend/index.html", "docs/health.md"]:
            self.assertNotIn(job, required(classify(path)))
        with self.assertRaises(ValueError):
            plan.verify(classify("scripts/ci/storage-health.sh"), [])

    def test_multiple(self):
        paths = ["apps/files/frontend/new.ts", "apps/backup/backend/a.go", "core/backend/internal/system/x.go"]
        result = classify(*paths)
        self.assertEqual(result, classify(*reversed(paths)))
        self.assertEqual(required(result), ["backup-smoke.yml/runner-tests", "core-backend.yml/native",
                                            "files-frontend.yml/files", "snapshot-bridge.yml/snapshot", "storage-frontend.yml/frontend"])

    def test_store_browser_route(self):
        workflows = plan.ROOT / ".github/workflows"
        oci = (workflows / "oci-frontend.yml").read_text()
        core = (workflows / "core-containers-frontend.yml").read_text()
        marker = "      - name: OCI and Store browser regression"
        command = ("npm run visual:test -w @usecloud/core-frontend -- "
                   "tests/store-oci-install.spec.ts tests/store-oci-management.spec.ts "
                   "tests/store-oci-registry-error.spec.ts tests/store-discovery.spec.ts "
                   "tests/store-updates.spec.ts tests/store-update-reconcile.spec.ts "
                   "--project=compact --project=desktop --workers=2")
        self.assertIn("branches: [feat/oci-installation]", oci)
        self.assertIn("branches: [main]", core.split("  pull_request:")[0])
        for workflow, guard in [
            (oci, "github.event_name == 'push'"),
            (core, "github.event_name == 'pull_request' && steps.route.outputs.store == 'true'"),
        ]:
            self.assertEqual(workflow.count("tests/store-oci-install.spec.ts"), 1)
            step = workflow.split(marker)[1].split("\n      - name:")[0]
            self.assertIn("        if: " + guard + "\n", step)
            self.assertEqual(" ".join(step.split("run: >-")[1].split()), command)
        self.assertIn('patterns = plan.load_checks()["oci-frontend.yml"]["paths"]', core)
        self.assertIn("any(plan.matches(pattern, path) for path in paths for pattern in patterns)", core)
        self.assertLess(core.index(marker), core.index("name: Preserve Store failure"))
        self.assertLess(core.index("name: Preserve Store failure"), core.index("name: Run Containers"))
        self.assertIn("!cancelled() && (steps.store.outcome == 'failure'", core)
        self.assertNotIn("continue-on-error", core)
        for path, expected in [
            ("core/frontend/tests/settings-friendly-ux.spec.ts", True),
            ("core/frontend/tests/control-center-honest-status.spec.ts", True),
            ("core/frontend/tests/store-updates.spec.ts", True),
            (".npmrc", True), (".github/workflows/oci-frontend.yml", True),
            ("package.json", True), ("package-lock.json", True), ("packages/ui/button.ts", True),
            ("apps/containers/frontend/src/main.tsx", False),
            (".github/workflows/core-containers-frontend.yml", False),
        ]:
            with self.subTest(path=path):
                jobs = required(classify(path))
                self.assertIn("core-containers-frontend.yml/browser", jobs)
                self.assertEqual("oci-frontend.yml/frontend" in jobs, expected)

    def test_store_inbox(self):
        path = "tests/store-inbox.spec.ts"
        jobs = required(classify("core/frontend/" + path))
        self.assertIn("oci-frontend.yml/frontend", jobs)
        self.assertIn("storage-frontend.yml/frontend", jobs)
        workflow = (plan.ROOT / ".github/workflows/storage-frontend.yml").read_text()
        launcher = "        run: >-\n          npm run visual:test -w @usecloud/core-frontend --\n"
        selectors = [block.splitlines()[0].split() for block in workflow.split(launcher)[1:]]
        self.assertTrue(any(path in args and "tests/store-install-decision.spec.ts" in args
                            for args in selectors))

    def test_store_guided_setup(self):
        path = "tests/store-guided-setup.spec.ts"
        jobs = required(classify("core/frontend/" + path))
        self.assertIn("oci-frontend.yml/frontend", jobs)
        self.assertIn("storage-frontend.yml/frontend", jobs)
        workflow = (plan.ROOT / ".github/workflows/storage-frontend.yml").read_text()
        launcher = "        run: >-\n          npm run visual:test -w @usecloud/core-frontend --\n"
        selectors = [block.splitlines()[0].split() for block in workflow.split(launcher)[1:]]
        self.assertTrue(any(path in args and "tests/store-profile-preview.spec.ts" in args
                            for args in selectors))

    def test_shared(self):
        result = classify("packages/manifest/testdata/oci-config.json")
        self.assertEqual(required(result), [
            "backup-frontend.yml/frontend", "compose-frontend.yml/preview", "core-backend.yml/native",
            "core-containers-frontend.yml/browser", "files-frontend.yml/files",
            "oci-frontend.yml/frontend", "storage-frontend.yml/frontend"])
        self.assertEqual(result["gaps"], [])
        for path in ["packages/manifest/schema/app-v1.json", "packages/manifest/src/index.ts"]:
            self.assertEqual(required(classify(path)), sorted(required(result) + ["snapshot-bridge.yml/snapshot", "storage-health.yml/health", "store-archive-contract.yml/archive"]))
            self.assertEqual(classify(path)["gaps"], [])
        self.assertEqual(required(classify("core/backend/internal/manifest/manifest.go")),
                         ["core-backend.yml/native", "files-backend.yml/native", "snapshot-bridge.yml/snapshot", "storage-frontend.yml/frontend"])
        self.assertEqual(required(classify("examples/hello-app/manifest.yaml")), ["storage-frontend.yml/frontend"])
        self.assertEqual(required(classify("apps/containers/manifest/manifest.yaml")),
                         ["core-containers-frontend.yml/browser", "storage-frontend.yml/frontend"])
        self.assertEqual(required(classify("apps/files/manifest/manifest.yaml")),
                         ["core-backend.yml/native", "files-backend.yml/native", "snapshot-bridge.yml/snapshot", "storage-frontend.yml/frontend"])
        self.assertEqual(required(classify("scripts/ci/contracts.py")),
                         ["core-backend.yml/native", "storage-frontend.yml/frontend"])
        self.assertEqual(required(classify("scripts/ci/core-contracts.sh")), ["core-backend.yml/native"])
        for path in ("scripts/core-beta.py", "scripts/core-beta-test.py"):
            self.assertEqual(required(classify(path)), ["core-backend.yml/native"])

    def test_core(self):
        for path in ["internal/database/db.go", "cmd/cloud-core/main.go", "internal/platform/x.go",
                     "internal/platform/github_preview.go", "migrations/001.sql"]:
            result = classify("core/backend/" + path)
            jobs = ["core-backend.yml/native"]
            if path.startswith(("migrations/", "internal/database/")):
                jobs.append("snapshot-bridge.yml/snapshot")
            if path == "cmd/cloud-core/main.go" or path.startswith("migrations/"):
                jobs.append("storage-health.yml/health")
            if path.startswith("migrations/"):
                jobs.append("store-archive-contract.yml/archive")
            self.assertEqual(required(result), jobs)
            self.assertEqual(result["gaps"], [])
        for area in ["auth", "gateway"]:
            result = classify(f"core/backend/internal/{area}/sample.go")
            self.assertEqual(required(result), ["core-backend.yml/native", "files-backend.yml/native", "snapshot-bridge.yml/snapshot"])
            self.assertEqual(result["gaps"], [])

    def test_trigger_gaps(self):
        cli = classify("core/backend/cmd/usecloud/main.go")
        self.assertEqual(required(cli), ["core-backend.yml/native"])
        self.assertEqual(cli["gaps"], ["core:compile-vet-only"])
        self.assertEqual(classify("core/backend/internal/registry/registry.go")["gaps"],
                         ["core:registry-suite-not-proven"])
        self.assertEqual(classify("apps/containers/backend/example.go")["gaps"],
                         ["containers:backend-not-proven"])
        for missing in ("storage-frontend.yml", "core-backend.yml"):
            incomplete = {k: v for k, v in CHECKS.items() if k != missing}
            self.assertTrue(plan.classify(["packages/manifest/src/index.ts"], incomplete)["gaps"])
        self.assertFalse(plan.matches("scripts/core-*.py", "scripts/core-build/helper.py"))
        self.assertTrue(plan.matches("scripts/core-*.py", "scripts/core-build.py"))
        self.assertTrue(classify(*(f"docs/{i}" for i in range(301)))["gaps"])

    def test_unclassified(self):
        for paths in [[], ["docs/a", "docs/a"], ["docs/a", "new-service/x"], ["apps/other/app"],
                      ["packages/unknown/x"], ["docs/../x"], ["docs/a\nfile"], ["/x"]]:
            with self.assertRaises(ValueError):
                classify(*paths)

    def test_drift(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in (".github/workflows", "scripts/ci"):
                shutil.copytree(plan.ROOT / folder, root / folder)
            workflows = root / ".github/workflows"
            extra = workflows / "new.yaml"
            extra.touch()
            with self.assertRaisesRegex(ValueError, "inventory drift"):
                plan.load_checks(root)
            extra.unlink()
            (workflows / "backup-smoke.yml").write_text("changed")
            with self.assertRaisesRegex(ValueError, "workflow drift"):
                plan.load_checks(root)


class Evidence(unittest.TestCase):
    def setUp(self):
        self.result = {**IDENTITY, **classify("apps/files/frontend/a")}
        self.rows = [dict(**IDENTITY, check=key, event="pull_request", status="completed",
                          conclusion="success", run_id=i, attempt=1, job_id=i+42)
                     for i, key in enumerate(required(self.result), 1)]

    def test_exact(self):
        self.assertEqual(plan.verify(self.result, self.rows[::-1]), "MATCHED")

    def test_missing_and_reused(self):
        for rows in [[], self.rows[:1], self.rows*2, [self.rows[0], dict(self.rows[1], run_id=1)]]:
            with self.assertRaises(ValueError):
                plan.verify(self.result, rows)
        with self.assertRaises(ValueError):
            plan.verify(classify("apps/backup/manifest/README.md"), [])

    def test_wrong_evidence(self):
        for delta in [dict(base="d"*40), dict(head="e"*40), dict(merge="f"*40), dict(repository="elsewhere"),
                      dict(pr=1), dict(check="frontend"), dict(attempt=True), dict(job_id=0),
                      dict(event="push"), dict(status="queued"), dict(conclusion="skipped"),
                      dict(conclusion="cancelled"), dict(conclusion="failure"), dict(conclusion=None)]:
            with self.assertRaises(ValueError):
                plan.verify(self.result, [dict(self.rows[0], **delta), self.rows[1]])
        with self.assertRaises(ValueError):
            json.loads('{"pr": 5, "pr": 7}', object_pairs_hook=plan.unique)


class EntryPoint(unittest.TestCase):
    def test_rename_delete_and_base_only_change(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            env = dict(os.environ, GITHUB_STEP_SUMMARY=str(root / "summary"))
            for name in ("GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"):
                env.pop(name, None)

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, env=env, text=True).strip()

            git("init", "-q", "-b", "main")
            git("config", "user.name", "Synthetic")
            git("config", "user.email", "fixture@example.invalid")
            old = root / "apps/files/frontend/old.ts"
            deleted = root / "apps/backup/backend/old.go"
            new = root / "docs/new file.md"
            for path in (old, deleted):
                path.parent.mkdir(parents=True)
                path.write_text(path.name)
            git("add", ".")
            git("commit", "-qm", "fixture")
            git("checkout", "-qb", "topic")
            new.parent.mkdir()
            old.rename(new)
            deleted.unlink()
            # A pure rename is resolved by object ID. An unmatched addition
            # alongside a deletion also exercises inexact rename detection.
            added = old.with_name("added.ts")
            added.write_text("new.ts")
            git("add", "-A")
            git("commit", "-qm", "move")
            head = git("rev-parse", "HEAD")
            blob = git("rev-parse", "HEAD:apps/files/frontend/added.ts")
            git("checkout", "-q", "main")
            (root / "not-on-topic").touch()
            git("add", ".")
            git("commit", "-qm", "base only")
            base = git("rev-parse", "HEAD")
            git("merge", "--no-ff", "-qm", "fixture merge", "topic")
            cmd = [sys.executable, "-I", str(plan.ROOT / "scripts/ci/plan.py"),
                   "--pr", "777", "--base", base, "--head", head]
            output = subprocess.check_output(cmd, cwd=root, env=env, text=True)
            expected = dict(IDENTITY, base=base, head=head, merge=git("rev-parse", "HEAD"))
            expected.update(classify("apps/files/frontend/old.ts", "apps/backup/backend/old.go",
                                     "docs/new file.md", "apps/files/frontend/added.ts"))
            self.assertEqual(output, json.dumps(expected, sort_keys=True, indent=2) + "\n")
            self.assertIn(output, (root / "summary").read_text())
            # Reproduce the workflow's shallow sparse checkout, including
            # a topic behind main, deleted paths and an unrelated ref.
            git("config", "uploadpack.allowFilter", "true")
            git("tag", "unrelated", base)
            with TemporaryDirectory() as checkout:
                def local(*args):
                    return subprocess.check_output(["git", *args], cwd=checkout, env=env, text=True).strip()

                local("init", "-q")
                local("remote", "add", "origin", root.as_uri())
                local("config", "remote.origin.promisor", "true")
                local("config", "remote.origin.partialclonefilter", "blob:none")
                merge = expected["merge"]
                local("fetch", "-q", "--no-tags", "--depth=1", "--filter=blob:none", "origin", merge)
                local("sparse-checkout", "set", "--no-cone", "/.github/workflows/", "/scripts/ci/")
                local("checkout", "-q", "--detach", merge)
                self.assertFalse((Path(checkout) / "docs/new file.md").exists())
                self.assertNotEqual(subprocess.run(cmd, cwd=checkout, env=env, capture_output=True).returncode, 0)
                workflow = (plan.ROOT / ".github/workflows/pr-plan.yml").read_text()
                step = workflow.split("Complete only the event merge ancestry\n        run: |\n")[1].split("\n      - name:")[0]
                def complete(sha):
                    return subprocess.run(["bash", "-ec", step], cwd=checkout, capture_output=True,
                                          env=dict(env, GITHUB_SHA=sha))

                self.assertNotEqual(complete(head).returncode, 0)
                self.assertEqual(local("rev-parse", "--is-shallow-repository"), "true")
                done = complete(merge)
                self.assertEqual(done.returncode, 0, done.stderr)
                self.assertEqual(local("for-each-ref"), "")
                local("config", "diff.renames", "true")
                env = dict(env, GIT_ALLOW_PROTOCOL="")

                def assert_missing():
                    objects = local("rev-list", "--objects", "--missing=print", merge)
                    self.assertIn("?" + blob, objects.splitlines())

                assert_missing()
                self.assertEqual(subprocess.check_output(cmd, cwd=checkout, env=env, text=True), output)
                swapped = cmd[:-4] + ["--base", head, "--head", base]
                rejected = subprocess.run(swapped, cwd=checkout, env=env, capture_output=True, text=True)
                self.assertNotEqual(rejected.returncode, 0)
                self.assertIn("merge parents", rejected.stderr)
                assert_missing()

            evidence = root / "results.json"
            rows = [dict(**{k: expected[k] for k in IDENTITY}, event="pull_request", check=key,
                         status="completed", conclusion="success", attempt=1, run_id=i, job_id=i+10)
                    for i, key in enumerate(required(expected), 1)]
            evidence.write_text(json.dumps(rows))
            verify_cmd = cmd + ["--evidence", str(evidence)]
            checked = subprocess.check_output(verify_cmd, cwd=root, env=env, text=True)
            self.assertEqual(json.loads(checked)["evidence"], "MATCHED")
            rows[-1]["conclusion"] = "skipped"
            evidence.write_text(json.dumps(rows))
            rejected = subprocess.run(verify_cmd, cwd=root, env=env, capture_output=True, text=True)
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn("job did not succeed", rejected.stderr)
            cmd[6] = git("rev-parse", "HEAD~2")
            stale = subprocess.run(cmd, cwd=root, env=env, capture_output=True, text=True)
            self.assertNotEqual(stale.returncode, 0)
            self.assertIn("merge parents", stale.stderr)
