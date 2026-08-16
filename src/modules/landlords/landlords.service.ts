import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Landlord } from './entities/landlord.entity';

/** 房东档案管理 */
@Injectable()
export class LandlordsService {
  constructor(
    @InjectRepository(Landlord)
    private readonly landlordsRepository: Repository<Landlord>,
  ) {}

  /** 按组织列出房东，keyword 匹配姓名或手机号 */
  async list(organizationId: string, keyword?: string): Promise<Landlord[]> {
    const where = keyword
      ? [
          { organizationId, name: ILike(`%${keyword}%`) },
          { organizationId, phone: ILike(`%${keyword}%`) },
        ]
      : { organizationId };
    return this.landlordsRepository.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  /** 创建房东；同组织同手机号视为同一房东，重复创建报错 */
  async create(
    organizationId: string,
    data: {
      name: string;
      phone: string;
      idNumber?: string;
      bankAccount?: string;
      bankName?: string;
      note?: string;
    },
  ): Promise<Landlord> {
    const existing = await this.landlordsRepository.findOne({
      where: { organizationId, phone: data.phone },
    });
    if (existing) throw new ConflictException('该手机号的房东已存在');
    return this.landlordsRepository.save(
      this.landlordsRepository.create({ ...data, organizationId }),
    );
  }

  /** 按 ID 获取组织内的房东 */
  async getById(organizationId: string, id: string): Promise<Landlord> {
    const landlord = await this.landlordsRepository.findOne({
      where: { id, organizationId },
    });
    if (!landlord) throw new NotFoundException('房东不存在');
    return landlord;
  }

  /** 更新房东信息 */
  async update(
    organizationId: string,
    id: string,
    data: Partial<
      Pick<
        Landlord,
        'name' | 'phone' | 'idNumber' | 'bankAccount' | 'bankName' | 'note'
      >
    >,
  ): Promise<void> {
    const landlord = await this.getById(organizationId, id);
    if (data.phone && data.phone !== landlord.phone) {
      const existing = await this.landlordsRepository.findOne({
        where: { organizationId, phone: data.phone },
      });
      if (existing) throw new ConflictException('该手机号的房东已存在');
    }
    await this.landlordsRepository.update(id, data);
  }

  /** 删除房东（软删） */
  async remove(organizationId: string, id: string): Promise<void> {
    await this.getById(organizationId, id);
    await this.landlordsRepository.softDelete(id);
  }
}
