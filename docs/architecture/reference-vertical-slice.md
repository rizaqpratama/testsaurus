# Reference vertical slice

This example applies the [conventions](backend-architecture-conventions.md) and
[approved standard](testsaurus-backend-architecture-standard.md). It is documentation,
not a second registered endpoint. ARCH-04 will migrate the existing tag operations;
do not copy this example into production alongside `TagsController`.

The read-only operation mirrors `backend/src/tags/tags.service.ts:findByProject`:
project-scoped results ordered by name. It needs no repository port, mapper, duplicate
domain model, input DTO class, or command bus.

```text
test-management/
├── test-management.module.ts
├── domain/tag.entity.ts                   # existing entity moved by ARCH-04
└── features/list-project-tags/
    ├── list-project-tags.controller.ts
    ├── list-project-tags.use-case.ts
    └── list-project-tags.spec.ts
```

`list-project-tags.use-case.ts` owns the application operation. It may use its own
context's TypeORM repository directly. Returning the local entity here preserves
the existing HTTP serialization; a cross-context public API would instead expose
an explicit data contract that does not export the entity class.

```ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from '../../domain/tag.entity';

export interface ListProjectTagsInput {
  projectId: number;
}

@Injectable()
export class ListProjectTagsUseCase {
  constructor(
    @InjectRepository(Tag) private readonly tags: Repository<Tag>,
  ) {}

  execute({ projectId }: ListProjectTagsInput): Promise<Tag[]> {
    return this.tags.find({ where: { projectId }, order: { name: 'ASC' } });
  }
}
```

`list-project-tags.controller.ts` preserves the current path, integer parsing, and
scope metadata. The `api/v1` prefix, response envelope and global guard registration
stay in application composition. The Identity public exports shown below must be
agreed with ARCH-03; they are proposed consumer names, not existing exports.

```ts
import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { RequireScope, Scope } from '../../../identity/public';
import { ListProjectTagsUseCase } from './list-project-tags.use-case';

@Controller()
export class ListProjectTagsController {
  constructor(private readonly listProjectTags: ListProjectTagsUseCase) {}

  @Get('projects/:projectId/tags')
  @RequireScope(Scope.READ_TAGS)
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.listProjectTags.execute({ projectId });
  }
}
```

In its migration PR, `TestManagementModule` registers the controller, use case, and
`TypeOrmModule.forFeature([Tag])`; it imports Identity's module for the agreed public
capabilities. Remove the old route registration in the same PR. Do not re-register
global authentication guards or change their ordering.

For a body-bearing operation, put `<action>-<subject>.dto.ts` beside the controller
with existing class-validator rules, then map the parsed request into `execute()`.
This query has only a parsed path parameter, so an empty DTO file adds no value.

`list-project-tags.spec.ts` should test observable results rather than the folder
layout or Nest decorator metadata. For example:

```ts
import { ListProjectTagsUseCase } from './list-project-tags.use-case';

it('returns no tags for an empty project', async () => {
  const tags = { find: vi.fn().mockResolvedValue([]) };
  const useCase = new ListProjectTagsUseCase(tags as any);
  await expect(useCase.execute({ projectId: 42 })).resolves.toEqual([]);
});
```

That unit example is only one case. The migration's database integration coverage
must verify project isolation and name ordering using real records; HTTP/auth
coverage must verify integer validation, scope denial and the existing response
envelope. A mocked repository cannot establish query correctness or authorization.
If several slices later share stable tag behavior, promote it to the context domain.
External dependencies get adapters and selective ports; local CRUD does not need
an artificial hexagon around every use case.
