import { businessContext } from '../../../shared/database/business-context';
import { ImportModelService } from './import-model.service';
import { assist, remember } from '../smart/assistant';
import { SmartActionDto } from '../dto/smart-review.dto';
import { decideReview } from '../smart/decision';
import { applyReview } from '../smart/regions';
import { inspectLinks } from '../smart/links';
import { matchHeaders, recognize, fingerprint, version } from '../smart/reader';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { DataSource, EntityManager, In, Raw } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { businessToday } from '../../../common/utils/date.util';
import { paginate } from '../../../common/utils/paginate';
import { AuditService } from '../../audit';
import {
  resolveWorkbookRows,
  workbookApartmentCode,
} from '../workbook/apartment-workbook';
import { standardFeeRates } from '../billing/apartment-lease-defaults';
import { monthlyFeesSchema } from '../billing/lease-fees';
import { migrationReview } from '../workbook/migration-review';
import { Lease, LeaseStatus } from '../../leases/entities/lease.entity';
import { BatchReviewDto, ResolveMissingRoomDto } from '../dto/batch-review.dto';
import { SaveMappingDto } from '../dto/workbook-preview.dto';
import { migrationSheets } from '../sheets/migration-sheets';
import {
  ImportBatch,
  ImportBatchKind,
  ImportBatchStatus,
} from '../entities/import-batch.entity';
import { HistoryExcelParser } from '../parsers/history-excel.parser';
import { apartmentArchive } from '../exporters/apartment-archive';
import { loadMigrationRows } from '../exporters/system-data-export';
import { MigrationImporter } from '../importers/migration-importer';
import { predictApartmentImportWarnings } from '../importers/apartment-master-lease-importer';
import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from '../validators/history-row.validator';
import { ApartmentImportRowValidator } from '../validators/apartment-import-row.validator';
import { MigrationConfirmResultDto } from '../dto/migration-confirm-result.dto';
import { ListImportBatchesQueryDto } from '../dto/list-import-batches-query.dto';
import type {
  MigrationBatchResult,
  MigrationBatchRows,
} from '../types/migration-batch.type';
import {
  APARTMENTS_SHEET,
  LEASES_SHEET,
  type MigrationSheetKey,
} from '../types/migration-sheet.type';
import { MAX_IMPORT_ROWS } from '../types/history-row.type';
import type {
  ImportBatchRow,
  ImportRowError,
  ImportRowWarning,
} from '../types/history-row.type';

/** 提交迁入使用的全局咨询锁，防止并发提交互相争用编号与房间 */
const IMPORT_LOCK_KEY = 1788800000;
const SMART_PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;

/** 现行唯一迁入类型：单 Excel 四张业务工作表 */
const KIND = ImportBatchKind.MIGRATION;

/** 行载体：行号 + 按列字段名取值（各工作表的具体行结构由 sheet 决定） */
type AnyImportRow = { rowNumber: number } & Record<string, unknown>;

function nextRowNumber(rows: { rowNumber: number }[]) {
  if (rows.length >= MAX_IMPORT_ROWS)
    throw new BadRequestException(`每张明细表最多 ${MAX_IMPORT_ROWS} 行`);
  return rows.reduce((max, row) => Math.max(max, row.rowNumber), 1) + 1;
}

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
    private readonly models: ImportModelService,
  ) {}

  /** 生成含四张业务工作表和列标题的空白模板 */
  generateTemplate(): Buffer {
    return this.parser.buildMigrationTemplate();
  }

  /** 保存来源文件与首轮解析，在同一事务内创建可恢复的核对批次。 */
  async createBatch(buffer: Buffer, fileName: string, operatorId: string) {
    const draft = this.parser.parseBatchWorkbook(buffer);
    return this.saveNewBatch(
      draft,
      this.sanitizeFileName(fileName),
      operatorId,
      buffer,
    );
  }

  private templateMember() {
    const member = businessContext.getStore()?.membershipId;
    if (!member) throw new BadRequestException('请先进入公寓');
    return member;
  }

  /** 本地识别后再访问远端，服务故障不丢失本地结果。 */
  private async prepareSmart(buffer: Buffer) {
    const smart = await recognize(buffer);
    try {
      await assist(
        this.dataSource.manager,
        this.templateMember(),
        smart,
        await this.models.active(),
      );
    } catch {
      smart.assistance = '智能建议不可用，请按本地结果复核';
    }
    return smart;
  }

  /** 智能批次与模板批次共用事务和业务校验，来源决策独立于可编辑行。 */
  async createSmart(buffer: Buffer, fileName: string, operatorId: string) {
    const smart = await this.prepareSmart(buffer);
    const { rows, issues } = decideReview(smart);
    return this.saveNewBatch(
      {
        rows,
        workbookReview: {
          digest: fingerprint(buffer),
          sheets: [],
          mapping: [],
          issues,
          smart,
        },
      },
      this.sanitizeFileName(fileName),
      operatorId,
      buffer,
    );
  }

  /** 只接收当前版本的编辑指令。重新识别从原件开始，普通调整只使用服务端稀疏快照。 */
  async reviewSmart(
    batchId: string,
    input: SmartActionDto,
    operatorId: string,
  ) {
    let replacement: Awaited<ReturnType<typeof recognize>> | undefined;
    if (input.action === 'recognize') {
      const batch = await this.dataSource.getRepository(ImportBatch).findOneBy({
        id: batchId,
        operatorId,
        status: ImportBatchStatus.PENDING,
      });
      if (!batch?.workbookReview?.smart)
        throw new NotFoundException('智能批次不存在');
      if (
        batch.workbookReview.digest !== input.digest ||
        batch.updatedAt.toISOString() !== input.updatedAt
      )
        throw new ConflictException('原件或批次已变化，请刷新');
      replacement = await this.prepareSmart(
        await this.source(this.dataSource.manager, batch),
      );
    }
    await this.mutatePendingBatch(
      batchId,
      async (manager, batch) => {
        const review = batch.workbookReview;
        if (!review?.smart || batch.operatorId !== operatorId)
          throw new NotFoundException('智能批次不存在');
        if (
          review.digest !== input.digest ||
          input.updatedAt !== batch.updatedAt.toISOString()
        )
          throw new ConflictException('原件或批次已变化，请刷新');
        if (replacement) review.smart = replacement;
        else if (review.smart.version !== version)
          throw new ConflictException('算法版本已变化，请重新识别');
        else if (input.action !== 'links') applyReview(review.smart, input);
        if (input.action === 'region')
          await matchHeaders(
            review.smart.sheets.filter((s) => s.name === input.sheet),
            input.nextRange,
          );
        const result = decideReview(review.smart);
        batch.rows = result.rows;
        batch.totalRows = this.totalOf(result.rows);
        if (input.action === 'links') {
          review.smart.operations++;
          if (review.smart.confirmedLinks) delete review.smart.confirmedLinks;
          else if (!result.issues.length && !batch.failedRows)
            review.smart.confirmedLinks = review.smart.linkDigest;
          else throw new BadRequestException('请先解决来源和业务问题');
        }
        await manager
          .getRepository(ImportBatch)
          .update(batch.id, { rows: batch.rows, totalRows: batch.totalRows });
        await this.validateDraft(manager, batch);
        await this.auditService.record(
          {
            action: 'import.batch.review',
            actorId: operatorId,
            targetType: 'import_batch',
            targetId: batch.id,
            details: {
              action: input.action,
              digest: review.digest,
              sheet: input.sheet,
              range: input.range,
              record: input.record,
              label: input.label,
              ref: input.ref,
              field: input.field,
            },
          },
          manager,
        );
      },
      true,
    );
    return this.getDetail(batchId, operatorId);
  }

  private async source(manager: EntityManager, batch: ImportBatch) {
    const source = await manager.getRepository(ImportBatch).findOne({
      where: { id: batch.id },
      select: { id: true, sourceFile: true },
    });
    if (
      !source?.sourceFile ||
      fingerprint(source.sourceFile) !== batch.workbookReview?.digest
    )
      throw new ConflictException('原件校验失败，请重新上传');
    return source.sourceFile;
  }

  /** 先重建放行清单，再校验用户看到的关联版本。绝不从客户端回填放行状态。 */
  private async verifySmart(
    manager: EntityManager,
    batch: ImportBatch,
    operatorId: string,
    revision?: string,
  ) {
    const review = batch.workbookReview;
    if (!review?.smart) return;
    const smart = review.smart;
    if (
      batch.operatorId !== operatorId ||
      smart.version !== version ||
      revision !== batch.updatedAt.toISOString() ||
      Date.now() - batch.updatedAt.getTime() > SMART_PREVIEW_TTL_MS
    )
      throw new ConflictException('预览过期，请刷新并重新核对');
    await this.source(manager, batch);
    const result = decideReview(smart);
    const current = await inspectLinks(manager, result.rows);
    if (
      result.issues.length ||
      current.issues.length ||
      current.linkDigest !== smart.confirmedLinks
    )
      throw new ConflictException('来源或业务关联已变化，请重新核对');
    batch.rows = result.rows;
  }

  createDraft(operatorId: string) {
    return this.saveNewBatch(
      { rows: { apartments: [], rooms: [], leases: [], openingBills: [] } },
      '在线录入公寓',
      operatorId,
    );
  }

  /** 将来源、首次校验与审计一起提交。 */
  private async saveNewBatch(
    draft: { rows: MigrationBatchRows } & Partial<
      Pick<ImportBatch, 'workbookReview'>
    >,
    fileName: string,
    operatorId: string,
    buffer?: Buffer,
  ) {
    const id = await this.dataSource.transaction(async (manager) => {
      const batch = await manager.getRepository(ImportBatch).save({
        ...draft,
        sourceFile: buffer,
        kind: KIND,
        fileName,
        totalRows: this.totalOf(draft.rows),
        status: ImportBatchStatus.PENDING,
        operatorId,
      });
      await this.validateDraft(manager, batch);
      await this.auditService.record(
        {
          action: 'import.batch.create',
          actorId: operatorId,
          targetType: 'import_batch',
          targetId: batch.id,
          details: { totalRows: batch.totalRows },
        },
        manager,
      );
      return batch.id;
    });
    return this.getDetail(id, operatorId);
  }

  /** 更换来源文件时，映射、解析行与校验结果一起替换。 */
  async replaceBatchFile(batchId: string, buffer: Buffer, fileName: string) {
    const draft = this.parser.parseBatchWorkbook(buffer);
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      const patch = {
        ...draft,
        fileName: this.sanitizeFileName(fileName),
        totalRows: this.totalOf(draft.rows),
      };
      await manager
        .getRepository(ImportBatch)
        .update(batch.id, { ...patch, sourceFile: buffer });
      await this.validateDraft(manager, { ...batch, ...patch });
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
    return this.getDetail(batchId);
  }

  /** 根据持久化原件重新生成草稿；锁内校验版本，防止覆盖后来修改的行或文件。 */
  async saveMapping(batchId: string, input: SaveMappingDto) {
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      if (batch.updatedAt.toISOString() !== input.updatedAt)
        throw new ConflictException('批次已被修改，请刷新后重新核对');
      const repo = manager.getRepository(ImportBatch);
      const source = await repo.findOne({
        where: { id: batch.id },
        select: { id: true, sourceFile: true },
      });
      if (!source?.sourceFile)
        throw new BadRequestException('旧批次没有来源文件，请先替换文件');
      const draft = this.parser.parseBatchWorkbook(
        source.sourceFile,
        input,
        batch.workbookReview?.sheets,
      );
      const patch = { ...draft, totalRows: this.totalOf(draft.rows) };
      await repo.update(batch.id, patch);
      await this.validateDraft(manager, { ...batch, ...patch });
    });
    return this.getDetail(batchId);
  }

  /** 分页列出批次（列表不返回行数据） */
  async list(
    query: ListImportBatchesQueryDto,
    operatorId?: string,
  ): Promise<PaginatedResult<ImportBatch>> {
    const scope = {
      kind: KIND,
      ...(query.status ? { status: query.status } : {}),
    };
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
        // 传统批次沿用协作权限，智能批次的原始证据只对上传人可见。
        where: operatorId
          ? [
              { ...scope, operatorId },
              {
                ...scope,
                workbookReview: Raw((alias) => `(${alias} -> 'smart') IS NULL`),
              },
            ]
          : scope,
        order: { createdAt: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
  }

  /** 待提交租约按迁入规则预估状态，已迁入批次按关联租约的当前状态统计。 */
  async getDetail(
    batchId: string,
    operatorId?: string,
  ): Promise<BatchReviewDto> {
    const batch = this.withLeaseRoomWarnings(await this.findBatch(batchId));
    if (batch.workbookReview?.smart && batch.operatorId !== operatorId)
      throw new NotFoundException('迁移批次不存在');
    const outcomes = new Map(
      batch.result?.leases.map((row) => [row.rowNumber, row.leaseRef]),
    );
    const leases = batch.rows?.leases ?? [];
    const refs = leases.map(
      (row) => outcomes.get(row.rowNumber) ?? row.leaseRef,
    );
    const lookup = refs.filter((ref): ref is string => !!ref);
    const existing = lookup.length
      ? await this.dataSource.getRepository(Lease).find({
          select: { ref: true, status: true },
          where: { ref: In(lookup) },
        })
      : [];
    const states = new Map(existing.map((lease) => [lease.ref, lease.status]));
    const invalid = new Set(
      batch.errors?.filter((e) => e.sheet === 'leases').map((e) => e.rowNumber),
    );
    const today = businessToday();
    const leaseStatusCounts: Record<string, number> = {};
    leases.forEach((row, i) => {
      const ref = refs[i];
      const end = row.endDate && normalizeHistoryDate(row.endDate);
      let status = 'UNRESOLVED';
      if (!invalid.has(row.rowNumber)) {
        if (ref) status = states.get(ref) ?? 'UNRESOLVED';
        else if (batch.status === ImportBatchStatus.PENDING)
          status =
            end && end < today ? LeaseStatus.EXPIRED : LeaseStatus.ACTIVE;
      }
      leaseStatusCounts[status] = (leaseStatusCounts[status] ?? 0) + 1;
    });
    if (batch.status !== ImportBatchStatus.PENDING)
      return { ...batch, leaseStatusCounts };
    const rows = this.migrationRows(batch);
    const resolved = resolveWorkbookRows(rows);
    const review = migrationReview(resolved);
    const numbers = [
      ...new Set(
        [...resolved.leases, ...(resolved.rooms ?? [])]
          .map((row) => row.roomNo)
          .filter(Boolean),
      ),
    ];
    const [capacity] = await this.dataSource.manager.query<
      { currentRooms: number; roomLimit: number; matched: number }[]
    >(
      `SELECT usage.rooms AS "roomLimit",usage."roomCount" AS "currentRooms",
 (SELECT count(*)::int FROM rooms WHERE "apartmentId"=usage."apartmentId" AND "deletedAt" IS NULL AND "roomNo"=ANY($1::text[])) AS matched
 FROM apartment_usage usage WHERE "apartmentId"=NULLIF(current_setting('app.apartment_id',true),'')::uuid`,
      [numbers],
    );
    if (capacity) {
      review.currentRooms = capacity.currentRooms;
      review.roomLimit = capacity.roomLimit;
      review.newRooms = numbers.length - capacity.matched;
    }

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
    return { ...batch, review, leaseStatusCounts };
  }

  /** 两项修复均仅修改当前草稿，并在锁内复核缺房条件、版本与修复后的关联校验。 */
  async resolveMissingRoom(
    batchId: string,
    rowNumber: number,
    input: ResolveMissingRoomDto,
  ) {
    await this.mutatePendingBatch(batchId, async (manager, batch) => {
      const rows = this.migrationRows(batch);
      const lease = rows.leases.find((row) => row.rowNumber === rowNumber);
      const rooms = rows.rooms ?? [];
      if (
        batch.updatedAt.toISOString() !== input.updatedAt ||
        !lease?.roomNo ||
        rooms.some((row) => row.roomNo === lease.roomNo)
      )
        throw new ConflictException('批次或房间关联已变化，请重新核对');
      if (input.action === 'addRoom') {
        const next = nextRowNumber(rooms);
        rows.rooms = [
          ...rooms,
          {
            rowNumber: next,
            roomNo: lease.roomNo,
            apartmentCode: lease.apartmentCode,
          },
        ];
      } else {
        rows.leases = rows.leases.filter((row) => row !== lease);
      }
      await this.saveRows(manager, batchId, rows);
      await this.validateDraft(manager, {
        ...batch,
        rows,
        totalRows: this.totalOf(rows),
      });
    });
    return this.getDetail(batchId);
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
      const rowNumber = nextRowNumber(list);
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
  async removeBatch(batchId: string, operatorId?: string): Promise<void> {
    await this.mutatePendingBatch(
      batchId,
      async (manager, batch) => {
        if (batch.workbookReview?.smart && batch.operatorId !== operatorId)
          throw new NotFoundException('迁移批次不存在');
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
      },
      true,
    );
  }

  /** 下载当前行数据（含校验问题表），修正后可直接重新上传 */
  async downloadBatch(batchId: string, operatorId?: string): Promise<Buffer> {
    const batch = await this.findBatch(batchId);
    if (batch.workbookReview?.smart && batch.operatorId !== operatorId)
      throw new NotFoundException('迁移批次不存在');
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
    revision?: string,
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
      if (batch.status !== ImportBatchStatus.PENDING)
        throw new ConflictException('批次不是待提交状态');
      if (
        !batch.workbookReview?.smart &&
        revision !== undefined &&
        revision !== batch.updatedAt.toISOString()
      )
        throw new ConflictException('批次已修改，请刷新并重新核对');
      await this.verifySmart(manager, batch, operatorId, revision);
      if (batch.workbookReview?.issues.length)
        throw new BadRequestException('请先处理字段映射问题');
      const rows = await this.resolveBatchRows(manager, batch);
      if (!this.totalOf(rows))
        throw new BadRequestException('批次没有可迁入的数据');
      const errors = await this.validateParsedRows(manager, rows);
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
      if (batch.workbookReview?.smart)
        await remember(
          manager,
          this.templateMember(),
          batch.workbookReview.smart,
        );
      await manager.getRepository(ImportBatch).update(batch.id, {
        rows,
        status: ImportBatchStatus.COMPLETED,
        sourceFile: null,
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
    allowSmart = false,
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
      if (batch.workbookReview?.smart && !allowSmart)
        throw new BadRequestException(
          '智能批次请通过原表复核修改，替换文件请新建批次',
        );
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
  private async revalidate(batchId: string): Promise<ImportBatch> {
    const validated = await this.mutatePendingBatch(batchId, (manager, batch) =>
      this.validateDraft(manager, batch),
    );
    return this.withLeaseRoomWarnings(validated);
  }

  /** 业务错误与同版本解析数据共同持久化。 */
  private async validateDraft(manager: EntityManager, batch: ImportBatch) {
    const rows = await this.resolveBatchRows(manager, batch);
    const errors = await this.validateParsedRows(manager, rows);
    const review = batch.workbookReview;
    if (review?.smart) {
      const smart = review.smart;
      const current = await inspectLinks(manager, this.migrationRows(batch));
      smart.links = current.links;
      smart.linkDigest = current.linkDigest;
      if (
        current.linkDigest !== smart.confirmedLinks ||
        errors.length ||
        current.issues.length
      )
        delete smart.confirmedLinks;
      review.issues = [
        ...decideReview(smart).issues,
        ...current.issues,
        ...(smart.confirmedLinks ? [] : ['请核对公寓、房间、租客及账单关联']),
      ];
    }
    const result = {
      ...(review?.smart ? { workbookReview: review } : {}),
      errors,
      warnings: this.predictAllWarnings(rows),
      failedRows: this.failedCountOf(errors),
    };
    await manager.getRepository(ImportBatch).update(batch.id, result);
    const { updatedAt } = await manager
      .getRepository(ImportBatch)
      .findOneOrFail({ where: { id: batch.id }, select: { updatedAt: true } });
    return { ...batch, ...result, updatedAt };
  }

  /** 导入资料必须与会话公寓一致。 */
  private async resolveBatchRows(manager: EntityManager, batch: ImportBatch) {
    const rows = this.migrationRows(batch);
    const apartment = rows.apartments[0];
    const scope = businessContext.getStore();
    if (!scope) throw new BadRequestException('请先进入公寓');
    const selected = await manager
      .getRepository(Apartment)
      .findOneByOrFail({ id: scope.apartmentId });
    const code = workbookApartmentCode(rows);
    if (
      (apartment?.apartmentName &&
        selected.name.toLowerCase() !==
          apartment.apartmentName.trim().toLowerCase()) ||
      (code &&
        selected.code &&
        code.toLowerCase() !== selected.code.toLowerCase()) ||
      (apartment?.address &&
        selected.address &&
        apartment.address.trim() !== selected.address.trim())
    )
      throw new BadRequestException(
        '文件中的公寓与当前公寓不一致，请核对名称、地址和编号',
      );
    return resolveWorkbookRows(
      rows,
      selected.code ??
        code ??
        (apartment ? 'GY-' + selected.id.replaceAll('-', '') : undefined),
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

  /** 所有工作表解析完成后统一校验字段、跨表关联与在库业务状态；草稿和提交复用。 */
  private async validateParsedRows(
    manager: EntityManager,
    rows: MigrationBatchRows,
  ) {
    return [
      ...this.validateAll(rows),
      ...(this.totalOf(rows)
        ? await this.migrationImporter.check(manager, rows)
        : []),
    ];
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

  /** 按当前草稿的房间核对租约，旧批次打开时也能看到缺失房间。每个草稿对应一套公寓。 */
  private withLeaseRoomWarnings(batch: ImportBatch): ImportBatch {
    if (batch.status !== ImportBatchStatus.PENDING || !batch.rows) return batch;
    const rows = this.migrationRows(batch);
    const rooms = new Set(rows.rooms?.map((room) => room.roomNo));
    const missing = rows.leases
      .filter((lease) => lease.roomNo && !rooms.has(lease.roomNo))
      .map((lease): ImportRowWarning => ({
        sheet: LEASES_SHEET,
        rowNumber: lease.rowNumber,
        field: 'roomNo',
        message: `房间「${lease.roomNo}」未列入本批次的房间清单，请核对房号或补录房间。`,
      }));
    return { ...batch, warnings: [...(batch.warnings ?? []), ...missing] };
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
