import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, EntityManager, Repository } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { paginate } from '../../../common/utils/paginate';
import { ApartmentsService } from '../../apartments';
import { LandlordsService } from '../../landlords';
import { SignMasterLeaseDto } from '../dto/sign-master-lease.dto';
import {
  MasterLease,
  MasterLeaseStatus,
  OCCUPYING_MASTER_LEASE_STATUSES,
  UtilityBillingMode,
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
        order: { createdAt: 'DESC' },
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
        where: { status: MasterLeaseStatus.EXPIRED },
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
    return manager.getRepository(MasterLease).save(
      manager.getRepository(MasterLease).create({
        apartmentId: dto.apartmentId,
        landlordId: dto.landlordId,
        startDate: startOfDay(dto.startDate).toDate(),
        endDate: startOfDay(dto.endDate).toDate(),
        rentCycle: dto.rentCycle,
        paymentDay: dto.paymentDay ?? startOfDay(dto.startDate).date(),
        rentAmount: dto.rentAmount,
        depositAmount: dto.depositAmount ?? 0,
        utilityBillingMode:
          dto.utilityBillingMode ?? UtilityBillingMode.METERED,
        // 房东直缴时单价可缺省（不参与应付计算），落库置 0
        waterUnitPrice: dto.waterUnitPrice ?? 0,
        powerUnitPrice: dto.powerUnitPrice ?? 0,
        freeRentDays: 0,
        // 起收租日期：有免租期时显式录入；缺省回退 startDate
        rentStartDate: dto.rentStartDate
          ? startOfDay(dto.rentStartDate).toDate()
          : startOfDay(dto.startDate).toDate(),
        escalations: dto.escalations ?? [],
        status,
      }),
    );
  }
}
