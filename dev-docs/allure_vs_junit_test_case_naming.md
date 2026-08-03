# Test Case Naming Comparison: JUnit XML vs Allure Results

## Overview

This document compares how test case names are represented in JUnit XML reports versus Allure result JSON files. The analysis is based on 11 test cases across 3 test suites.

## Naming Format Comparison

| # | JUnit XML Name | Allure JSON Name |
|---|----------------|------------------|
| 1 | `test_datatable_demo_with_list_parser` | Datatable demo with list parser |
| 2 | `test_datatable_demo_with_object_parser` | Datatable demo with object parser |
| 3 | `test_datatable_demo_for_scenario_outline__name[John Doe-30-1234567890-john.doe@example.com-123 Main St-Apt 101-New York-USA-false]` | Datatable demo for scenario outline - John Doe |
| 4 | `test_datatable_demo_for_scenario_outline__name[Jane Smith-25-0987654321-jane.smith@example.com-456 Elm St--Los Angeles-USA-true]` | Datatable demo for scenario outline - Jane Smith |
| 5 | `test_datatable_demo_for_scenario_outline_with_special_characters__name[John Doe!-30-123456-7890-john.doe@example.com-123-Main St-Apt#101-New York?-USA(US)-false]` | Datatable demo for scenario outline with special characters - John Doe! |
| 6 | `test_datatable_demo_for_scenario_outline_with_special_characters__name[Jane Smith-25-098765-4321-jane.smith@example.com-456 Elm St-No. 4-6-Los Angeles-USA-true]` | Datatable demo for scenario outline with special characters - Jane Smith |
| 7 | `test_order_create__normal` | Order create - normal |
| 8 | `test_order_create__normal_no_pickup` | Order create - normal no pickup |
| 9 | `test_order_create__return` | Order create - return |
| 10 | `test_demo__search_order__happy_flow` | Demo - Search order - happy flow |
| 11 | `test_demo__search_order__no_pickup` | Demo - Search order - no pickup |

## Transformation Rules

The following rules describe how JUnit names are transformed into Allure names:

| Rule | JUnit Format | Allure Format |
|------|--------------|---------------|
| Prefix | `test_` included | Removed |
| Single underscore | `_` | Space |
| Double underscore | `__` | ` - ` |
| Case | snake_case | Title Case |
| Parameterized data | Full datatable row in `[...]` | Only `<name>` variable value |

## Parameterized Test Name Issue

For scenario outline tests using data tables, JUnit and Allure handle naming differently.

### JUnit XML Behavior

JUnit appends the **entire datatable row** as the test name suffix inside square brackets. All column values are concatenated with hyphens (`-`) and there is **no column definition** included in the XML.

Example:
```
test_datatable_demo_for_scenario_outline__name[John Doe-30-1234567890-john.doe@example.com-123 Main St-Apt 101-New York-USA-false]
```

Without referencing the feature file, it is not possible to determine which value corresponds to which column.

### Allure JSON Behavior

Allure extracts only the value of the `<name>` variable and appends it to the scenario title. The full data table with column headers is preserved separately as a CSV attachment.

Example:
```
Datatable demo for scenario outline - John Doe
```

### Column Definition

The column definitions are not available in the JUnit XML. They can only be found in the Allure CSV data table attachments:

```
name, age, phone, email, address1, address2, city, country, is_married
```

## Conclusion

- All 11 test cases match 1:1 between JUnit and Allure reports.
- JUnit names use the raw Python function name with full parameterized data appended, making them difficult to read for data-driven tests.
- Allure names are human-readable, using title case and extracting only the `<name>` variable from parameterized data tables.
- JUnit XML does not include column definitions for parameterized tests. The Allure CSV attachments are required to identify the mapping between values and columns.
