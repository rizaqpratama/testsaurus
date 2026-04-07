---
sidebar_position: 5
title: Test Runs
---

# Test Runs

Use **Test Runs** to group test cases into an execution cycle and track progress over time.

![Test Runs](../.images/test_runs.png)

## Test Run List

The list page shows all runs in the current project and provides a fast way to:

- create a **New Test Run**
- open a run for execution
- review run count and status
- delete obsolete runs

## Creating a Test Run

When creating a run, you select the test cases you want to include in the cycle.

Typical setup fields include:

- run name
- optional description
- selected test cases

This is a good place to create focused runs such as smoke, regression, or feature-specific validation.

## Executing a Run

The run detail page is where testers record execution progress.

![Test Run Detail](../.images/test_run_detail.png)

Execution features include:

- per-test-case progress within the run
- pass, fail, skip, and related execution outcomes
- notes and artifacts for troubleshooting
- inherited background context from related folders
- navigation between run items during active testing

## Jira Posting

When Jira integration is configured and the user has the right permissions, completed run results can be posted back to Jira.

If the Jira action is missing, verify:

- your account integration is configured in **Settings**
- the project or run is linked as expected
- your role includes the required execution scopes

## Good Run Design

Runs are easier to maintain when they are:

- small enough to finish in one testing cycle
- clearly named
- tied to a release, sprint, feature, or risk area
- cleaned up when superseded by newer runs
