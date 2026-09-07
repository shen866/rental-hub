import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import * as XLSX from 'xlsx';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room } from '../apartments/entities/room.entity';
import { Meter } from '../apartments/entities/meter.entity';
import { Lease } from '../leases/entities/lease.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { Bill } from '../bills/entities/bill.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import { ImportRecord } from './entities/import-record.entity';
import {
  HistoryExcelParser,
  LEASE_COLUMNS,
  BILL_COLUMNS,
  READING_COLUMNS,
} from './parsers/history-excel.parser';
import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from './validators/history-row.validator';
import { HistoryImporter } from './importers/history-importer';
import {
  emptyStats,
  historyFingerprint,
} from './importers/import-context.model';
import type {
  HistoryParseResult,
  ImportOptions,
  HistoryValidationError,
} from './types/history-row.type';
import {
  ImportHistoryPreviewResultDto,
  ImportHistoryConfirmResultDto,
} from './dto/import-history-result.dto';

/** 预览和提交使用相同业务写入路径；预览在数据库事务中验证后回滚。 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly parser: HistoryExcelParser,
    private readonly validator: HistoryRowValidator,
    private readonly importer: HistoryImporter,
  ) {}

  /** 空白模板不包含会被误导入的示例。 */
  generateTemplate(): Buffer {
    const book = XLSX.utils.book_new();
    for (const [name, columns] of [
      ['租约台账', LEASE_COLUMNS],
      ['历史账单', BILL_COLUMNS],
      ['抄表记录', READING_COLUMNS],
    ] as const)
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([columns.map((column) => column.header)]),
        name,
      );
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['项目', '填写规则'],
        [
          '独立导入',
          '只需填写本次具备的工作表，租约编号和账单编号需在同一来源台账中保持稳定。',
        ],
        ['期限类型', '固定期限 / 不定期 / 待核实；不默认补六个月。'],
        [
          '居住情况',
          '在住 / 已退租 / 待核实；已退租填写实际退租日期，不会自动续租或裁剪。',
        ],
        [
          '金额',
          '租金按每期填写，付款周期：月付 / 季付 / 年付；空白为未知，0 为明确零。',
        ],
        [
          '账单',
          '按原账金额导入，不需要水电读数；费用期间不同请拆成不同账单编号。只有总额也可归档。',
        ],
        [
          '累计已收',
          '填写截至接管日前一日累计已收；空白为待核实，不生成虚构现金流水。',
        ],
        [
          '押金',
          '租约表填写约定、已收、已退、已抵扣；不要把押金重复放到账单其他费中。',
        ],
        [
          '读数',
          '水电至少一项；多表或换表请先核对表号；缺月份允许补录，不补零，不重算旧账。',
        ],
        [
          '接管',
          '导入后在接管检查中确认首个租金账期和水电最后已结算读数，再启用后续收费。',
        ],
        [
          '历史日期',
          '历史起租、退租、出账和读数日期须早于接管日；旧账可覆盖接管日之后的期间。',
        ],
        [
          '限制',
          '每张表最多 1000 行，文件最多 5 MB；复杂退款、核销、同日多次交接请先在业务管理中核对。',
        ],
      ]),
      '填写说明',
    );
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** 来源与截止口径在整个任务内固定；补录必须复用原接管日期。 */
  private validateOptions(options: ImportOptions) {
    const takeoverDate = normalizeHistoryDate(options.takeoverDate ?? '');
    if (!options.sourceName?.trim() || options.sourceName.trim().length > 100)
      throw new BadRequestException('来源台账名称必填，最多 100 字');
    if (!takeoverDate || takeoverDate > new Date().toISOString().slice(0, 10))
      throw new BadRequestException('接管日期须为不晚于今天的有效日期');
    if (!['INITIAL', 'SUPPLEMENT'].includes(options.mode))
      throw new BadRequestException('请选择首次迁入或历史补录');
    return { ...options, takeoverDate, sourceName: options.sourceName.trim() };
  }

  /** 保存原文件并生成完整预览；即使有行错误也保留草稿，便于下载修正。 */
  async preview(
    buffer: Buffer,
    operatorId: string,
    rawOptions: ImportOptions,
  ): Promise<ImportHistoryPreviewResultDto> {
    const options = this.validateOptions(rawOptions);
    const parsed = this.parser.parse(buffer);
    const batch = await this.dataSource.getRepository(ImportBatch).save({
      options,
      filePath: buffer.toString('base64'),
      operatorId,
      totalRows:
        parsed.leases.length + parsed.bills.length + parsed.readings.length,
      status: ImportBatchStatus.PENDING,
    });
    return this.previewBatch(batch);
  }

  /** 只锁定实际导入事务的专用通道，防止跨批次并发创建相同来源记录。 */
  private async lockImport(manager: EntityManager) {
    await manager.query('SELECT pg_advisory_xact_lock(1788800000)');
  }

  /** 业务快照包括新增、修改与删除；任何相关环境变化都要求重新确认预览。 */
  private async contextHash(manager: EntityManager) {
    const snapshot: unknown[] = [];
    for (const entity of [
      Apartment,
      Room,
      Tenant,
      Lease,
      Bill,
      Meter,
      MeterReading,
      ImportRecord,
    ]) {
      const rows = await manager
        .getRepository(entity)
        .createQueryBuilder('entity')
        .withDeleted()
        .orderBy('entity.id')
        .getMany();
      snapshot.push(rows);
    }
    return historyFingerprint(snapshot);
  }

  /** 用真正的事务校验数据库约束，成功路径同样回滚，预览不留下业务数据。 */
  private async inspect(batch: ImportBatch, parsed: HistoryParseResult) {
    const validation = this.validator.validate(parsed);
    let stats = emptyStats();
    let warnings: HistoryValidationError[] = [];
    let contextHash = '';
    if (!validation.errors.length) {
      const runner = this.dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction('REPEATABLE READ');
      try {
        await this.lockImport(runner.manager);
        contextHash = await this.contextHash(runner.manager);
        ({ stats, warnings } = await this.importer.execute(
          runner.manager,
          validation.data,
          batch.options!,
          batch.id,
          batch.operatorId!,
        ));
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        const response = error.getResponse();
        validation.errors.push(
          typeof response === 'object' && 'row' in response
            ? (response as HistoryValidationError)
            : { row: '上下文校验', message: error.message },
        );
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    }
    return { ...validation, stats, warnings, contextHash };
  }

  /** 全量分页由前端完成，预览数量与确认数据来自同一文件版本。 */
  private async previewBatch(
    batch: ImportBatch,
  ): Promise<ImportHistoryPreviewResultDto> {
    const parsed = this.parser.parse(Buffer.from(batch.filePath!, 'base64'));
    const result = await this.inspect(batch, parsed);
    const invalidRows = new Set(result.errors.map((error) => error.row)).size;
    await this.dataSource.getRepository(ImportBatch).update(batch.id, {
      contextHash: result.contextHash,
      errors: result.errors,
      warnings: result.warnings,
      stats: result.stats,
      failedRows: invalidRows,
    });
    return {
      batchId: batch.id,
      totalRows: batch.totalRows,
      validRows: batch.totalRows - invalidRows,
      invalidRows,
      errors: result.errors,
      warnings: result.warnings,
      stats: result.stats,
      options: batch.options!,
      previewRows: {
        leases: parsed.leases.map((row) => this.display(row, LEASE_COLUMNS)),
        bills: parsed.bills.map((row) => this.display(row, BILL_COLUMNS)),
        readings: parsed.readings.map((row) =>
          this.display(row, READING_COLUMNS),
        ),
      },
    };
  }

  private display(
    row: object,
    columns: typeof LEASE_COLUMNS,
  ): Record<string, unknown> {
    const values = row as Record<string, unknown>;
    const result: Record<string, unknown> = { 行号: values.rowNumber };
    for (const column of columns)
      result[column.header] = values[column.field] ?? '';
    return result;
  }

  async refresh(batchId: string) {
    const batch = await this.findBatch(batchId);
    if (batch.status !== ImportBatchStatus.PENDING)
      throw new BadRequestException('该批次已完成');
    return this.previewBatch(batch);
  }

  /** 批次记录与业务数据同事务提交；重试返回原结果，不重复写入。 */
  async confirm(
    batchId: string,
    operatorId: string,
  ): Promise<ImportHistoryConfirmResultDto> {
    return this.dataSource.transaction('SERIALIZABLE', async (manager) => {
      await this.lockImport(manager);
      const batch = await manager.getRepository(ImportBatch).findOne({
        where: { id: batchId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!batch) throw new NotFoundException('导入任务不存在');
      if (batch.status === ImportBatchStatus.COMPLETED)
        return {
          batchId,
          successRows: batch.successRows,
          failedRows: 0,
          stats: batch.stats ?? emptyStats(),
        };
      if (!batch.filePath || !batch.options)
        throw new BadRequestException('任务缺少原始文件，请重新上传');
      if (batch.errors?.length)
        throw new BadRequestException('请修正错误并重新预览后再提交');
      if (batch.contextHash !== (await this.contextHash(manager)))
        throw new ConflictException(
          '预览后业务数据已变化，请点击重新校验，再核对提交',
        );
      const { data, errors } = this.validator.validate(
        this.parser.parse(Buffer.from(batch.filePath, 'base64')),
      );
      if (errors.length)
        throw new BadRequestException('文件校验失败，请重新预览');
      const result = await this.importer.execute(
        manager,
        data,
        batch.options,
        batch.id,
        operatorId,
      );
      await manager.getRepository(ImportBatch).update(batch.id, {
        status: ImportBatchStatus.COMPLETED,
        successRows: batch.totalRows,
        failedRows: 0,
        stats: result.stats,
        warnings: result.warnings,
      });
      return {
        batchId,
        successRows: batch.totalRows,
        failedRows: 0,
        stats: result.stats,
      };
    });
  }

  private async findBatch(id: string) {
    const batch = await this.dataSource
      .getRepository(ImportBatch)
      .findOneBy({ id });
    if (!batch) throw new NotFoundException('导入任务不存在');
    return batch;
  }

  /** 草稿与已完成记录均可恢复查看，原文件不会出现在列表接口。 */
  async list() {
    return this.dataSource.getRepository(ImportBatch).find({
      select: {
        id: true,
        status: true,
        options: true,
        totalRows: true,
        successRows: true,
        failedRows: true,
        stats: true,
        createdAt: true,
        updatedAt: true,
      },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  /** 下载原始资料连同错误定位，便于在 Excel 修正后重新上传。 */
  async downloadErrors(batchId: string): Promise<Buffer> {
    const batch = await this.findBatch(batchId);
    const book = this.parser.readWorkbook(
      Buffer.from(batch.filePath!, 'base64'),
    );
    const name = '校验问题';
    if (book.SheetNames.includes(name)) {
      book.SheetNames = book.SheetNames.filter((sheet) => sheet !== name);
      delete book.Sheets[name];
    }
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['位置', '列名', '原因与修正建议'],
        ...(batch.errors ?? []).map((error) => [
          error.row,
          error.column ?? '',
          error.message,
        ]),
      ]),
      name,
    );
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
