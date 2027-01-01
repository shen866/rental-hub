import { isImportedLeaseManaged } from '../entities/import-handover';
import {
  holdMasterLeaseForRead,
  lockMasterLeaseRow,
  MasterLeaseQueryService,
  requireMasterLease,
} from '../../master-leases';
import { managedLeaseHandover } from './lease-query.service';
import { billingMonthsOn } from '../entities/rental-month';
import { leaseFeesOn } from '../entities/dated-lease-fees';
import { datedTermOn } from '../../../shared/dated-rates';
import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isNetworkFee } from '../entities/network-fee';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, In, Raw, Repository } from 'typeorm';
import {
  businessDateStart,
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import { resolvePagination } from '../../../common/utils/paginate';
import { mulMoney } from '../../../common/utils/money.util';
import {
  lockRoomMeters,
  roomWithApartment,
  ApartmentsService,
} from '../../apartments';
import { RoomLifecycleService } from '../../rental-properties';
import { LeaseAmendment } from '../entities/lease-amendment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';
import { createLeaseTenant } from '../../tenants';
import { CreateLeaseDto, LeaseFeeInputDto } from '../dto/create-lease.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { FeeType } from '../entities/fee-type.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  CYCLE_MONTHS,
  RentCycle,
  monthlyLeaseAmount,
  canSettleLease,
  canVoidContract,
  LegacyLeaseStage,
  leaseRentOn,
  rentChangesForVersion,
  type LeaseRentChangeRecord,
} from '../entities/lease.entity';
import { allocateLeaseRef } from './lease-ref';
import {
  LeaseLifecycleService,
  LeaseWithExpiredFlag,
} from './lease-lifecycle.service';

const DEFAULT_DEPOSIT_MULTIPLIER = 2;

type LeaseTermsInput = {
  rentAmount: number;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
};

/**
 * 同步租约附加费：按名称匹配保留原条目（含历史导入的 type/feeTypeId），
 * 只更新金额、补新增、软删移除项；名称不允许重复。
 */
export async function replaceLeaseFees(
  manager: EntityManager,
  leaseId: string,
  fees: LeaseFeeInputDto[],
  inherited: LeaseFee[] = [],
): Promise<void> {
  const names = new Set(fees.map((fee) => fee.name.trim().toLowerCase()));
  if (names.size !== fees.length)
    throw new BadRequestException('附加费名称不能重复');
  const repo = manager.getRepository(LeaseFee);
  const existing = await repo.find({ where: { leaseId } });
  const byName = new Map(
    existing.map((fee) => [fee.name.trim().toLowerCase(), fee]),
  );
  const inheritedByName = new Map(inherited.map((fee) => [fee.name, fee]));
  const types = fees.length
    ? await manager.getRepository(FeeType).find({
        where: { enabled: true, name: In(fees.map((fee) => fee.name.trim())) },
        lock: { mode: 'pessimistic_read' },
      })
    : [];
  const typesByName = new Map(types.map((type) => [type.name, type]));
  const kept = new Set<string>();
  const selectedTypeIds = new Set<string>();
  for (const fee of fees) {
    const name = fee.name.trim();
    const key = name.toLowerCase();
    const matched = byName.get(key);
    const prior = matched ?? inheritedByName.get(name);
    if (isNetworkFee(name))
      throw new BadRequestException('网费请在租约的合同外费用中开通');
    const feeTypeId = prior?.feeTypeId ?? typesByName.get(name)?.id;
    if (feeTypeId && selectedTypeIds.has(feeTypeId))
      throw new BadRequestException('附加费类型不能重复');
    if (feeTypeId) selectedTypeIds.add(feeTypeId);
    if (matched) {
      await repo.update(matched.id, { amount: fee.amount });
    } else {
      if (!prior && !feeTypeId)
        throw new BadRequestException(`请选择已配置的租约附加费类型：${name}`);
      await repo.save({
        leaseId,
        name,
        feeTypeId,
        type: prior?.type,
        amount: fee.amount,
      });
    }
    kept.add(key);
  }
  for (const fee of existing) {
    if (!kept.has(fee.name.trim().toLowerCase())) await repo.softDelete(fee.id);
  }
}

const MAX_AMENDMENT_FEE = 99_999_999.99;
@Injectable()
export class LeasesService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly masters: MasterLeaseQueryService,
    private readonly dataSource: DataSource,
    private readonly apartmentsService: ApartmentsService,
    private readonly lifecycle: LeaseLifecycleService,
    private readonly roomLifecycle: RoomLifecycleService,
  ) {}

  /** 按对外合同状态查询，同时保留结算过程与历史记录的内部分类。 */
  async list(filters?: ListLeasesQueryDto) {
    const status = filters?.status;
    const room = filters?.apartmentId
      ? { apartmentId: filters.apartmentId }
      : {};
    const period = filters?.startPeriod;
    const where = {
      ...(period && { startDate: this.startPeriodFilter(period) }),
      ...(status && { status }),
      ...(filters?.activity && { occupiesRoom: true }),
      ...(filters?.tenantId && { tenantId: filters.tenantId }),
      ...(filters?.roomId ? { roomId: filters.roomId } : {}),
      ...(filters?.apartmentId ? { room } : {}),
    };
    const term = filters?.keyword?.trim();
    const match = ILike(`%${term}%`);
    const { skip, take } = resolvePagination(filters?.page, filters?.pageSize);
    const query = this.leasesRepository
      .createQueryBuilder('lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .leftJoinAndSelect('lease.tenant', 'tenant')
      .leftJoinAndSelect('lease.fees', 'fees')
      .where(
        term
          ? [
              { ...where, ref: match },
              { ...where, room: { ...room, roomNo: match } },
              { ...where, room: { ...room, apartment: { name: match } } },
              { ...where, tenant: { name: match } },
            ]
          : where,
      );
    query.andWhere(
      `NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')`,
    );
    if (filters?.activity === 'EFFECTIVE')
      query.andWhere('lease.legacyStage IS NULL');
    if (filters?.activity === 'TRANSFER_PLANNED')
      query.andWhere(
        'EXISTS (SELECT FROM lease_transfer_plans p WHERE p."leaseId"=lease.id)',
      );
    if (filters?.activity === 'CHECKOUT_PLANNED')
      query.andWhere(
        `EXISTS (SELECT FROM lease_checkout_plans p WHERE p."leaseId"=lease.id)`,
      );
    if (filters?.sortBy === 'roomNo') {
      query
        .addSelect('room."roomNo" COLLATE room_number_natural', 'room_order')
        .orderBy('room_order', 'ASC');
    }
    const [items, total] = await query
      .addOrderBy('lease.createdAt', 'DESC')
      .addOrderBy('lease.id', 'DESC')
      .skip(skip)
      .take(take)
      .getManyAndCount();
    const history =
      filters?.includeHistory === 'true'
        ? await this.listHistory(items)
        : undefined;
    return {
      items: this.lifecycle.withLeaseExpiredFlag(items).map((lease) => ({
        ...(history && { history: history.get(lease.id) }),
        ...lease,
        monthlyContractItems: this.monthlyContractItems(lease),
      })),
      total,
    };
  }

  /** 仅按已授权页面的租约 ID 取时间和动作，不带入更正快照和操作人资料。 */
  private async listHistory(items: Lease[]) {
    const rows = new Map<string, { title: string; date: string }[]>();
    if (!items.length) return rows;
    for (const l of items) {
      rows.set(l.id, [
        {
          title: l.transferFromLeaseId
            ? '换房签入'
            : l.renewedFromLeaseId
              ? '续签'
              : '签约',
          date: l.createdAt.toISOString(),
        },
        ...rentChangesForVersion(l).map((c) => ({
          title: c.cancelledAt ? '撤销变更' : '变更合同',
          date: c.cancelledAt ?? c.recordedAt ?? c.effectiveDate,
        })),
      ]);
    }
    const events = await this.dataSource.query<
      { leaseId: string; title: string; at: Date }[]
    >(
      `
    SELECT "leaseId", '入住交接' AS title, "receivedAt" AS at FROM lease_move_ins WHERE "leaseId"=ANY($1::uuid[])
    UNION ALL
    SELECT "leaseId", CASE WHEN correction IS NULL THEN '续租' ELSE '合同更正' END, "createdAt" FROM lease_amendments WHERE "leaseId"=ANY($1::uuid[])
    `,
      [items.map((l) => l.id)],
    );
    for (const e of events)
      rows.get(e.leaseId)?.push({ title: e.title, date: e.at.toISOString() });
    return rows;
  }

  /** 按累计金额折月取整到分，避免逐项四舍五入使明细与合同月均总额相差一分。 */
  private monthlyContractItems(lease: Lease) {
    const day = businessDateStart();
    const months = billingMonthsOn(lease, day);
    const fees = leaseFeesOn(
      [...lease.fees].sort((a, b) => a.id.localeCompare(b.id)),
      rentChangesForVersion(lease),
      day,
    );
    let periodCents = 0;
    let monthlyCents = 0;
    return [
      { name: '租金', amount: leaseRentOn(lease, businessToday()) },
      ...fees,
    ].map((fee) => {
      periodCents += Math.round(fee.amount * 100);
      const nextMonthlyCents = Math.round(periodCents / months);
      const amount = (nextMonthlyCents - monthlyCents) / 100;
      monthlyCents = nextMonthlyCents;
      return { name: fee.name, amount };
    });
  }

  /** 按业务日历计算起租日期范围；传日期字符串与数据库 date 列直接比较。 */
  private startPeriodFilter(
    period: NonNullable<ListLeasesQueryDto['startPeriod']>,
  ) {
    const today = startOfDay(businessDateStart());
    const start =
      period === 'MONTH'
        ? today.startOf('month')
        : today.subtract((today.day() + 6) % 7, 'day');
    const end = start.add(1, period === 'MONTH' ? 'month' : 'week');
    return Raw((alias) => `${alias} >= :startDay AND ${alias} < :endDay`, {
      startDay: start.format('YYYY-MM-DD'),
      endDay: end.format('YYYY-MM-DD'),
    });
  }

  /** 读取完整合同、关联账务与条款变更历史。 */
  async getById(
    id: string,
  ): Promise<LeaseWithExpiredFlag<Lease> & { amendments: LeaseAmendment[] }> {
    const lease = await this.leasesRepository.findOne({
      where: {
        id,
        importHandover: managedLeaseHandover(),
      },
      relations: {
        room: { apartment: true },
        tenant: true,
        fees: true,
        contracts: true,
      },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    const amendments = await this.dataSource
      .getRepository(LeaseAmendment)
      .find({ where: { leaseId: id }, order: { createdAt: 'DESC' } });
    return {
      ...lease,
      hasExpired: this.lifecycle.hasExpired(lease),
      amendments,
    };
  }

  /** 签约前校验房态、上游边界和新旧房源计费规则。 */
  async assertSignable(
    dto: Omit<CreateLeaseDto, 'tenant' | 'endDate'> & {
      endDate: string | null;
    },
  ): Promise<{ room: Room; masterLease: MasterLease }> {
    if (dto.endDate !== null) this.assertDateOrder(dto.startDate, dto.endDate);
    const room = await roomWithApartment(this.dataSource.manager, dto.roomId);
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT)
      throw new BadRequestException('仅空置房间可以签约');
    const stagedOccupancy = await this.leasesRepository
      .createQueryBuilder('lease')
      .where('lease.roomId = :roomId', { roomId: room.id })
      .andWhere(
        `EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus"='STAGED' AND h.occupancy='在住')`,
      )
      .getExists();
    if (stagedOccupancy)
      throw new BadRequestException('该房间存在待迁入租约，请先完成迁入确认');
    await this.apartmentsService.assertApartmentRentable(room.apartmentId);
    const masterLease = await this.assertWithinMasterLease(
      room,
      dto.startDate,
      dto.endDate,
    );
    this.resolveLeaseTerms(dto);
    return { room, masterLease };
  }

  /** 下游起止日均须处于上游合同期限内。 */
  async assertWithinMasterLease(
    room: Room,
    startDate: Date | string,
    endDate: Date | string | null,
  ): Promise<MasterLease> {
    const masterLeaseId = room.apartment?.currentMasterLeaseId;
    if (!masterLeaseId)
      throw new BadRequestException('公寓无生效拿房合同，不能分租');
    const masterLease = await this.masters.findById(masterLeaseId);
    if (!masterLease)
      throw new BadRequestException('当前拿房合同不存在，不能分租');
    if (
      startOfDay(startDate).isBefore(
        startOfDay(masterLease.startDate),
        'day',
      ) ||
      (endDate &&
        startOfDay(endDate).isAfter(startOfDay(masterLease.endDate), 'day'))
    )
      throw new BadRequestException(
        '分租租期不得超过拿房合同期限，请先延长承包期限或缩短租期',
      );
    return masterLease;
  }

  /** 租客收费条款由每份租约独立约定。 */
  resolveLeaseTerms(input: LeaseTermsInput): Required<LeaseTermsInput> {
    const { waterUnitPrice, powerUnitPrice } = input;
    if (
      waterUnitPrice === undefined ||
      waterUnitPrice <= 0 ||
      powerUnitPrice === undefined ||
      powerUnitPrice <= 0
    )
      throw new BadRequestException('请填写租约水电单价');
    return {
      ...input,
      waterUnitPrice,
      powerUnitPrice,
    };
  }

  /** 首期预览与落库共用约定押金，未约定时按月租折算。 */
  signingDeposit(dto: CreateLeaseDto) {
    return (
      dto.roomDepositAmount ??
      mulMoney(
        dto.rentAmount / CYCLE_MONTHS[dto.rentCycle],
        DEFAULT_DEPOSIT_MULTIPLIER,
      )
    );
  }

  /** 签署合同即生效并生成账单，是否收款由账单独立记录。 */
  async createLeaseRecord(
    manager: EntityManager,
    dto: CreateLeaseDto,
    masterLease: MasterLease,
  ): Promise<Lease> {
    const terms = this.resolveLeaseTerms(dto);
    const ended = startOfDay(dto.endDate).isBefore(
      startOfDay(businessDateStart()),
      'day',
    );

    const tenant = await createLeaseTenant(manager, dto.tenant);
    const lease = await manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        ref: await allocateLeaseRef(manager),
        roomId: dto.roomId,
        masterLeaseId: masterLease.id,
        tenantId: tenant.id,
        startDate: startOfDay(dto.startDate).toDate(),
        endDate: startOfDay(dto.endDate).toDate(),
        signedEndDate: startOfDay(dto.endDate).toDate(),
        originalEndDate: null,
        autoRenewedAt: null,
        rentCycle: dto.rentCycle,
        paymentDay: dto.paymentDay ?? startOfDay(dto.startDate).date(),
        rentAmount: dto.rentAmount,
        depositAmount: this.signingDeposit(dto),
        waterUnitPrice: terms.waterUnitPrice,
        powerUnitPrice: terms.powerUnitPrice,
        note: dto.note ?? null,
        status:
          ended && dto.autoRenew === false
            ? LeaseStatus.EXPIRED
            : LeaseStatus.ACTIVE,
        reservedUntil: null,
        autoRenew: dto.autoRenew ?? true,
      }),
    );
    await replaceLeaseFees(manager, lease.id, dto.fees ?? []);
    return lease;
  }

  /** 调用方在锁定租约的同一事务内更新受影响的应收。 */
  async saveRentChanges(
    manager: EntityManager,
    id: string,
    rentChanges: LeaseRentChangeRecord[],
    endDate?: string | null,
    autoRenew?: boolean,
  ) {
    await manager.getRepository(Lease).update(id, {
      rentChanges,
      autoRenew,
      endDate:
        endDate === undefined
          ? undefined
          : endDate
            ? startOfDay(endDate).toDate()
            : null,
    });
  }

  /** 合同期限须覆盖已确认的交接计划，并避开上下游签约冲突。 */
  async validateContractDates(
    manager: EntityManager,
    lease: Lease,
    startDate: string,
    endDate: string | null,
  ) {
    if (endDate && endDate <= startDate)
      throw new BadRequestException('结束日期须晚于起租日期');
    const upstream = await requireMasterLease(manager, lease.masterLeaseId);
    if (
      startDate < dateKeyOf(upstream.startDate) ||
      (endDate && endDate > dateKeyOf(upstream.endDate))
    )
      throw new ConflictException('更正后的租期超出拿房合同期限');
    const checkout = lease.checkoutPlan?.terminateDate;
    if (
      endDate &&
      ((checkout && checkout > endDate) ||
        (lease.plannedTransferDate &&
          lease.plannedTransferDate >
            startOfDay(endDate).add(1, 'day').format('YYYY-MM-DD')))
    )
      throw new ConflictException('租期与现有退房或换房计划冲突');
    const rows = await manager.query<{ conflict: boolean }[]>(
      `
      SELECT EXISTS (
        SELECT FROM leases other
        WHERE other.id <> $1 AND other."roomId" = $2 AND other."deletedAt" IS NULL
          AND other."legacyStage" IS DISTINCT FROM 'VOID'
          AND daterange(other."startDate", GREATEST(other."startDate", COALESCE(LEAST(other."endDate", (SELECT MAX(c."terminateDate") FROM checkouts c WHERE c."leaseId"=other.id AND c.status='SETTLED')), 'infinity'::date)), '[]') &&
              daterange($3::date, LEAST($4::date, (SELECT MAX(c."terminateDate") FROM checkouts c WHERE c."leaseId"=$1 AND c.status='SETTLED')), '[]')
      ) AS conflict
    `,
      [lease.id, lease.roomId, startDate, endDate],
    );
    if (rows[0]?.conflict)
      throw new ConflictException('租期与同一房间的其他合同冲突');
  }

  /** 只替换待入住租约的初始条款，调用方负责同事务重出首期。 */
  async editBeforeMoveIn(
    manager: EntityManager,
    lease: Lease,
    input: import('../dto/edit-lease.dto').EditLeaseDto,
  ) {
    const {
      startDate,
      endDate,
      rentAmount,
      waterUnitPrice,
      powerUnitPrice,
      depositAmount,
      paymentDay,
      autoRenew,
      note,
    } = input;
    await manager.getRepository(Lease).update(lease.id, {
      startDate: startOfDay(startDate).toDate(),
      endDate: startOfDay(endDate).toDate(),
      signedEndDate: startOfDay(endDate).toDate(),
      rentAmount,
      waterUnitPrice,
      powerUnitPrice,
      depositAmount,
      paymentDay,
      autoRenew,
      note: note.trim() || null,
      nextBillingDate: null,
    });
    await replaceLeaseFees(manager, lease.id, input.fees ?? []);
    await this.roomLifecycle.correctScheduledMoveIn(
      manager,
      lease.roomId,
      startDate,
    );
  }
  /** 生效租约变更仍受拿房合同期限约束。 */
  async applyRenewal(
    id: string,
    dto: RenewLeaseDto,
    operatorId: string,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.getById(id);
    if (lease.status !== LeaseStatus.ACTIVE || !canSettleLease(lease))
      throw new BadRequestException('仅生效租约可以变更');
    const endDate = startOfDay(dto.endDate);
    if (!endDate.isAfter(startOfDay(lease.startDate), 'day'))
      throw new BadRequestException('结束日期必须晚于起租日期');
    if (endDate.isBefore(startOfDay(businessDateStart()), 'day'))
      throw new BadRequestException('结束日期不能早于今天');
    const masterLease = await this.assertWithinMasterLease(
      lease.room,
      dateKeyOf(lease.startDate) > businessToday()
        ? lease.startDate
        : businessDateStart(),
      endDate.toDate(),
    );
    const terms = this.resolveLeaseTerms({
      rentAmount:
        dto.rentAmount ??
        monthlyLeaseAmount(
          lease,
          businessToday(),
          leaseRentOn(lease, businessToday()),
        ),
      waterUnitPrice:
        dto.waterUnitPrice ??
        datedTermOn(
          businessDateStart(),
          'waterUnitPrice',
          lease.waterUnitPrice,
          rentChangesForVersion(lease),
        ),
      powerUnitPrice:
        dto.powerUnitPrice ??
        datedTermOn(
          businessDateStart(),
          'powerUnitPrice',
          lease.powerUnitPrice,
          rentChangesForVersion(lease),
        ),
    });
    await this.dataSource.transaction(async (manager) => {
      const currentMasterLease = await lockMasterLeaseRow(
        manager,
        masterLease.id,
      );
      if (
        !currentMasterLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(currentMasterLease.status)
      ) {
        throw new BadRequestException('上游拿房合同状态已变化，请刷新后重试');
      }
      if (endDate.isAfter(startOfDay(currentMasterLease.endDate), 'day'))
        throw new ConflictException('拿房合同期限已变化，请重新核对续租日期');
      const repo = manager.getRepository(Lease);
      const locked = await repo.findOne({
        where: { id },
        select: { id: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) throw new NotFoundException('租约不存在');
      // 等待租约行锁后重新读取独立存储的退房、换房计划。
      const currentLease = await repo.findOne({ where: { id } });
      if (!currentLease) throw new NotFoundException('租约不存在');
      if (
        currentLease.status !== LeaseStatus.ACTIVE ||
        !canSettleLease(currentLease)
      ) {
        throw new BadRequestException('仅生效租约可以变更');
      }
      if (
        currentLease.endDate &&
        startOfDay(currentLease.endDate).isBefore(
          startOfDay(businessDateStart()),
        )
      )
        throw new ConflictException('固定租期已满，不能修改原租约');
      if (
        currentLease.endDate &&
        !endDate.isAfter(startOfDay(currentLease.endDate), 'day')
      )
        throw new BadRequestException('合同已被续约，请刷新后确认新的到期日');
      if (currentLease.updatedAt?.getTime() !== lease.updatedAt?.getTime())
        throw new ConflictException('合同条款已变化，请刷新后重新续约');
      if (currentLease.plannedTransferDate)
        throw new ConflictException('请先取消换房预约再续租');
      if (
        (dto.expectedEndDate &&
          (!currentLease.endDate ||
            dto.expectedEndDate !== dateKeyOf(currentLease.endDate))) ||
        (dto.expectedMonthlyRent != null &&
          dto.expectedMonthlyRent !== terms.rentAmount) ||
        (dto.cancelCheckoutDate ?? undefined) !==
          currentLease.checkoutPlan?.terminateDate
      )
        throw new ConflictException(
          '原租期、月租或退房预约已变化，请重新核对续租',
        );
      if (currentLease.checkoutPlan) {
        await this.lifecycle.setCheckoutPlan(manager, id, null);
        await this.roomLifecycle.setCheckoutPlanned(
          manager,
          currentLease.roomId,
          currentLease.startDate,
          false,
        );
      }
      const versionId = randomUUID();
      const futureAgreements = new Set(
        rentChangesForVersion(currentLease)
          .filter((change) => change.effectiveDate > businessToday())
          .map((change) => change.id),
      );
      const rentChanges = currentLease.rentChanges?.map((change) =>
        futureAgreements.has(change.id)
          ? {
              ...change,
              termsVersionIds: [...(change.termsVersionIds ?? []), versionId],
            }
          : change,
      );
      const activeAgreements = rentChangesForVersion(currentLease);
      const renewedDeposit = datedTermOn(
        businessToday(),
        'depositAmount',
        currentLease.depositAmount,
        activeAgreements,
      );
      const updated = await manager.getRepository(Lease).update(
        { id, status: currentLease.status },
        {
          termsVersionId: versionId,
          rentChanges,
          status: LeaseStatus.ACTIVE,
          masterLeaseId: masterLease.id,
          endDate: endDate.toDate(),
          originalEndDate: null,
          autoRenewedAt: null,
          ...(dto.autoRenew !== undefined ? { autoRenew: dto.autoRenew } : {}),
          rentCycle: RentCycle.MONTHLY,
          depositAmount: renewedDeposit,
          paymentDay:
            dto.paymentDay ??
            datedTermOn(
              businessDateStart(),
              'paymentDay',
              currentLease.paymentDay,
              rentChangesForVersion(currentLease),
            ),
          rentAmount: terms.rentAmount,
          waterUnitPrice: terms.waterUnitPrice,
          powerUnitPrice: terms.powerUnitPrice,
        },
      );
      if (!updated.affected) {
        throw new BadRequestException('租约状态已变化，请刷新后重试');
      }
      const currentAgreements = rentChangesForVersion(currentLease);
      const day = businessDateStart();
      const agreedFees = currentAgreements.some(
        (change) =>
          change.fees && !startOfDay(change.effectiveDate).isAfter(day, 'day'),
      )
        ? leaseFeesOn(lease.fees ?? [], currentAgreements, day)
        : undefined;
      const renewalFees =
        dto.fees ??
        (billingMonthsOn(currentLease, day) === 1
          ? agreedFees
          : (agreedFees ?? lease.fees ?? []).map((fee) => ({
              name: fee.name,
              amount: monthlyLeaseAmount(currentLease, day, fee.amount),
            })));
      if (renewalFees !== undefined)
        await replaceLeaseFees(manager, id, renewalFees);
      const currentFees = (lease.fees ?? []).map((fee) => ({
        name: fee.name,
        amount: fee.amount,
      }));
      await manager.getRepository(LeaseAmendment).save({
        id: versionId,
        leaseId: id,
        before: {
          note: currentLease.note ?? null,
          startDate: lease.startDate,
          endDate: lease.endDate,
          rentCycle: lease.rentCycle,
          depositAmount: lease.depositAmount,
          paymentDay: lease.paymentDay,
          rentAmount: lease.rentAmount,
          waterUnitPrice: lease.waterUnitPrice,
          powerUnitPrice: lease.powerUnitPrice,
          autoRenew: lease.autoRenew,
          fees: currentFees,
        },
        after: {
          renewalNote: dto.renewalNote?.trim() || null,
          cancelledCheckoutDate:
            currentLease.checkoutPlan?.terminateDate ?? null,
          note: currentLease.note ?? null,
          startDate: lease.startDate,
          endDate: dto.endDate,
          rentCycle: RentCycle.MONTHLY,
          depositAmount: renewedDeposit,
          paymentDay:
            dto.paymentDay ??
            datedTermOn(
              businessDateStart(),
              'paymentDay',
              currentLease.paymentDay,
              rentChangesForVersion(currentLease),
            ),
          rentAmount: terms.rentAmount,
          waterUnitPrice: terms.waterUnitPrice,
          powerUnitPrice: terms.powerUnitPrice,
          autoRenew: dto.autoRenew ?? lease.autoRenew,
          fees:
            renewalFees !== undefined
              ? renewalFees.map((fee) => ({
                  name: fee.name.trim(),
                  amount: fee.amount,
                }))
              : currentFees,
        },
        operatorId,
      });
    });
    return this.getById(id);
  }

  /** 按收款使用的锁序，在处理关联费用前复核租约状态。 */
  async lockForVoid(manager: EntityManager, id: string) {
    const lease = await manager.getRepository(Lease).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (!canVoidContract(lease.legacyStage)) {
      throw new BadRequestException('仅草稿或待首款租约可以作废');
    }
    return lease;
  }

  /** 调用方已持有租约锁，作废合同并释放其占用。 */
  async finishVoid(manager: EntityManager, lease: Lease) {
    const id = lease.id;
    const updated = await manager.getRepository(Lease).update(
      { id, status: lease.status },
      {
        status: LeaseStatus.TERMINATED,
        legacyStage: LegacyLeaseStage.VOID,
        reservedUntil: null,
      },
    );
    if (!updated.affected) {
      throw new BadRequestException('租约状态已变化，请刷新后重试');
    }
    if (lease.legacyStage === LegacyLeaseStage.PENDING_PAYMENT)
      await this.roomLifecycle.releaseRoom(manager, lease.roomId);
  }

  private assertDateOrder(startDate: Date | string, endDate: Date | string) {
    if (!startOfDay(endDate).isAfter(startOfDay(startDate), 'day'))
      throw new BadRequestException('结束日期必须晚于起租日期');
  }
  /** 换房前后双方均可查询关联合同，预留备注只在计划有效时展示。 */
  async transferDetails(lease: Lease) {
    const successor = lease.terminatedAt
      ? await this.leasesRepository.findOne({
          select: { id: true },
          where: { transferFromLeaseId: lease.id },
        })
      : null;
    const [plan] = lease.plannedTransferDate
      ? await this.dataSource.manager.query<
          { note: string | null; water: number | null; power: number | null }[]
        >(
          'SELECT note, "initialWaterReading"::float8 AS water, "initialPowerReading"::float8 AS power FROM lease_transfer_plans WHERE "leaseId"=$1',
          [lease.id],
        )
      : [];
    return {
      transferSuccessorId: successor?.id,
      planNote: plan?.note ?? undefined,
      plannedWaterReading: plan?.water ?? undefined,
      plannedPowerReading: plan?.power ?? undefined,
    };
  }
  /** 核对合同约定费用名称与金额，兼容已有的历史附加费名称。 */
  async validateAmendmentFees(
    manager: EntityManager,
    before: { name: string }[],
    after: { name: string; amount: number }[],
  ) {
    const allowed = new Set(
      [
        ...before,
        ...(await manager.getRepository(FeeType).findBy({ enabled: true })),
      ].map((f) => f.name),
    );
    if (
      new Set(after.map((f) => f.name.toLowerCase())).size !== after.length ||
      after.some(
        (f) =>
          !allowed.has(f.name) ||
          isNetworkFee(f.name) ||
          f.amount > MAX_AMENDMENT_FEE,
      )
    )
      throw new BadRequestException('请核对附加费类型、重复名称和金额');
  }

  /** 先锁表计再锁租约，防止与抄表和收款并发覆盖。 */
  async lockForAmendment(manager: EntityManager, id: string) {
    const repo = manager.getRepository(Lease);
    const first = await repo.findOneBy({ id });
    if (!first) throw new NotFoundException('租约不存在');
    await holdMasterLeaseForRead(manager, first.masterLeaseId);
    await lockRoomMeters(manager, first.roomId);
    await repo.findOneOrFail({
      where: { id },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
    const lease = await repo.findOneOrFail({
      where: { id },
      relations: { fees: true },
    });
    if (
      !isImportedLeaseManaged(lease.importHandover) ||
      lease.legacyStage ||
      !lease.occupiesRoom ||
      lease.status !== LeaseStatus.ACTIVE ||
      lease.terminatedAt ||
      (lease.endDate && dateKeyOf(lease.endDate) < businessToday())
    )
      throw new BadRequestException('当前租约不能变更');
    return lease;
  }

  hasAmendments(manager: EntityManager, leaseId: string) {
    return manager.existsBy(LeaseAmendment, { leaseId });
  }
}
