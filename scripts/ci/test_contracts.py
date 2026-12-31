from contextlib import redirect_stdout
import io
import unittest

import contracts


class ContractEvidence(unittest.TestCase):
    def setUp(self):
        self.go = []
        for package, name in sorted(contracts.REQUIRED):
            pkg = "usecloudos/backend/" + package
            self.go.append(dict(Action="pass", Package=pkg, Test=name))
        for package in sorted({r["Package"] for r in self.go}):
            self.go.append(dict(Action="pass", Package=package))
        self.cases = [{"valid": True}, {}]
        self.assertions = [
            dict(status="passed", title="validates independent Containers and Hello manifests"),
            dict(status="passed", title="shares configured OCI admission vectors with Core and the standalone schema"),
        ]
        self.report = dict(success=True, numTotalTests=2, testResults=[dict(assertionResults=self.assertions)])

    def test_success_with_explicit_exclusions(self):
        self.go.append(dict(Action="skip", Package="usecloudos/backend/internal/buildinfo",
                            Test="TestLiveFixturePackageIdentity"))
        output = io.StringIO()
        with redirect_stdout(output):
            contracts.check_go(self.go)
            contracts.check_manifest(self.report, self.cases)
        self.assertIn("NOT RUN", output.getvalue())

    def test_database_skip_or_omission_is_fatal(self):
        for event in self.go:
            if "Test" in event and event["Package"].endswith(("/database", "/platform")):
                with self.assertRaises(ValueError):
                    contracts.check_go([row for row in self.go if row != event])
                with self.assertRaises(ValueError):
                    contracts.check_go([dict(row, Action="skip") if row == event else row for row in self.go])

    def test_failed_or_truncated_package(self):
        with self.assertRaises(ValueError):
            contracts.check_go(self.go[:-1])
        with self.assertRaises(ValueError):
            contracts.check_go(self.go + [dict(Action="fail", Package="other")])

    def test_manifest_requires_shared_assertion_and_both_directions(self):
        for cases in [[], [{}], [{"valid": True}], [{"valid": True}, {"valid": "false"}]]:
            with self.assertRaises(ValueError):
                contracts.check_manifest(self.report, cases)
        self.assertions[1]["status"] = "pending"
        with self.assertRaises(ValueError):
            contracts.check_manifest(self.report, self.cases)
        self.assertions.pop()
        self.report["numTotalTests"] = 1
        with self.assertRaises(ValueError):
            contracts.check_manifest(self.report, self.cases)

    def test_duplicate_go_test_pass(self):
        with self.assertRaisesRegex(ValueError, "Repeated terminal"):
            contracts.check_go([self.go[0], *self.go])

    def test_duplicate_package_completion(self):
        with self.assertRaisesRegex(ValueError, "Repeated terminal"):
            contracts.check_go(self.go + [self.go[-1]])

    def test_contradictory_go_results_in_either_order(self):
        for event in [self.go[0], self.go[-1]]:
            for action in ("skip", "fail"):
                other = dict(event, Action=action)
                for events in [[other, *self.go], [*self.go, other]]:
                    with self.subTest(action=action, test=event.get("Test")), redirect_stdout(io.StringIO()):
                        with self.assertRaises(ValueError):
                            contracts.check_go(events)

    def test_go_subtests_and_output_have_distinct_identities(self):
        parent = self.go[0]
        child = dict(parent, Test=parent["Test"] + "/nested")
        events = [dict(parent, Action="run"), dict(child, Action="run"),
                  dict(child, Action="pause"), dict(child, Action="cont"),
                  dict(child, Action="output"), dict(child, Action="output"), child]
        with redirect_stdout(io.StringIO()):
            contracts.check_go(events + self.go)
        with self.assertRaises(ValueError):
            contracts.check_go(events + self.go[1:])

    def test_duplicate_manifest_assertion_even_with_consistent_count(self):
        self.report["numTotalTests"] += 1
        for status in ("passed", "failed", "pending"):
            extra = dict(self.assertions[0], status=status)
            self.report["testResults"] = [dict(assertionResults=self.assertions),
                                          dict(assertionResults=[extra])]
            with self.subTest(status=status), self.assertRaises(ValueError):
                contracts.check_manifest(self.report, self.cases)

    def test_family_failure_diagnostics_are_allowlisted(self):
        name = "TestFamilyEffectivePermissions/folder_rights"
        case = next(row for row in self.go if row.get("Test") == name)
        rest = [row for row in self.go if row != case]
        prefix = "    family_permissions_test.go:214: family-step "
        for message, expected in [
            ("socket-too-long status 0", "Family step: socket-too-long"),
            ("edit-upload status 403", "Family step: edit-upload, HTTP 403"),
            ("secret status 403", None),
            ("login status 999", None),
            ("login status 401 /private token", None),
            ("login status 401\nsecret", None),
        ]:
            output = dict(case, Action="output", Output=prefix + message + "\n")
            log = io.StringIO()
            with self.subTest(message=message), redirect_stdout(log), self.assertRaises(ValueError) as error:
                contracts.check_go(rest + [output, dict(case, Action="fail")])
            self.assertEqual(log.getvalue(), "")
            lines = str(error.exception).splitlines()
            self.assertIn("Failed: internal/platform " + name, lines)
            self.assertEqual([line for line in lines if line.startswith("Family step:")],
                             [expected] if expected else [])
            self.assertNotRegex(str(error.exception), "secret|private|token|999")
