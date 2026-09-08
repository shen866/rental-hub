import { ImportHandoverService } from './import-handover.service';
import {
  ImportHandoverDto,
  VerifyOpeningBillDto,
} from './dto/import-handover.dto';
import { ImportHandoverItemDto } from './dto/import-handover-item.dto';
import { Lease } from '../leases/entities/lease.entity';
import { Bill } from '../bills/entities/bill.entity';
import {
  Body,
  BadRequestException,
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
import { ImportHistoryConfirmDto } from './dto/import-history-confirm.dto';
import {
  ImportHistoryConfirmResultDto,
  ImportHistoryPreviewResultDto,
} from './dto/import-history-result.dto';
import type { ImportOptions } from './types/history-row.type';
import { ImportsService } from './imports.service';

@ApiTags('history-imports')
@Controller('staff/imports/history')
@RequirePermissions(PERMISSIONS.IMPORT_MANAGE)
export class ImportsController {
  constructor(
    private readonly importsService: ImportsService,
    private readonly handoverService: ImportHandoverService,
  ) {}

  @Get('handover')
  @ApiOperation({ summary: '历史租约接管检查列表' })
  @ApiOkResponse({ type: [ImportHandoverItemDto] })
  handovers(): Promise<ImportHandoverItemDto[]> {
    return this.handoverService.list();
  }

  @Post('handover/:leaseId')
  @ApiOperation({ summary: '确认历史租约收费接管范围' })
  handover(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() input: ImportHandoverDto,
    @CurrentUser() user: User,
  ): Promise<Lease> {
    return this.handoverService.confirm(leaseId, input, user.id);
  }

  @Post('handover/:leaseId/publish')
  @ApiOperation({ summary: '完成接管并将历史租约发布到正常经营域' })
  publish(@Param('leaseId', ParseUUIDPipe) leaseId: string): Promise<Lease> {
    return this.handoverService.publish(leaseId);
  }

  @Get('handover/:leaseId/bills')
  @ApiOperation({ summary: '导入模块内查看租约的历史账单' })
  handoverBills(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
  ): Promise<Bill[]> {
    return this.handoverService.bills(leaseId);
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
      required: ['file', 'sourceName', 'takeoverDate', 'mode'],
      properties: {
        sourceName: { type: 'string', description: '来源台账名称，补录沿用' },
        takeoverDate: { type: 'string', format: 'date' },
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
  @ApiOperation({ summary: '查看导入任务与结果' })
  list() {
    return this.importsService.list();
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
