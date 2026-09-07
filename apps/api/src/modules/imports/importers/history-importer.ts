import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HistoryImportData } from '../types/history-row.type';
import { ContextPreloader } from './context-preloader';
import { LeaseActivator } from './lease-activator';
import { MeterReadingImporter } from './meter-reading-importer';
import { RoomTenantImporter } from './room-tenant-importer';
import { emptyStats, type ImportStats } from './import-context.model';

export { emptyStats };
export type { ImportStats };

/**
 * 历史数据导入器：单事务整批落库。
 * 流程：预加载 → 房间/租客/租约（DRAFT）→ 表计/抄表 → 逐房间按 startDate 升序
 * 激活租约 → 押金账单 → BillingEngine 出账 → 全额收款 → 状态翻转。
 */
@Injectable()
export class HistoryImporter {
  constructor(
    private readonly dataSource: DataSource,
    private readonly contextPreloader: ContextPreloader,
    private readonly roomTenantImporter: RoomTenantImporter,
    private readonly meterReadingImporter: MeterReadingImporter,
    private readonly leaseActivator: LeaseActivator,
  ) {}

  /** 执行导入，返回统计；任何失败整体回滚 */
  async execute(
    data: HistoryImportData,
    operatorId: string,
    options: { generateBills?: boolean } = {},
  ): Promise<ImportStats> {
    return this.dataSource.transaction(async (manager) => {
      const stats = emptyStats();
      const context = await this.contextPreloader.preload(manager, data);
      await this.roomTenantImporter.importRoomsTenantsLeases(
        manager,
        context,
        data,
        stats,
      );
      this.contextPreloader.assertNoForeignEffectiveLease(context);
      await this.meterReadingImporter.importReadings(
        manager,
        context,
        data.readings,
        stats,
      );
      await this.leaseActivator.processRooms(
        manager,
        context,
        operatorId,
        stats,
        options.generateBills ?? true,
      );
      return stats;
    });
  }
}
