---
sidebar_position: 2
title: Test Cases and Folders
---

# Test Cases and Folders

Testsaurus organizes test cases in a folder tree. This gives teams a stable structure for features, domains, and reusable background context.

## Test Cases Page

The **Test Cases** page is the main index for your project content.

![Test Cases](../.images/test_cases.png)

From here you can:

- browse the folder tree and all test cases in the project
- open the **Import from Cucumber Studio** flow
- create a **New Test Case**
- expand folders from the page body or the left sidebar

## Folder Hierarchy

Folders are useful when you want to group tests by feature area, component, or workflow.

Important folder behaviors:

- folders can contain subfolders
- folders can contain inherited `Background:` Gherkin
- child test cases inherit parent folder background steps
- folder detail pages show subfolders and the test cases currently assigned there

![Folder Detail](../.images/folder_detail.png)

## Creating and Editing Test Cases

Each test case uses Gherkin content plus structured metadata.

![Test Case Detail](../.images/test_case_detail.png)

Common editing tasks:

- write or update scenario steps in the editor
- assign priority and status such as `draft`, `active`, or `deprecated`
- add tags for filtering and grouping
- review inherited background context from parent folders
- copy or share the test case link with other teammates

## References and Prefixes

Projects can define a test case reference prefix in **Project Settings**. When configured, test cases use IDs like `AUTH-1` instead of a generic sequence.

This is useful when:

- your team wants readable references in Jira comments
- you align test cases with a product area or squad name
- multiple projects are managed by the same QA team

## Importing Existing Content

The current app includes a temporary **Cucumber Studio** import page.

Use it to:

- connect to a Cucumber Studio project and optional starting folder
- browse external folders and scenarios
- select scenarios for import
- map them into a Testsaurus folder before creating local test cases

## Best Practice

Keep the folder tree focused on business domains, not short-lived sprint tasks. That makes background inheritance, AI suggestions, and navigation more reliable over time.
