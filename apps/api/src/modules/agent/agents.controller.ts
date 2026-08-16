import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { AgentsService } from './agents.service';
import { CreateAgentDto } from './dto/create-agent.dto';
import { UpdateAgentDto } from './dto/update-agent.dto';

/** Agent 管理接口 */
@ApiTags('Agent')
@ApiOrganizationId()
@Controller('agents')
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: 'Agent 列表' })
  list(@OrgId() orgId: string) {
    return this.agentsService.list(orgId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.AGENT_MANAGE)
  @ApiOperation({ summary: '创建 Agent' })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  @ApiConflictResponse({ description: 'Agent 名称已存在' })
  create(@OrgId() orgId: string, @Body() dto: CreateAgentDto) {
    return this.agentsService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.AGENT_VIEW)
  @ApiOperation({ summary: 'Agent 详情' })
  @ApiNotFoundResponse({ description: 'Agent 不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.agentsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.AGENT_MANAGE)
  @ApiOperation({ summary: '更新 Agent' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: 'Agent 或提供商不存在' })
  @ApiConflictResponse({ description: 'Agent 名称已存在' })
  async update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAgentDto,
  ) {
    await this.agentsService.update(orgId, id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.AGENT_MANAGE)
  @ApiOperation({ summary: '删除 Agent' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: 'Agent 不存在' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.agentsService.remove(orgId, id);
    return { success: true };
  }
}
