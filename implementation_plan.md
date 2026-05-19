# implementation_plan.md

RequestFeedback = true

## Goal
Remove native MiniMax provider support, since anthropic-compatible API can be used instead.

## Scope
Remove MiniMax as a selectable/stored provider across shared types, backend model factory logic, and frontend model-card UI/forms.

## Planned changes
1. Shared provider enum
- Update `shared/src/index.ts` provider list to remove `minimax`.

2. Backend provider definitions + factory
- Update `backend/src/llm-model-cards/llm-provider.ts` to remove `minimax`.
- Update `backend/src/llm-model-cards/llm-chat-model.factory.ts`:
  - Remove `ChatMinimax` import and both `case 'minimax'` branches.
  - Remove `minimaxGroupId` handling from local secret typing + method signatures.

3. Backend DTO/service cleanup
- Remove MiniMax group-id fields/usages in model-card create/update flows:
  - `backend/src/llm-model-cards/dto/create-llm-model-card.dto.ts`
  - `backend/src/llm-model-cards/llm-model-cards.service.ts`

4. Frontend API typing + forms
- Remove `minimaxGroupId` from frontend model-card API types:
  - `frontend/src/lib/api/llm-model-cards.ts`
- Remove MiniMax-specific form fields/validation/UI inputs:
  - `frontend/src/app/admin/llm-models/page.tsx`
  - `frontend/src/app/settings/llm-models/page.tsx`

5. Env examples/docs cleanup
- Remove `MINIMAX_API_KEY` / `MINIMAX_GROUP_ID` from:
  - `.env.example`
  - `backend/.env.example`

## Validation
- Build backend workspace.
- Run targeted frontend tests for model-card pages if available, or run frontend test subset touching those files.
- Smoke-check type consistency where provider union is used.

## Notes
- Existing DB rows with provider=`minimax` will become unsupported. If such rows exist, backend will treat them as unsupported provider. Optional migration/cleanup can be added in a follow-up if needed.
