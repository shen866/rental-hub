import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { LedgerModule } from '../ledger/ledger.module';
import { LeasesModule } from '../leases/leases.module';
import { TenantsModule } from '../tenants/tenants.module';
import { AgentSeedService } from './agent-seed.service';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
import { ChatService } from './chat.service';
import { ConversationsController } from './conversations.controller';
import { Agent } from './entities/agent.entity';
import { Conversation } from './entities/conversation.entity';
import { Message } from './entities/message.entity';
import { Provider } from './entities/provider.entity';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';
import { RentalToolsService } from './tools/rental-tools.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Provider, Agent, Conversation, Message]),
    ApartmentsModule,
    TenantsModule,
    LeasesModule,
    BillsModule,
    LedgerModule,
  ],
  controllers: [ProvidersController, AgentsController, ConversationsController],
  providers: [
    ProvidersService,
    AgentsService,
    ChatService,
    RentalToolsService,
    AgentSeedService,
  ],
  exports: [ProvidersService, AgentsService, ChatService, RentalToolsService],
})
export class AgentModule {}
