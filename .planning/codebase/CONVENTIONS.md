# Coding Conventions

**Analysis Date:** 2026-04-09

## Naming Patterns

**Files:**
- Backend: `kebab-case` for all files — `folders.service.ts`, `folders.controller.ts`, `http-exception.filter.ts`
- Backend entities: `kebab-case` singular noun — `folder.entity.ts`, `test-case.entity.ts`
- Backend DTOs: `kebab-case` verb-noun — `create-folder.dto.ts`, `update-folder.dto.ts`
- Frontend components: `PascalCase` — `FolderForm.tsx`, `TestCaseDetail.tsx`, `GlobalModals.tsx`
- Frontend API modules: `kebab-case` domain name — `folders.ts`, `test-cases.ts`, `projects.ts`
- Frontend pages: Next.js App Router conventions — `page.tsx`, `layout.tsx`

**Functions/Methods:**
- camelCase throughout both frontend and backend
- Backend service methods follow CRUD verbs: `findOne`, `findTree`, `findByProject`, `create`, `update`, `remove`
- Frontend event handlers prefixed with `handle`: `handleSubmit`, `handleProjectSuccess`, `handleFolderSuccess`

**Variables:**
- camelCase — `mockFolder`, `mockRepo`, `accessToken`
- Boolean flags: descriptive prefixes — `loading`, `userReady`, `sidebarCollapsed`
- Private snapshot helpers: `snapshotFolder(f)`, `snapshotTestCase(tc)` at module level (not class methods)

**Types/Interfaces:**
- PascalCase — `FolderNode`, `AppState`, `AppTab`, `SplitViewState`, `ModalProps`
- DTOs: PascalCase suffixed with `Dto` — `CreateFolderDto`, `UpdateFolderDto`
- Entities: PascalCase noun — `Folder`, `TestCase`, `GenerationProfile`

**Constants:**
- SCREAMING_SNAKE_CASE for static maps — `STATUS_COLORS`, `PRIORITY_COLORS`, `SIZE_CLASS`
- camelCase for cache key patterns inline — `'tree:${projectId}'`, `'tc:gen:${projectId}'`

## Code Style

**Formatting:**
- No Prettier config detected. Code is consistently formatted with 2-space indentation.
- Single quotes for strings in TypeScript files.
- Trailing commas used throughout object/array literals.

**Linting:**
- Frontend: ESLint via `eslint-config-next` (Next.js default rules). Config in `frontend/package.json` devDependencies.
- Backend: No ESLint config file detected. TypeScript strict mode provides most checking.

## Import Organization

**Backend order (observed pattern):**
1. NestJS framework imports (`@nestjs/*`)
2. TypeORM imports (`typeorm`)
3. Internal absolute module imports (same package: `../folders/folder.entity`)
4. Local relative imports (`./dto/create-folder.dto`)

**Frontend order (observed pattern):**
1. React and Next.js imports
2. Third-party packages (`zustand`, `lucide-react`, etc.)
3. `@/components/*` imports
4. `@/lib/*` imports
5. `@/store` imports
6. `@/types` imports

**Path Aliases:**
- Frontend: `@/` maps to `frontend/src/` — used everywhere in frontend components and pages
- Backend: Relative imports only, no aliases

## Error Handling

**Backend patterns:**
- Services throw NestJS `NotFoundException` for missing resources: `throw new NotFoundException(\`Folder #${id} not found\`)`
- Error message format: `EntityName #id not found` (e.g., `Folder #1 not found`, `Tag #5 not found`)
- Global `HttpExceptionFilter` at `backend/src/common/filters/http-exception.filter.ts` catches all exceptions and returns: `{ error: { statusCode, message, path, timestamp } }`
- Optional services (`embeddingService`, `auditLog`) use optional chaining: `this.auditLog?.log(...)`, `this.embeddingService?.scheduleEmbed(...)`

**Frontend patterns:**
- Form pattern: validate → `setLoading(true)` → try/catch/finally
- Error state stored in local `useState`: `const [error, setError] = useState('')`
- Error display: string message shown inline near the form field or as a banner
- API errors caught with `err.message || 'Fallback message'`
- `ApiError` class in `frontend/src/lib/api/client.ts` — thrown with `status` and `message`
- On 401: automatic redirect to `/auth/logout` in the API client
- Toast notifications via `sonner` for non-blocking success feedback: `toast.success('...')`

**Example form pattern:**
```typescript
const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!name.trim()) return setError('Name is required');
  setLoading(true);
  setError('');
  try {
    const res = await foldersApi.create(projectId, { name });
    onSuccess(res.data);
  } catch (err: any) {
    setError(err.message || 'Failed to save folder');
  } finally {
    setLoading(false);
  }
};
```

## Logging

**Backend:** NestJS `Logger` class used selectively
- Instantiated as a private readonly property at the bottom of the class: `private readonly logger = new Logger(TestCasesService.name);`
- Used for warnings and errors: `this.logger.warn(...)`, `this.logger.error(...)`
- Entry point `main.ts` uses `console.log` for startup message only

**Frontend:** No structured logging. No console.log patterns in components.

## Comments

**When to Comment:**
- Inline comments for non-obvious logic — cache key strategies, TypeORM workarounds
- Example: `// Remove the relation from the entity so TypeORM's cascade skips it entirely`
- Section dividers using `// ── Private helpers ────────` for long service files
- JSDoc `@example` tags in DTOs for Swagger documentation

**JSDoc/TSDoc:**
- DTOs use `/** @example "value" */` blocks above each property for Swagger auto-doc
- No JSDoc on service/controller methods

## DTO Pattern

DTOs in backend use `class-validator` decorators:
```typescript
export class CreateFolderDto {
  /**
   * @example "Authentication Flow"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parentId?: number;
}
```

Rules:
- Required fields: `@IsString() @IsNotEmpty()` (or appropriate type)
- Optional fields: `@IsOptional()` first, then type decorator
- Numeric fields from query params: `@Type(() => Number)` before `@IsInt()`
- Update DTOs in the same file as Create when logic is tightly coupled (e.g., `generation-profiles/dto/`)

## Backend Module Pattern

```typescript
// service.ts
@Injectable()
export class XyzService {
  constructor(
    @InjectRepository(XyzEntity)
    private readonly repo: Repository<XyzEntity>,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async findOne(id: number): Promise<XyzEntity> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException(`Xyz #${id} not found`);
    return entity;
  }
}

// controller.ts
@Controller('projects/:projectId/xyz')
export class XyzController {
  constructor(private readonly service: XyzService) {}

  @Get(':id')
  @RequireScope(Scope.READ_XYZ)
  findOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.findOne(id);
  }
}
```

## Frontend Component Pattern

```typescript
'use client';

interface XyzProps {
  propA: string;
  propB?: number;
  onSuccess: (result: Xyz) => void;
}

export default function XyzComponent({ propA, propB, onSuccess }: XyzProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // ...
}
```

Rules:
- `'use client'` directive at the top of every interactive component
- Props interface defined inline above the component
- Default exports for page components and form components
- Named exports for utility components (e.g., `export { Button, buttonVariants }`)

## API Client Pattern (Frontend)

Each domain gets its own file under `frontend/src/lib/api/`:
```typescript
import { api } from './client';
import type { Xyz, ApiResponse } from '@/types';

export const xyzApi = {
  list: (projectId: number) => api.get<ApiResponse<Xyz[]>>(`/projects/${projectId}/xyz`),
  get: (projectId: number, id: number) => api.get<ApiResponse<Xyz>>(`/projects/${projectId}/xyz/${id}`),
  create: (projectId: number, data: Partial<Xyz>) =>
    api.post<ApiResponse<Xyz>>(`/projects/${projectId}/xyz`, data),
  update: (projectId: number, id: number, data: Partial<Xyz>) =>
    api.patch<ApiResponse<Xyz>>(`/projects/${projectId}/xyz/${id}`, data),
  delete: (projectId: number, id: number) =>
    api.delete<void>(`/projects/${projectId}/xyz/${id}`),
};
```

## Zustand Store Pattern

State is centralized in `frontend/src/store/index.ts`. New modal types must be added to the `activeModal` union type. New state slices follow the existing pattern: interface field + action function inline in `create()`.

## Styling Conventions

- All styling via Tailwind CSS utility classes. No CSS modules.
- `cn()` from `@/lib/utils` (re-exports `clsx` + `tailwind-merge`) for conditional classes
- CVA (`class-variance-authority`) for component variant systems — see `Button.tsx`
- Semantic color tokens only: `bg-primary`, `text-muted-foreground`, `border-border`
- Raw Tailwind colors (`gray-*`, `blue-*`) present in some older components (e.g., `EmptyState.tsx` uses `bg-gray-100`, `text-gray-400`) — this is inconsistency to avoid in new code
- Dark mode via semantic tokens automatically. `dark:` prefix only for manual overrides.
- Icons: `lucide-react` only

---

*Convention analysis: 2026-04-09*
