import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GenerationProfile } from '../intelligence/domain/generation-profile.entity';
import { GenerationProfilesService } from './generation-profiles.service';
import { GenerationProfilesController } from './generation-profiles.controller';

@Module({
  imports: [TypeOrmModule.forFeature([GenerationProfile])],
  providers: [GenerationProfilesService],
  controllers: [GenerationProfilesController],
  exports: [GenerationProfilesService],
})
export class GenerationProfilesModule {}
