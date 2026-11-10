import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectMember } from '../../domain/project-member.entity';

@Injectable()
export class ListProjectMembersUseCase {
  constructor(
    @InjectRepository(ProjectMember) private readonly memberRepo: Repository<ProjectMember>,
  ) {}

  async execute(input: { projectId: number }): Promise<ProjectMember[]> {
    const { projectId } = input;

    return this.memberRepo.find({
      where: { projectId },
      relations: ['user', 'roles'],
      order: { createdAt: 'ASC' },
    });
  }
}
