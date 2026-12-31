import { AssistantSessionsService } from './assistant-sessions.service';
import { AiModule } from '../ai/ai.module';
import { AssistantService } from './assistant.service';
import { WorkspaceLeasesService } from './workspace-leases.service';
import { PropertyDataModule } from '../apartments/property-data.module';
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
    AiModule,
    PropertyDataModule,
    OperatingScopeModule,
    RoomStateDataModule,
    LeaseDataModule,
    StatementDataModule,
  ],
  controllers: [WorkspaceController],
  providers: [
    AssistantService,
    AssistantSessionsService,
    WorkspaceService,
    WorkspaceLeasesService,
    WorkspaceReader,
  ],
})
export class WorkspaceModule {}
