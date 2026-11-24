import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { Landlord } from './entities/landlord.entity';
import { AuditService } from '../audit';

@Injectable()
export class LandlordsService {
  constructor(
    @InjectRepository(Landlord)
    private readonly landlordsRepository: Repository<Landlord>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  /** 房东列表（支持姓名/手机号模糊搜索） */
  async list(
    keyword?: string,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<Landlord>> {
    const where = keyword
      ? [{ name: ILike(`%${keyword}%`) }, { phone: ILike(`%${keyword}%`) }]
      : {};
    return paginate(
      this.landlordsRepository,
      { where, order: { createdAt: 'DESC' } },
      page,
      pageSize,
    );
  }

  /** 创建房东（手机号唯一）并记录操作审计。 */
  async create(
    data: {
      name: string;
      phone: string;
      idNumber?: string;
      bankAccount?: string;
      bankName?: string;
      note?: string;
    },
    actorId: string,
  ): Promise<Landlord> {
    const existing = await this.landlordsRepository.findOne({
      where: { phone: data.phone },
    });
    if (existing) throw new ConflictException('该手机号的房东已存在');
    return this.dataSource.transaction(async (manager) => {
      const landlord = await manager
        .getRepository(Landlord)
        .save(manager.getRepository(Landlord).create({ ...data }));
      await this.audit.record(
        {
          action: 'landlord.create',
          actorId,
          targetType: 'landlord',
          targetId: landlord.id,
        },
        manager,
      );
      return landlord;
    });
  }

  /** 历史档案允许缺少手机号，批次确认统一记录审计。 */
  createImportedLandlord(
    manager: EntityManager,
    data: Pick<Landlord, 'name' | 'phone'>,
  ) {
    return manager.getRepository(Landlord).save(data);
  }

  /** 房东详情 */
  async getById(id: string): Promise<Landlord> {
    const landlord = await this.landlordsRepository.findOne({
      where: { id },
    });
    if (!landlord) throw new NotFoundException('房东不存在');
    return landlord;
  }

  /** 更新房东资料（改手机号时查重），仅审计变更字段名。 */
  async update(
    id: string,
    data: Partial<
      Pick<
        Landlord,
        'name' | 'phone' | 'idNumber' | 'bankAccount' | 'bankName' | 'note'
      >
    >,
    actorId: string,
  ): Promise<void> {
    const landlord = await this.getById(id);
    if (data.phone && data.phone !== landlord.phone) {
      const existing = await this.landlordsRepository.findOne({
        where: { phone: data.phone },
      });
      if (existing) throw new ConflictException('该手机号的房东已存在');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Landlord).update(id, data);
      await this.audit.record(
        {
          action: 'landlord.update',
          actorId,
          targetType: 'landlord',
          targetId: id,
          details: { fields: Object.keys(data) },
        },
        manager,
      );
    });
  }

  /** 删除房东（软删）并记录操作审计。 */
  async remove(id: string, actorId: string): Promise<void> {
    await this.getById(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Landlord).softDelete(id);
      await this.audit.record(
        {
          action: 'landlord.remove',
          actorId,
          targetType: 'landlord',
          targetId: id,
        },
        manager,
      );
    });
  }
}
