# Phase 4 — dummy Testsaurus test cases (api mode POC)
#
# Import via Cucumber import, or create two manual test cases with these refIds.
# Runner selection uses refId + automation feature tags (@POC-1, @POC-3 in oc.feature).
# Gherkin here is intentionally minimal; execution happens in the automation repo.

@api @oc
Feature: Phase 4 dummy — P0 job bucket

  @POC-1
  Scenario: Phase4 P0 — order create smoke (dummy title)
    Given a placeholder step for phase four P0 documentation

@api @oc
Feature: Phase 4 dummy — P2 job bucket

  @POC-3
  Scenario: Phase4 P2 — order return smoke (dummy title)
    Given a placeholder step for phase four P2 documentation
