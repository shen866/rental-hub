import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Room } from '../apartments/entities/room.entity';
import { BillsModule } from '../bills/bills.module';
import { Tenant } from '../tenants/entities/tenant.entity';
import { Deposit } from './entities/deposit.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { LeasesController } from './leases.controller';
import { LeasesService } from './leases.service';

/**
 * 租约模块：签约/变更/激活/退租与生命周期。
 * 单向依赖约定：leases → bills（注入 BillingEngineService 创建押金账单、生成当期账单）
 */
@Module({
  imports: [
    BillsModule,
    TypeOrmModule.forFeature([Lease, LeaseFee, Deposit, Room, Tenant]),
  ],
  controllers: [LeasesController],
  providers: [LeasesService, LeaseLifecycleService],
  exports: [LeasesService, LeaseLifecycleService],
})
export class LeasesModule {}
