# task.md

## Completed
- Removed MiniMax as a supported LLM provider across shared types, backend provider registry, and backend model factory logic.
- Removed MiniMax-specific secret field usage (`minimaxGroupId`) from backend DTO/service flows.
- Removed MiniMax-specific API typings and UI form fields/validation from frontend admin and personal LLM model pages.
- Removed MiniMax environment variable examples from root and backend `.env.example` files.

## Verification
- `rg -n "minimax|MiniMax|MINIMAX" backend shared frontend .env.example backend/.env.example` returns no matches.
- Backend build passes: `npm.cmd run build --workspace=backend`.

## Notes
- Existing persisted model cards with provider value `minimax` are now unsupported and should be migrated/deleted if present.
