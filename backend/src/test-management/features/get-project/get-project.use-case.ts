import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../../projects/project.entity';


@Injectable()
export class GetProjectUseCase {
  constructor(
    @InjectRepository(Project) private readonly repo: Repository<Project>
  ) {}

  async execute(input: { id: number }): Promise<Project> {
    const { id } = input;
    const project = await this.repo.findOne({ where: { id } });
    if (!project) throw new NotFoundException(`Project #${id} not found`);
    return project;
  }
}
