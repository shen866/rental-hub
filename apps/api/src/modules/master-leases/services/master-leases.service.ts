import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  EntityManager,
  LessThanOrEqual,
  Repository,
} from 'typeorm';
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

/** 「交接日期 + 免租月数 → 起收租日期」换算辅助（T1/F-4） */
export const computeRentStartDate = (
  startDate: Date | string,
  freeRentMonths: number,
): Date => startOfDay(startDate).add(freeRentMonths, 'month').toDate();

/** 到期看板默认窗口：未来 30 天 */
export const MASTER_LEASE_EXPIRING_WINDOW_DAYS = 30;

/**
 * 拿房合同域服务：只负责合同自身的规则——校验、状态机、公寓排他、CRUD。
 * 跨域联动（押金、首期应付）由编排服务（sign/activate/renew/terminate）负责。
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

  /** 已到生效日但仍为草稿的合同，供每日生命周期任务自动激活。 */
  findDueDrafts(today = businessDateStart()): Promise<MasterLease[]> {
    return this.masterLeasesRepository.find({
      where: {
        status: MasterLeaseStatus.DRAFT,
        startDate: LessThanOrEqual(startOfDay(today).toDate()),
      },
    });
  }

  /** 签约前置校验：公寓与房东属于本组织；直接生效时校验公寓排他 */
  async assertSignable(dto: SignMasterLeaseDto): Promise<void> {
    await this.apartmentsService.getById(dto.apartmentId);
    await this.landlordsService.getById(dto.landlordId);
    if (dto.status === MasterLeaseStatus.ACTIVE) {
      if (
        startOfDay(dto.startDate).isAfter(
          startOfDay(businessDateStart()),
          'day',
        )
      )
        throw new BadRequestException('拿房合同须到生效日才能激活');
      await this.assertApartmentAvailable(dto.apartmentId);
    }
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
        where: OCCUPYING_MASTER_LEASE_STATUSES.map((status) => ({
          apartmentId,
          status,
        })),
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
    const status = dto.status ?? MasterLeaseStatus.DRAFT;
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
        freeRentDays: dto.freeRentDays ?? 0,
        // 起收租日期：显式录入优先；否则按「交接日期 + 免租月数」换算；均缺省回退 startDate
        rentStartDate: dto.rentStartDate
          ? startOfDay(dto.rentStartDate).toDate()
          : dto.freeRentMonths
            ? computeRentStartDate(dto.startDate, dto.freeRentMonths)
            : startOfDay(dto.startDate).toDate(),
        // 约定交付日：缺省回退 startDate（即合同生效日即为约定交付日）
        deliveryDate: dto.deliveryDate
          ? startOfDay(dto.deliveryDate).toDate()
          : startOfDay(dto.startDate).toDate(),
        // 签约即交付场景，仅在合同直接生效时写入实际交付时间
        deliveredAt:
          status === MasterLeaseStatus.ACTIVE && dto.isDelivered
            ? new Date()
            : null,
        escalations: dto.escalations ?? [],
        status,
      }),
    );
  }

  /** 激活前置校验：合同须为 DRAFT，公寓无其他生效拿房合同 */
  async assertActivatable(id: string): Promise<{ masterLease: MasterLease }> {
    const masterLease = await this.masterLeasesRepository.findOne({
      where: { id },
    });
    if (!masterLease) throw new NotFoundException('拿房合同不存在');
    if (masterLease.status !== MasterLeaseStatus.DRAFT)
      throw new BadRequestException('仅草稿状态的拿房合同可以激活');
    if (
      startOfDay(masterLease.startDate).isAfter(
        startOfDay(businessDateStart()),
        'day',
      )
    )
      throw new BadRequestException('拿房合同须到生效日才能激活');
    await this.assertApartmentAvailable(
      masterLease.apartmentId,
      masterLease.id,
    );
    return { masterLease };
  }

  /** 仅草稿合同可作废；已生效合同必须走退出流程。 */
  async void(id: string): Promise<void> {
    const masterLease = await this.getById(id);
    if (masterLease.status !== MasterLeaseStatus.DRAFT)
      throw new BadRequestException('仅草稿拿房合同可以作废');
    await this.masterLeasesRepository.update(id, {
      status: MasterLeaseStatus.VOID,
    });
  }

  /** 在给定事务内把合同置为 ACTIVE 并写入 Apartment.currentMasterLeaseId */
  async activateMasterLeaseRecord(
    manager: EntityManager,
    masterLease: MasterLease,
  ): Promise<MasterLease> {
    await manager.getRepository(MasterLease).update(masterLease.id, {
      status: MasterLeaseStatus.ACTIVE,
    });
    await this.apartmentsService.setCurrentMasterLease(
      masterLease.apartmentId,
      masterLease.id,
      manager,
    );
    return { ...masterLease, status: MasterLeaseStatus.ACTIVE };
  }
}
