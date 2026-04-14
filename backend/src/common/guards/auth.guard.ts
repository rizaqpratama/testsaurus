import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard as PassportAuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { UsersService } from '../../users/users.service';
import { IS_PUBLIC_KEY } from '../decorators/skip-auth.decorator';
import { ALLOW_NEW_USER_KEY } from '../decorators/allow-new-user.decorator';
import { JwtPayload } from './jwt.strategy';
import { API_KEY_AUTH_FLAG } from './api-key.guard';

@Injectable()
export class AuthGuard extends PassportAuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly usersService: UsersService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();

    // API key already authenticated — skip JWT validation entirely
    if ((req as any)[API_KEY_AUTH_FLAG] === true) return true;

    // Validates JWT signature, audience, and issuer. Throws 401 if invalid/missing.
    await super.canActivate(context);

    const payload = req.user as JwtPayload;

    if (!payload?.sub) throw new UnauthorizedException('Invalid token payload');

    req.jwtPayload = payload;

    const user = await this.usersService.findByAuth0Sub(payload.sub);

    const allowNewUser = this.reflector.getAllAndOverride<boolean>(
      ALLOW_NEW_USER_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!user && !allowNewUser) {
      throw new UnauthorizedException('User not found — please sync first');
    }

    req.user = user ?? null;
    return true;
  }
}
