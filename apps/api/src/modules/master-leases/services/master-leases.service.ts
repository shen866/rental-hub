import {
  insertMasterLease,
  replaceMasterLeaseEscalations,
} from './master-lease-escalations';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Not, DataSource, EntityManager, Repository } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import {
  businessDateStart,
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import { paginate } from '../../../common/utils/paginate';
import { ApartmentsService } from '../../apartments';
import { LandlordsService } from '../../landlords';
import { SignMasterLeaseDto } from '../dto/sign-master-lease.dto';
import {
  MasterLease,
  MasterLeaseStatus,
  OCCUPYING_MASTER_LEASE_STATUSES,
} from '../entities/master-lease.entity';

/** 到期看板默认窗口：未来 30 天 */
export const MASTER_LEASE_EXPIRING_WINDOW_DAYS = 30;

/**
 * 拿房合同域服务：只负责合同自身的规则——校验、状态机、公寓排他、CRUD。
 * 跨域联动（押金、首期应付）由编排服务（sign/terminate）负责。
 */
@Injectable()
export class MasterLeasesService {
  constructor(
    @InjectRepository(MasterLease)
    private readonly masterLeasesRepository: Repository<MasterLease>,
    private readonly dataSource: DataSource,
    private readonly apartmentsService: ApartmentsService,
    private readonly landlordsService: LandlordsService,
  ) {}

  /** 合同及业务账单由调用方在持有合同行锁的事务内同步变更。 */
  async saveRentTerms(
    manager: EntityManager,
    contract: MasterLease,
    terms: Partial<
      Pick<
        MasterLease,
        | 'rentAmount'
        | 'depositAmount'
        | 'rentCycle'
        | 'startDate'
        | 'endDate'
        | 'rentStartDate'
        | 'nextBillingDate'
        | 'paymentDay'
        | 'rentCorrections'
        | 'rentChanges'
        | 'escalations'
      >
    >,
  ) {
    const { escalations, ...columns } = terms;
    if (escalations)
      await replaceMasterLeaseEscalations(manager, contract.id, escalations);
    await manager.getRepository(MasterLease).update(contract.id, columns);
  }

  /** 校验同一公寓已有合同、公寓接管和下属出租约定。 */
  async validateContractDates(
    manager: EntityManager,
    lease: MasterLease,
    start: string,
    end: string,
  ) {
    if (end <= start) throw new BadRequestException('结束日期须晚于起租日期');
    if (
      lease.takenOverAt &&
      start > dateKeyOf(lease.startDate) &&
      start > businessToday(lease.takenOverAt)
    )
      throw new ConflictException('起始日期与已确认的接管记录冲突');
    const rows = await manager.query<
      { overlapping: boolean; children: boolean }[]
    >(
      `
      SELECT EXISTS (
        SELECT FROM master_leases m WHERE m."apartmentId"=$2 AND m.id<>$1 AND m."deletedAt" IS NULL
          AND daterange(m."startDate", GREATEST(m."startDate", LEAST(m."endDate", (m."terminatedAt" AT TIME ZONE 'Asia/Shanghai')::date)), '[]') &&
              daterange($3::date, GREATEST($3::date, LEAST($4::date, $5::date)), '[]')
      ) AS overlapping, EXISTS (
        SELECT FROM leases l WHERE l."masterLeaseId"=$1 AND l."deletedAt" IS NULL AND l."legacyStage" IS DISTINCT FROM 'VOID'
          AND (l."startDate"<$3 OR (LEAST(l."endDate", (l."terminatedAt" AT TIME ZONE 'Asia/Shanghai')::date)>$4)
            OR (l."endDate" IS NULL AND l."terminatedAt" IS NULL AND $4::date<$6::date))
      ) AS children
    `,
      [
        lease.id,
        lease.apartmentId,
        start,
        end,
        lease.terminatedAt ? businessToday(lease.terminatedAt) : null,
        dateKeyOf(lease.endDate),
      ],
    );
    if (rows[0]?.overlapping)
      throw new ConflictException('租期与同一公寓的其他拿房合同冲突');
    if (rows[0]?.children)
      throw new ConflictException('租期无法覆盖已签出租合同');
  }

  /** 按组织列出拿房合同（含公寓、房东） */
  list(
    filters?: {
      status?: MasterLeaseStatus;
      apartmentId?: string;
      landlordId?: string;
    },
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<MasterLease>> {
    return paginate(
      this.masterLeasesRepository,
      {
        where: {
          ...(filters?.status ? { status: filters.status } : {}),
          ...(filters?.apartmentId ? { apartmentId: filters.apartmentId } : {}),
          ...(filters?.landlordId ? { landlordId: filters.landlordId } : {}),
        },
        relations: { apartment: true, landlord: true },
        order: { createdAt: 'DESC', id: 'DESC' },
      },
      page,
      pageSize,
    );
  }

  /** 拿房合同详情（含公寓、房东） */
  async getById(id: string): Promise<MasterLease> {
    const masterLease = await this.masterLeasesRepository.findOne({
      where: { id },
      relations: { apartment: true, landlord: true },
    });
    if (!masterLease) throw new NotFoundException('拿房合同不存在');
    return masterLease;
  }

  /**
   * 到期看板：未来 withinDays 天内到期（含今日）的 ACTIVE 合同，
   * 以及已到期（EXPIRED、仍占用公寓等待续租或退房）的合同。
   */
  async findExpiring(withinDays = MASTER_LEASE_EXPIRING_WINDOW_DAYS): Promise<{
    expiringSoon: MasterLease[];
    expired: MasterLease[];
  }> {
    const today = startOfDay(businessDateStart());
    const horizon = today.add(withinDays, 'day').toDate();
    const [expiringSoon, expired] = await Promise.all([
      this.masterLeasesRepository.find({
        where: {
          status: MasterLeaseStatus.ACTIVE,
          endDate: Between(today.toDate(), horizon),
        },
        relations: { apartment: true, landlord: true },
        order: { endDate: 'ASC' },
      }),
      this.masterLeasesRepository.find({
        where: {
          status: MasterLeaseStatus.EXPIRED,
          performanceStatus: Not('ENDED'),
        },
        relations: { apartment: true, landlord: true },
        order: { endDate: 'ASC' },
      }),
    ]);
    return { expiringSoon, expired };
  }

  /** 录入前校验合同日期、公寓和房东；生效合同独占公寓。 */
  async assertSignable(dto: SignMasterLeaseDto): Promise<void> {
    await this.apartmentsService.getById(dto.apartmentId);
    await this.landlordsService.getById(dto.landlordId);
    if (
      startOfDay(dto.startDate).isAfter(startOfDay(businessDateStart()), 'day')
    )
      throw new BadRequestException('请在合同开始日后录入已生效的拿房合同');
    await this.assertApartmentAvailable(dto.apartmentId);
  }

  /** 公寓排他校验：同一公寓最多一份生效（ACTIVE/EXPIRED）拿房合同 */
  async assertApartmentAvailable(
    apartmentId: string,
    excludeId?: string,
    manager?: EntityManager,
  ): Promise<void> {
    const existing = await (manager ?? this.dataSource)
      .getRepository(MasterLease)
      .findOne({
        where: [
          ...OCCUPYING_MASTER_LEASE_STATUSES.map((status) => ({
            apartmentId,
            status,
          })),
          { apartmentId, isTerminating: true },
        ],
      });
    if (existing && existing.id !== excludeId) {
      throw new BadRequestException('该公寓已存在生效中的拿房合同');
    }
  }

  /** 在给定事务内写入拿房合同，返回合同（含 id/status） */
  async createMasterLeaseRecord(
    manager: EntityManager,
    dto: SignMasterLeaseDto,
  ): Promise<MasterLease> {
    if (!startOfDay(dto.endDate).isAfter(startOfDay(dto.startDate), 'day'))
      throw new BadRequestException('结束日期必须晚于起租日期');
    const status = startOfDay(dto.endDate).isBefore(
      startOfDay(businessDateStart()),
      'day',
    )
      ? MasterLeaseStatus.EXPIRED
      : MasterLeaseStatus.ACTIVE;
    return insertMasterLease(manager, {
      takenOverAt: dto.confirmTakeover ? new Date() : null,
      apartmentId: dto.apartmentId,
      landlordId: dto.landlordId,
      startDate: startOfDay(dto.startDate).toDate(),
      endDate: startOfDay(dto.endDate).toDate(),
      rentCycle: dto.rentCycle,
      paymentDay: dto.paymentDay ?? startOfDay(dto.startDate).date(),
      rentAmount: dto.rentAmount,
      depositAmount: dto.depositAmount ?? 0,
      // 起收租日期：有免租期时显式录入；缺省回退 startDate
      rentStartDate: dto.rentStartDate
        ? startOfDay(dto.rentStartDate).toDate()
        : startOfDay(dto.startDate).toDate(),
      escalations: dto.escalations ?? [],
      status,
    });
  }
}
