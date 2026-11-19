import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';

@Injectable()
export class GetUserProfileUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async execute(input: { userId: number }): Promise<{ id: number; email: string; name: string; hasJiraToken: boolean; hasConfluenceToken: boolean; confluenceBaseUrl: string | null; confluenceEmail: string | null; hasCucumberCredentials: boolean; hasGithubToken: boolean }> {
    const { userId } = input;

    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.jiraToken')
      .addSelect('u.confluenceToken')
      .addSelect('u.githubToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      hasJiraToken: !!user.jiraToken,
      hasConfluenceToken: !!user.confluenceToken,
      confluenceBaseUrl: user.confluenceBaseUrl ?? null,
      confluenceEmail: user.confluenceEmail ?? null,
      hasCucumberCredentials: !!(user.cucumberAccessToken && user.cucumberClientId && user.cucumberUid),
      hasGithubToken: !!user.githubToken,
    };
  }
}
