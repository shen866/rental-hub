import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { Landlord } from './entities/landlord.entity';

@Injectable()
export class LandlordsService {
  constructor(
    @InjectRepository(Landlord)
    private readonly landlordsRepository: Repository<Landlord>,
  ) {}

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

  async create(data: {
    name: string;
    phone: string;
    idNumber?: string;
    bankAccount?: string;
    bankName?: string;
    note?: string;
  }): Promise<Landlord> {
    const existing = await this.landlordsRepository.findOne({
      where: { phone: data.phone },
    });
    if (existing) throw new ConflictException('该手机号的房东已存在');
    return this.landlordsRepository.save(
      this.landlordsRepository.create({ ...data }),
    );
  }

  async getById(id: string): Promise<Landlord> {
    const landlord = await this.landlordsRepository.findOne({
      where: { id },
    });
    if (!landlord) throw new NotFoundException('房东不存在');
    return landlord;
  }

  async update(
    id: string,
    data: Partial<
      Pick<
        Landlord,
        'name' | 'phone' | 'idNumber' | 'bankAccount' | 'bankName' | 'note'
      >
    >,
  ): Promise<void> {
    const landlord = await this.getById(id);
    if (data.phone && data.phone !== landlord.phone) {
      const existing = await this.landlordsRepository.findOne({
        where: { phone: data.phone },
      });
      if (existing) throw new ConflictException('该手机号的房东已存在');
    }
    await this.landlordsRepository.update(id, data);
  }

  async remove(id: string): Promise<void> {
    await this.getById(id);
    await this.landlordsRepository.softDelete(id);
  }
}
