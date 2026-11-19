import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';

@Injectable()
export class ResolveConfluenceCredentialsUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number }): Promise<{ token: string; baseUrl: string; email: string | null } | null> {
    const { userId } = input;

    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.confluenceToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.confluenceToken || !user.confluenceBaseUrl) return null;
    const token = this.integrationCrypto.decrypt('confluence', user.confluenceToken).trim();
    if (!token) return null;
    return { token, baseUrl: user.confluenceBaseUrl, email: user.confluenceEmail ?? null };
  }
}
