import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { User } from '../../users/user.entity';

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user: User = context.switchToHttp().getRequest().user;
    if (!user) throw new UnauthorizedException();
    if (!user.isSuperAdmin) throw new ForbiddenException('Super admin access required');
    return true;
  }
}
