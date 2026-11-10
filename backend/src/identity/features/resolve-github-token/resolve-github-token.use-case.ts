import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';

@Injectable()
export class ResolveGithubTokenUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number }): Promise<string | null> {
    const { userId } = input;

    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.githubToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.githubToken) return null;
    return this.integrationCrypto.decrypt('github', user.githubToken).trim() || null;
  }
}
