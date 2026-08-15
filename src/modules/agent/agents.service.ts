import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Not, Repository } from 'typeorm';
import { ProvidersService } from './providers.service';
import { CreateAgentDto } from './dto/create-agent.dto';
import { UpdateAgentDto } from './dto/update-agent.dto';
import { Agent } from './entities/agent.entity';

/** Agent 管理 */
@Injectable()
export class AgentsService {
  constructor(
    @InjectRepository(Agent)
    private readonly agentsRepository: Repository<Agent>,
    private readonly providersService: ProvidersService,
  ) {}

  /** 按组织列出 Agent */
  async list(organizationId: string): Promise<Agent[]> {
    return this.agentsRepository.find({
      where: { organizationId },
      order: { createdAt: 'DESC' },
    });
  }

  /** 创建 Agent，名称在组织内唯一（忽略大小写），provider 必须属于本组织 */
  async create(organizationId: string, data: CreateAgentDto): Promise<Agent> {
    await this.assertNameUnique(organizationId, data.name);
    await this.providersService.getById(organizationId, data.providerId);
    return this.agentsRepository.save(
      this.agentsRepository.create({
        ...data,
        organizationId,
      } as Partial<Agent>),
    );
  }

  /** 按 ID 获取组织内的 Agent */
  async getById(organizationId: string, id: string): Promise<Agent> {
    const agent = await this.agentsRepository.findOne({
      where: { id, organizationId },
    });
    if (!agent) throw new NotFoundException('Agent 不存在');
    return agent;
  }

  /** 更新 Agent 信息 */
  async update(
    organizationId: string,
    id: string,
    data: UpdateAgentDto,
  ): Promise<void> {
    const agent = await this.getById(organizationId, id);
    if (data.name && data.name !== agent.name) {
      await this.assertNameUnique(organizationId, data.name, id);
    }
    if (data.providerId && data.providerId !== agent.providerId) {
      await this.providersService.getById(organizationId, data.providerId);
    }
    await this.agentsRepository.update(id, data);
  }

  /** 删除 Agent（软删） */
  async remove(organizationId: string, id: string): Promise<void> {
    await this.getById(organizationId, id);
    await this.agentsRepository.softDelete(id);
  }

  /** 校验 Agent 名称在组织内唯一 */
  private async assertNameUnique(
    organizationId: string,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicates = await this.agentsRepository.count({
      where: {
        organizationId,
        name: ILike(name),
        ...(excludeId ? { id: Not(excludeId) } : {}),
      },
    });
    if (duplicates > 0) throw new ConflictException('Agent 名称已存在');
  }
}
