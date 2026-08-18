import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { Plan } from './entities/plan.entity';

/** 套餐管理：平台级订阅方案的维护 */
@Injectable()
export class PlansService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlansService.name);

  constructor(
    @InjectRepository(Plan)
    private readonly plansRepository: Repository<Plan>,
    @InjectRepository(Organization)
    private readonly orgsRepository: Repository<Organization>,
  ) {}

  /** 应用启动时确保内置 free 套餐存在 */
  async onApplicationBootstrap(): Promise<void> {
    await this.plansRepository.upsert(
      {
        code: 'free',
        name: '免费版',
        description: '默认套餐',
        limits: {},
        price: 0,
      },
      { conflictPaths: ['code'], skipUpdateIfNoValuesChanged: true },
    );
    this.logger.log('内置套餐已就绪');
  }

  /** 套餐列表（按创建时间正序） */
  async listPlans(): Promise<Plan[]> {
    return this.plansRepository.find({ order: { createdAt: 'ASC' } });
  }

  /** 创建套餐 */
  async createPlan(dto: CreatePlanDto): Promise<Plan> {
    return this.plansRepository.save(this.plansRepository.create(dto));
  }

  /** 更新套餐（code 不可修改） */
  async updatePlan(id: string, dto: UpdatePlanDto): Promise<void> {
    const plan = await this.plansRepository.findOneBy({ id });
    if (!plan) throw new NotFoundException('套餐不存在');
    await this.plansRepository.update(id, dto);
  }

  /** 删除套餐（仍被组织引用的套餐不可删除） */
  async deletePlan(id: string): Promise<void> {
    const plan = await this.plansRepository.findOneBy({ id });
    if (!plan) throw new NotFoundException('套餐不存在');
    const referencing = await this.orgsRepository.count({
      where: { planId: id },
    });
    if (referencing > 0) {
      throw new BadRequestException('该套餐仍被组织引用，无法删除');
    }
    await this.plansRepository.delete(id);
  }
}
