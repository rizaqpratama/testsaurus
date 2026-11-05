import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { ConfigService } from '@nestjs/config';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';

@Injectable()
export class ResolveJiraCredentialsUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly config: ConfigService,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number }): Promise<{ token: string; userEmail: string } | null> {
    const { userId } = input;

    const baseUrl = this.config.get<string>('JIRA_BASE_URL')?.trim() || '';
    if (!baseUrl) throw new BadRequestException('Jira is not configured by administrator.');

    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.jiraToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.jiraToken) return null;
    const token = this.integrationCrypto.decrypt('jira', user.jiraToken).trim();
    if (!token) return null;
    return { token, userEmail: user.email };
  }
}
