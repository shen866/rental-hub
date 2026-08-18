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
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../roles/permissions.constants';
import { ChatService } from './chat.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';

/** Agent 会话接口 */
@ApiTags('Agent')
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '会话列表' })
  @ApiQuery({ name: 'agentId', required: false, description: '按 Agent 过滤' })
  list(@Query('agentId') agentId?: string) {
    return this.chatService.listConversations(agentId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '创建会话' })
  @ApiNotFoundResponse({ description: 'Agent 不存在' })
  create(@Body() dto: CreateConversationDto) {
    return this.chatService.createConversation(dto);
  }

  @Get(':id/messages')
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '会话消息列表' })
  @ApiNotFoundResponse({ description: '会话不存在' })
  listMessages(@Param('id', ParseUUIDPipe) id: string) {
    return this.chatService.listMessages(id);
  }

  @Post(':id/messages')
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: '发送消息并获取 Agent 回复' })
  @ApiNotFoundResponse({ description: '会话不存在' })
  sendMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(id, dto.content);
  }
}
