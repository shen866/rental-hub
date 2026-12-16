import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemState } from './entities/system-state.entity';

@Injectable()
export class SystemSettingsService {
  constructor(
    @InjectRepository(SystemState)
    private readonly stateRepository: Repository<SystemState>,
  ) {}

  /** 仅读取当前公寓的业务设置。 */
  async getSystemSettings() {
    const [row] = await this.stateRepository.manager.query<
      { meterReadingReminderDays: number; skipWorkOrderAcceptance: boolean }[]
    >(
      'SELECT "meterReadingReminderDays","skipWorkOrderAcceptance" FROM apartment_settings',
    );
    if (!row) throw new Error('缺少公寓设置');
    return row;
  }
}
