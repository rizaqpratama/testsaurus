---
sidebar_position: 8
title: Account Settings and Admin Pages
---

# Account Settings and Admin Pages

Testsaurus includes both user-level settings and admin-only pages outside any single project.

## Account Settings

The global **Settings** page is available from the sidebar.

It currently includes:

- your profile summary from Auth0
- dark mode toggle
- Jira integration settings
- Confluence integration settings

Use this page when a feature depends on your own external credentials, especially Jira posting and Confluence-backed knowledge workflows.

## Admin Pages

SuperAdmins can also access:

- **Users**
- **Roles**

These pages are intended for platform administration rather than day-to-day testing.

Use them to:

- review user access across the workspace
- manage role definitions
- support permission changes for project teams

## Troubleshooting Access

If you cannot see an admin page or project configuration page:

- confirm you are logged in with the expected account
- check whether your account is a SuperAdmin
- verify that your project role includes the scopes needed for the action
