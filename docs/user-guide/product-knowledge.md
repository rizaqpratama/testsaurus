---
sidebar_position: 6
title: Product Knowledge
---

# Product Knowledge

**Product Knowledge** stores project-specific documentation that the AI can retrieve while generating tests or answering chat questions.

![Product Knowledge](../.images/product_knowledge.png)

## Supported Inputs

You can add knowledge in three ways:

- paste plain text
- upload a `.txt`, `.md`, or `.pdf` file
- link a Confluence page URL

Each document can include a name and optional description so teammates understand why it exists.

## What Happens After Upload

After a document is added:

- it appears in the project knowledge list
- the content can be previewed in the UI
- it can be reindexed if the stored chunks need to be refreshed
- AI generation and chat can cite or use the retrieved content

## Good Content To Store Here

Useful examples include:

- product requirement documents
- acceptance criteria collections
- business rules and edge-case policies
- glossary and domain terminology
- workflow descriptions
- exported Confluence specs

## Why This Improves AI Output

Product Knowledge helps the AI ground its responses in your team's real material instead of only the current test suite.

That is especially useful when:

- new features are not yet fully covered by test cases
- domain language matters
- the same project has multiple teams or modules
- generation quality depends on policy or requirements detail
