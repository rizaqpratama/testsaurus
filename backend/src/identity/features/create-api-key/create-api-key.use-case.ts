import { Injectable, ForbiddenException, Logger } from '@nestjs/common';
import { IdentityFacade } from '../../public/identity.facade';
import { IdentityPrincipal } from '../../public/identity.types';
import { ApiKeyIssuer } from './api-key-issuer';
import { CreateApiKeyDto } from './create-api-key.dto';

@Injectable()
export class CreateApiKeyUseCase {
  private readonly logger = new Logger(CreateApiKeyUseCase.name);
  constructor(private readonly issuer: ApiKeyIssuer, private readonly usersService: IdentityFacade) {}
  async execute(input: { user: IdentityPrincipal; dto: CreateApiKeyDto }) {
    const { user } = input;
    let { dto } = input;
    if (!user.isSuperAdmin) {
      if (dto.scopes?.length) {
        const effective = await this.usersService.getUserEffectiveScopes(user.id);
        const invalid = dto.scopes.filter((s) => !effective.has(s));
        if (invalid.length) {
          this.logger.warn(
            `User ${user.id} attempted to create an API key with unauthorized scope(s): ${invalid.join(', ')}`,
          );
          throw new ForbiddenException(`You do not have the following scopes: ${invalid.join(', ')}`);
        }
      }

      const memberProjectIds = await this.usersService.getUserProjectIds(user.id);

      // A key must never reach further than the user who created it: cap
      // `projectIds` to their own memberships, and — since omitting it means
      // "all projects" — default it to their memberships too rather than
      // leaving it null (which would grant every current and future project).
      // An explicit [] means "deny all" (per the DTO) and must pass through
      // unchanged, so this checks `!= undefined` (covers both undefined and
      // an explicit null, which would otherwise crash the filter below).
      if (dto.projectIds != undefined) {
        const invalid = dto.projectIds.filter((id) => !memberProjectIds.includes(id));
        if (invalid.length) {
          this.logger.warn(
            `User ${user.id} attempted to create an API key scoped to unauthorized project(s): ${invalid.join(', ')}`,
          );
          throw new ForbiddenException(`You are not a member of project(s): ${invalid.join(', ')}`);
        }
      } else {
        dto = { ...dto, projectIds: memberProjectIds };
      }
    }
    return this.issuer.generate(user.id, dto);
  }
}
