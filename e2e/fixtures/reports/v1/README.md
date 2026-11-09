# Report fixture v1

`mixed.zip` contains JUnit and Allure results for Original checkout (passed) and
Report failure (failed), plus exact known text attachment bytes. `recovered.zip`
changes the second outcome to passed for a separate build, keeping the same UUIDs
to check that report data is scoped to its execution. No live provider is used.

Results use unique title fallback matching so archives do not depend on database
IDs. Reference/outline identity edge cases remain backend contract coverage.
Regenerate both checked-in archives with `python3 e2e/fixtures/reports/v1/build.py`.
Python is only a fixture-authoring dependency; test runtime reads the zip files.
