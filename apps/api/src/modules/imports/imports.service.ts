import { businessToday } from '../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, FindOptionsWhere, In } from 'typeorm';
import * as XLSX from 'xlsx';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room } from '../apartments/entities/room.entity';
import { Meter } from '../apartments/entities/meter.entity';
import { Lease } from '../leases/entities/lease.entity';
import { Bill } from '../bills/entities/bill.entity';
import { BillItem } from '../bills/entities/bill-item.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { ListImportBatchesQueryDto } from './dto/list-import-batches-query.dto';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import { ImportCorrection } from './entities/import-correction.entity';
import { ImportRecord } from './entities/import-record.entity';
import { ImportSource } from './entities/import-source.entity';
import {
  HistoryExcelParser,
  LEASE_COLUMNS,
  BILL_COLUMNS,
  READING_COLUMNS,
  type ColumnDescriptor,
} from './parsers/history-excel.parser';
import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from './validators/history-row.validator';
import { groupImportRows, IMPORT_SHEET_NAMES } from './importers/import-groups';
import { HistoryImporter } from './importers/history-importer';
import { errorCategoryOf } from './utils/error-category';
import {
  emptyStats,
  historyFingerprint,
  importContextScope,
  type ImportContextScope,
} from './importers/import-context.model';
import type {
  HistoryParseResult,
  ImportOptions,
  HistoryValidationError,
  RowCorrection,
} from './types/history-row.type';
import {
  ImportHistoryPreviewResultDto,
  ImportHistoryConfirmResultDto,
} from './dto/import-history-result.dto';
import type { ImportRowValuesDto } from './dto/import-row-values.dto';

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
          '填写截至数据截止日前一日累计已收；空白为待核实，不生成虚构现金流水。',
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
          '接续',
          '可在租约表填写首个新租金账期和水电计费方式（按表计费 / 固定费用 / 包含在租金内）。按表计费填写已结算基准日期，并在抄表表中填写本租约对应读数；空白可在页面补充。',
        ],
        [
          '历史日期',
          '起租、退租、出账和读数日期按旧台账如实填写，必须是已发生的真实日期，不能填未来日期。',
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

  /** 来源与数据截止日在整个任务内固定；补录必须复用原数据截止日。 */
  private validateOptions(options: ImportOptions) {
    const cutoffDate = normalizeHistoryDate(options.cutoffDate ?? '');
    if (!options.sourceName?.trim() || options.sourceName.trim().length > 100)
      throw new BadRequestException('来源台账名称必填，最多 100 字');
    if (!cutoffDate || cutoffDate > businessToday())
      throw new BadRequestException('数据截止日须为不晚于今天的有效日期');
    if (!['INITIAL', 'SUPPLEMENT'].includes(options.mode))
      throw new BadRequestException('请选择首次迁入或历史补录');
    return { ...options, cutoffDate, sourceName: options.sourceName.trim() };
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

  /** 批次的在线修正覆盖层；preview/refresh/confirm 三处解析后统一套用，保证预览口径=导入口径。 */
  private async correctionsOf(
    batchId: string,
    manager?: EntityManager,
  ): Promise<RowCorrection[]> {
    const rows = await (manager ?? this.dataSource)
      .getRepository(ImportCorrection)
      .find({ where: { batchId } });
    return rows.map(({ sheetName, rowNumber, field, value }) => ({
      sheetName,
      rowNumber,
      field,
      value,
    }));
  }

  /** 工作表名 → 列定义；非三张业务表一律拒绝（与解析器内部表名一致） */
  private sheetColumns(sheet: string): ColumnDescriptor[] {
    const columns: Record<string, ColumnDescriptor[]> = {
      [IMPORT_SHEET_NAMES.leases]: LEASE_COLUMNS,
      [IMPORT_SHEET_NAMES.bills]: BILL_COLUMNS,
      [IMPORT_SHEET_NAMES.readings]: READING_COLUMNS,
    };
    const found = columns[sheet];
    if (!found) throw new BadRequestException(`未知工作表：${sheet}`);
    return found;
  }

  /** 解析结果中该工作表的行集合 */
  private sheetRows(parsed: HistoryParseResult, sheet: string) {
    if (sheet === IMPORT_SHEET_NAMES.leases) return parsed.leases;
    if (sheet === IMPORT_SHEET_NAMES.bills) return parsed.bills;
    return parsed.readings;
  }

  /** 在线修正只允许作用在待确认的草稿批次上 */
  private async findPendingBatch(id: string) {
    const batch = await this.findBatch(id);
    if (batch.status !== ImportBatchStatus.PENDING)
      throw new BadRequestException('该批次已完成');
    return batch;
  }

  private assertRowNumber(rowNumber: number) {
    if (!Number.isInteger(rowNumber) || rowNumber < 1)
      throw new BadRequestException('行号须为正整数');
  }

  /** 该行当前生效的覆盖层（field → value） */
  private async rowCorrectionMap(
    batchId: string,
    sheet: string,
    rowNumber: number,
  ): Promise<Record<string, unknown>> {
    const rows = await this.dataSource.getRepository(ImportCorrection).find({
      where: { batchId, sheetName: sheet, rowNumber },
    });
    return Object.fromEntries(rows.map((item) => [item.field, item.value]));
  }

  /**
   * 错误行在线修正：set 逐字段 upsert 覆盖层、revert 逐字段删除覆盖层，
   * 返回该行最新修正记录。不做重校验（由前端随后调 refresh）。
   */
  async applyRowCorrection(
    batchId: string,
    sheet: string,
    rowNumber: number,
    set: Record<string, unknown> | undefined,
    revert: string[] | undefined,
    operatorId: string,
    reason?: string,
  ): Promise<Record<string, unknown>> {
    await this.findPendingBatch(batchId);
    this.assertRowNumber(rowNumber);
    const fields = new Set(
      this.sheetColumns(sheet).map((column) => column.field),
    );
    const setEntries = Object.entries(set ?? {});
    const revertFields = revert ?? [];
    if (!setEntries.length && !revertFields.length)
      throw new BadRequestException('请提供要修正的列或要还原的列');
    for (const field of [
      ...setEntries.map(([field]) => field),
      ...revertFields,
    ]) {
      if (!fields.has(field)) throw new BadRequestException(`未知列：${field}`);
    }
    const repo = this.dataSource.getRepository(ImportCorrection);
    const trimmedReason = reason?.trim() ? reason.trim() : null;
    for (const [field, value] of setEntries) {
      if (typeof value === 'string' && value.length > 1000)
        throw new BadRequestException('内容过长（最多 1000 字）');
      const storedValue = value === undefined ? null : value;
      const existing = await repo.findOneBy({
        batchId,
        sheetName: sheet,
        rowNumber,
        field,
      });
      if (existing) {
        existing.value = storedValue;
        existing.operatorId = operatorId;
        existing.reason = trimmedReason;
        await repo.save(existing);
      } else
        await repo.save({
          batchId,
          sheetName: sheet,
          rowNumber,
          field,
          value: storedValue,
          operatorId,
          reason: trimmedReason,
        });
    }
    for (const field of revertFields)
      await repo.delete({ batchId, sheetName: sheet, rowNumber, field });
    return this.rowCorrectionMap(batchId, sheet, rowNumber);
  }

  /** 该行文件原值 + 覆盖层合并值 + 当前修正记录；覆盖该表全部列（空值为 null）。 */
  async rowValues(
    batchId: string,
    sheet: string,
    rowNumber: number,
  ): Promise<ImportRowValuesDto> {
    const batch = await this.findPendingBatch(batchId);
    this.assertRowNumber(rowNumber);
    const columns = this.sheetColumns(sheet);
    const parsed = this.parser.parse(Buffer.from(batch.filePath!, 'base64'));
    const row = this.sheetRows(parsed, sheet).find(
      (item) => item.rowNumber === rowNumber,
    );
    if (!row) throw new NotFoundException(`「${sheet}」第${rowNumber}行不存在`);
    const corrections = await this.rowCorrectionMap(batchId, sheet, rowNumber);
    const record = row as unknown as Record<string, unknown>;
    const fileValues: Record<string, unknown> = {};
    const values: Record<string, unknown> = {};
    for (const column of columns) {
      const fileValue = record[column.field] ?? null;
      fileValues[column.field] = fileValue;
      values[column.field] =
        column.field in corrections
          ? (corrections[column.field] ?? null)
          : fileValue;
    }
    return { fileValues, values, corrections };
  }

  /**
   * 上下文快照只覆盖该批次的导入依赖，而非全库（评审 P6）：
   * 同一来源的来源记录与导入记录、文件引用的公寓/房间/表计/读数、
   * 同来源或被文件以 UUID 引用的租约及其账单与条目。
   * 范围仍保留并发去重（来源编号、同日读数）与关联一致性
   * （占用区间、房间状态、费用期间重叠）的失效检测；
   * 无关经营变动（其他公寓收款、别处签约等）不再使预览失效。
   */
  private async contextHash(
    manager: EntityManager,
    sourceName: string,
    scope: ImportContextScope,
  ) {
    const snapshot: unknown[] = [];
    snapshot.push(
      await manager.getRepository(ImportSource).findOneBy({ name: sourceName }),
      await manager
        .getRepository(ImportRecord)
        .find({ where: { sourceName }, order: { id: 'ASC' } }),
    );

    const apartments = scope.apartmentNames.length
      ? await manager
          .getRepository(Apartment)
          .createQueryBuilder('apartment')
          .withDeleted()
          .where('LOWER(apartment.name) IN (:...names)', {
            names: scope.apartmentNames,
          })
          .orderBy('apartment.id', 'ASC')
          .getMany()
      : [];
    snapshot.push(apartments);

    const apartmentIds = apartments.map((apartment) => apartment.id);
    const rooms =
      apartmentIds.length && scope.roomNos.length
        ? await manager.getRepository(Room).find({
            where: {
              apartmentId: In(apartmentIds),
              roomNo: In(scope.roomNos),
            },
            withDeleted: true,
            order: { id: 'ASC' },
          })
        : [];
    snapshot.push(rooms);

    const roomIds = rooms.map((room) => room.id);
    const meters = roomIds.length
      ? await manager.getRepository(Meter).find({
          where: { roomId: In(roomIds) },
          withDeleted: true,
          order: { id: 'ASC' },
        })
      : [];
    snapshot.push(meters);

    const meterIds = meters.map((meter) => meter.id);
    const readingConditions: FindOptionsWhere<MeterReading>[] = [];
    if (meterIds.length) readingConditions.push({ meterId: In(meterIds) });
    if (scope.leaseRefIds.length) {
      readingConditions.push({ leaseId: In(scope.leaseRefIds) });
    }
    snapshot.push(
      readingConditions.length
        ? await manager.getRepository(MeterReading).find({
            where: readingConditions,
            withDeleted: true,
            order: { id: 'ASC' },
          })
        : [],
    );

    // 执行路径读取的租约：同来源接续链、引用房间的占用区间、文件以 UUID 引用的系统租约
    const leaseConditions = [
      'lease."importHandover" ->> \'sourceName\' = :sourceName',
    ];
    const leaseParams: Record<string, unknown> = { sourceName };
    if (roomIds.length) {
      leaseConditions.push('lease."roomId" IN (:...roomIds)');
      leaseParams.roomIds = roomIds;
    }
    if (scope.leaseRefIds.length) {
      leaseConditions.push('lease."id" IN (:...leaseIds)');
      leaseParams.leaseIds = scope.leaseRefIds;
    }
    const leases = await manager
      .getRepository(Lease)
      .createQueryBuilder('lease')
      .withDeleted()
      .where(
        leaseConditions.map((clause) => `(${clause})`).join(' OR '),
        leaseParams,
      )
      .orderBy('lease.id', 'ASC')
      .getMany();
    snapshot.push(leases);

    const leaseIds = leases.map((lease) => lease.id);
    snapshot.push(
      leaseIds.length
        ? await manager.getRepository(Bill).find({
            where: { leaseId: In(leaseIds) },
            withDeleted: true,
            order: { id: 'ASC' },
          })
        : [],
    );
    snapshot.push(
      leaseIds.length
        ? await manager
            .getRepository(BillItem)
            .createQueryBuilder('item')
            .withDeleted()
            .innerJoin('item.bill', 'bill')
            .where('bill."leaseId" IN (:...leaseIds)', { leaseIds })
            .orderBy('item.id', 'ASC')
            .getMany()
        : [],
    );

    return historyFingerprint(snapshot);
  }

  /** 用真正的事务校验数据库约束，成功路径同样回滚，预览不留下业务数据。 */
  private async inspect(batch: ImportBatch, parsed: HistoryParseResult) {
    const validation = this.validator.validate(parsed);
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction('REPEATABLE READ');
    try {
      await this.lockImport(runner.manager);
      const contextHash = await this.contextHash(
        runner.manager,
        batch.options!.sourceName,
        importContextScope(parsed),
      );
      const result = await this.executeGroups(
        runner.manager,
        validation,
        batch,
        batch.operatorId!,
      );
      return { ...result, contextHash };
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  }

  /** 共享依赖的数据共同提交；一个单元失败回滚到保存点，其余单元继续处理。 */
  private async executeGroups(
    manager: EntityManager,
    validation: ReturnType<HistoryRowValidator['validate']>,
    batch: ImportBatch,
    operatorId: string,
  ) {
    const stats = emptyStats();
    const warnings: HistoryValidationError[] = [...validation.warnings];
    const errors: HistoryValidationError[] = [];
    let failedRows = 0;
    const existingLeases = await manager
      .getRepository(Lease)
      .createQueryBuilder('lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .where('lease."importHandover" ->> \'sourceName\' = :sourceName', {
        sourceName: batch.options!.sourceName,
      })
      .getMany();
    const links = existingLeases.map((lease) => ({
      apartmentName: lease.room.apartment.name,
      roomNo: lease.room.roomNo,
      leaseRef: lease.importHandover!.leaseRef,
      tenantId: lease.tenantId,
    }));
    for (const group of groupImportRows(validation.data, links)) {
      let problems = validation.errors.filter((error) =>
        group.locations.includes(error.row),
      );
      if (!problems.length) {
        await manager.query('SAVEPOINT import_unit');
        try {
          const result = await this.importer.execute(
            manager,
            group.data,
            batch.options!,
            batch.id,
            operatorId,
          );
          for (const [key, value] of Object.entries(result.stats))
            stats[key] = (stats[key] ?? 0) + value;
          warnings.push(...result.warnings);
        } catch (error) {
          await manager.query('ROLLBACK TO SAVEPOINT import_unit');
          if (!(error instanceof BadRequestException)) throw error;
          const response = error.getResponse();
          problems = [
            typeof response === 'object' && 'row' in response
              ? (response as HistoryValidationError)
              : { row: group.locations[0], message: error.message },
          ];
        } finally {
          await manager.query('RELEASE SAVEPOINT import_unit');
        }
      }
      if (problems.length) {
        failedRows += group.locations.length;
        errors.push(
          ...problems.map((problem) => this.locateGroupError(problem, group)),
        );
        for (const row of group.locations) {
          if (!problems.some((problem) => problem.row === row))
            errors.push(
              this.locateGroupError(
                {
                  row,
                  message: `关联数据存在错误，本行暂不导入。请先处理：${problems[0].row}`,
                },
                group,
              ),
            );
        }
      }
    }
    return { stats, warnings, errors, failedRows };
  }

  /** 组级错误尽力补齐结构化定位（sheet/rowNumber）并挂组锚定租约的上下文。 */
  private locateGroupError(
    problem: HistoryValidationError,
    group: { data: HistoryParseResult; locations: string[] },
  ): HistoryValidationError {
    const entries = (
      Object.entries(IMPORT_SHEET_NAMES) as [
        keyof HistoryParseResult,
        (typeof IMPORT_SHEET_NAMES)[keyof typeof IMPORT_SHEET_NAMES],
      ][]
    ).flatMap(([key, sheet]) =>
      (group.data[key] as { rowNumber: number }[]).map(
        (
          row,
        ): {
          sheet: string;
          rowNumber: number;
          values: Record<string, unknown>;
          location: string;
        } => ({
          sheet,
          rowNumber: row.rowNumber,
          values: row,
          location: `${sheet} 第${row.rowNumber}行`,
        }),
      ),
    );
    const entry = entries.find((item) => item.location === problem.row);
    const anchor =
      entries.find(
        (item) =>
          typeof item.values.tenantName === 'string' && item.values.leaseRef,
      ) ??
      entries.find((item) => item.values.leaseRef) ??
      entries[0];
    const located: HistoryValidationError = {
      ...problem,
      category:
        problem.category ?? errorCategoryOf(problem.message, problem.field),
    };
    if (entry) {
      located.sheet = entry.sheet;
      located.rowNumber = entry.rowNumber;
    }
    if (anchor) {
      if (typeof anchor.values.leaseRef === 'string')
        located.leaseRef ??= anchor.values.leaseRef;
      if (typeof anchor.values.roomNo === 'string')
        located.roomNo ??= anchor.values.roomNo;
      if (typeof anchor.values.tenantName === 'string')
        located.tenantName ??= anchor.values.tenantName;
    }
    return located;
  }

  /** 全量分页由前端完成，预览数量与确认数据来自同一文件版本。 */
  private async previewBatch(
    batch: ImportBatch,
  ): Promise<ImportHistoryPreviewResultDto> {
    const parsed = this.parser.parse(
      Buffer.from(batch.filePath!, 'base64'),
      await this.correctionsOf(batch.id),
    );
    const result = await this.inspect(batch, parsed);
    const invalidRows = result.failedRows;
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

  /** 已保存任务恢复原始校验明细，不重新执行导入或改变已确认的结果。 */
  async detail(batchId: string): Promise<ImportHistoryPreviewResultDto> {
    const batch = await this.findBatch(batchId);
    if (!batch.filePath || !batch.options)
      throw new BadRequestException('任务缺少原始资料');
    const parsed = this.parser.parse(
      Buffer.from(batch.filePath, 'base64'),
      await this.correctionsOf(batchId),
    );
    return {
      batchId,
      totalRows: batch.totalRows,
      validRows: batch.totalRows - batch.failedRows,
      invalidRows: batch.failedRows,
      errors: batch.errors ?? [],
      warnings: batch.warnings ?? [],
      stats: batch.stats ?? emptyStats(),
      options: batch.options,
      previewRows: {
        leases: parsed.leases.map((row) => this.display(row, LEASE_COLUMNS)),
        bills: parsed.bills.map((row) => this.display(row, BILL_COLUMNS)),
        readings: parsed.readings.map((row) =>
          this.display(row, READING_COLUMNS),
        ),
      },
    };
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
          failedRows: batch.failedRows,
          errors: batch.errors ?? [],
          stats: batch.stats ?? emptyStats(),
        };
      if (!batch.filePath || !batch.options)
        throw new BadRequestException('任务缺少原始文件，请重新上传');
      const validation = this.validator.validate(
        this.parser.parse(
          Buffer.from(batch.filePath, 'base64'),
          await this.correctionsOf(batchId, manager),
        ),
      );
      if (
        batch.contextHash !==
        (await this.contextHash(
          manager,
          batch.options.sourceName,
          importContextScope(validation.data),
        ))
      )
        throw new ConflictException(
          '预览后业务数据已变化，请点击重新校验，再核对提交',
        );
      const result = await this.executeGroups(
        manager,
        validation,
        batch,
        operatorId,
      );
      if (result.failedRows === batch.totalRows)
        throw new BadRequestException('没有可保存的数据，请修正错误后重新上传');
      await manager.getRepository(ImportBatch).update(batch.id, {
        status: ImportBatchStatus.COMPLETED,
        successRows: batch.totalRows - result.failedRows,
        failedRows: result.failedRows,
        errors: result.errors,
        stats: result.stats,
        warnings: result.warnings,
      });
      return {
        batchId,
        successRows: batch.totalRows - result.failedRows,
        failedRows: result.failedRows,
        errors: result.errors,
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

  /** 分页列出导入批次（草稿与已完成记录均可恢复查看，原文件不会出现在列表接口） */
  async list(
    query: ListImportBatchesQueryDto,
  ): Promise<PaginatedResult<ImportBatch>> {
    return paginate(
      this.dataSource.getRepository(ImportBatch),
      {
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
        where: { ...(query.status ? { status: query.status } : {}) },
        order: { createdAt: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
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
