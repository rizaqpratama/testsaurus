import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PromptVersion } from '../intelligence/domain/prompt-version.entity';
import { PromptBlock } from '../intelligence/domain/prompt-block.entity';
import { PromptTemplatesService } from './prompt-templates.service';
import { PromptTemplatesController } from './prompt-templates.controller';

@Module({
  imports: [TypeOrmModule.forFeature([PromptVersion, PromptBlock])],
  providers: [PromptTemplatesService],
  controllers: [PromptTemplatesController],
  exports: [PromptTemplatesService],
})
export class PromptTemplatesModule {}
