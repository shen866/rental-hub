import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import { ImportHistoryConfirmDto } from './dto/import-history-confirm.dto';
import {
  ImportHistoryConfirmResultDto,
  ImportHistoryPreviewResultDto,
} from './dto/import-history-result.dto';
import { ImportsService } from './imports.service';

@ApiTags('history-imports')
@Controller('staff/imports/history')
@RequirePermissions(PERMISSIONS.IMPORT_MANAGE)
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Get('template')
  @ApiOperation({ summary: '下载历史数据导入模板' })
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  downloadTemplate(@Res() res: Response): void {
    const buffer = this.importsService.generateTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="history-import-template.xlsx"',
    );
    res.send(buffer);
  }

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ summary: '上传并预览校验历史数据' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Excel 文件（.xlsx）',
        },
      },
    },
  })
  @UseInterceptors(FileInterceptor('file'))
  preview(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ): Promise<ImportHistoryPreviewResultDto> {
    return this.importsService.preview(file.buffer, user.id);
  }

  @Post('confirm')
  @ApiOperation({ summary: '确认导入历史数据' })
  confirm(
    @Body() dto: ImportHistoryConfirmDto,
    @CurrentUser() user: User,
  ): Promise<ImportHistoryConfirmResultDto> {
    return this.importsService.confirm(
      dto.batchId,
      user.id,
      dto.generateBills ?? true,
    );
  }

  @Get('errors/:batchId')
  @ApiOperation({ summary: '下载导入失败明细' })
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  async downloadErrors(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.importsService.downloadErrors(batchId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="import-errors-${batchId}.xlsx"`,
    );
    res.send(buffer);
  }
}
