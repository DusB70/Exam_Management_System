import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { IsInt, IsObject, Min } from 'class-validator';
import { UserRole } from '@ems/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { EmailTemplatesService } from './email-templates.service';

class PreviewEmailDto {
  @IsObject()
  content: object;
}
class SaveEmailDto extends PreviewEmailDto {
  @IsInt()
  @Min(0)
  revision: number;
}

@Controller('email-templates')
@Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
export class EmailTemplatesController {
  constructor(private readonly templates: EmailTemplatesService) {}

  @Get()
  async list() {
    return { data: await this.templates.list() };
  }

  @Post(':id/preview')
  preview(@Param('id') id: string, @Body() dto: PreviewEmailDto) {
    return { data: this.templates.preview(id, dto.content) };
  }

  @Put(':id')
  async save(@Param('id') id: string, @Body() dto: SaveEmailDto) {
    return { data: await this.templates.save(id, dto.revision, dto.content) };
  }
}
