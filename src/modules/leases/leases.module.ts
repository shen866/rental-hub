import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Room } from '../apartments/entities/room.entity';
import { BillsModule } from '../bills/bills.module';
import { Tenant } from '../tenants/entities/tenant.entity';
import { LeasesService } from './services/leases.service';
import { ActivateLeaseService } from './services/activate-lease.service';
import { SignLeaseService } from './services/sign-lease.service';
import { Deposit } from './entities/deposit.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseLifecycleService } from './services/lease-lifecycle.service';
import { LeasesController } from './controllers/leases.controller';

/**
 * 租约模块：签约/变更/激活/退租与生命周期。
 * 单向依赖约定：leases → bills。签约/激活这种跨域流程由 SignLeaseService /
 * ActivateLeaseService 编排，LeasesService 只负责租约自身的规则。
 */
@Module({
  imports: [
    BillsModule,
    TypeOrmModule.forFeature([Lease, LeaseFee, Deposit, Room, Tenant]),
  ],
  controllers: [LeasesController],
  providers: [
    LeasesService,
    LeaseLifecycleService,
    SignLeaseService,
    ActivateLeaseService,
  ],
  exports: [LeasesService, LeaseLifecycleService],
})
export class LeasesModule {}
