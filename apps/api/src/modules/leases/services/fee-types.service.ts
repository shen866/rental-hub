import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateFeeTypeDto, UpdateFeeTypeDto } from '../dto/fee-type.dto';
import { FeeType } from '../entities/fee-type.entity';

/** 附加费类型字典：签约时的可选类型，允许用户自行维护 */
@Injectable()
export class FeeTypesService {
  constructor(
    @InjectRepository(FeeType)
    private readonly feeTypesRepository: Repository<FeeType>,
  ) {}

  /** 全部有效类型（按创建顺序） */
  list(): Promise<FeeType[]> {
    return this.feeTypesRepository.find({ order: { createdAt: 'ASC' } });
  }

  async create(dto: CreateFeeTypeDto): Promise<FeeType> {
    const name = dto.name.trim();
    await this.assertNameAvailable(name);
    return this.feeTypesRepository.save(
      this.feeTypesRepository.create({ name }),
    );
  }

  async update(id: string, dto: UpdateFeeTypeDto): Promise<FeeType> {
    const feeType = await this.feeTypesRepository.findOneBy({ id });
    if (!feeType) throw new NotFoundException('附加费类型不存在');
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      await this.assertNameAvailable(name, id);
      feeType.name = name;
    }
    return this.feeTypesRepository.save(feeType);
  }

  async remove(id: string): Promise<void> {
    const feeType = await this.feeTypesRepository.findOneBy({ id });
    if (!feeType) throw new NotFoundException('附加费类型不存在');
    await this.feeTypesRepository.softDelete(id);
  }

  /** 名称唯一（软删记录不占用名称） */
  private async assertNameAvailable(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.feeTypesRepository.findOneBy({ name });
    if (existing && existing.id !== excludeId) {
      throw new BadRequestException('该附加费类型已存在');
    }
  }
}
