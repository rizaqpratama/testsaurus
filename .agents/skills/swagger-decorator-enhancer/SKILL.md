---
name: swagger-decorator-enhancer
description: Improve NestJS Swagger/OpenAPI docs with developer-friendly route explanations, parameter docs, request/response schemas, and examples.
---

# Swagger Decorator Enhancer

Use this skill when updating or adding NestJS controller endpoints so generated OpenAPI docs are useful for developers, not just request-body shells.

## Goals

1. Every endpoint has a clear summary and practical description.
2. Path/query/body parameters are documented with examples.
3. Success and common error responses are documented with meaningful descriptions.
4. DTO fields include descriptions and examples.
5. Output OpenAPI spec is regenerated after changes.

## Route Checklist

For each controller method:

- Add `@ApiOperation({ summary, description })`.
- Add `@ApiParam(...)` for each path param.
- Add `@ApiQuery(...)` for query inputs and filters.
- Add `@ApiBody(...)` when request body needs clarifying examples.
- Add response decorators:
  - `@ApiOkResponse` for `GET`/`PATCH`
  - `@ApiCreatedResponse` for `POST`
  - `@ApiNoContentResponse` for `DELETE` with 204
  - `@ApiBadRequestResponse`, `@ApiUnauthorizedResponse`, `@ApiForbiddenResponse`, `@ApiNotFoundResponse` where applicable.
- Ensure auth is reflected (`@ApiBearerAuth()` where route requires JWT).

## DTO Checklist

For DTO classes used by request/response:

- Add `@ApiProperty` / `@ApiPropertyOptional` to fields.
- Include `description`, `example`, and `enum` metadata where relevant.
- Keep class-validator decorators aligned with Swagger metadata.

## Testsaurus-Specific Guidance

- Keep wording aligned with project domain: projects, folders, test cases, test runs, generation profiles, product knowledge.
- Mention scope/permission behavior in route descriptions when routes are guarded by `@RequireScope(...)`.
- Preserve existing excluded endpoints/controllers (`@ApiExcludeEndpoint`, `@ApiExcludeController`).
- Respect global response envelope conventions (`{ data, meta }`) when documenting response examples.

## Suggested Workflow

1. Identify target controllers and DTOs.
2. Add/upgrade Swagger decorators.
3. Regenerate OpenAPI YAML (`backend/openapi.yaml`) using the repo's generation flow.
4. Review `/reference` (Scalar) to confirm route explanations and response schemas appear as expected.
5. If schema gaps remain, add missing DTO metadata and regenerate.

## Definition of Done

- Endpoints include readable summaries and descriptions.
- Params, body, and responses are documented with examples where useful.
- `backend/openapi.yaml` updated and reflects those enhancements.
- Scalar `/reference` renders richer developer-facing API docs.
