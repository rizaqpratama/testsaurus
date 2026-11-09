"""Regenerate deterministic local report fixtures; Python is not needed at test runtime."""
import json
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement, tostring
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).parent
SCENARIOS = [
    ("11111111-1111-4111-8111-111111111111", "Original checkout"),
    ("22222222-2222-4222-8222-222222222222", "Report failure"),
]

for recovered in (False, True):
    files = {"payment-log.txt": (ROOT / "payment-log.txt").read_bytes()}
    suite = Element("testsuite", name="Checkout", tests="2", failures="0" if recovered else "1")
    for index, (uuid, name) in enumerate(SCENARIOS):
        failed = index == 1 and not recovered
        status = "failed" if failed else "passed"
        case = SubElement(suite, "testcase", name=name, classname="e2e.checkout", time="0.3")
        if failed:
            SubElement(case, "failure", message="Card was declined").text = "Fixture decline at payment step"
        result = {
            "uuid": uuid, "historyId": f"fixture-v1-{index}", "name": name,
            "fullName": f"e2e.checkout.{name}", "status": status,
            "stage": "finished", "start": 1700000000000 + index * 300,
            "stop": 1700000000300 + index * 300,
            "statusDetails": {"message": "Card was declined"} if failed else {},
            "labels": [
                {"name": "parentSuite", "value": "E2E Reports"},
                {"name": "suite", "value": "Checkout"},
                {"name": "subSuite", "value": "Payments"},
                {"name": "epic", "value": "Checkout"},
                {"name": "feature", "value": "Payments"},
                {"name": "story", "value": "Cards"},
                {"name": "package", "value": "e2e.checkout"},
                {"name": "tag", "value": "fixture-v1"},
            ],
            "parameters": [],
            "steps": [{"name": "Given a cart", "status": "passed"},
                      {"name": "When I pay", "status": status}],
            "attachments": [{"name": "payment-log.txt", "source": "payment-log.txt", "type": "text/plain"}] if index == 1 else [],
        }
        files[f"{uuid}-result.json"] = json.dumps(result, sort_keys=True).encode()
    files["junit.xml"] = tostring(suite, encoding="utf-8", xml_declaration=True)
    with ZipFile(ROOT / ("recovered.zip" if recovered else "mixed.zip"), "w") as archive:
        for name, content in sorted(files.items()):
            info = ZipInfo(name, (2020, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            archive.writestr(info, content)
