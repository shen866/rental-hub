import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { SmartActionDto } from '../dto/smart-review.dto';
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
  ApiExtension,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  manualCategoryChoices,
  payableItemLabels,
  receivableCategoryLabels,
} from '../../../shared/opening-bill-categories';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { decodeMultipartFileName } from '../../../common/utils/file-name.util';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { User } from '../../identity/entities/user.entity';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { ImportBatch } from '../entities/import-batch.entity';
import { MigrationConfirmResultDto } from '../dto/migration-confirm-result.dto';
import { ImportRowSetDto } from '../dto/import-row-set.dto';
import { ListImportBatchesQueryDto } from '../dto/list-import-batches-query.dto';
import { BatchReviewDto, ResolveMissingRoomDto } from '../dto/batch-review.dto';
import { SaveMappingDto } from '../dto/workbook-preview.dto';
import { ImportsService } from '../services/imports.service';
import { migrationSheets } from '../sheets/migration-sheets';

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const workbookFile = {
  type: 'string',
  format: 'binary',
  description: 'Excel 工作簿（.xlsx）',
};
const batchUpload = {
  type: 'object',
  required: ['file'],
  properties: {
    file: workbookFile,
  },
};
const workbookUpload = FileInterceptor('file', {
  limits: {
    fileSize: MAX_IMPORT_FILE_BYTES,
    files: 1,
    fields: 0,
  },
});

/**
 * 数据迁入（合并迁入）：四张业务表共用一个批次，
 * 一行公寓 = 一套公寓 + 一份拿房合同，一行租约按「公寓编号 + 房间号」关联
 * （同文件公寓行优先，其次已迁入公寓的编号）。批次待提交时可继续办理或清除，提交即启用经营。
 */
@ApiTags('migration-imports')
@SessionScope('business')
@Controller('staff/imports/migration')
@RequirePermissions(PERMISSIONS.IMPORT_MANAGE)
export class MigrationImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Get('template')
  @ApiExtension('x-fee-categories', {
    manualCategoryChoices,
    payableItemLabels,
    receivableCategoryLabels,
  })
  @ApiExtension('x-import-sheets', migrationSheets)
  @ApiOperation({ summary: '下载四张业务工作表的数据迁入模板' })
  @ApiProduces(XLSX_CONTENT_TYPE)
  downloadTemplate(@Res() res: Response): void {
    this.sendWorkbook(
      res,
      this.importsService.generateTemplate(),
      'migration-import-template.xlsx',
    );
  }

  @Get('export')
  @RequirePermissions(PERMISSIONS.DATA_EXPORT)
  @ApiOperation({
    summary: '按公寓导出迁移工作簿并打包为 ZIP',
  })
  @ApiOkResponse({
    content: {
      'application/zip': { schema: { type: 'string', format: 'binary' } },
    },
  })
  @ApiProduces('application/zip')
  async exportSystemData(
    @Res() res: Response,
    @CurrentUser() user: User,
  ): Promise<void> {
    const archive = await this.importsService.exportSystemData(user.id);
    res
      .attachment('migration-export.zip')
      .type('application/zip')
      .send(archive);
  }

  @Post('batches')
  @ApiOperation({ summary: '上传 Excel 创建待提交批次并完成首次校验' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: batchUpload })
  @UseInterceptors(workbookUpload)
  async createBatch(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ): Promise<ImportBatch> {
    const { buffer, filename } = this.readWorkbookUpload(file);
    return this.importsService.createBatch(buffer, filename, user.id);
  }

  @Post('batches/smart')
  @ApiOperation({ summary: '智能识别原表并创建可追溯批次' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: batchUpload })
  @UseInterceptors(workbookUpload)
  async createSmart(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ): Promise<BatchReviewDto> {
    const { buffer, filename } = this.readWorkbookUpload(file);
    return this.importsService.createSmart(buffer, filename, user.id);
  }

  @Put('batches/:batchId/review')
  @ApiOperation({ summary: '根据原始坐标复核并重新校验智能批次' })
  reviewSmart(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() input: SmartActionDto,
    @CurrentUser() user: User,
  ): Promise<BatchReviewDto> {
    return this.importsService.reviewSmart(batchId, input, user.id);
  }

  @Post('batches/draft')
  @ApiOperation({ summary: '在线填写：创建空的待提交迁入批次' })
  createDraft(@CurrentUser() user: User): Promise<ImportBatch> {
    return this.importsService.createDraft(user.id);
  }

  @Get('batches')
  @ApiOperation({ summary: '分页查看迁入批次（可按状态筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(ImportBatch) })
  listBatches(
    @Query() query: ListImportBatchesQueryDto,
    @CurrentUser() user: User,
  ) {
    return this.importsService.list(query, user.id);
  }

  @Get('batches/:batchId')
  @ApiOperation({ summary: '批次详情：行数据与最近一次校验结果' })
  @ApiOkResponse({ type: BatchReviewDto })
  getBatch(
    @CurrentUser() user: User,
    @Param('batchId', ParseUUIDPipe) batchId: string,
  ): Promise<BatchReviewDto> {
    return this.importsService.getDetail(batchId, user.id);
  }

  @Delete('batches/:batchId')
  @ApiOperation({ summary: '清除待提交批次' })
  removeBatch(
    @CurrentUser() user: User,
    @Param('batchId', ParseUUIDPipe) batchId: string,
  ) {
    return this.importsService.removeBatch(batchId, user.id);
  }

  @Post('batches/:batchId/file')
  @ApiOperation({ summary: '重新上传 Excel，整体替换批次行' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: batchUpload })
  @UseInterceptors(workbookUpload)
  async uploadBatchFile(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<ImportBatch> {
    const { buffer, filename } = this.readWorkbookUpload(file);
    return this.importsService.replaceBatchFile(batchId, buffer, filename);
  }

  @Put('batches/:batchId/mapping')
  @ApiOperation({ summary: '保存字段映射，从批次原文件重新解析并校验' })
  async saveMapping(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() input: SaveMappingDto,
  ): Promise<ImportBatch> {
    return this.importsService.saveMapping(batchId, input);
  }

  @Post('batches/:batchId/leases/:rowNumber/resolve-missing-room')
  @ApiOperation({ summary: '补齐租约对应的房间或删除该草稿租约' })
  resolveMissingRoom(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
    @Body() input: ResolveMissingRoomDto,
  ): Promise<BatchReviewDto> {
    return this.importsService.resolveMissingRoom(batchId, rowNumber, input);
  }

  @Post('batches/:batchId/rows/:sheet')
  @ApiOperation({
    summary: '在线新增一行（apartments=公寓台账 / leases=租约台账）',
  })
  async addBatchRow(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('sheet') sheet: string,
    @Body() input: ImportRowSetDto,
  ): Promise<ImportBatch> {
    return this.importsService.addRow(batchId, sheet, input.set);
  }

  @Put('batches/:batchId/rows/:sheet/:rowNumber')
  @ApiOperation({ summary: '在线编辑一行并重新校验' })
  async updateBatchRow(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('sheet') sheet: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
    @Body() input: ImportRowSetDto,
  ): Promise<ImportBatch> {
    return this.importsService.updateRow(batchId, sheet, rowNumber, input.set);
  }

  @Delete('batches/:batchId/rows/:sheet/:rowNumber')
  @ApiOperation({ summary: '删除一行' })
  async deleteBatchRow(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('sheet') sheet: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
  ): Promise<ImportBatch> {
    return this.importsService.removeRow(batchId, sheet, rowNumber);
  }

  @Get('batches/:batchId/download')
  @ApiOperation({ summary: '下载当前批次行数据（附校验问题表）' })
  @ApiProduces(XLSX_CONTENT_TYPE)
  async downloadBatch(
    @CurrentUser() user: User,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Res() res: Response,
  ): Promise<void> {
    this.sendWorkbook(
      res,
      await this.importsService.downloadBatch(batchId, user.id),
      `migration-import-${batchId}.xlsx`,
    );
  }

  @Post('batches/:batchId/confirm')
  @ApiOperation({
    summary:
      '提交迁入：整批校验通过后同一事务先落公寓（接管经营）再落租约，启用经营',
  })
  confirmBatch(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @CurrentUser() user: User,
    @Query('revision') revision?: string,
  ): Promise<MigrationConfirmResultDto> {
    return this.importsService.confirm(batchId, user.id, revision);
  }

  private sendWorkbook(res: Response, buffer: Buffer, filename: string): void {
    res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  private readWorkbookUpload(file: Express.Multer.File) {
    if (!file?.buffer) throw new BadRequestException('请选择 Excel 文件');
    return {
      buffer: file.buffer,
      filename: decodeMultipartFileName(file.originalname),
    };
  }
}
