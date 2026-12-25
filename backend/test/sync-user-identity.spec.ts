import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SyncUserController } from '../src/identity/features/sync-user/sync-user.controller';
import { SyncUserUseCase } from '../src/identity/features/sync-user/sync-user.use-case';

/** The body of POST /users/sync must never decide whose record is written, or what email it carries. */
describe('POST /users/sync identity', () => {
  let app: INestApplication;
  const execute = vi.fn();
  let payload: Record<string, unknown>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SyncUserController],
      providers: [{ provide: SyncUserUseCase, useValue: { execute } }],
    }).compile();
    app = module.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => { req.jwtPayload = payload; next(); });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => { execute.mockReset().mockResolvedValue({}); payload = { sub: 'auth0|caller' }; });

  const sync = (body: object) => request(app.getHttpServer()).post('/users/sync').send(body);

  it('ignores a sub and an email supplied in the body', async () => {
    await sync({ sub: 'auth0|victim', email: 'victim@corp.test', name: 'Mallory' }).expect(201);
    const { dto } = execute.mock.calls[0][0];
    expect(dto.sub).toBe('auth0|caller');
    expect(dto.email).toBeUndefined();
  });

  it('takes the email from a verified token claim', async () => {
    payload = { sub: 'auth0|caller', 'https://testsaurus/email': 'real@corp.test', 'https://testsaurus/email_verified': true };
    await sync({ email: 'forged@corp.test', name: 'Real' }).expect(201);
    expect(execute.mock.calls[0][0].dto.email).toBe('real@corp.test');
  });

  it.each([false, 'true', undefined])('ignores an email claim whose verified flag is %s', async (flag) => {
    payload = { sub: 'auth0|caller', 'https://testsaurus/email': 'real@corp.test', 'https://testsaurus/email_verified': flag };
    await sync({ name: 'Real' }).expect(201);
    expect(execute.mock.calls[0][0].dto.email).toBeUndefined();
  });

  it('refuses a request with no token identity, such as an API key', async () => {
    payload = undefined as never;
    await sync({ name: 'Key' }).expect(401);
    expect(execute).not.toHaveBeenCalled();
  });
});
