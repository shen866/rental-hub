import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { ImportBatch } from './entities/import-batch.entity';
import { ImportConfirmResultDto } from './dto/import-confirm-result.dto';
import { ImportRowSetDto } from './dto/import-row-set.dto';
import { ListImportBatchesQueryDto } from './dto/list-import-batches-query.dto';
import { ImportsService } from './imports.service';

const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** 历史租约迁入：单工作表批次导入，待提交批次可继续办理或清除，提交即启用经营 */
@ApiTags('history-imports')
@Controller('staff/imports/history')
@RequirePermissions(PERMISSIONS.IMPORT_MANAGE)
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Get('template')
  @ApiOperation({ summary: '下载历史租约迁入模板（单工作表）' })
  @ApiProduces(XLSX_CONTENT_TYPE)
  downloadTemplate(@Res() res: Response): void {
    this.sendWorkbook(
      res,
      this.importsService.generateTemplate(),
      'lease-import-template.xlsx',
    );
  }

  @Get('export')
  @ApiOperation({
    summary: '导出已迁入租约（含系统编号），编辑后可重新上传更新',
  })
  @ApiProduces(XLSX_CONTENT_TYPE)
  async exportLeases(@Res() res: Response): Promise<void> {
    this.sendWorkbook(
      res,
      await this.importsService.exportLeases(),
      'leased-leases-export.xlsx',
    );
  }

  @Post('batches')
  @ApiOperation({ summary: '上传 Excel 创建待提交批次并完成首次校验' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Excel 文件（.xlsx）',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async createBatch(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ): Promise<ImportBatch> {
    if (!file?.buffer) throw new BadRequestException('请选择 Excel 文件');
    return this.importsService.createBatch(
      file.buffer,
      file.originalname,
      user.id,
    );
  }

  @Get('batches')
  @ApiOperation({ summary: '分页查看迁入批次（可按状态筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(ImportBatch) })
  listBatches(@Query() query: ListImportBatchesQueryDto) {
    return this.importsService.list(query);
  }

  @Get('batches/:batchId')
  @ApiOperation({ summary: '批次详情：行数据与最近一次校验结果' })
  @ApiOkResponse({ type: ImportBatch })
  getBatch(@Param('batchId', ParseUUIDPipe) batchId: string) {
    return this.importsService.getDetail(batchId);
  }

  @Delete('batches/:batchId')
  @ApiOperation({ summary: '清除待提交批次' })
  removeBatch(@Param('batchId', ParseUUIDPipe) batchId: string) {
    return this.importsService.removeBatch(batchId);
  }

  @Post('batches/:batchId/file')
  @ApiOperation({ summary: '重新上传 Excel，整体替换批次行' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Excel 文件（.xlsx）',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadBatchFile(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<ImportBatch> {
    if (!file?.buffer) throw new BadRequestException('请选择 Excel 文件');
    return this.importsService.replaceBatchFile(
      batchId,
      file.buffer,
      file.originalname,
    );
  }

  @Post('batches/:batchId/rows')
  @ApiOperation({ summary: '在线新增一行租约资料' })
  async addBatchRow(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() input: ImportRowSetDto,
  ): Promise<ImportBatch> {
    return this.importsService.addRow(batchId, input.set);
  }

  @Put('batches/:batchId/rows/:rowNumber')
  @ApiOperation({ summary: '在线编辑一行并重新校验' })
  async updateBatchRow(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
    @Body() input: ImportRowSetDto,
  ): Promise<ImportBatch> {
    return this.importsService.updateRow(batchId, rowNumber, input.set);
  }

  @Delete('batches/:batchId/rows/:rowNumber')
  @ApiOperation({ summary: '删除一行租约资料' })
  async deleteBatchRow(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
  ): Promise<ImportBatch> {
    return this.importsService.removeRow(batchId, rowNumber);
  }

  @Get('batches/:batchId/download')
  @ApiOperation({ summary: '下载当前批次行数据（附校验问题表）' })
  @ApiProduces(XLSX_CONTENT_TYPE)
  async downloadBatch(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Res() res: Response,
  ): Promise<void> {
    this.sendWorkbook(
      res,
      await this.importsService.downloadBatch(batchId),
      `lease-import-${batchId}.xlsx`,
    );
  }

  @Post('batches/:batchId/confirm')
  @ApiOperation({ summary: '提交迁入：整批校验通过后一次性落地并启用经营' })
  confirmBatch(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @CurrentUser() user: User,
  ): Promise<ImportConfirmResultDto> {
    return this.importsService.confirm(batchId, user.id);
  }

  private sendWorkbook(res: Response, buffer: Buffer, filename: string): void {
    res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }
}
