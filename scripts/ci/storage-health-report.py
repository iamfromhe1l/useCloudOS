"""Require each protected Storage profile exactly once, including its Go PASS."""
import json
from pathlib import Path
import sys


def cases(suite):
    for spec in suite.get("specs", []):
        for test in spec["tests"]:
            if (test["expectedStatus"] != "passed" or test["status"] != "expected"
                    or len(test["results"]) != 1 or test["results"][0]["status"] != "passed"):
                raise ValueError(f"Unconfirmed protected run: {spec['title']}")
            yield test["projectName"], spec["title"]
    for child in suite.get("suites", []):
        yield from cases(child)


def verify(report):
    expected = [(project, "Protected drive health " + theme)
                for project in ("compact", "desktop") for theme in ("dark", "light")]
    if report["errors"] or sorted(cases(report)) != expected:
        raise ValueError("Missing, duplicate or unexpected protected Storage scenario")


if __name__ == "__main__":
    verify(json.loads(Path(sys.argv[1]).read_text(encoding="utf8")))
    print("Protected Storage: 4/4 Chromium profiles passed with authenticated Go responses")
