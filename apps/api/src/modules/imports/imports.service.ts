import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import * as XLSX from 'xlsx';
import { Repository } from 'typeorm';
import { BillingEngineService } from '../bills/services/billing-engine.service';
import { Lease, LeaseStatus, RentCycle } from '../leases/entities/lease.entity';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import {
  HistoryExcelParser,
  LEASE_COLUMNS,
  READING_COLUMNS,
} from './parsers/history-excel.parser';
import { emptyStats, HistoryImporter } from './importers/history-importer';
import { HistoryContextValidator } from './validators/history-context.validator';
import {
  HistoryRowValidator,
  HistoryValidationError,
  roomKeyOf,
} from './validators/history-row.validator';
import {
  ImportHistoryConfirmResultDto,
  ImportHistoryPreviewResultDto,
} from './dto/import-history-result.dto';
import {
  DATE_FORMAT_HINT,
  HistoryImportData,
  HistoryLeaseCommand,
  HistoryParseResult,
  HistoryReadingCommand,
} from './types/history-row.type';

dayjs.extend(utc);

/** 单个 Sheet 最大导入行数 */
const MAX_IMPORT_ROWS = 1000;

/** 预览行数上限 */
const PREVIEW_ROW_LIMIT = 10;

/** 历史数据导入服务（双 Sheet：租约台账 + 抄表记录） */
@Injectable()
export class ImportsService {
  constructor(
    @InjectRepository(ImportBatch)
    private readonly importBatchRepository: Repository<ImportBatch>,
    private readonly parser: HistoryExcelParser,
    private readonly validator: HistoryRowValidator,
    private readonly contextValidator: HistoryContextValidator,
    private readonly importer: HistoryImporter,
    private readonly billingEngine: BillingEngineService,
  ) {}

  /** 生成并返回 Excel 模板（租约台账 + 抄表记录 + 填写说明） */
  generateTemplate(): Buffer {
    const workbook = XLSX.utils.book_new();

    const leaseSheet = XLSX.utils.aoa_to_sheet([
      LEASE_COLUMNS.map((col) => col.header),
      [
        '阳光花园',
        '101',
        '张三',
        '13800138000',
        '2024-01-01',
        '2024-06-30',
        1500,
        50,
        30,
        20,
        1500,
        100,
        1,
        1,
        '示例租约',
      ],
    ]);
    XLSX.utils.book_append_sheet(workbook, leaseSheet, '租约台账');

    const readingSheet = XLSX.utils.aoa_to_sheet([
      READING_COLUMNS.map((col) => col.header),
      ['阳光花园', '101', '2024-01-01', 100, 500, '入住初始读数'],
      ['阳光花园', '101', '2024-01-31', 115, 560, '1 月底抄表'],
    ]);
    XLSX.utils.book_append_sheet(workbook, readingSheet, '抄表记录');

    const instructionData = [
      ['说明', ''],
      [
        'Sheet「租约台账」',
        '一行 = 一份租约；账单由系统按租约与抄表记录自动生成',
      ],
      [
        'Sheet「抄表记录」',
        '一行 = 一次抄表；水表/电表读数至少填一项，同一房间水电同一天抄表',
      ],
      ['公寓名称', '必须已存在且已交付、正常经营（不会自动创建公寓）'],
      [
        '房间号/租客',
        '房间不存在则自动创建；租客姓名与手机号可选，留空时系统自动生成「待补录」占位租客，后续可在租客管理补全',
      ],
      [
        '租约开始日期',
        `必填，支持 ${DATE_FORMAT_HINT}（Excel 日期单元格亦兼容）`,
      ],
      ['租约结束日期', '可空，默认开始日期 + 6 个月，日期格式同上'],
      [
        '租约重叠',
        '同房间多段租约重叠时，前段自动裁剪到后段开始前一天（视为提前退租）',
      ],
      ['抄表日期', '须落在某段租约期间内，或紧邻前后 31 天内，日期格式同上'],
      [
        '读数覆盖',
        '出账周期的起止边界缺读数时，该期账单将跳过不生成（不影响导入成功）；读数越齐全生成的账单越完整',
      ],
      ['导入结果', '导入日之前的全部应出账单（含押金账单）自动生成并记为已收'],
      ['行数限制', `每个 Sheet 最多 ${MAX_IMPORT_ROWS} 行`],
    ];
    const instructionSheet = XLSX.utils.aoa_to_sheet(instructionData);
    XLSX.utils.book_append_sheet(workbook, instructionSheet, '填写说明');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** 预览校验：解析 → 行级校验 → 上下文校验（查库），并暂存文件待确认 */
  async preview(
    buffer: Buffer,
    operatorId: string,
  ): Promise<ImportHistoryPreviewResultDto> {
    const parsed = this.parseAndCheckSize(buffer);
    const { data, errors } = await this.validateAll(parsed);

    const batch = await this.importBatchRepository.save(
      this.importBatchRepository.create({
        type: 'history',
        status: ImportBatchStatus.PENDING,
        totalRows: parsed.leases.length + parsed.readings.length,
        successRows: 0,
        failedRows: errors.length,
        errors,
        operatorId,
      }),
    );

    // 将原始文件以 base64 形式暂存（confirm 时重放解析与校验）
    await this.importBatchRepository.update(batch.id, {
      filePath: buffer.toString('base64'),
    });

    return {
      batchId: batch.id,
      totalRows: batch.totalRows,
      validRows: data.leases.length + data.readings.length,
      invalidRows: errors.length,
      errors,
      stats: this.buildPreviewStats(data),
      previewRows: {
        leases: data.leases
          .slice(0, PREVIEW_ROW_LIMIT)
          .map((lease) => this.leaseToPreview(lease)),
        readings: data.readings
          .slice(0, PREVIEW_ROW_LIMIT)
          .map((reading) => this.readingToPreview(reading)),
      },
    };
  }

  /** 确认导入：重放解析与校验，无错则单事务整批导入 */
  async confirm(
    batchId: string,
    operatorId: string,
    generateBills = true,
  ): Promise<ImportHistoryConfirmResultDto> {
    const batch = await this.importBatchRepository.findOneBy({ id: batchId });
    if (!batch) throw new NotFoundException('导入批次不存在');
    if (batch.status !== ImportBatchStatus.PENDING) {
      throw new BadRequestException('该批次已处理，不能重复导入');
    }
    if (!batch.filePath) {
      throw new BadRequestException('批次文件已过期，请重新预览');
    }

    // 抢占式占位（并发安全）：仅当批次仍为 PENDING 时原子清空文件指针，
    // 未抢到的并发请求 affected=0 直接拒绝，避免同一批次重复导入
    const claim = await this.importBatchRepository.update(
      { id: batchId, status: ImportBatchStatus.PENDING },
      { filePath: null },
    );
    if ((claim.affected ?? 0) === 0) {
      throw new BadRequestException('该批次已处理，不能重复导入');
    }

    const buffer = Buffer.from(batch.filePath, 'base64');
    const parsed = this.parseAndCheckSize(buffer);
    const { data, errors } = await this.validateAll(parsed);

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
        stats: emptyStats(),
        errors,
      };
    }

    const stats = await this.importer.execute(data, operatorId, {
      generateBills,
    });

    await this.importBatchRepository.update(batchId, {
      status: ImportBatchStatus.COMPLETED,
      successRows: data.leases.length + data.readings.length,
      failedRows: 0,
      stats,
      filePath: null,
    });

    return {
      batchId,
      successRows: data.leases.length + data.readings.length,
      failedRows: 0,
      stats,
    };
  }

  /** 下载失败明细 */
  async downloadErrors(batchId: string): Promise<Buffer> {
    const batch = await this.importBatchRepository.findOneBy({ id: batchId });
    if (!batch) throw new NotFoundException('导入批次不存在');
    if (!batch.errors || batch.errors.length === 0) {
      throw new BadRequestException('该批次没有错误明细');
    }

    const headers = ['行号', '列名', '错误原因'];
    const rows = batch.errors.map((error) => [
      error.row,
      error.column ?? '',
      error.message,
    ]);

    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    XLSX.utils.book_append_sheet(workbook, sheet, '错误明细');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** 解析并校验单 Sheet 行数上限 */
  private parseAndCheckSize(buffer: Buffer): HistoryParseResult {
    const parsed = this.parser.parse(buffer);
    if (parsed.leases.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `「租约台账」单次最多 ${MAX_IMPORT_ROWS} 行，当前 ${parsed.leases.length} 行`,
      );
    }
    if (parsed.readings.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `「抄表记录」单次最多 ${MAX_IMPORT_ROWS} 行，当前 ${parsed.readings.length} 行`,
      );
    }
    return parsed;
  }

  /** 行级校验 + 上下文校验（有行级错误时跳过查库） */
  private async validateAll(parsed: HistoryParseResult): Promise<{
    data: HistoryImportData;
    errors: HistoryValidationError[];
  }> {
    const { data, errors } = this.validator.validate(parsed);
    if (errors.length > 0) return { data, errors };
    const contextErrors = await this.contextValidator.validate(data);
    return { data, errors: contextErrors };
  }

  /** 预览统计：房间数 / 租客数 / 租约数 / 押金笔数 / 抄表记录数 / 估算账单数 */
  private buildPreviewStats(data: HistoryImportData): Record<string, number> {
    const deposits = data.leases.reduce(
      (sum, lease) =>
        sum +
        (lease.depositAmount > 0 ? 1 : 0) +
        (lease.keyDepositAmount > 0 ? 1 : 0),
      0,
    );
    const periodicBills = data.leases.reduce(
      (sum, lease) => sum + this.countBillingDates(lease),
      0,
    );
    return {
      rooms: new Set(
        data.leases.map((l) => roomKeyOf(l.apartmentName, l.roomNo)),
      ).size,
      tenants: this.countEstimatedTenants(data),
      leases: data.leases.length,
      deposits,
      meterReadings: data.readings.length,
      estimatedBills: periodicBills + deposits,
    };
  }

  /** 预览统计：估算本次导入涉及的租客数（含将生成的占位租客） */
  private countEstimatedTenants(data: HistoryImportData): number {
    const realPhones = new Set(
      data.leases.map((l) => l.tenantPhone).filter(Boolean),
    );
    const roomsWithPlaceholder = new Set(
      data.leases
        .filter((l) => !l.tenantPhone)
        .map((l) => roomKeyOf(l.apartmentName, l.roomNo)),
    );
    return realPhones.size + roomsWithPlaceholder.size;
  }

  /** 复用引擎纯函数推算租约 ≤ 今天的出账日数量 */
  private countBillingDates(lease: HistoryLeaseCommand): number {
    const leaseLike = {
      startDate: lease.startDate,
      endDate: lease.endDate,
      rentCycle: RentCycle.MONTHLY,
      status: LeaseStatus.ACTIVE,
    } as Lease;
    return this.billingEngine.getBillingDatesThrough(leaseLike, new Date())
      .length;
  }

  /** 租约命令 → 中文键预览行 */
  private leaseToPreview(lease: HistoryLeaseCommand): Record<string, unknown> {
    return {
      公寓名称: lease.apartmentName,
      房间号: lease.roomNo,
      租客姓名: lease.tenantName ?? '',
      租客手机号: lease.tenantPhone ?? '',
      租约开始日期: dayjs.utc(lease.startDate).format('YYYY-MM-DD'),
      租约结束日期: dayjs.utc(lease.endDate).format('YYYY-MM-DD'),
      租金: lease.rentAmount,
      管理费: lease.managementFee,
      网费: lease.networkFee,
      卫生费: lease.sanitationFee,
      押金: lease.depositAmount,
      钥匙押金: lease.keyDepositAmount,
      水费单价: lease.waterUnitPrice,
      电费单价: lease.powerUnitPrice,
      备注: lease.note ?? '',
    };
  }

  /** 抄表命令 → 中文键预览行 */
  private readingToPreview(
    reading: HistoryReadingCommand,
  ): Record<string, unknown> {
    return {
      公寓名称: reading.apartmentName,
      房间号: reading.roomNo,
      抄表日期: dayjs.utc(reading.readingDate).format('YYYY-MM-DD'),
      水表读数: reading.waterValue ?? '',
      电表读数: reading.powerValue ?? '',
      备注: reading.note ?? '',
    };
  }
}
