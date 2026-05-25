import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { PromptTemplatesService } from './prompt-templates.service';
import { CreatePromptVersionDto } from './dto/create-prompt-version.dto';
import { UpdatePromptBlockDto } from './dto/update-prompt-block.dto';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { ApiExcludeController } from '@nestjs/swagger';

@ApiExcludeController()
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class PromptTemplatesController {
  constructor(private readonly service: PromptTemplatesService) {}

  @Get('versions')
  listVersions() {
    return this.service.listVersions();
  }

  @Get('versions/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post('versions/:id/clone')
  cloneVersion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreatePromptVersionDto,
  ) {
    return this.service.cloneVersion(id, dto.label);
  }

  @Post('versions/:id/activate')
  @HttpCode(HttpStatus.OK)
  activateVersion(@Param('id', ParseIntPipe) id: number) {
    return this.service.activateVersion(id);
  }

  @Patch('versions/:versionId/blocks/:blockId')
  updateBlock(
    @Param('versionId', ParseIntPipe) versionId: number,
    @Param('blockId', ParseIntPipe) blockId: number,
    @Body() dto: UpdatePromptBlockDto,
  ) {
    return this.service.updateBlock(versionId, blockId, dto);
  }

  @Delete('versions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteVersion(@Param('id', ParseIntPipe) id: number) {
    return this.service.deleteVersion(id);
  }

  @Get('where-used/:templateKey')
  whereUsed(@Param('templateKey') templateKey: string) {
    return this.service.findWhereUsed(templateKey);
  }
}
