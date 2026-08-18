import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpsertSystemConfigDto } from './dto/upsert-system-config.dto';
import { SystemConfig } from './entities/system-config.entity';

/** 系统级配置：平台级 key-value 配置的读写 */
@Injectable()
export class SystemConfigsService {
  constructor(
    @InjectRepository(SystemConfig)
    private readonly configsRepository: Repository<SystemConfig>,
  ) {}

  /** 全部配置项（按 key 正序） */
  async listConfigs(): Promise<SystemConfig[]> {
    return this.configsRepository.find({ order: { key: 'ASC' } });
  }

  /** 设置配置项（不存在则创建） */
  async upsertConfig(
    key: string,
    dto: UpsertSystemConfigDto,
  ): Promise<SystemConfig> {
    const existing = await this.configsRepository.findOneBy({ key });
    if (existing) {
      existing.value = dto.value;
      if (dto.description !== undefined) existing.description = dto.description;
      return this.configsRepository.save(existing);
    }
    return this.configsRepository.save(
      this.configsRepository.create({
        key,
        value: dto.value,
        description: dto.description ?? null,
      }),
    );
  }
}
