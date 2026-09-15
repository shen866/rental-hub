import { ImportBulkResult } from './entities/import-bulk-result.entity';
import { ImportCorrectionsService } from './import-corrections.service';
import {
  ImportCorrectionDto,
  ImportRevokeDto,
  ImportRevokePreviewDto,
} from './dto/import-correction.dto';
import { ImportRevision } from './entities/import-revision.entity';
import { ImportHandoverService } from './import-handover.service';
import {
  ImportHandoverDto,
  VerifyOpeningBillDto,
} from './dto/import-handover.dto';
import { ImportHandoverItemDto } from './dto/import-handover-item.dto';
import {
  ImportBulkDto,
  ImportBulkItemDto,
  ImportTaskQueryDto,
} from './dto/import-bulk.dto';
import { Lease } from '../leases/entities/lease.entity';
import { Bill } from '../bills/entities/bill.entity';
import {
  Body,
  BadRequestException,
  Controller,
  Get,
  HttpCode,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { ImportHistoryConfirmDto } from './dto/import-history-confirm.dto';
import {
  ImportHistoryConfirmResultDto,
  ImportHistoryPreviewResultDto,
} from './dto/import-history-result.dto';
import { ListImportBatchesQueryDto } from './dto/list-import-batches-query.dto';
import { ImportBillsQueryDto } from './dto/import-bills-query.dto';
import {
  OpeningBillsQueryDto,
  OpeningBillsResultDto,
  OpeningBillVerifyResultDto,
  VerifyOpeningBillsDto,
} from './dto/import-opening-bills.dto';
import { ImportBatch } from './entities/import-batch.entity';
import {
  BILL_SHEET_NAME,
  LEASE_SHEET_NAME,
  READING_SHEET_NAME,
  type ImportOptions,
} from './types/history-row.type';
import {
  ImportRowValuesDto,
  UpdateImportRowDto,
} from './dto/import-row-values.dto';
import { ImportsService } from './imports.service';
import { ImportReadingService } from './import-reading.service';
import { ImportReadingDto } from './dto/import-reading.dto';
import { MeterReading } from '../bills/entities/meter-reading.entity';

@ApiTags('history-imports')
@Controller('staff/imports/history')
@RequirePermissions(PERMISSIONS.IMPORT_MANAGE)
export class ImportsController {
  constructor(
    private readonly corrections: ImportCorrectionsService,
    private readonly importsService: ImportsService,
    private readonly handoverService: ImportHandoverService,
    private readonly readingService: ImportReadingService,
  ) {}

  @Post('handover/:leaseId/corrections')
  @ApiOperation({ summary: '修正暂存资料并使受影响的接续确认失效' })
  @ApiOkResponse({ type: Lease })
  correct(
    @Param('leaseId', ParseUUIDPipe) id: string,
    @Body() input: ImportCorrectionDto,
    @CurrentUser() user: User,
  ) {
    return this.corrections.correct(id, input, user.id);
  }

  @Get('handover/:leaseId/history')
  @ApiOperation({ summary: '查询导入纠错与撤销历史' })
  @ApiOkResponse({ type: [ImportRevision] })
  correctionHistory(@Param('leaseId', ParseUUIDPipe) id: string) {
    return this.corrections.history(id);
  }

  @Get('handover/:leaseId/revoke-preview')
  @ApiOperation({ summary: '预览撤销的依赖范围及阻塞原因' })
  @ApiOkResponse({ type: ImportRevokePreviewDto })
  revokePreview(@Param('leaseId', ParseUUIDPipe) id: string) {
    return this.corrections.previewRevoke(id);
  }

  @Post('handover/:leaseId/revoke')
  @ApiOperation({ summary: '撤销未发布导入数据，保留来源及历史' })
  revoke(
    @Param('leaseId', ParseUUIDPipe) id: string,
    @Body() input: ImportRevokeDto,
    @CurrentUser() user: User,
  ) {
    return this.corrections.revoke(id, input, user.id);
  }

  @Post('handover/:leaseId/readings')
  @ApiOperation({ summary: '在当前导入租约中补充历史读数' })
  @ApiOkResponse({ type: [MeterReading] })
  addReading(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() input: ImportReadingDto,
    @CurrentUser() user: User,
  ) {
    return this.readingService.create(leaseId, input, user.id);
  }

  @Get('handover')
  @ApiOperation({ summary: '历史租约迁入检查列表' })
  @ApiOkResponse({ type: [ImportHandoverItemDto] })
  handovers(
    @Query() query: ImportTaskQueryDto,
  ): Promise<ImportHandoverItemDto[]> {
    return this.handoverService.list(query.batchId);
  }

  @Get('bulk/results')
  @ApiOperation({
    summary: '恢复最近批量办理结果，可按 runId 回查单次批量操作',
  })
  @ApiOkResponse({ type: [ImportBulkResult] })
  bulkResults(@Query('runId') runId?: string) {
    return this.handoverService.bulkResults(runId);
  }

  @Get('opening-bills')
  @ApiOperation({ summary: '跨租约列出待核实期初已收的历史账单' })
  @ApiOkResponse({ type: OpeningBillsResultDto })
  openingBills(
    @Query() query: OpeningBillsQueryDto,
  ): Promise<OpeningBillsResultDto> {
    return this.handoverService.openingBills(query);
  }

  @Post('opening-bills/verify')
  @ApiOperation({
    summary: '批量核实期初已收：只处理提交的账单，未提交的保持待核实',
  })
  @ApiOkResponse({ type: [OpeningBillVerifyResultDto] })
  verifyOpeningBills(
    @Body() input: VerifyOpeningBillsDto,
    @CurrentUser() user: User,
  ): Promise<OpeningBillVerifyResultDto[]> {
    return this.handoverService.verifyOpeningBills(input, user.id);
  }

  @Post('bulk/publish')
  @ApiOperation({ summary: '批量启用已检查的租约，逐份返回结果' })
  @ApiOkResponse({ type: [ImportBulkItemDto] })
  bulkPublish(@Body() input: ImportBulkDto, @CurrentUser() user: User) {
    return this.handoverService.bulk(input, user.id, true);
  }

  @Post('bulk/handover')
  @ApiOperation({ summary: '为所选租约批量补充固定或含租水电规则' })
  @ApiOkResponse({ type: [ImportBulkItemDto] })
  bulkHandover(@Body() input: ImportBulkDto, @CurrentUser() user: User) {
    return this.handoverService.bulk(input, user.id, false);
  }

  @Post('handover/:leaseId')
  @ApiOperation({ summary: '确认历史租约收费接续范围' })
  handover(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() input: ImportHandoverDto,
    @CurrentUser() user: User,
  ): Promise<Lease> {
    return this.handoverService.confirm(leaseId, input, user.id);
  }

  @Post('handover/:leaseId/publish')
  @ApiOperation({ summary: '完成接续确认并将历史租约启用为正常经营' })
  publish(@Param('leaseId', ParseUUIDPipe) leaseId: string): Promise<Lease> {
    return this.handoverService.publish(leaseId);
  }

  @Get('handover/:leaseId/bills')
  @ApiOperation({ summary: '导入模块内查看租约的历史账单（服务端分页）' })
  @ApiOkResponse({ type: PaginatedResponse(Bill) })
  handoverBills(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Query() query: ImportBillsQueryDto,
  ): Promise<PaginatedResult<Bill>> {
    return this.handoverService.bills(leaseId, query);
  }

  @Post('bills/:billId/verify')
  @ApiOperation({ summary: '核实历史账单期初已收' })
  verifyBill(
    @Param('billId', ParseUUIDPipe) billId: string,
    @Body() input: VerifyOpeningBillDto,
  ): Promise<Bill> {
    return this.handoverService.verifyBill(billId, input);
  }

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
      required: ['file', 'sourceName', 'cutoffDate', 'mode'],
      properties: {
        sourceName: { type: 'string', description: '来源台账名称，补录沿用' },
        cutoffDate: { type: 'string', format: 'date' },
        mode: { type: 'string', enum: ['INITIAL', 'SUPPLEMENT'] },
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
  preview(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOptions,
    @CurrentUser() user: User,
  ): Promise<ImportHistoryPreviewResultDto> {
    if (!file?.buffer) throw new BadRequestException('请选择 Excel 文件');
    return this.importsService.preview(file.buffer, user.id, options);
  }

  @Post('confirm')
  @ApiOperation({ summary: '确认导入历史数据' })
  confirm(
    @Body() dto: ImportHistoryConfirmDto,
    @CurrentUser() user: User,
  ): Promise<ImportHistoryConfirmResultDto> {
    return this.importsService.confirm(dto.batchId, user.id);
  }

  @Post(':batchId/refresh')
  @ApiOperation({ summary: '恢复草稿并重新校验预览' })
  refresh(
    @Param('batchId', ParseUUIDPipe) batchId: string,
  ): Promise<ImportHistoryPreviewResultDto> {
    return this.importsService.refresh(batchId);
  }

  @Get('batches')
  @ApiOperation({ summary: '查看导入任务与结果（服务端分页，可按状态筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(ImportBatch) })
  list(@Query() query: ListImportBatchesQueryDto) {
    return this.importsService.list(query);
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

  @Get('tasks/:batchId')
  @ApiOperation({ summary: '恢复导入任务原始校验明细' })
  @ApiOkResponse({ type: ImportHistoryPreviewResultDto })
  detail(@Param('batchId', ParseUUIDPipe) batchId: string) {
    return this.importsService.detail(batchId);
  }

  @Get('batches/:batchId/rows/:sheet/:rowNumber')
  @ApiOperation({
    summary: '查看错误行：文件原值、覆盖层合并值与该行修正记录',
  })
  @ApiOkResponse({ type: ImportRowValuesDto })
  rowValues(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('sheet') sheet: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
  ): Promise<ImportRowValuesDto> {
    this.assertBusinessSheet(sheet);
    return this.importsService.rowValues(batchId, sheet, rowNumber);
  }

  @Put('batches/:batchId/rows/:sheet/:rowNumber')
  @ApiOperation({
    summary: '在线修正错误行：upsert 覆盖层或还原为文件值，不触发重校验',
  })
  @ApiOkResponse({ type: ImportRowValuesDto })
  updateRowValues(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Param('sheet') sheet: string,
    @Param('rowNumber', ParseIntPipe) rowNumber: number,
    @Body() input: UpdateImportRowDto,
    @CurrentUser() user: User,
  ): Promise<Record<string, unknown>> {
    this.assertBusinessSheet(sheet);
    return this.importsService.applyRowCorrection(
      batchId,
      sheet,
      rowNumber,
      input.set,
      input.revert,
      user.id,
      input.reason,
    );
  }

  /** :sheet 只允许三张业务工作表（与解析器内部表名一致） */
  private assertBusinessSheet(sheet: string) {
    if (
      ![LEASE_SHEET_NAME, BILL_SHEET_NAME, READING_SHEET_NAME].includes(sheet)
    )
      throw new BadRequestException(`未知工作表：${sheet}`);
  }
}
