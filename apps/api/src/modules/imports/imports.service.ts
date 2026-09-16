import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { businessToday, dateKeyOf } from '../../common/utils/date.util';
import { paginate } from '../../common/utils/paginate';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Lease } from '../leases/entities/lease.entity';
import { FeeType } from '../leases/entities/lease-fee.entity';
import { IMPORT_COLUMNS } from './history-columns';
import { HistoryImporter } from './importers/history-importer';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import type {
  ImportBatchRow,
  ImportRowOutcome,
  ImportRowWarning,
} from './types/history-row.type';
import { MAX_IMPORT_ROWS } from './types/history-row.type';
import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from './validators/history-row.validator';
import { ImportConfirmResultDto } from './dto/import-confirm-result.dto';
import { ListImportBatchesQueryDto } from './dto/list-import-batches-query.dto';

/** 提交迁入使用的全局咨询锁，防止并发提交互相争用编号与房间 */
const IMPORT_LOCK_KEY = 1788800000;

/** 数字列与日期列，在线编辑按列类型归一化 */
const NUMERIC_FIELDS = IMPORT_COLUMNS.filter((column) => column.numeric).map(
  (column) => column.field,
);
const DATE_FIELDS = IMPORT_COLUMNS.filter((column) => column.date).map(
  (column) => column.field,
);
const FIELD_WHITELIST = new Set(
  IMPORT_COLUMNS.map((column) => column.field as string),
);

/** 历史租约迁入：按批次导入、在线编辑、一次提交全部启用 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly parser: HistoryExcelParser,
    private readonly validator: HistoryRowValidator,
    private readonly importer: HistoryImporter,
  ) {}

  /** 空白模板：单工作表 + 表头行，填写说明在页面上展示 */
  generateTemplate(): Buffer {
    return this.parser.buildWorkbook([], IMPORT_COLUMNS);
  }

  /** 解析上传文件并创建待提交批次，随即完成首次校验 */
  async createBatch(
    buffer: Buffer,
    fileName: string,
    operatorId: string,
  ): Promise<ImportBatch> {
    const rows = this.parser.parse(buffer, IMPORT_COLUMNS);
    if (!rows.length) throw new BadRequestException('文件中没有可导入的租约行');
    const batch = await this.dataSource.getRepository(ImportBatch).save({
      fileName: this.sanitizeFileName(fileName),
      rows,
      totalRows: rows.length,
      status: ImportBatchStatus.PENDING,
      operatorId,
    });
    return this.revalidate(batch.id);
  }

  /** 用重新上传的文件整体替换批次行；仅待提交批次可用 */
  async replaceBatchFile(
    batchId: string,
    buffer: Buffer,
    fileName: string,
  ): Promise<ImportBatch> {
    const batch = await this.findPendingBatch(batchId);
    const rows = this.parser.parse(buffer, IMPORT_COLUMNS);
    if (!rows.length) throw new BadRequestException('文件中没有可导入的租约行');
    await this.dataSource.getRepository(ImportBatch).update(batch.id, {
      rows,
      fileName: this.sanitizeFileName(fileName),
      totalRows: rows.length,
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
          fileName: true,
          status: true,
          totalRows: true,
          failedRows: true,
          operatorId: true,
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

  /** 批次详情：行数据 + 最近一次校验结果 */
  async getDetail(batchId: string): Promise<ImportBatch> {
    return this.findBatch(batchId);
  }

  /** 新增一行（在线补录），行号顺延 */
  async addRow(
    batchId: string,
    set: Record<string, unknown>,
  ): Promise<ImportBatch> {
    const batch = await this.findPendingBatch(batchId);
    const rows = batch.rows ?? [];
    const rowNumber =
      rows.reduce((max, row) => Math.max(max, row.rowNumber), 1) + 1;
    rows.push({ rowNumber, ...this.normalizeSet(set) });
    await this.saveRows(batch.id, rows);
    return this.revalidate(batchId);
  }

  /** 在线编辑一行；随后整体重新校验，保证预览口径与提交口径一致 */
  async updateRow(
    batchId: string,
    rowNumber: number,
    set: Record<string, unknown>,
  ): Promise<ImportBatch> {
    const batch = await this.findPendingBatch(batchId);
    this.assertRowNumber(rowNumber);
    const rows = batch.rows ?? [];
    const row = rows.find((item) => item.rowNumber === rowNumber);
    if (!row) throw new NotFoundException(`第 ${rowNumber} 行不存在`);
    const values = this.normalizeSet(set);
    const merged: Record<string, unknown> = { ...row };
    for (const [field, value] of Object.entries(values)) {
      if (value === null || value === '') delete merged[field];
      else merged[field] = value;
    }
    await this.saveRows(
      batch.id,
      rows.map((item) =>
        item.rowNumber === rowNumber ? (merged as ImportBatchRow) : item,
      ),
    );
    return this.revalidate(batchId);
  }

  /** 删除一行；仅待提交批次可用 */
  async removeRow(batchId: string, rowNumber: number): Promise<ImportBatch> {
    const batch = await this.findPendingBatch(batchId);
    this.assertRowNumber(rowNumber);
    const rows = (batch.rows ?? []).filter(
      (item) => item.rowNumber !== rowNumber,
    );
    if (rows.length === (batch.rows ?? []).length)
      throw new NotFoundException(`第 ${rowNumber} 行不存在`);
    await this.saveRows(batch.id, rows);
    return this.revalidate(batchId);
  }

  /** 清除草稿批次（连同其校验记录）；已迁入批次保留作台账 */
  async removeBatch(batchId: string): Promise<void> {
    const batch = await this.findPendingBatch(batchId);
    await this.dataSource.getRepository(ImportBatch).delete(batch.id);
  }

  /** 下载当前行数据（含校验问题表），修正后可直接重新上传 */
  async downloadBatch(batchId: string): Promise<Buffer> {
    const batch = await this.findBatch(batchId);
    if (!batch.rows) throw new BadRequestException('该批次没有可下载的行数据');
    return this.parser.buildWorkbook(
      batch.rows,
      IMPORT_COLUMNS,
      batch.errors ?? [],
    );
  }

  /** 导出已迁入租约为模板格式：编号已回填，编辑后重新上传即更新 */
  async exportLeases(): Promise<Buffer> {
    const leases = await this.dataSource.getRepository(Lease).find({
      where: { importHandover: Not(IsNull()) },
      relations: { room: { apartment: true }, tenant: true, fees: true },
      order: { createdAt: 'ASC' },
    });
    if (leases.length > MAX_IMPORT_ROWS)
      throw new BadRequestException(
        `已迁入租约超过单批 ${MAX_IMPORT_ROWS} 行上限，无法整体导出`,
      );
    leases.sort((a, b) => {
      const apartment = (a.room?.apartment?.name ?? '').localeCompare(
        b.room?.apartment?.name ?? '',
      );
      return (
        apartment || (a.room?.roomNo ?? '').localeCompare(b.room?.roomNo ?? '')
      );
    });
    const readings = await this.baselineReadings(leases);
    const rows = leases.map((lease, index) =>
      this.leaseToRow(lease, readings, index + 2),
    );
    return this.parser.buildWorkbook(rows, IMPORT_COLUMNS);
  }

  /** 提交迁入：整体校验通过后一次性落地并启用；任一行失败则整批回滚 */
  async confirm(
    batchId: string,
    operatorId: string,
  ): Promise<ImportConfirmResultDto> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock($1)', [
        IMPORT_LOCK_KEY,
      ]);
      const batch = await manager.getRepository(ImportBatch).findOne({
        where: { id: batchId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!batch) throw new NotFoundException('导入批次不存在');
      if (batch.status === ImportBatchStatus.COMPLETED)
        throw new BadRequestException('该批次已迁入，请重新上传需要修改的内容');
      const rows = batch.rows ?? [];
      if (!rows.length) throw new BadRequestException('批次没有可迁入的数据');
      const errors = [
        ...this.validator.validate(rows),
        ...(await this.importer.check(manager, rows)),
      ];
      if (errors.length) {
        const failedRows = new Set(errors.map((error) => error.rowNumber)).size;
        await manager.getRepository(ImportBatch).update(batch.id, {
          errors,
          failedRows,
        });
        throw new BadRequestException(
          `仍有 ${failedRows} 行未通过校验，请处理后重新提交`,
        );
      }
      const { outcomes, warnings } = await this.importer.execute(
        manager,
        rows,
        batch.id,
        batch.fileName,
        operatorId,
      );
      const count = (action: ImportRowOutcome['action']) =>
        outcomes.filter((outcome) => outcome.action === action).length;
      await manager.getRepository(ImportBatch).update(batch.id, {
        status: ImportBatchStatus.COMPLETED,
        result: outcomes,
        warnings,
        errors: [],
        failedRows: 0,
      });
      return {
        batchId,
        created: count('CREATED'),
        updated: count('UPDATED'),
        unchanged: count('UNCHANGED'),
        outcomes,
      };
    });
  }

  private findBatch(batchId: string) {
    return this.dataSource
      .getRepository(ImportBatch)
      .findOneByOrFail({ id: batchId })
      .catch(() => {
        throw new NotFoundException('导入批次不存在');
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

  /** 在线编辑字段白名单与类型归一化：数字列转数值，日期列归一化为 YYYY-MM-DD */
  private normalizeSet(set: Record<string, unknown>): Record<string, unknown> {
    const entries = Object.entries(set ?? {});
    if (!entries.length) throw new BadRequestException('请提供要修改的列');
    const values: Record<string, unknown> = {};
    for (const [field, value] of entries) {
      if (!FIELD_WHITELIST.has(field))
        throw new BadRequestException(`未知列：${field}`);
      if (value === null || value === '') {
        values[field] = null;
        continue;
      }
      if ((NUMERIC_FIELDS as string[]).includes(field)) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric))
          throw new BadRequestException(`列「${field}」须为数字`);
        values[field] = numeric;
      } else if ((DATE_FIELDS as string[]).includes(field)) {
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

  private saveRows(batchId: string, rows: ImportBatchRow[]) {
    return this.dataSource.getRepository(ImportBatch).update(batchId, {
      rows,
      totalRows: rows.length,
    });
  }

  /** 完整校验（格式 + 数据库约束）并保存结果；校验在只读事务中执行 */
  private async revalidate(batchId: string): Promise<ImportBatch> {
    const batch = await this.findPendingBatch(batchId);
    const rows = batch.rows ?? [];
    const errors = await this.dataSource.transaction(
      'REPEATABLE READ',
      async (manager) => [
        ...this.validator.validate(rows),
        ...(rows.length ? await this.importer.check(manager, rows) : []),
      ],
    );
    const warnings = this.predictWarnings(rows);
    const failedRows = new Set(errors.map((error) => error.rowNumber)).size;
    await this.dataSource.getRepository(ImportBatch).update(batch.id, {
      errors,
      warnings,
      failedRows,
    });
    return { ...batch, errors, warnings, failedRows };
  }

  /** 自动规则提示：占位租客与归档租约在提交前明示，避免误以为是错误 */
  private predictWarnings(rows: ImportBatchRow[]): ImportRowWarning[] {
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
          message: '结束日期早于今天，迁入后按已结束租约归档，不再出账',
        });
    }
    return warnings;
  }

  private sanitizeFileName(fileName: string) {
    const base = (fileName || '').replace(/\.xlsx$/i, '').trim();
    return (base || '历史批次').slice(0, 100);
  }

  /** 导出行：押金、租金、读数均回填当前系统值；占位租客姓名留空避免回写成占位名 */
  private leaseToRow(
    lease: Lease,
    readings: Map<string, MeterReading>,
    rowNumber: number,
  ): ImportBatchRow {
    const handover = lease.importHandover!;
    const feeOf = (type: FeeType) =>
      lease.fees?.find((fee) => fee.type === type)?.amount;
    const row: Record<string, unknown> = { rowNumber };
    const put = (field: string, value: unknown) => {
      if (value !== undefined && value !== null && value !== '')
        row[field] = value;
    };
    put('leaseRef', handover.leaseRef);
    put('apartmentName', lease.room?.apartment?.name);
    put('roomNo', lease.room?.roomNo);
    put(
      'tenantName',
      lease.tenant?.isPlaceholder ? undefined : lease.tenant?.name,
    );
    put('tenantPhone', lease.tenant?.phone || undefined);
    put('startDate', dateKeyOf(lease.startDate));
    put('endDate', lease.endDate ? dateKeyOf(lease.endDate) : undefined);
    put('rentAmount', lease.rentAmount);
    put('managementFee', feeOf(FeeType.MANAGEMENT));
    put('networkFee', feeOf(FeeType.NETWORK));
    put('sanitationFee', feeOf(FeeType.SANITATION));
    put(
      'depositAmount',
      lease.depositAmount > 0 ? lease.depositAmount : undefined,
    );
    put(
      'keyDepositAmount',
      lease.keyDepositAmount > 0 ? lease.keyDepositAmount : undefined,
    );
    put(
      'waterUnitPrice',
      lease.waterUnitPrice > 0 ? lease.waterUnitPrice : undefined,
    );
    put(
      'powerUnitPrice',
      lease.powerUnitPrice > 0 ? lease.powerUnitPrice : undefined,
    );
    put(
      'waterBaseline',
      handover.waterReadingId
        ? readings.get(handover.waterReadingId)?.value
        : undefined,
    );
    put(
      'powerBaseline',
      handover.powerReadingId
        ? readings.get(handover.powerReadingId)?.value
        : undefined,
    );
    put('note', lease.note ?? undefined);
    return row as ImportBatchRow;
  }

  /** 批量取迁入基准读数（导出时回填上期读数值） */
  private async baselineReadings(leases: Lease[]) {
    const ids = leases
      .flatMap((lease) => [
        lease.importHandover?.waterReadingId,
        lease.importHandover?.powerReadingId,
      ])
      .filter((id): id is string => !!id);
    if (!ids.length) return new Map<string, MeterReading>();
    const readings = await this.dataSource
      .getRepository(MeterReading)
      .findBy({ id: In(ids) });
    return new Map(readings.map((reading) => [reading.id, reading]));
  }
}
