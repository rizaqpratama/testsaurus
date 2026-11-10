import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationProfile } from '../../domain/generation-profile.entity';
import { CreateGenerationProfileDto } from '../../domain/create-generation-profile.dto';

@Injectable()
export class CreateGenerationProfileUseCase {
  constructor(
    @InjectRepository(GenerationProfile)
    private readonly repo: Repository<GenerationProfile>,
  ) {}

  async execute(input: { projectId: number; dto: CreateGenerationProfileDto }): Promise<GenerationProfile> {
    const { projectId, dto } = input;
    const profile = this.repo.create({ projectId, ...dto });
    return this.repo.save(profile);
  }
}
