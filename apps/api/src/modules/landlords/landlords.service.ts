import { nullableText } from '../../common/utils/nullable-text';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  ILike,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import {
  ACTIVE_LANDLORD_PHONE_INDEX,
  Landlord,
} from './entities/landlord.entity';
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
      { where, order: { createdAt: 'DESC', id: 'DESC' } },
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
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Landlord);
      const landlord = await this.writeWithPhoneCheck(() =>
        repository.save(
          repository.create({
            ...data,
            idNumber: nullableText(data.idNumber),
            bankAccount: nullableText(data.bankAccount),
            bankName: nullableText(data.bankName),
            note: nullableText(data.note),
          }),
        ),
      );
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
    return this.writeWithPhoneCheck(() =>
      manager
        .getRepository(Landlord)
        .save({ ...data, phone: nullableText(data.phone) }),
    );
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
    if ('name' in data && !data.name?.trim())
      throw new BadRequestException('房东名称不能为空');
    await this.getById(id);
    const update = { ...data };
    for (const field of [
      'phone',
      'bankAccount',
      'bankName',
      'idNumber',
      'note',
    ] as const)
      if (field in data) update[field] = nullableText(data[field]);
    await this.dataSource.transaction(async (manager) => {
      await this.writeWithPhoneCheck(() =>
        manager.getRepository(Landlord).update(id, update),
      );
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

  /** 仅将有效档案手机号的唯一索引冲突映射为业务冲突。 */
  private async writeWithPhoneCheck<T>(write: () => Promise<T>) {
    try {
      return await write();
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const pg = error.driverError as Error & {
          code?: string;
          constraint?: string;
        };
        if (
          pg.code === '23505' &&
          pg.constraint === ACTIVE_LANDLORD_PHONE_INDEX
        )
          throw new ConflictException('该手机号的房东已存在');
      }
      throw error;
    }
  }
}
