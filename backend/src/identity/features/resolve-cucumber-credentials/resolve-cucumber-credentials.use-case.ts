import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { IntegrationCredentialsCryptoService } from '../../../platform/public/integration-credentials-crypto.service';

@Injectable()
export class ResolveCucumberCredentialsUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async execute(input: { userId: number }): Promise<{ accessToken: string; clientId: string; uid: string } | null> {
    const { userId } = input;

    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect(['u.cucumberAccessToken', 'u.cucumberClientId', 'u.cucumberUid'])
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.cucumberAccessToken || !user.cucumberClientId || !user.cucumberUid) return null;
    const accessToken = this.integrationCrypto.decrypt('cucumber', user.cucumberAccessToken).trim();
    if (!accessToken) return null;
    return { accessToken, clientId: user.cucumberClientId, uid: user.cucumberUid };
  }
}
