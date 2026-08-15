import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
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

@Module({
  imports: [TypeOrmModule.forFeature([Provider, Agent, Conversation, Message])],
  controllers: [ProvidersController, AgentsController, ConversationsController],
  providers: [ProvidersService, AgentsService, ChatService],
  exports: [ProvidersService, AgentsService, ChatService],
})
export class AgentModule {}
