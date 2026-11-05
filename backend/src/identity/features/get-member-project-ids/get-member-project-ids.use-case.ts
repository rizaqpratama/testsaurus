import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectMember } from '../../domain/project-member.entity';

@Injectable()
export class GetMemberProjectIdsUseCase {
  constructor(
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
  ) {}

  async execute(input: { userId: number }): Promise<number[]> {
    const { userId } = input;

    const members = await this.memberRepo.find({ where: { userId }, select: ['projectId'] });
    return members.map((m) => m.projectId);
  }
}
