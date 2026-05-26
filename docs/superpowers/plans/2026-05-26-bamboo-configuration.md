# Bamboo Configuration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add global Bamboo base URL config plus per-user Bamboo PAT settings in `Settings -> Integrations`, with secure storage and sanitized user profile responses.

**Architecture:** Reuse the existing Jira settings pattern end-to-end: user entity secret field (`select: false`), users service update/read methods, and a dedicated settings form. Keep scope tight by adding a reusable Bamboo credential resolver for future runtime actions instead of introducing new Bamboo execution endpoints now.

**Tech Stack:** NestJS 11, TypeORM migrations, class-validator DTOs, Next.js 15 App Router, Vitest.

---

## File Structure Map

- `backend/src/users/user.entity.ts`
Responsibility: Persist user Bamboo PAT as hidden credential field.

- `backend/src/users/dto/update-bamboo-settings.dto.ts` (new)
Responsibility: Validate/shape `PATCH /users/me/bamboo-settings` request body.

- `backend/src/users/users.service.ts`
Responsibility: Expose Bamboo token status in `getMe`, save/clear Bamboo PAT, and provide a reusable Bamboo credential resolver.

- `backend/src/users/users.controller.ts`
Responsibility: Add `PATCH /users/me/bamboo-settings` route.

- `backend/src/users/users.service.spec.ts`
Responsibility: Unit coverage for token save/clear and sanitized profile output.

- `backend/src/database/migrations/202605260001-AddBambooTokenToUsers.ts` (new)
Responsibility: Add/drop `users.bambooToken` column.

- `backend/.env.example`, `.env.example`
Responsibility: Document `BAMBOO_BASE_URL` env var.

- `frontend/src/lib/api/users.ts`
Responsibility: Add `hasBambooToken` on `UserMe` and `updateBambooSettings` client method.

- `frontend/src/lib/api/users.test.ts`
Responsibility: Verify new users API client method path/payload.

- `frontend/src/components/settings/BambooSettingsForm.tsx` (new)
Responsibility: Bamboo PAT management UI (save/disconnect/status/errors).

- `frontend/src/app/settings/integrations/page.tsx`
Responsibility: Render Bamboo settings section.

- `frontend/src/components/settings/BambooSettingsForm.test.tsx` (new)
Responsibility: Validate form behavior (required token, keep existing, clear/disconnect).

### Task 1: Backend Schema for Bamboo PAT

**Files:**
- Create: `backend/src/database/migrations/202605260001-AddBambooTokenToUsers.ts`
- Modify: `backend/src/users/user.entity.ts`
- Test: none (migration + compile step)

- [ ] **Step 1: Write the migration file (failing state is missing file/column)**

```ts
import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBambooTokenToUsers202605260001 implements MigrationInterface {
  name = 'AddBambooTokenToUsers202605260001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bambooToken" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "bambooToken"`);
  }
}
```

- [ ] **Step 2: Add entity field**

```ts
@Column({ type: 'text', nullable: true, select: false })
bambooToken: string | null;
```

- [ ] **Step 3: Run backend typecheck to verify compile**

Run: `npm run typecheck --workspace=backend`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add backend/src/database/migrations/202605260001-AddBambooTokenToUsers.ts backend/src/users/user.entity.ts
git commit -m "feat(users): add bamboo token persistence"
```

### Task 2: Backend Users API for Bamboo Settings

**Files:**
- Create: `backend/src/users/dto/update-bamboo-settings.dto.ts`
- Modify: `backend/src/users/users.service.ts`
- Modify: `backend/src/users/users.controller.ts`
- Test: `backend/src/users/users.service.spec.ts`

- [ ] **Step 1: Add failing tests for Bamboo token behavior in `UsersService`**

```ts
describe('getMe()', () => {
  it('returns hasBambooToken without exposing bambooToken', async () => {
    const qb = {
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue({ ...mockUser(), bambooToken: 'secret-bamboo' }),
    };
    userRepo.createQueryBuilder.mockReturnValue(qb);

    const result = await service.getMe(5);

    expect(result.hasBambooToken).toBe(true);
    expect((result as any).bambooToken).toBeUndefined();
  });
});

describe('updateBambooSettings()', () => {
  it('stores trimmed token', async () => {
    userRepo.findOne.mockResolvedValue(mockUser());
    userRepo.save.mockImplementation((u) => Promise.resolve(u));

    const result = await service.updateBambooSettings(5, { bambooToken: '  bamboo-pat  ' });

    expect(result.hasBambooToken).toBe(true);
  });

  it('stores null when token is empty string', async () => {
    userRepo.findOne.mockResolvedValue(mockUser());
    userRepo.save.mockImplementation((u) => Promise.resolve(u));

    const result = await service.updateBambooSettings(5, { bambooToken: '' });

    expect(result.hasBambooToken).toBe(false);
  });
});
```

- [ ] **Step 2: Run focused backend tests to verify failure**

Run: `npm run test --workspace=backend -- users.service.spec.ts`
Expected: FAIL with missing method/properties (`updateBambooSettings`, `hasBambooToken`)

- [ ] **Step 3: Add DTO + service/controller implementation**

```ts
// backend/src/users/dto/update-bamboo-settings.dto.ts
import { IsOptional, IsString } from 'class-validator';

export class UpdateBambooSettingsDto {
  @IsString()
  @IsOptional()
  bambooToken?: string | null;
}
```

```ts
// users.service.ts (shape additions)
async getMe(userId: number): Promise<{ ...; hasBambooToken: boolean }> {
  const user = await this.userRepo
    .createQueryBuilder('u')
    .addSelect('u.jiraToken')
    .addSelect('u.confluenceToken')
    .addSelect('u.bambooToken')
    .where('u.id = :id', { id: userId })
    .getOne();

  return {
    ...,
    hasBambooToken: !!user.bambooToken,
  };
}

async updateBambooSettings(userId: number, dto: UpdateBambooSettingsDto): Promise<{ hasBambooToken: boolean }> {
  const user = await this.userRepo.findOne({ where: { id: userId } });
  if (!user) throw new NotFoundException(`User #${userId} not found`);

  if (dto.bambooToken !== undefined) {
    user.bambooToken = dto.bambooToken?.trim() || null;
  }

  await this.userRepo.save(user);
  await this.cache.del(`user:sub:${user.auth0Sub}`);

  return { hasBambooToken: !!user.bambooToken };
}

async loadUserWithBambooToken(userId: number): Promise<User> {
  const user = await this.userRepo
    .createQueryBuilder('u')
    .addSelect('u.bambooToken')
    .where('u.id = :id', { id: userId })
    .getOne();
  if (!user) throw new NotFoundException(`User #${userId} not found`);
  return user;
}
```

```ts
// users.controller.ts
@Patch('users/me/bamboo-settings')
updateBambooSettings(
  @Req() req: { user: User },
  @Body() dto: UpdateBambooSettingsDto,
) {
  return this.service.updateBambooSettings(req.user.id, dto);
}
```

- [ ] **Step 4: Run focused backend tests to verify pass**

Run: `npm run test --workspace=backend -- users.service.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/users/dto/update-bamboo-settings.dto.ts backend/src/users/users.service.ts backend/src/users/users.controller.ts backend/src/users/users.service.spec.ts
git commit -m "feat(users): add bamboo settings API"
```

### Task 3: Backend Reusable Bamboo Credential Resolver + Error Contract

**Files:**
- Modify: `backend/src/users/users.service.ts`
- Test: `backend/src/users/users.service.spec.ts`

- [ ] **Step 1: Add failing tests for resolver error messages**

```ts
describe('resolveBambooCredentials()', () => {
  it('throws when BAMBOO_BASE_URL is not configured', async () => {
    userRepo.createQueryBuilder.mockReturnValue({
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue({ ...mockUser(), bambooToken: 'pat' }),
    });

    await expect(service.resolveBambooCredentials(5)).rejects.toThrow('Bamboo is not configured by administrator.');
  });

  it('throws when user bamboo token is missing', async () => {
    userRepo.createQueryBuilder.mockReturnValue({
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue({ ...mockUser(), bambooToken: null }),
    });

    await expect(service.resolveBambooCredentials(5)).rejects.toThrow('Set Bamboo token in Settings -> Integrations.');
  });
});
```

- [ ] **Step 2: Run focused backend tests to verify failure**

Run: `npm run test --workspace=backend -- users.service.spec.ts`
Expected: FAIL with missing `resolveBambooCredentials`

- [ ] **Step 3: Implement resolver method**

```ts
constructor(..., private readonly config: ConfigService, ...) {}

async resolveBambooCredentials(userId: number): Promise<{ baseUrl: string; token: string }> {
  const baseUrl = this.config.get<string>('BAMBOO_BASE_URL')?.trim() || '';
  if (!baseUrl) {
    throw new BadRequestException('Bamboo is not configured by administrator.');
  }

  const user = await this.loadUserWithBambooToken(userId);
  const token = user.bambooToken?.trim() || '';
  if (!token) {
    throw new BadRequestException('Set Bamboo token in Settings -> Integrations.');
  }

  return { baseUrl, token };
}
```

- [ ] **Step 4: Run focused backend tests to verify pass**

Run: `npm run test --workspace=backend -- users.service.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/users/users.service.ts backend/src/users/users.service.spec.ts
git commit -m "feat(users): add bamboo credential resolver"
```

### Task 4: Environment Documentation

**Files:**
- Modify: `backend/.env.example`
- Modify: `.env.example`
- Test: none

- [ ] **Step 1: Add Bamboo env var docs**

```env
# Bamboo integration (global base URL)
BAMBOO_BASE_URL=
```

Place it near Jira/Confluence blocks in both files.

- [ ] **Step 2: Validate diff is docs-only for env**

Run: `git diff -- backend/.env.example .env.example`
Expected: Only comment + `BAMBOO_BASE_URL` additions

- [ ] **Step 3: Commit**

```bash
git add backend/.env.example .env.example
git commit -m "docs(env): add bamboo base url configuration"
```

### Task 5: Frontend API Client and Types

**Files:**
- Modify: `frontend/src/lib/api/users.ts`
- Modify: `frontend/src/lib/api/users.test.ts`

- [ ] **Step 1: Add failing API test**

```ts
it('updateBambooSettings calls PATCH /users/me/bamboo-settings', () => {
  usersApi.updateBambooSettings({ bambooToken: 'pat' });
  expect(mockApi.patch).toHaveBeenCalledWith('/users/me/bamboo-settings', { bambooToken: 'pat' });
});
```

- [ ] **Step 2: Run focused frontend test to verify failure**

Run: `npm run test --workspace=frontend -- users.test.ts`
Expected: FAIL because `updateBambooSettings` is undefined

- [ ] **Step 3: Implement API method + `UserMe` extension**

```ts
export interface UserMe {
  ...
  hasBambooToken: boolean;
}

updateBambooSettings: (data: { bambooToken?: string | null }) =>
  api.patch<ApiResponse<{ hasBambooToken: boolean }>>('/users/me/bamboo-settings', data),
```

- [ ] **Step 4: Re-run focused frontend test**

Run: `npm run test --workspace=frontend -- users.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api/users.ts frontend/src/lib/api/users.test.ts
git commit -m "feat(frontend): add bamboo users api client"
```

### Task 6: Bamboo Settings UI

**Files:**
- Create: `frontend/src/components/settings/BambooSettingsForm.tsx`
- Modify: `frontend/src/app/settings/integrations/page.tsx`
- Test: `frontend/src/components/settings/BambooSettingsForm.test.tsx`

- [ ] **Step 1: Add failing UI tests**

```tsx
it('shows required error when saving without token and no existing token', async () => {
  vi.mocked(usersApi.getMe).mockResolvedValue({ data: { hasBambooToken: false } } as any);
  render(<BambooSettingsForm />);
  await screen.findByText('Not configured');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Personal Access Token is required.')).toBeInTheDocument();
});

it('calls updateBambooSettings with token', async () => {
  vi.mocked(usersApi.getMe).mockResolvedValue({ data: { hasBambooToken: false } } as any);
  vi.mocked(usersApi.updateBambooSettings).mockResolvedValue({ data: { hasBambooToken: true } } as any);
  render(<BambooSettingsForm />);
  await user.type(screen.getByLabelText('Personal Access Token'), 'pat-1');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(usersApi.updateBambooSettings).toHaveBeenCalledWith({ bambooToken: 'pat-1' });
});
```

- [ ] **Step 2: Run focused UI test to verify failure**

Run: `npm run test --workspace=frontend -- BambooSettingsForm.test.tsx`
Expected: FAIL because component does not exist

- [ ] **Step 3: Implement `BambooSettingsForm` (mirror Jira form minus base URL field)**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { usersApi } from '@/lib/api/users';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

export default function BambooSettingsForm() {
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    usersApi.getMe()
      .then((res) => setHasToken(res.data.hasBambooToken))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    const t = token.trim();
    if (!t && !hasToken) {
      setError('Personal Access Token is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await usersApi.updateBambooSettings(t ? { bambooToken: t } : {});
      setHasToken(res.data.hasBambooToken);
      setToken('');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await usersApi.updateBambooSettings({ bambooToken: null });
      setHasToken(false);
      setToken('');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to clear settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading...</p>;

  return (
    <div className="flex flex-col gap-5">
      {/* same heading/status pattern as JiraSettingsForm with label Bamboo */}
      {/* token input + helper copy + save/disconnect buttons */}
    </div>
  );
}
```

- [ ] **Step 4: Render in integrations page**

```tsx
import BambooSettingsForm from '@/components/settings/BambooSettingsForm';

<section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
  <BambooSettingsForm />
</section>
```

- [ ] **Step 5: Re-run focused UI tests**

Run: `npm run test --workspace=frontend -- BambooSettingsForm.test.tsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/settings/BambooSettingsForm.tsx frontend/src/components/settings/BambooSettingsForm.test.tsx frontend/src/app/settings/integrations/page.tsx
git commit -m "feat(settings): add bamboo integration form"
```

### Task 7: Full Verification

**Files:**
- Modify: none
- Test: backend and frontend targeted suites

- [ ] **Step 1: Run backend users tests**

Run: `npm run test --workspace=backend -- users.service.spec.ts`
Expected: PASS

- [ ] **Step 2: Run frontend API/settings tests**

Run: `npm run test --workspace=frontend -- users.test.ts BambooSettingsForm.test.tsx`
Expected: PASS

- [ ] **Step 3: Run backend and frontend typecheck**

Run: `npm run typecheck`
Expected: PASS (or only pre-existing known unrelated issues)

- [ ] **Step 4: Commit verification note (optional if no file changes)**

```bash
git status --short
# Expect clean or only unrelated pre-existing changes
```

---

## Self-Review Checklist (Completed)

- Spec coverage: covered global env var, per-user PAT storage, settings API/UI, sanitized profile response, and test strategy.
- Placeholder scan: no TODO/TBD placeholders remain.
- Type consistency: `bambooToken`, `hasBambooToken`, and `updateBambooSettings` naming is consistent across backend and frontend tasks.

