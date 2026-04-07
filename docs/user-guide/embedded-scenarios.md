---
sidebar_position: 3
title: Embedded Scenarios
---

# Embedded Scenarios

Embedded Scenarios let you store reusable Gherkin step sequences that can be called from other test cases.

![Embedded Scenarios](../.images/embedded_scenarios.png)

## What They Are For

Use an embedded scenario when the same setup or workflow appears in many test cases, such as:

- logging in as a known role
- navigating to a repeated starting state
- preparing shared data before a feature-specific check

## How They Work

Embedded scenarios are managed from the **Embedded Scenarios** page and referenced with:

`When call("Scenario Name")`

Key behaviors:

- they are reusable snippets, not standalone execution plans
- the list page shows status, priority, and step count
- deleting an embedded scenario can leave calling test cases with a missing reference

## Typical Workflow

1. Open **Embedded Scenarios** from the project sidebar.
2. Click **New Embedded Scenario**.
3. Give it a clear title that teams can recognize in `call(...)`.
4. Save the Gherkin steps.
5. Reference it from standard test cases where repeated setup would otherwise be duplicated.

## Naming Guidance

Choose names that describe intent instead of implementation details. For example:

- `Admin logs in`
- `User has active subscription`
- `Checkout is prefilled`

That keeps the calling test cases readable and reduces churn when step details change later.
