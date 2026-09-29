import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { CreateInvestmentScenarioDto } from './dto/create-investment-scenario.dto';
import { InvestmentScenarioDto } from './dto/investment-scenario.dto';
import { UpdateInvestmentScenarioDto } from './dto/update-investment-scenario.dto';
import { InvestmentScenario } from './entities/investment-scenario.entity';

/** 投资测算方案管理（收益计算在前端完成，本服务仅做持久化） */
@Injectable()
export class InvestmentsService {
  constructor(
    @InjectRepository(InvestmentScenario)
    private readonly scenariosRepository: Repository<InvestmentScenario>,
  ) {}

  /** 列出测算方案，keyword 按名称模糊搜索，按更新时间倒序 */
  async list(
    keyword?: string,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<InvestmentScenarioDto>> {
    const where = keyword ? { name: ILike(`%${keyword}%`) } : {};
    return paginate(
      this.scenariosRepository,
      { where, order: { updatedAt: 'DESC' } },
      page,
      pageSize,
    );
  }

  /** 创建测算方案 */
  async create(data: CreateInvestmentScenarioDto): Promise<InvestmentScenario> {
    return this.scenariosRepository.save(this.scenariosRepository.create(data));
  }

  /** 按 ID 获取测算方案 */
  async getById(id: string): Promise<InvestmentScenario> {
    const scenario = await this.scenariosRepository.findOne({ where: { id } });
    if (!scenario) throw new NotFoundException('测算方案不存在');
    return scenario;
  }

  /** 更新测算方案 */
  async update(id: string, data: UpdateInvestmentScenarioDto): Promise<void> {
    await this.getById(id);
    await this.scenariosRepository.update(id, data);
  }

  /** 删除测算方案（软删） */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    await this.scenariosRepository.softDelete(id);
  }
}
