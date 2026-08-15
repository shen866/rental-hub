import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { ChatService } from './chat.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';

/** Agent 会话接口 */
@ApiTags('Agent')
@ApiOrganizationId()
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '会话列表' })
  @ApiQuery({ name: 'agentId', required: false, description: '按 Agent 过滤' })
  list(@OrgId() orgId: string, @Query('agentId') agentId?: string) {
    return this.chatService.listConversations(orgId, agentId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '创建会话' })
  @ApiNotFoundResponse({ description: 'Agent 不存在' })
  create(@OrgId() orgId: string, @Body() dto: CreateConversationDto) {
    return this.chatService.createConversation(orgId, dto);
  }

  @Get(':id/messages')
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '会话消息列表' })
  @ApiNotFoundResponse({ description: '会话不存在' })
  listMessages(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.chatService.listMessages(orgId, id);
  }

  @Post(':id/messages')
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '发送消息并获取 Agent 回复' })
  @ApiNotFoundResponse({ description: '会话不存在' })
  sendMessage(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(orgId, id, dto.content);
  }
}
