import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationProfile } from '../intelligence/domain/generation-profile.entity';
import { CreateGenerationProfileDto, UpdateGenerationProfileDto } from './dto/create-generation-profile.dto';

@Injectable()
export class GenerationProfilesService {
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

  async create(projectId: number, dto: CreateGenerationProfileDto): Promise<GenerationProfile> {
    const profile = this.repo.create({ projectId, ...dto });
    return this.repo.save(profile);
  }

  async update(id: number, dto: UpdateGenerationProfileDto): Promise<GenerationProfile> {
    const profile = await this.findOne(id);
    Object.assign(profile, dto);
    return this.repo.save(profile);
  }

  async remove(id: number): Promise<void> {
    const profile = await this.findOne(id);
    await this.repo.remove(profile);
  }
}
