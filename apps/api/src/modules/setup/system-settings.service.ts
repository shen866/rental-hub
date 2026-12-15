import { businessContext } from '../../shared/database/business-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import {
  DEFAULT_METER_READING_REMINDER_DAYS,
  DEFAULT_SKIP_WORK_ORDER_ACCEPTANCE,
  STATE_KEY,
  SystemState,
} from './entities/system-state.entity';

@Injectable()
export class SystemSettingsService {
  constructor(
    @InjectRepository(SystemState)
    private readonly stateRepository: Repository<SystemState>,
  ) {}

  /** 读取全局业务配置，缺少配置字段时使用系统默认值。 */
  async getSystemSettings() {
    if (businessContext.getStore()) {
      const [row] = await this.stateRepository.manager.query<
        { meterReadingReminderDays: number; skipWorkOrderAcceptance: boolean }[]
      >(
        'SELECT "meterReadingReminderDays","skipWorkOrderAcceptance" FROM apartment_settings',
      );
      return row;
    }
    const state = await this.stateRepository.findOneBy({ key: STATE_KEY });
    return {
      meterReadingReminderDays:
        state?.meterReadingReminderDays ?? DEFAULT_METER_READING_REMINDER_DAYS,
      skipWorkOrderAcceptance:
        state?.skipWorkOrderAcceptance ?? DEFAULT_SKIP_WORK_ORDER_ACCEPTANCE,
    };
  }

  /** 保存全局业务配置并返回最新值。 */
  async updateSystemSettings(dto: UpdateSystemSettingsDto) {
    if (
      dto.meterReadingReminderDays !== undefined ||
      dto.skipWorkOrderAcceptance !== undefined
    ) {
      await this.stateRepository.update({ key: STATE_KEY }, dto);
    }
    return this.getSystemSettings();
  }
}
