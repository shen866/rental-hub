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

  /** 列出 Agent */
  async list(): Promise<Agent[]> {
    return this.agentsRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  /** 创建 Agent，名称唯一（忽略大小写） */
  async create(data: CreateAgentDto): Promise<Agent> {
    await this.assertNameUnique(data.name);
    await this.providersService.getById(data.providerId);
    return this.agentsRepository.save(
      this.agentsRepository.create({
        ...data,
      } as Partial<Agent>),
    );
  }

  /** 按 ID 获取 Agent */
  async getById(id: string): Promise<Agent> {
    const agent = await this.agentsRepository.findOne({
      where: { id },
    });
    if (!agent) throw new NotFoundException('Agent 不存在');
    return agent;
  }

  /** 更新 Agent 信息 */
  async update(
    id: string,
    data: UpdateAgentDto,
  ): Promise<void> {
    const agent = await this.getById(id);
    if (data.name && data.name !== agent.name) {
      await this.assertNameUnique(data.name, id);
    }
    if (data.providerId && data.providerId !== agent.providerId) {
      await this.providersService.getById(data.providerId);
    }
    await this.agentsRepository.update(id, data);
  }

  /** 删除 Agent（软删） */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    await this.agentsRepository.softDelete(id);
  }

  /** 校验 Agent 名称唯一 */
  private async assertNameUnique(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicates = await this.agentsRepository.count({
      where: {
        name: ILike(name),
        ...(excludeId ? { id: Not(excludeId) } : {}),
      },
    });
    if (duplicates > 0) throw new ConflictException('Agent 名称已存在');
  }
}
