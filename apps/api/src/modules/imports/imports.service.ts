import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Apartment } from '../apartments/entities/apartment.entity';
import { DataSource, EntityManager, Raw } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { businessToday } from '../../common/utils/date.util';
import { paginate } from '../../common/utils/paginate';
import { AuditService } from '../audit';
import {
  resolveWorkbookRows,
  workbookApartmentCode,
} from './apartment-workbook';
import { MigrationBatchDetailDto } from './dto/migration-batch-detail.dto';
import { standardFeeRates } from './apartment-lease-defaults';
import { monthlyFeesSchema } from './lease-fees';
import { migrationReview } from './migration-review';
import { migrationSheets } from './migration-sheets';
import {
  ImportBatch,
  ImportBatchKind,
  ImportBatchStatus,
} from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { apartmentArchive } from './exporters/apartment-archive';
import { loadMigrationRows } from './exporters/system-data-export';
import { MigrationImporter } from './importers/migration-importer';
import { predictApartmentImportWarnings } from './importers/apartment-master-lease-importer';
import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from './validators/history-row.validator';
import { ApartmentImportRowValidator } from './validators/apartment-import-row.validator';
import { MigrationConfirmResultDto } from './dto/migration-confirm-result.dto';
import { ListImportBatchesQueryDto } from './dto/list-import-batches-query.dto';
import type {
  MigrationBatchResult,
  MigrationBatchRows,
} from './types/migration-batch.type';
import {
  APARTMENTS_SHEET,
  LEASES_SHEET,
  type MigrationSheetKey,
} from './types/migration-sheet.type';
import { MAX_IMPORT_ROWS } from './types/history-row.type';
import type {
  ImportBatchRow,
  ImportRowError,
  ImportRowWarning,
} from './types/history-row.type';

/** 提交迁入使用的全局咨询锁，防止并发提交互相争用编号与房间 */
const IMPORT_LOCK_KEY = 1788800000;

/** 现行唯一迁入类型：单 Excel 四张业务工作表 */
const KIND = ImportBatchKind.MIGRATION;

/** 行载体：行号 + 按列字段名取值（各工作表的具体行结构由 sheet 决定） */
type AnyImportRow = { rowNumber: number } & Record<string, unknown>;

/** 迁入批次服务：合并批次的解析、校验、行编辑与提交生命周期 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly parser: HistoryExcelParser,
    private readonly apartmentValidator: ApartmentImportRowValidator,
    private readonly leaseValidator: HistoryRowValidator,
    private readonly migrationImporter: MigrationImporter,
    private readonly auditService: AuditService,
  ) {}

  /** 生成含四张业务工作表和列标题的空白模板 */
  generateTemplate(): Buffer {
    return this.parser.buildMigrationTemplate();
  }

  /** 解析上传文件并创建待提交批次，随即完成首次校验 */
  async createBatch(
    buffer: Buffer,
    fileName: string,
    operatorId: string,
  ): Promise<ImportBatch> {
    return this.saveNewBatch(
      this.parser.parseMigrationWorkbook(buffer),
      this.sanitizeFileName(fileName),
      operatorId,
    );
  }

  /** 在线录入从可续办的空批次开始。 */
  createDraft(operatorId: string) {
    return this.saveNewBatch(
      { apartments: [], rooms: [], leases: [], openingBills: [] },
      '在线录入公寓',
      operatorId,
    );
  }

  /** 两种来源共用批次状态、校验及审计。 */
  private async saveNewBatch(
    rows: MigrationBatchRows,
    fileName: string,
    operatorId: string,
  ) {
    const batch = await this.dataSource.getRepository(ImportBatch).save({
      kind: KIND,
      fileName,
      rows,
      totalRows: this.totalOf(rows),
      status: ImportBatchStatus.PENDING,
      operatorId,
    });
    const result = await this.revalidate(batch.id);
    await this.auditService.record({
      action: 'import.batch.create',
      actorId: operatorId,
      targetType: 'import_batch',
      targetId: batch.id,
      details: { totalRows: result.totalRows },
    });
    return result;
  }

  /** 用重新上传的文件整体替换批次行；仅待提交批次可用 */
  async replaceBatchFile(
    batchId: string,
    buffer: Buffer,
    fileName: string,
  ): Promise<ImportBatch> {
    const rows = this.parser.parseMigrationWorkbook(buffer);
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      await manager.getRepository(ImportBatch).update(batch.id, {
        rows,
        fileName: this.sanitizeFileName(fileName),
        totalRows: this.totalOf(rows),
      });
      await this.auditService.record(
        {
          action: 'import.batch.replace',
          actorId: batch.operatorId,
          targetType: 'import_batch',
          targetId: batch.id,
        },
        manager,
      );
    });
    return this.revalidate(batchId);
  }

  /** 分页列出批次（列表不返回行数据） */
  async list(
    query: ListImportBatchesQueryDto,
  ): Promise<PaginatedResult<ImportBatch>> {
    return paginate(
      this.dataSource.getRepository(ImportBatch),
      {
        select: {
          id: true,
          kind: true,
          fileName: true,
          status: true,
          totalRows: true,
          failedRows: true,
          operatorId: true,
          createdAt: true,
          updatedAt: true,
        },
        where: {
          kind: KIND,
          ...(query.status ? { status: query.status } : {}),
        },
        order: { createdAt: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
  }

  /** 批次详情：行数据 + 最近一次校验结果 */
  async getDetail(batchId: string): Promise<MigrationBatchDetailDto> {
    const batch = await this.findBatch(batchId);
    if (batch.status !== ImportBatchStatus.PENDING) return batch;
    const rows = this.migrationRows(batch);
    const review = migrationReview(resolveWorkbookRows(rows));
    const apartment = rows.apartments[0];
    if (apartment?.apartmentName) {
      const matches = await this.findByApartmentName(
        this.dataSource.manager,
        apartment.apartmentName,
      );
      if (matches.length === 1) {
        review.matchedApartmentId = matches[0].id;
        review.matchedApartmentName = matches[0].name;
        review.matchedAddress = matches[0].address;
      }
    }
    return { ...batch, review };
  }

  /** 在线新增一行（按工作表补录），行号在该工作表内顺延 */
  async addRow(
    batchId: string,
    sheet: string,
    set: Record<string, unknown>,
  ): Promise<ImportBatch> {
    const target = this.assertSheet(sheet);
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      const rows = this.migrationRows(batch);
      const list = rows[target] as AnyImportRow[];
      if (list.length >= MAX_IMPORT_ROWS)
        throw new BadRequestException(`每张明细表最多 ${MAX_IMPORT_ROWS} 行`);
      const rowNumber =
        list.reduce((max, row) => Math.max(max, row.rowNumber), 1) + 1;
      const values = Object.entries(this.normalizeSet(target, set)).filter(
        ([, value]) => value !== null,
      );
      list.push({ rowNumber, ...Object.fromEntries(values) });
      await this.saveRows(manager, batch.id, rows);
      if (
        target === 'apartments' &&
        batch.fileName === '在线录入公寓' &&
        rows.apartments[0]?.apartmentName
      ) {
        await manager.getRepository(ImportBatch).update(batch.id, {
          fileName: `在线录入 · ${rows.apartments[0].apartmentName}`,
        });
      }
    });
    return this.revalidate(batchId);
  }

  /** 在线编辑一行；随后整体重新校验，保证预览口径与提交口径一致 */
  async updateRow(
    batchId: string,
    sheet: string,
    rowNumber: number,
    set: Record<string, unknown>,
  ): Promise<ImportBatch> {
    const target = this.assertSheet(sheet);
    this.assertRowNumber(rowNumber);
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      const rows = this.migrationRows(batch);
      const list = rows[target] as AnyImportRow[];
      const row = list.find((item) => item.rowNumber === rowNumber);
      if (!row) throw new NotFoundException(`第 ${rowNumber} 行不存在`);
      const values = this.normalizeSet(target, set);
      const merged: AnyImportRow = { ...row };
      for (const [field, value] of Object.entries(values)) {
        if (value === null || value === '') delete merged[field];
        else merged[field] = value;
      }
      for (const fee of standardFeeRates) {
        if (target === 'apartments' && values[fee.defaultMonthly] != null)
          delete merged[fee.defaultPeriodic];
        if (target === 'leases' && values[fee.monthly] != null)
          delete merged[fee.periodic];
      }
      await this.saveRows(
        manager,
        batch.id,
        this.withRow(
          rows,
          target,
          list.map((item) => (item.rowNumber === rowNumber ? merged : item)),
        ),
      );
    });
    return this.revalidate(batchId);
  }

  /** 删除一行；仅待提交批次可用 */
  async removeRow(
    batchId: string,
    sheet: string,
    rowNumber: number,
  ): Promise<ImportBatch> {
    const target = this.assertSheet(sheet);
    this.assertRowNumber(rowNumber);
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      const rows = this.migrationRows(batch);
      const list = rows[target] as AnyImportRow[];
      const remaining = list.filter((item) => item.rowNumber !== rowNumber);
      if (remaining.length === list.length)
        throw new NotFoundException(`第 ${rowNumber} 行不存在`);
      await this.saveRows(
        manager,
        batch.id,
        this.withRow(rows, target, remaining),
      );
    });
    return this.revalidate(batchId);
  }

  /** 清除草稿批次（连同其校验记录）；已迁入批次保留作台账 */
  async removeBatch(batchId: string): Promise<void> {
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      await manager.getRepository(ImportBatch).delete(batch.id);
      await this.auditService.record(
        {
          action: 'import.batch.remove',
          actorId: batch.operatorId,
          targetType: 'import_batch',
          targetId: batch.id,
        },
        manager,
      );
    });
  }

  /** 下载当前行数据（含校验问题表），修正后可直接重新上传 */
  async downloadBatch(batchId: string): Promise<Buffer> {
    const batch = await this.findBatch(batchId);
    if (!batch.rows) throw new BadRequestException('该批次没有可下载的行数据');
    return this.parser.buildMigrationWorkbook(
      this.migrationRows(batch),
      batch.errors ?? [],
    );
  }

  /** 按接管范围导出与模板相同的四张业务表，记录实际导出行数。 */
  async exportSystemData(operatorId: string): Promise<Buffer> {
    const rows = await this.dataSource.transaction(
      'REPEATABLE READ',
      (manager) => loadMigrationRows(manager),
    );
    const workbook = apartmentArchive(rows, (group) =>
      this.parser.buildMigrationWorkbook(group),
    );
    await this.auditService.record({
      action: 'data.export',
      actorId: operatorId,
      targetType: 'system_data',
      details: Object.fromEntries(
        migrationSheets.map(({ key }) => [key, rows[key]?.length ?? 0]),
      ),
    });
    return workbook;
  }

  /** 提交迁入：整体校验通过后一次性落地并启用；任一行失败则整批回滚 */
  async confirm(
    batchId: string,
    operatorId: string,
  ): Promise<MigrationConfirmResultDto> {
    const outcome = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock($1)', [
        IMPORT_LOCK_KEY,
      ]);
      const batch = await manager.getRepository(ImportBatch).findOne({
        where: { id: batchId, kind: KIND },
        lock: { mode: 'pessimistic_write' },
      });
      if (!batch) throw new NotFoundException('迁移批次不存在');
      if (batch.status === ImportBatchStatus.COMPLETED)
        throw new BadRequestException('该批次已迁入，请重新上传需要修改的内容');
      const rows = await this.resolveBatchRows(manager, batch);
      if (!this.totalOf(rows))
        throw new BadRequestException('批次没有可迁入的数据');
      const errors = [
        ...this.validateAll(rows),
        ...(await this.migrationImporter.check(manager, rows)),
      ];
      if (errors.length) {
        const failedRows = this.failedCountOf(errors);
        await manager.getRepository(ImportBatch).update(batch.id, {
          errors,
          failedRows,
        });
        // 校验错误随事务提交，再在事务外抛出；业务导入本身仍保持整批原子性。
        return {
          validationMessage: `仍有 ${failedRows} 行未通过校验，请处理后重新提交`,
        } as const;
      }
      const { outcomes, warnings } = await this.migrationImporter.execute(
        manager,
        rows,
        batch.id,
        batch.fileName,
        operatorId,
      );
      await manager.getRepository(ImportBatch).update(batch.id, {
        rows,
        status: ImportBatchStatus.COMPLETED,
        result: outcomes,
        warnings,
        errors: [],
        failedRows: 0,
      });
      await this.auditService.record(
        {
          action: 'import.batch.confirm',
          actorId: operatorId,
          targetType: 'import_batch',
          targetId: batch.id,
          details: { totalRows: batch.totalRows },
        },
        manager,
      );
      return { result: this.summarize(batchId, outcomes, rows) } as const;
    });
    if ('validationMessage' in outcome) {
      throw new BadRequestException(outcome.validationMessage);
    }
    return outcome.result;
  }

  /** 提交迁入结果口径：公寓落地统计 + 租约按动作计数 */
  private summarize(
    batchId: string,
    outcomes: MigrationBatchResult,
    rows: MigrationBatchRows,
  ): MigrationConfirmResultDto {
    const count = (action: 'CREATED' | 'UPDATED' | 'UNCHANGED'): number =>
      outcomes.leases.filter((outcome) => outcome.action === action).length;
    return {
      batchId,
      apartmentId: outcomes.apartments[0]?.apartmentId,
      rooms: rows.rooms?.length ?? 0,
      openingBills: rows.openingBills?.length ?? 0,
      apartments: {
        imported: outcomes.apartments.length,
        outcomes: outcomes.apartments,
      },
      leases: {
        created: count('CREATED'),
        updated: count('UPDATED'),
        unchanged: count('UNCHANGED'),
        outcomes: outcomes.leases,
      },
    };
  }

  private findBatch(batchId: string) {
    return this.dataSource
      .getRepository(ImportBatch)
      .findOneByOrFail({ id: batchId, kind: KIND })
      .catch(() => {
        throw new NotFoundException('迁移批次不存在');
      });
  }

  private assertRowNumber(rowNumber: number) {
    if (!Number.isInteger(rowNumber) || rowNumber < 2)
      throw new BadRequestException('行号须为不小于 2 的整数');
  }

  /** 行编辑工作表参数：行操作按工作表路由到对应行数组 */
  private assertSheet(sheet: string): MigrationSheetKey {
    const definition = migrationSheets.find((item) => item.key === sheet);
    if (!definition) throw new BadRequestException(`未知工作表「${sheet}」`);
    return definition.key;
  }

  /** 批次行数据：为每张工作表提供可编辑的行数组 */
  private migrationRows(batch: ImportBatch): MigrationBatchRows {
    const rows = batch.rows;
    return {
      apartments: rows?.apartments ?? [],
      rooms: rows?.rooms ?? [],
      leases: rows?.leases ?? [],
      openingBills: rows?.openingBills ?? [],
    };
  }

  /** 替换指定工作表的行数组（行编辑后整体回写） */
  private withRow(
    rows: MigrationBatchRows,
    sheet: MigrationSheetKey,
    list: AnyImportRow[],
  ): MigrationBatchRows {
    return { ...rows, [sheet]: list };
  }

  private totalOf(rows: MigrationBatchRows): number {
    return migrationSheets.reduce(
      (total, { key }) => total + (rows[key]?.length ?? 0),
      0,
    );
  }

  /** 校验失败行数按（工作表, 行号）去重合计 */
  private failedCountOf(errors: ImportRowError[]): number {
    return new Set(errors.map((error) => `${error.sheet}:${error.rowNumber}`))
      .size;
  }

  /** 在线编辑字段白名单与类型归一化：数字列转数值，日期列归一化为 YYYY-MM-DD（按工作表的列定义） */
  private normalizeSet(
    sheet: MigrationSheetKey,
    set: Record<string, unknown>,
  ): Record<string, unknown> {
    const columns = migrationSheets.find((item) => item.key === sheet)!.columns;
    const numericFields = columns
      .filter((column) => column.numeric)
      .map((column) => column.field);
    const dateFields = columns
      .filter((column) => column.date)
      .map((column) => column.field);
    const fieldWhitelist = new Set(columns.map((column) => column.field));
    const entries = Object.entries(set ?? {});
    if (!entries.length) throw new BadRequestException('请提供要修改的列');
    const values: Record<string, unknown> = {};
    for (const [field, value] of entries) {
      if (sheet === 'leases' && field === 'monthlyFees') {
        const fees = monthlyFeesSchema.safeParse(value ?? []);
        if (!fees.success)
          throw new BadRequestException(
            '请核对自定义月费名称和金额，名称不能重复',
          );
        values[field] = fees.data.length ? fees.data : null;
        continue;
      }
      if (!fieldWhitelist.has(field))
        throw new BadRequestException(`未知列：${field}`);
      if (value === null || value === '') {
        values[field] = null;
        continue;
      }
      if (numericFields.includes(field)) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric))
          throw new BadRequestException(`列「${field}」须为数字`);
        values[field] = numeric;
      } else if (dateFields.includes(field)) {
        if (typeof value !== 'string' && typeof value !== 'number')
          throw new BadRequestException(`列「${field}」须为 YYYY-MM-DD 日期`);
        const date = normalizeHistoryDate(String(value).trim());
        if (!date)
          throw new BadRequestException(`列「${field}」须为 YYYY-MM-DD 日期`);
        values[field] = date;
      } else if (typeof value === 'string' || typeof value === 'number') {
        values[field] = String(value).trim();
      } else {
        throw new BadRequestException(`列「${field}」类型不合法`);
      }
    }
    return values;
  }

  /** 在事务内锁定待提交批次，串行化行编辑与文件替换，防止丢更新。 */
  private mutatePendingBatch<T>(
    batchId: string,
    mutate: (manager: EntityManager, batch: ImportBatch) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      const batch = await manager.getRepository(ImportBatch).findOne({
        where: { id: batchId, kind: KIND },
        lock: { mode: 'pessimistic_write' },
      });
      if (!batch) throw new NotFoundException('迁移批次不存在');
      if (batch.status !== ImportBatchStatus.PENDING) {
        throw new BadRequestException('该批次已迁入，不能继续修改');
      }
      return mutate(manager, batch);
    });
  }

  private saveRows(
    manager: EntityManager,
    batchId: string,
    rows: MigrationBatchRows,
  ) {
    workbookApartmentCode(rows);
    return manager.getRepository(ImportBatch).update(batchId, {
      rows,
      totalRows: this.totalOf(rows),
    });
  }

  /** 锁定同一份批次快照并保存校验结果，防止并发行编辑覆盖较新的错误列表。 */
  private revalidate(batchId: string): Promise<ImportBatch> {
    return this.mutatePendingBatch(batchId, async (manager, batch) => {
      const rows = await this.resolveBatchRows(manager, batch);
      const errors = [
        ...this.validateAll(rows),
        ...(this.totalOf(rows)
          ? await this.migrationImporter.check(manager, rows)
          : []),
      ];
      const result = {
        errors,
        warnings: this.predictAllWarnings(rows),
        failedRows: this.failedCountOf(errors),
      };
      await manager.getRepository(ImportBatch).update(batch.id, result);
      return { ...batch, ...result };
    });
  }

  /** 同名公寓沿用已有编号，新公寓从批次 UUID 派生稳定编号。 */
  private async resolveBatchRows(manager: EntityManager, batch: ImportBatch) {
    const rows = this.migrationRows(batch);
    const apartment = rows.apartments[0];
    if (!apartment) return resolveWorkbookRows(rows);
    const existing = apartment.apartmentName
      ? await this.findByApartmentName(manager, apartment.apartmentName)
      : [];
    const code = existing.length === 1 ? existing[0].code : null;
    return resolveWorkbookRows(
      rows,
      code ?? `GY-${batch.id.replaceAll('-', '')}`,
    );
  }

  private findByApartmentName(manager: EntityManager, name: string) {
    return manager.getRepository(Apartment).find({
      select: { id: true, name: true, address: true, code: true },
      where: {
        name: Raw((alias) => `LOWER(${alias}) = LOWER(:name)`, { name }),
      },
      take: 2,
    });
  }

  /** 格式校验：两个工作表各自的格式规则 + 跨工作表编号关联（错误按工作表定位） */
  private validateAll(rows: MigrationBatchRows): ImportRowError[] {
    if (
      !rows.apartments.length &&
      !workbookApartmentCode(rows) &&
      this.totalOf(rows)
    )
      return [
        {
          sheet: APARTMENTS_SHEET,
          rowNumber: 2,
          field: 'apartmentName',
          message: '请先填写本文件的公寓台账',
        },
      ];
    return [
      ...this.apartmentValidator
        .validate(rows.apartments)
        .map((error): ImportRowError => ({
          ...error,
          sheet: APARTMENTS_SHEET,
        })),
      ...this.leaseValidator
        .validate(rows.leases)
        .map((error): ImportRowError => ({ ...error, sheet: LEASES_SHEET })),
    ];
  }

  /** 自动规则提示：公寓行与租约行分别预测，按工作表定位 */
  private predictAllWarnings(rows: MigrationBatchRows): ImportRowWarning[] {
    return [
      ...predictApartmentImportWarnings(rows.apartments).map(
        (warning): ImportRowWarning => ({
          ...warning,
          sheet: APARTMENTS_SHEET,
        }),
      ),
      ...this.predictLeaseWarnings(rows.leases).map(
        (warning): ImportRowWarning => ({ ...warning, sheet: LEASES_SHEET }),
      ),
    ];
  }

  /** 租约台账自动规则提示：待补录租客与转不定期租约在提交前明示，避免误以为是错误 */
  private predictLeaseWarnings(rows: ImportBatchRow[]): ImportRowWarning[] {
    const today = businessToday();
    const warnings: ImportRowWarning[] = [];
    for (const row of rows) {
      if (!row.tenantName || !row.tenantPhone)
        warnings.push({
          rowNumber: row.rowNumber,
          message: '租客姓名或手机号为空，迁入后将建立待补录租客，请后续补录',
        });
      const end = row.endDate ? normalizeHistoryDate(row.endDate) : null;
      if (end && end < today)
        warnings.push({
          rowNumber: row.rowNumber,
          message: '结束日期早于今天，迁入后转为不定期租约，持续占用出账',
        });
    }
    return warnings;
  }

  private sanitizeFileName(fileName: string) {
    const base = (fileName || '').replace(/\.xlsx$/i, '').trim();
    if (!base) throw new BadRequestException('请提供迁入文件名称');
    return base.slice(0, 100);
  }
}
