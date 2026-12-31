import { AssistantSessionsService } from './assistant-sessions.service';
import { Throttle } from '@nestjs/throttler';
import { AssistantService } from './assistant.service';
import {
  AssistantQuestionDto,
  AssistantAnswerDto,
  AssistantHistoryQueryDto,
  DeleteAssistantSessionDto,
  RenameAssistantSessionDto,
  AssistantHistoryDto,
} from './assistant.dto';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { User } from '../identity/entities/user.entity';
import { WorkspaceService } from './workspace.service';
import {
  WorkspaceSummaryDto,
  WorkspaceSummaryQueryDto,
  WorkspaceRoomsDto,
  WorkspaceRoomsQueryDto,
  WorkspaceLeasesDto,
  WorkspaceLeasesQueryDto,
  WorkspaceStatementsDto,
  WorkspaceStatementsQueryDto,
} from './workspace.dto';

@ApiTags('Workspace')
@ApiBearerAuth()
@SessionScope('account')
@Authenticated()
@Controller('staff/auth/workspace')
export class WorkspaceController {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly assistant: AssistantService,
    private readonly sessions: AssistantSessionsService,
  ) {}

  @Post('ask')
  @Throttle({ default: { ttl: 60000, limit: 12 } })
  @HttpCode(200)
  @ApiOperation({ summary: '智能助手按授权范围调用只读工具' })
  @ApiOkResponse({ type: AssistantAnswerDto })
  ask(@CurrentUser() user: User, @Body() input: AssistantQuestionDto) {
    return input.session
      ? this.sessions.ask(user, input, input.session)
      : this.assistant.run(user, input);
  }

  @Post('assistant-history')
  @HttpCode(200)
  @ApiOperation({ summary: '读取当前账号和公寓组合的会话目录及选中会话' })
  @ApiOkResponse({ type: AssistantHistoryDto })
  assistantHistory(
    @CurrentUser() user: User,
    @Body() input: AssistantHistoryQueryDto,
  ) {
    return this.sessions.history(user, input);
  }

  @Post('assistant-history/rename')
  @HttpCode(204)
  @ApiOperation({ summary: '重命名当前账号的助手会话' })
  @ApiNoContentResponse()
  renameAssistantSession(
    @CurrentUser() user: User,
    @Body() input: RenameAssistantSessionDto,
  ) {
    return this.sessions.rename(user, input);
  }

  @Post('assistant-history/delete')
  @HttpCode(204)
  @ApiOperation({ summary: '删除当前账号的助手会话及全部问答' })
  @ApiNoContentResponse()
  deleteAssistantSession(
    @CurrentUser() user: User,
    @Body() input: DeleteAssistantSessionDto,
  ) {
    return this.sessions.remove(user, input);
  }

  @Post('summary')
  @HttpCode(200)
  @ApiOperation({ summary: '跨公寓工作台摘要及分栋指标' })
  @ApiOkResponse({ type: WorkspaceSummaryDto })
  summary(@CurrentUser() user: User, @Body() query: WorkspaceSummaryQueryDto) {
    return this.workspace.summary(user, query);
  }

  @Post('rooms')
  @HttpCode(200)
  @ApiOperation({ summary: '跨公寓今日房态，按公寓、楼层和房号排列' })
  @ApiOkResponse({ type: WorkspaceRoomsDto })
  rooms(@CurrentUser() user: User, @Body() query: WorkspaceRoomsQueryDto) {
    return this.workspace.rooms(user, query);
  }

  @Post('leases')
  @HttpCode(200)
  @ApiOperation({ summary: '跨公寓租约，按起租日倒序' })
  @ApiOkResponse({ type: WorkspaceLeasesDto })
  leases(@CurrentUser() user: User, @Body() query: WorkspaceLeasesQueryDto) {
    return this.workspace.leases(user, query);
  }

  @Post('statements')
  @HttpCode(200)
  @ApiOperation({ summary: '跨公寓整单账单，按应收日升序' })
  @ApiOkResponse({ type: WorkspaceStatementsDto })
  statements(
    @CurrentUser() user: User,
    @Body() query: WorkspaceStatementsQueryDto,
  ) {
    return this.workspace.statements(user, query);
  }
}
