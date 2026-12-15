"""Offline checks for the Core APT fixture checkpoint command."""

import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


FIXTURE_DIR = Path(__file__).resolve().parents[1] / "tests" / "system-debian"
CHECK = FIXTURE_DIR / "apt-registry-check.py"
EXPECTED = json.loads((FIXTURE_DIR / "apt-registry-fixture.json").read_text())


class RegistryCheckpointTest(unittest.TestCase):
    def run_check(self, *snapshots):
        with tempfile.TemporaryDirectory() as directory:
            files = []
            for idx, snapshot in enumerate(snapshots):
                path = Path(directory) / f"checkpoint-{idx}.json"
                path.write_text(json.dumps(snapshot, sort_keys=True))
                files.append(path)
            return subprocess.run(
                [sys.executable, "-I", str(CHECK), *files],
                capture_output=True, text=True, check=False, timeout=5,
            )

    def test_all_upgrade_and_downgrade_checkpoints_match(self):
        self.assertEqual(self.run_check(*[EXPECTED] * 5).returncode, 0)

    def test_seed_passes_sql_on_stdin(self):
        script = """
source "$1/apt-registry-checkpoints.sh"
psqlq() {
    [[ $# == 5 && $1 == -X && $2 == -v && $3 == ON_ERROR_STOP=1 &&
       $4 == -v && $5 == "registry_fixture=$(cat "$fixture_dir/apt-registry-fixture.json")" ]] ||
        return 99
    cmp - "$fixture_dir/apt-registry-seed.sql"
}
fixture_dir=$1
seed_apt_registry
"""
        run = subprocess.run(
            ["bash", "-c", script, "fixture", str(FIXTURE_DIR)],
            capture_output=True, text=True, check=False, timeout=5,
        )
        self.assertEqual(run.returncode, 0, run.stderr)

    def test_shared_guest_hook_propagates_capture_and_comparison_failures(self):
        script = """
source "$1/apt-registry-checkpoints.sh"
# Check exact arguments and stdin before supplying a synthetic PostgreSQL response.
psqlq() {
    [[ $# == 4 && $1 == -X && $2 == -v && $3 == ON_ERROR_STOP=1 && $4 == -At ]] ||
        return 99
    cmp - "$fixture_dir/apt-registry-snapshot.sql" || return 98
    [[ "$mode" != failed ]] || return 7
    cat "$input"
}
fixture_dir=$1
input=$2
mode=$3
check_apt_registry "$4"
"""
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "input.json"
            output = Path(directory) / "checkpoint.json"
            for state, mode, expected_exit in [
                (EXPECTED, "ok", 0),
                ({**EXPECTED, "app_permissions": []}, "ok", 1),
                (EXPECTED, "failed", 7),
            ]:
                with self.subTest(mode=mode, expected_exit=expected_exit):
                    source.write_text(json.dumps(state))
                    run = subprocess.run(
                        ["bash", "-c", script, "fixture", str(FIXTURE_DIR),
                         str(source), mode, str(output)],
                        capture_output=True, text=True, check=False, timeout=5,
                    )
                    self.assertEqual(run.returncode, expected_exit, run.stderr)

    def test_empty_baseline_cannot_pass(self):
        empty = {table: [] for table in EXPECTED}
        self.assertNotEqual(self.run_check(empty, empty).returncode, 0)

    def test_same_counts_cannot_hide_mutations(self):
        mutations = [
            ("installed_apps", "id", "replacement-example"),
            ("app_versions", "digest", "b" * 64),
            ("app_versions", "version", "9.0.0"),
            ("app_permissions", "granted", False),
            ("app_permissions", "permission", "storage.app-data"),
        ]
        for table, field, value in mutations:
            with self.subTest(table=table, field=field):
                changed = copy.deepcopy(EXPECTED)
                changed[table][0][field] = value
                run = self.run_check(EXPECTED, changed, EXPECTED)
                self.assertNotEqual(run.returncode, 0)
                self.assertIn(f"checkpoint-1.json: {table} differs", run.stderr)

    def test_missing_grant_or_snapshot_table_fails(self):
        for changed in ({**EXPECTED, "app_permissions": []},
                        {k: v for k, v in EXPECTED.items() if k != "app_permissions"}):
            with self.subTest(changed=changed):
                self.assertNotEqual(self.run_check(EXPECTED, changed).returncode, 0)


if __name__ == "__main__":
    unittest.main()
