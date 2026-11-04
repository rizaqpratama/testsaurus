import { ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SuperAdminGuard } from '../../identity/public/super-admin.guard';

const mockContext = (user: any): ExecutionContext => ({
  switchToHttp: () => ({ getRequest: () => ({ user }) }),
} as unknown as ExecutionContext);

describe('SuperAdminGuard', () => {
  let guard: SuperAdminGuard;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [SuperAdminGuard],
    }).compile();
    guard = module.get<SuperAdminGuard>(SuperAdminGuard);
  });

  it('allows access when user.isSuperAdmin is true', () => {
    const ctx = mockContext({ id: 1, isSuperAdmin: true });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('throws UnauthorizedException when user is missing from request', () => {
    const ctx = mockContext(undefined);

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('throws ForbiddenException when user.isSuperAdmin is false', () => {
    const ctx = mockContext({ id: 5, isSuperAdmin: false });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx)).toThrow('Super admin access required');
  });
});
