---
sidebar_position: 4
title: AI Generation and AI Chat
---

# AI Generation and AI Chat

Testsaurus includes two related AI workflows:

- **Generation Profiles** for defining project-specific writing rules
- **AI Chat** for asking questions, generating proposals, and drafting updates

## Generation Profiles

Generation profiles store plain-language instructions that are injected into the AI prompt during generation.

![Generation Profiles](../.images/generation_profiles.png)

A profile can define things like:

- tone and wording conventions
- scenario structure expectations
- domain-specific terminology
- edge-case requirements
- folder-specific style hints

The page also includes an assistant that can draft guideline text for you.

## Generating Test Cases

The product currently supports AI-assisted generation from acceptance criteria and related prompts in the app.

The usual workflow is:

1. open the generation flow from the relevant page or modal
2. provide acceptance criteria, ticket context, or a prompt
3. choose a generation profile when one is available
4. review proposals and warnings
5. import approved test cases into the right folder

## AI Chat

The AI assistant panel is project-scoped and can be opened while you work inside the app.

Use it to:

- find relevant test cases
- ask coverage questions
- suggest new test cases
- propose updates to an existing test case
- draft a test run from the current project context
- reference product knowledge documents while answering

## What Makes Chat Useful

The chat panel keeps per-project sessions and can attach context such as:

- the active project
- the current page path
- the currently open test case
- related knowledge documents
- generated proposals awaiting your approval

## Feedback

AI responses support thumbs-up and thumbs-down feedback so teams can improve prompt quality and review patterns over time.

## Recommended Setup

For the best results:

- maintain at least one generation profile per project
- keep Product Knowledge current
- organize folders cleanly before importing AI-created cases
- review all proposals before saving them into your canonical suite
