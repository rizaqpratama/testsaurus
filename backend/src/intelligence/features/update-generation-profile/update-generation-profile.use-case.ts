import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationProfile } from '../../domain/generation-profile.entity';
import { UpdateGenerationProfileDto } from '../../domain/create-generation-profile.dto';
import { GenerationProfiles } from '../../domain/generation-profiles';

@Injectable()
export class UpdateGenerationProfileUseCase {
  constructor(
    @InjectRepository(GenerationProfile)
    private readonly repo: Repository<GenerationProfile>,
    private readonly profiles: GenerationProfiles,
  ) {}

  async execute(input: { id: number; dto: UpdateGenerationProfileDto }): Promise<GenerationProfile> {
    const { id, dto } = input;
    const profile = await this.profiles.findOne(id);
    Object.assign(profile, dto);
    return this.repo.save(profile);
  }
}
