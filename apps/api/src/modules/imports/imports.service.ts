import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  FindOptionsOrder,
  FindOptionsRelations,
  FindOptionsWhere,
  In,
  MoreThan,
  Repository,
} from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { businessToday } from '../../common/utils/date.util';
import { paginate } from '../../common/utils/paginate';
import { Lease } from '../leases/entities/lease.entity';
import { AuditService } from '../audit';
import { APARTMENT_IMPORT_COLUMNS } from './apartment-import-columns';
import { IMPORT_COLUMNS } from './history-columns';
import {
  ImportBatch,
  ImportBatchKind,
  ImportBatchStatus,
} from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { buildSystemExportSheets } from './exporters/system-data-export';
import { MigrationImporter } from './importers/migration-importer';
import { predictApartmentImportWarnings } from './importers/apartment-master-lease-importer';
import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from './validators/history-row.validator';
import { ApartmentImportRowValidator } from './validators/apartment-import-row.validator';
import { MigrationConfirmResultDto } from './dto/migration-confirm-result.dto';
import { ListImportBatchesQueryDto } from './dto/list-import-batches-query.dto';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Meter, MeterScope } from '../apartments/entities/meter.entity';
import { Bill } from '../bills/entities/bill.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Room } from '../apartments/entities/room.entity';
import { Landlord } from '../landlords/entities/landlord.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { Payment } from '../bills/entities/payment.entity';
import { Disbursement } from '../expenses/entities/disbursement.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import { LandlordDeposit } from '../master-leases/entities/landlord-deposit.entity';
import { WorkOrder } from '../work-orders/entities/work-order.entity';
import type {
  MigrationBatchResult,
  MigrationBatchRows,
} from './types/migration-batch.type';
import {
  APARTMENTS_SHEET,
  LEASES_SHEET,
  type MigrationSheetKey,
} from './types/migration-sheet.type';
import type {
  ImportBatchRow,
  ImportColumnDescriptor,
  ImportRowError,
  ImportRowWarning,
} from './types/history-row.type';

/** 提交迁入使用的全局咨询锁，防止并发提交互相争用编号与房间 */
const IMPORT_LOCK_KEY = 1788800000;

/** 现行唯一迁入类型：单 Excel 双工作表（公寓台账 + 租约台账） */
const KIND = ImportBatchKind.MIGRATION;

/** 行载体：行号 + 按列字段名取值（各工作表的具体行结构由 sheet 决定） */
type AnyImportRow = { rowNumber: number } & Record<string, unknown>;

/** 迁入批次服务：合并批次（双工作表）的解析、校验、行编辑与提交生命周期 */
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

  /** 空白模板：公寓台账 + 租约台账双工作表 + 表头行，填写说明在页面上展示 */
  generateTemplate(): Buffer {
    return this.parser.buildMigrationTemplate();
  }

  /** 解析上传文件并创建待提交批次，随即完成首次校验 */
  async createBatch(
    buffer: Buffer,
    fileName: string,
    operatorId: string,
  ): Promise<ImportBatch> {
    const rows = this.parser.parseMigrationWorkbook(buffer);
    const batch = await this.dataSource.getRepository(ImportBatch).save({
      kind: KIND,
      fileName: this.sanitizeFileName(fileName),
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
  async getDetail(batchId: string): Promise<ImportBatch> {
    return this.findBatch(batchId);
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
      const rowNumber =
        list.reduce((max, row) => Math.max(max, row.rowNumber), 1) + 1;
      list.push({ rowNumber, ...this.normalizeSet(target, set) });
      await this.saveRows(manager, batch.id, rows);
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

  /** 全量导出各业务领域，关联对象一并保留，供迁移与供应商退出使用。 */
  async exportSystemData(operatorId: string): Promise<Buffer> {
    const [
      apartments,
      rooms,
      landlords,
      tenants,
      masterLeases,
      leases,
      bills,
      expenses,
      payments,
      disbursements,
      deposits,
      landlordDeposits,
      meters,
      readings,
      workOrders,
    ] = await Promise.all([
      this.loadKeyset(this.dataSource.getRepository(Apartment), {
        rooms: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(Room), { apartment: true }),
      this.loadKeyset(this.dataSource.getRepository(Landlord), {}),
      this.loadKeyset(this.dataSource.getRepository(Tenant), {}),
      this.loadKeyset(this.dataSource.getRepository(MasterLease), {
        apartment: true,
        landlord: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(Lease), {
        room: { apartment: true },
        tenant: true,
        fees: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(Bill), {
        items: true,
        lease: { room: { apartment: true }, tenant: true },
      }),
      this.loadKeyset(this.dataSource.getRepository(Expense), {
        items: true,
        masterLease: true,
        apartment: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(Payment), {
        allocations: { bill: true },
      }),
      this.loadKeyset(this.dataSource.getRepository(Disbursement), {
        expense: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(Deposit), {
        lease: true,
        transactions: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(LandlordDeposit), {
        masterLease: true,
        transactions: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(Meter), {
        room: true,
        apartment: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(MeterReading), {
        meter: true,
        lease: true,
      }),
      this.loadKeyset(this.dataSource.getRepository(WorkOrder), {
        apartment: true,
        rooms: true,
      }),
    ]);
    const data = {
      apartments,
      rooms,
      landlords,
      tenants,
      masterLeases,
      leases,
      bills,
      expenses,
      payments,
      disbursements,
      deposits,
      landlordDeposits,
      meters,
      readings,
      workOrders,
    };
    const workbook = this.parser.buildSheetsWorkbook(
      buildSystemExportSheets(data),
    );
    await this.auditService.record({
      action: 'data.export',
      actorId: operatorId,
      targetType: 'system_data',
      details: Object.fromEntries(
        Object.entries(data).map(([key, rows]) => [key, rows.length]),
      ),
    });
    return workbook;
  }

  /** 通用 keyset 加载：每批按主键续读，嵌套关系统一由 TypeORM 处理。 */
  private async loadKeyset<T extends { id: string }>(
    repository: Repository<T>,
    relations: FindOptionsRelations<T>,
  ): Promise<T[]> {
    const batchSize = 500;
    const result: T[] = [];
    let cursor: string | undefined;
    while (true) {
      const page = await repository.find({
        where: cursor
          ? ({ id: MoreThan(cursor) } as FindOptionsWhere<T>)
          : undefined,
        relations,
        order: { id: 'ASC' } as FindOptionsOrder<T>,
        take: batchSize,
      });
      result.push(...page);
      if (page.length < batchSize) return result;
      cursor = page[page.length - 1].id;
    }
  }

  /** 账单涉及房间的分表（水/电），供账单表回溯出账读数 */
  private async roomMetersOfBills(bills: Bill[]): Promise<Meter[]> {
    const roomIds = [
      ...new Set(bills.map((bill) => bill.lease?.roomId).filter((id) => !!id)),
    ];
    if (!roomIds.length) return [];
    return this.dataSource.getRepository(Meter).findBy({
      scope: MeterScope.ROOM,
      roomId: In(roomIds),
    });
  }

  /** 账单涉及租约的抄表读数（全月份），账单表按出账月与上期月取值 */
  private async leaseReadingsOfBills(bills: Bill[]): Promise<MeterReading[]> {
    const leaseIds = [...new Set(bills.map((bill) => bill.leaseId))];
    if (!leaseIds.length) return [];
    return this.dataSource
      .getRepository(MeterReading)
      .findBy({ leaseId: In(leaseIds) });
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
      const rows = this.migrationRows(batch);
      if (!rows.apartments.length && !rows.leases.length)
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
      return { result: this.summarize(batchId, outcomes) } as const;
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
  ): MigrationConfirmResultDto {
    const count = (action: 'CREATED' | 'UPDATED' | 'UNCHANGED'): number =>
      outcomes.leases.filter((outcome) => outcome.action === action).length;
    return {
      batchId,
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

  private async findPendingBatch(batchId: string) {
    const batch = await this.findBatch(batchId);
    if (batch.status !== ImportBatchStatus.PENDING)
      throw new BadRequestException('该批次已迁入，不能继续修改');
    return batch;
  }

  private assertRowNumber(rowNumber: number) {
    if (!Number.isInteger(rowNumber) || rowNumber < 2)
      throw new BadRequestException('行号须为不小于 2 的整数');
  }

  /** 行编辑工作表参数：行操作按工作表路由到对应行数组 */
  private assertSheet(sheet: string): MigrationSheetKey {
    if (sheet !== APARTMENTS_SHEET && sheet !== LEASES_SHEET)
      throw new BadRequestException(
        `未知工作表「${sheet}」，应为 ${APARTMENTS_SHEET} 或 ${LEASES_SHEET}`,
      );
    return sheet;
  }

  /** 批次行数据：现行批次为双工作表结构 */
  private migrationRows(batch: ImportBatch): MigrationBatchRows {
    return (batch.rows ?? { apartments: [], leases: [] }) as MigrationBatchRows;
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
    return rows.apartments.length + rows.leases.length;
  }

  /** 校验失败行数按（工作表, 行号）去重合计 */
  private failedCountOf(errors: ImportRowError[]): number {
    return new Set(errors.map((error) => `${error.sheet}:${error.rowNumber}`))
      .size;
  }

  private sheetColumns(sheet: MigrationSheetKey): ImportColumnDescriptor[] {
    return sheet === APARTMENTS_SHEET
      ? APARTMENT_IMPORT_COLUMNS
      : IMPORT_COLUMNS;
  }

  /** 在线编辑字段白名单与类型归一化：数字列转数值，日期列归一化为 YYYY-MM-DD（按工作表的列定义） */
  private normalizeSet(
    sheet: MigrationSheetKey,
    set: Record<string, unknown>,
  ): Record<string, unknown> {
    const columns = this.sheetColumns(sheet);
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
    return manager.getRepository(ImportBatch).update(batchId, {
      rows,
      totalRows: this.totalOf(rows),
    });
  }

  /** 完整校验（格式 + 数据库约束）并保存结果；校验在只读事务中执行 */
  private async revalidate(batchId: string): Promise<ImportBatch> {
    const batch = await this.findPendingBatch(batchId);
    const rows = this.migrationRows(batch);
    const errors = await this.dataSource.transaction(
      'REPEATABLE READ',
      async (manager: EntityManager) => [
        ...this.validateAll(rows),
        ...(this.totalOf(rows)
          ? await this.migrationImporter.check(manager, rows)
          : []),
      ],
    );
    const warnings = this.predictAllWarnings(rows);
    const failedRows = this.failedCountOf(errors);
    await this.dataSource.getRepository(ImportBatch).update(batch.id, {
      errors,
      warnings,
      failedRows,
    });
    return { ...batch, errors, warnings, failedRows };
  }

  /** 格式校验：两个工作表各自的格式规则 + 跨工作表编号关联（错误按工作表定位） */
  private validateAll(rows: MigrationBatchRows): ImportRowError[] {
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

  /** 租约台账自动规则提示：占位租客与转不定期租约在提交前明示，避免误以为是错误 */
  private predictLeaseWarnings(rows: ImportBatchRow[]): ImportRowWarning[] {
    const today = businessToday();
    const warnings: ImportRowWarning[] = [];
    for (const row of rows) {
      if (!row.tenantName || !row.tenantPhone)
        warnings.push({
          rowNumber: row.rowNumber,
          message: '租客姓名或手机号为空，迁入后将建立占位租客，请后续补录',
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
    return (base || '迁入批次').slice(0, 100);
  }
}
