import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { ProjectMember } from '../../domain/project-member.entity';
import { Scope, ALL_SCOPES } from '../../public/scopes';

@Injectable()
export class GetEffectiveScopesUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
  ) {}

  async execute(input: { userId: number }): Promise<Set<Scope>> {
    const { userId } = input;

    const user = await this.userRepo.findOne({ where: { id: userId }, select: ['id', 'isSuperAdmin'] });
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (user.isSuperAdmin) return new Set(ALL_SCOPES);

    const members = await this.memberRepo.find({
      where: { userId },
      relations: ['roles'],
      select: ['id'],
    });
    const scopes = new Set<Scope>();
    for (const m of members) {
      for (const role of m.roles ?? []) {
        for (const s of role.scopes ?? []) {
          scopes.add(s);
        }
      }
    }
    return scopes;
  }
}
