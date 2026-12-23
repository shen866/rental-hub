import { Module } from '@nestjs/common';
import { OperatingScopeModule } from '../operating-scope/operating-scope.module';
import { RoomStateDataModule } from '../rental-properties/room-state-data.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { StatementDataModule } from '../bills/statement-data.module';
import { WorkspaceReader } from './workspace-reader.service';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';

@Module({
  imports: [
    OperatingScopeModule,
    RoomStateDataModule,
    LeaseDataModule,
    StatementDataModule,
  ],
  controllers: [WorkspaceController],
  providers: [WorkspaceService, WorkspaceReader],
})
export class WorkspaceModule {}
