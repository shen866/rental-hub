import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as XLSX from 'xlsx';
import { Repository } from 'typeorm';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { HistoryRowValidator } from './validators/history-row.validator';
import {
  ImportHistoryConfirmResultDto,
  ImportHistoryPreviewResultDto,
} from './dto/import-history-result.dto';
import { HistoryImportCommand } from './types/history-row.type';

/** 单次最大导入行数 */
const MAX_IMPORT_ROWS = 1000;

/** 历史数据导入服务 */
@Injectable()
export class ImportsService {
  constructor(
    @InjectRepository(ImportBatch)
    private readonly importBatchRepository: Repository<ImportBatch>,
    private readonly parser: HistoryExcelParser,
    private readonly validator: HistoryRowValidator,
    private readonly importer: HistoryImporter,
  ) {}

  /** 生成并返回 Excel 模板 */
  generateTemplate(): Buffer {
    const headers = [
      '公寓名称',
      '房间号',
      '租客姓名',
      '租客手机号',
      '账单年月',
      '租约开始日期',
      '租约结束日期',
      '租金',
      '水费_上期读数',
      '水费_本期读数',
      '水费_单价',
      '水费_金额',
      '电费_上期读数',
      '电费_本期读数',
      '电费_单价',
      '电费_金额',
      '其他费用1_名称',
      '其他费用1_金额',
      '其他费用2_名称',
      '其他费用2_金额',
      '其他费用3_名称',
      '其他费用3_金额',
      '实收金额',
      '收款日期',
      '收款方式',
      '备注',
    ];

    const exampleRow = [
      '阳光花园',
      '101',
      '张三',
      '13800138000',
      '2024-03',
      '2024-03-01',
      '2025-02-28',
      1500,
      120,
      130,
      5,
      50,
      500,
      600,
      1,
      100,
      '物业费',
      50,
      '',
      '',
      '',
      '',
      1650,
      '2024-03-05',
      '微信',
      '3月账单',
    ];

    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([headers, exampleRow]);
    XLSX.utils.book_append_sheet(workbook, sheet, '月度台账');

    const instructionData = [
      ['列名', '必填', '说明'],
      ['公寓名称', '是', '不存在会自动创建'],
      ['房间号', '是', '同公寓内唯一'],
      ['租客姓名', '是', ''],
      ['租客手机号', '是', '租客唯一标识'],
      ['账单年月', '是', 'YYYY-MM'],
      ['租约开始日期', '首次导入必填', 'YYYY-MM-DD'],
      ['租约结束日期', '否', '默认开始日期+1年'],
      ['租金', '是', '该月应收租金'],
      ['水费_上期读数', '否', ''],
      ['水费_本期读数', '否', ''],
      ['水费_单价', '否', '元/吨'],
      ['水费_金额', '否', '不填则按读数*单价计算'],
      ['电费_上期读数', '否', ''],
      ['电费_本期读数', '否', ''],
      ['电费_单价', '否', '元/度'],
      ['电费_金额', '否', ''],
      ['其他费用N_名称/金额', '否', '最多3条'],
      ['实收金额', '否', '默认0'],
      ['收款日期', '否', 'YYYY-MM-DD，默认账单年月首目'],
      ['收款方式', '否', '现金/微信/支付宝/转账/其他'],
      ['备注', '否', ''],
    ];
    const instructionSheet = XLSX.utils.aoa_to_sheet(instructionData);
    XLSX.utils.book_append_sheet(workbook, instructionSheet, '填写说明');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** 预览校验 */
  async preview(
    buffer: Buffer,
    operatorId: string,
  ): Promise<ImportHistoryPreviewResultDto> {
    const rows = this.parser.parse(buffer);
    if (rows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `单次导入最多 ${MAX_IMPORT_ROWS} 行，当前 ${rows.length} 行`,
      );
    }

    const { commands, errors } = this.validator.validate(rows);

    const batch = await this.importBatchRepository.save(
      this.importBatchRepository.create({
        type: 'history',
        status: ImportBatchStatus.PENDING,
        totalRows: rows.length,
        successRows: 0,
        failedRows: errors.length,
        errors,
        operatorId,
      }),
    );

    // 将原始文件以 buffer 形式暂存在 record 中（小文件场景）
    await this.importBatchRepository.update(batch.id, {
      filePath: buffer.toString('base64'),
    });

    return {
      batchId: batch.id,
      totalRows: rows.length,
      validRows: commands.length,
      invalidRows: errors.length,
      errors: errors,
      preview: commands.slice(0, 10).map((c) => this.commandToPreview(c)),
    };
  }

  /** 确认导入 */
  async confirm(
    batchId: string,
    operatorId: string,
  ): Promise<ImportHistoryConfirmResultDto> {
    const batch = await this.importBatchRepository.findOneBy({ id: batchId });
    if (!batch) throw new NotFoundException('导入批次不存在');
    if (batch.status !== ImportBatchStatus.PENDING) {
      throw new BadRequestException('该批次已处理，不能重复导入');
    }
    if (!batch.filePath) {
      throw new BadRequestException('批次文件已过期，请重新预览');
    }

    const buffer = Buffer.from(batch.filePath, 'base64');
    const rows = this.parser.parse(buffer);
    const { commands, errors } = this.validator.validate(rows);

    if (errors.length > 0) {
      await this.importBatchRepository.update(batchId, {
        status: ImportBatchStatus.FAILED,
        failedRows: errors.length,
        errors,
      });
      return {
        batchId,
        successRows: 0,
        failedRows: errors.length,
        stats: this.emptyStats(),
        errors: errors,
      };
    }

    const stats = await this.importer.execute(commands, operatorId);

    await this.importBatchRepository.update(batchId, {
      status: ImportBatchStatus.COMPLETED,
      successRows: commands.length,
      failedRows: 0,
      stats,
      filePath: null,
    });

    return {
      batchId,
      successRows: commands.length,
      failedRows: 0,
      stats: stats,
    };
  }

  /** 下载失败明细 */
  async downloadErrors(batchId: string): Promise<Buffer> {
    const batch = await this.importBatchRepository.findOneBy({ id: batchId });
    if (!batch) throw new NotFoundException('导入批次不存在');
    if (!batch.errors || batch.errors.length === 0) {
      throw new BadRequestException('该批次没有错误明细');
    }

    const headers = [
      '行号',
      '列名',
      '错误原因',
      '公寓名称',
      '房间号',
      '租客姓名',
      '租客手机号',
      '账单年月',
    ];

    const rows = batch.errors.map((error) => [
      error.row,
      error.column ?? '',
      error.message,
      '',
      '',
      '',
      '',
      '',
    ]);

    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    XLSX.utils.book_append_sheet(workbook, sheet, '错误明细');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  private commandToPreview(
    command: HistoryImportCommand,
  ): Record<string, unknown> {
    return {
      公寓名称: command.apartmentName,
      房间号: command.roomNo,
      租客姓名: command.tenantName,
      租客手机号: command.tenantPhone,
      账单年月: command.billingMonth,
      租金: command.rentAmount,
      水费: this.calculateUtilityAmount(command.water),
      电费: this.calculateUtilityAmount(command.power),
      其他费用: command.otherFees.reduce((sum, f) => sum + f.amount, 0),
      应收合计:
        command.rentAmount +
        this.calculateUtilityAmount(command.water) +
        this.calculateUtilityAmount(command.power) +
        command.otherFees.reduce((sum, f) => sum + f.amount, 0),
      实收金额: command.paidAmount,
    };
  }

  private calculateUtilityAmount(line: {
    amount?: number;
    currentReading?: number;
    previousReading?: number;
    unitPrice?: number;
  }): number {
    if (line.amount !== undefined) return line.amount;
    if (
      line.currentReading !== undefined &&
      line.previousReading !== undefined &&
      line.unitPrice !== undefined
    ) {
      return (
        Math.max(0, line.currentReading - line.previousReading) * line.unitPrice
      );
    }
    return 0;
  }

  private emptyStats(): Record<string, number> {
    return {
      apartments: 0,
      rooms: 0,
      tenants: 0,
      leases: 0,
      meters: 0,
      meterReadings: 0,
      bills: 0,
      billItems: 0,
      payments: 0,
    };
  }
}
