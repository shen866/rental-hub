import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { isNetworkFee } from '../entities/network-fee';
import { leaseStatusFilter } from './lease-presentation';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  ILike,
  In,
  Not,
  Raw,
  Repository,
} from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { resolvePagination } from '../../../common/utils/paginate';
import { addMoney, mulMoney } from '../../../common/utils/money.util';
import { ApartmentsService, RoomLifecycleService } from '../../apartments';
import { LeaseChargeQueryService } from './lease-charge-query.service';
import { BillsService } from '../../bills';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { LeaseAmendment } from '../entities/lease-amendment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';
import { TenantsService } from '../../tenants';
import { CreateLeaseDto, LeaseFeeInputDto } from '../dto/create-lease.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { FeeType } from '../entities/fee-type.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  CYCLE_MONTHS,
  EFFECTIVE_LEASE_STATUSES,
  TRANSFER_OUT_STATUSES,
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
        where: { name: In(fees.map((fee) => fee.name.trim())) },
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

@Injectable()
export class LeasesService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    private readonly tenantsService: TenantsService,
    private readonly dataSource: DataSource,
    private readonly apartmentsService: ApartmentsService,
    private readonly lifecycle: LeaseLifecycleService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly billsService: BillsService,
    private readonly chargeQuery: LeaseChargeQueryService,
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
      ...(status
        ? {
            status:
              status === 'OCCUPIED'
                ? In([...EFFECTIVE_LEASE_STATUSES, ...TRANSFER_OUT_STATUSES])
                : status === 'EFFECTIVE' || status === 'CHECKOUT_PLANNED'
                  ? In(EFFECTIVE_LEASE_STATUSES)
                  : leaseStatusFilter(status),
          }
        : {}),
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
    if (status === 'CHECKOUT_PLANNED')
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
    const serviceItems = await this.chargeQuery.currentMonthlyItems(
      items
        .filter((lease) => EFFECTIVE_LEASE_STATUSES.includes(lease.status))
        .map((lease) => lease.id),
    );
    return {
      items: this.lifecycle.withLeaseExpiredFlag(items).map((lease) => {
        const monthlyFixedItems = [
          ...this.monthlyContractItems(lease),
          ...(serviceItems.get(lease.id) ?? []),
        ];
        return {
          ...lease,
          monthlyFixedItems,
          monthlyFixedAmount: addMoney(
            ...monthlyFixedItems.map((item) => item.amount),
          ),
        };
      }),
      total,
    };
  }

  /** 按累计金额折月取整到分，避免逐项四舍五入使明细与合同月均总额相差一分。 */
  private monthlyContractItems(lease: Lease) {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const fees = [...lease.fees].sort((a, b) => a.id.localeCompare(b.id));
    let periodCents = 0;
    let monthlyCents = 0;
    return [{ name: '租金', amount: lease.rentAmount }, ...fees].map((fee) => {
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
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: {
        room: { apartment: true },
        tenant: true,
        fees: true,
        deposits: { transactions: true },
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
    dto: Omit<CreateLeaseDto, 'tenant'>,
  ): Promise<{ room: Room; masterLease: MasterLease }> {
    this.assertDateOrder(dto.startDate, dto.endDate);
    const room = await this.roomsRepository.findOne({
      where: { id: dto.roomId },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT)
      throw new BadRequestException('仅可出租单元可以签约');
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
    endDate: Date | string,
  ): Promise<MasterLease> {
    const masterLeaseId = room.apartment?.currentMasterLeaseId;
    if (!masterLeaseId)
      throw new BadRequestException('公寓无生效拿房合同，不能分租');
    const masterLease = await this.dataSource
      .getRepository(MasterLease)
      .findOne({ where: { id: masterLeaseId } });
    if (!masterLease)
      throw new BadRequestException('当前拿房合同不存在，不能分租');
    if (masterLease.isTerminating)
      throw new BadRequestException('拿房合同正在清退，不能新增出租');
    if (
      startOfDay(startDate).isBefore(
        startOfDay(masterLease.startDate),
        'day',
      ) ||
      startOfDay(endDate).isAfter(startOfDay(masterLease.endDate), 'day')
    )
      throw new BadRequestException('分租租期不得超过拿房合同期限');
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
    const renewing = ended && dto.autoRenew !== false;
    const tenant = await this.tenantsService.createForLease(
      manager,
      dto.tenant,
    );
    const lease = await manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        ref: await allocateLeaseRef(manager),
        roomId: dto.roomId,
        masterLeaseId: masterLease.id,
        tenantId: tenant.id,
        startDate: startOfDay(dto.startDate).toDate(),
        endDate: renewing ? null : startOfDay(dto.endDate).toDate(),
        signedEndDate: startOfDay(dto.endDate).toDate(),
        originalEndDate: renewing ? startOfDay(dto.endDate).toDate() : null,
        autoRenewedAt: renewing ? new Date() : null,
        rentCycle: dto.rentCycle,
        paymentDay: dto.paymentDay ?? startOfDay(dto.startDate).date(),
        rentAmount: dto.rentAmount,
        depositAmount:
          dto.roomDepositAmount ??
          mulMoney(
            dto.rentAmount / CYCLE_MONTHS[dto.rentCycle],
            DEFAULT_DEPOSIT_MULTIPLIER,
          ),
        waterUnitPrice: terms.waterUnitPrice,
        powerUnitPrice: terms.powerUnitPrice,
        note: dto.note ?? null,
        status: renewing
          ? LeaseStatus.RENEWING
          : ended
            ? LeaseStatus.EXPIRED
            : LeaseStatus.ACTIVE,
        reservedUntil: null,
        autoRenew: dto.autoRenew ?? true,
      }),
    );
    await replaceLeaseFees(manager, lease.id, dto.fees ?? []);
    return lease;
  }

  /** 生效租约变更仍受拿房合同期限约束。 */
  async applyRenewal(
    id: string,
    dto: RenewLeaseDto,
    operatorId: string,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.getById(id);
    if (
      ![LeaseStatus.ACTIVE, LeaseStatus.RENEWING, LeaseStatus.EXPIRED].includes(
        lease.status,
      )
    )
      throw new BadRequestException('仅生效租约可以变更');
    const endDate = dto.endDate ? startOfDay(dto.endDate) : null;
    if (endDate) {
      if (!endDate.isAfter(startOfDay(lease.startDate), 'day'))
        throw new BadRequestException('结束日期必须晚于起租日期');
      if (endDate.isBefore(startOfDay(businessDateStart()), 'day'))
        throw new BadRequestException('结束日期不能早于今天');
      await this.assertWithinMasterLease(
        lease.room,
        startOfDay(lease.startDate).isAfter(startOfDay(businessDateStart()))
          ? lease.startDate
          : businessDateStart(),
        endDate.toDate(),
      );
    }
    const masterLease = await this.dataSource
      .getRepository(MasterLease)
      .findOneOrFail({
        where: {
          id:
            lease.room?.apartment?.currentMasterLeaseId ?? lease.masterLeaseId,
        },
      });
    const terms = this.resolveLeaseTerms({
      rentAmount: dto.rentAmount ?? lease.rentAmount,
      waterUnitPrice: dto.waterUnitPrice ?? lease.waterUnitPrice,
      powerUnitPrice: dto.powerUnitPrice ?? lease.powerUnitPrice,
    });
    await this.dataSource.transaction(async (manager) => {
      const currentMasterLease = await manager
        .getRepository(MasterLease)
        .findOne({
          where: { id: masterLease.id },
          lock: { mode: 'pessimistic_write' },
        });
      if (
        !currentMasterLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(currentMasterLease.status) ||
        currentMasterLease.isTerminating
      ) {
        throw new BadRequestException('上游拿房合同状态已变化，请刷新后重试');
      }
      const currentLease = await manager.getRepository(Lease).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!currentLease) throw new NotFoundException('租约不存在');
      if (
        ![
          LeaseStatus.ACTIVE,
          LeaseStatus.RENEWING,
          LeaseStatus.EXPIRED,
        ].includes(currentLease.status)
      ) {
        throw new BadRequestException('仅生效租约可以变更');
      }
      if (
        currentLease.endDate &&
        endDate &&
        !endDate.isAfter(startOfDay(currentLease.endDate), 'day')
      )
        throw new BadRequestException('合同已被续约，请刷新后确认新的到期日');
      if (currentLease.updatedAt?.getTime() !== lease.updatedAt?.getTime())
        throw new ConflictException('合同条款已变化，请刷新后重新续约');
      const versionId = randomUUID();
      const updated = await manager.getRepository(Lease).update(
        { id, status: currentLease.status },
        {
          termsVersionId: versionId,
          ...(endDate
            ? {
                status: LeaseStatus.ACTIVE,
                masterLeaseId: masterLease.id,
                endDate: endDate.toDate(),
                originalEndDate: null,
                autoRenewedAt: null,
              }
            : {}),
          ...(dto.autoRenew !== undefined ? { autoRenew: dto.autoRenew } : {}),
          ...(dto.rentCycle ? { rentCycle: dto.rentCycle } : {}),
          ...(dto.paymentDay !== undefined
            ? { paymentDay: dto.paymentDay }
            : {}),
          rentAmount: terms.rentAmount,
          waterUnitPrice: terms.waterUnitPrice,
          powerUnitPrice: terms.powerUnitPrice,
        },
      );
      if (!updated.affected) {
        throw new BadRequestException('租约状态已变化，请刷新后重试');
      }
      if (dto.fees !== undefined) await replaceLeaseFees(manager, id, dto.fees);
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
          paymentDay: lease.paymentDay,
          rentAmount: lease.rentAmount,
          waterUnitPrice: lease.waterUnitPrice,
          powerUnitPrice: lease.powerUnitPrice,
          autoRenew: lease.autoRenew,
          fees: currentFees,
        },
        after: {
          note: currentLease.note ?? null,
          startDate: lease.startDate,
          endDate: dto.endDate ?? lease.endDate,
          rentCycle: dto.rentCycle ?? lease.rentCycle,
          paymentDay: dto.paymentDay ?? lease.paymentDay,
          rentAmount: terms.rentAmount,
          waterUnitPrice: terms.waterUnitPrice,
          powerUnitPrice: terms.powerUnitPrice,
          autoRenew: dto.autoRenew ?? lease.autoRenew,
          fees:
            dto.fees !== undefined
              ? dto.fees.map((fee) => ({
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

  /** 管理员只能作废草稿或待首款租约，账单与房间占用在同一事务内回滚。 */
  async void(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // 与收款共用租约→账单锁序，并以锁后状态作为唯一迁移依据。
      const lease = await manager.getRepository(Lease).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease) throw new NotFoundException('租约不存在');
      if (
        ![LeaseStatus.DRAFT, LeaseStatus.PENDING_PAYMENT].includes(lease.status)
      ) {
        throw new BadRequestException('仅草稿或待首款租约可以作废');
      }
      const repository = manager.getRepository(Bill);
      const contractBills = {
        leaseId: id,
        source: In([BillSource.INITIAL, BillSource.PERIODIC]),
      };
      if (await repository.existsBy({ ...contractBills, paidAmount: Not(0) }))
        throw new BadRequestException('已发生首款核销，请先冲正后再作废');
      const bills = await repository.findBy({
        ...contractBills,
        status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
      });
      for (const bill of bills)
        await this.billsService.void(
          bill.id,
          null,
          '管理员作废待首款租约',
          manager,
        );
      const updated = await manager.getRepository(Lease).update(
        { id, status: lease.status },
        {
          status: LeaseStatus.VOID,
          reservedUntil: null,
        },
      );
      if (!updated.affected) {
        throw new BadRequestException('租约状态已变化，请刷新后重试');
      }
      if (lease.status === LeaseStatus.PENDING_PAYMENT)
        await this.roomLifecycle.releaseRoom(manager, lease.roomId);
    });
  }

  private assertDateOrder(startDate: Date | string, endDate: Date | string) {
    if (!startOfDay(endDate).isAfter(startOfDay(startDate), 'day'))
      throw new BadRequestException('结束日期必须晚于起租日期');
  }
}
