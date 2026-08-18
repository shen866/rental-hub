import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, Not, Repository } from 'typeorm';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { Apartment } from './entities/apartment.entity';

/** 公寓管理 */
@Injectable()
export class ApartmentsService {
  constructor(
    @InjectRepository(Apartment)
    private readonly apartmentsRepository: Repository<Apartment>,
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly dataSource: DataSource,
  ) {}

  /** 列出公寓（含房间） */
  async list(): Promise<Apartment[]> {
    return this.apartmentsRepository.find({
      relations: { rooms: true },
      order: { createdAt: 'DESC' },
    });
  }

  /** 创建公寓，名称全局唯一（忽略大小写） */
  async create(data: CreateApartmentDto): Promise<Apartment> {
    await this.assertNameUnique(data.name);
    return this.apartmentsRepository.save(
      this.apartmentsRepository.create({
        ...data,
      } as Partial<Apartment>),
    );
  }

  /** 按 ID 获取公寓 */
  async getById(id: string): Promise<Apartment> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    return apartment;
  }

  /** 更新公寓信息 */
  async update(id: string, data: UpdateApartmentDto): Promise<void> {
    const apartment = await this.getById(id);
    if (data.name && data.name !== apartment.name) {
      await this.assertNameUnique(data.name, id);
    }
    await this.apartmentsRepository.update(id, data);
  }

  /** 由拿房合同编排写入/清空当前生效拿房合同 */
  async setCurrentMasterLease(
    apartmentId: string,
    masterLeaseId: string | null,
    manager?: EntityManager,
  ): Promise<void> {
    await (manager ?? this.dataSource)
      .getRepository(Apartment)
      .update(apartmentId, { currentMasterLeaseId: masterLeaseId });
  }

  /** 删除公寓（软删）；存在生效租约时拒绝 */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    const activeLeases = await this.leasesRepository.count({
      where: { room: { apartmentId: id }, status: LeaseStatus.ACTIVE },
    });
    if (activeLeases > 0) {
      throw new BadRequestException('公寓内存在生效中的租约，无法删除');
    }
    await this.apartmentsRepository.softDelete(id);
  }

  /** 校验公寓名称全局唯一 */
  private async assertNameUnique(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicates = await this.apartmentsRepository.count({
      where: {
        name: ILike(name),
        ...(excludeId ? { id: Not(excludeId) } : {}),
      },
    });
    if (duplicates > 0) throw new ConflictException('公寓名称已存在');
  }
}
