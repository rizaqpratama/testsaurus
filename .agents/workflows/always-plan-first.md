---
description: Always show an implementation plan and wait for user approval before writing any code
---

# Always Plan First
**Ignore if using superpowers**

For **every** code change in this project — no matter how small — follow these steps:

1. Research the affected files and understand the current structure.
2. Write an `implementation_plan.md` artifact outlining:
   - What will change and why
   - Which files will be added / modified / deleted
   - Any open questions or trade-offs
3. Set `RequestFeedback = true` on the artifact and **stop**.
4. Wait for explicit user approval ("looks good", "go ahead", "approved", etc.) before writing any code.
5. Only after approval, proceed with implementation and track progress in `task.md`.

This rule applies to ALL feature additions, bug fixes, refactors, and UI changes — there are no exceptions based on task size.
