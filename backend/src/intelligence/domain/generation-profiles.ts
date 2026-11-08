import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationProfile } from './generation-profile.entity';

@Injectable()
export class GenerationProfiles {
  constructor(
    @InjectRepository(GenerationProfile)
    private readonly repo: Repository<GenerationProfile>,
  ) {}

  findByProject(projectId: number): Promise<GenerationProfile[]> {
    return this.repo.find({
      where: { projectId },
      select: ['id', 'projectId', 'name', 'description', 'createdAt', 'updatedAt'],
      order: { name: 'ASC' },
    });
  }

  async findOne(id: number): Promise<GenerationProfile> {
    const profile = await this.repo.findOne({ where: { id } });
    if (!profile) throw new NotFoundException(`Generation profile #${id} not found`);
    return profile;
  }
}
