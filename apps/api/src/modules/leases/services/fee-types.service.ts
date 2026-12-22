import type { FeeTypeNameDto } from '../dto/fee-type.dto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, IsNull, QueryFailedError, Repository } from 'typeorm';
import { isNetworkFee, networkFeeNames } from '../entities/network-fee';
import { FeeType } from '../entities/fee-type.entity';

@Injectable()
export class FeeTypesService {
  constructor(
    @InjectRepository(FeeType) private readonly types: Repository<FeeType>,
  ) {}

  /** 管理列表可查停用项，签约和收费只返回启用项。 */
  list(includeDisabled = false) {
    return this.types.find({
      where: {
        ...(!includeDisabled && { enabled: true }),
        name: Not(In(networkFeeNames)),
      },
      select: {
        id: true,
        name: true,
        unit: true,
        defaultPrice: true,
        cycle: true,
        enabled: true,
      },
      order: { createdAt: 'ASC', name: 'ASC' },
    });
  }

  /** 使用字典唯一索引保证并发新增和改名时不会产生同名类型。 */
  async save(input: FeeTypeNameDto, id?: string) {
    const { name } = input;
    if (isNetworkFee(name))
      throw new BadRequestException('网费请在租约的合同外费用中开通');
    try {
      if (id) {
        const updated = await this.types.update(
          { id, deletedAt: IsNull() },
          input,
        );
        if (!updated.affected) throw new NotFoundException('费用类型不存在');
        return this.types.findOneByOrFail({ id });
      }
      return await this.types.save(input);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { constraint?: string }).constraint ===
          'uq_fee_types_name'
      )
        throw new ConflictException('该费用类型已存在');
      throw error;
    }
  }

  async remove(id: string) {
    await this.types.softDelete(id);
    return { success: true };
  }
}
