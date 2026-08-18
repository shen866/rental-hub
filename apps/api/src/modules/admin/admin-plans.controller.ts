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
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireSystemPermission } from '../../common/decorators/require-system-permission.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { SYSTEM_PERMISSIONS } from '../../common/system-permissions';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { PlansService } from './plans.service';

/** 套餐管理接口 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/plans')
export class AdminPlansController {
  constructor(private readonly plansService: PlansService) {}

  @Get()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW)
  @ApiOperation({ summary: '套餐列表' })
  listPlans() {
    return this.plansService.listPlans();
  }

  @Post()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_PLAN_MANAGE)
  @ApiOperation({ summary: '创建套餐' })
  createPlan(@Body() dto: CreatePlanDto) {
    return this.plansService.createPlan(dto);
  }

  @Patch(':id')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_PLAN_MANAGE)
  @ApiOperation({ summary: '更新套餐' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '套餐不存在' })
  async updatePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    await this.plansService.updatePlan(id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_PLAN_MANAGE)
  @ApiOperation({ summary: '删除套餐' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '套餐不存在' })
  @ApiBadRequestResponse({ description: '该套餐仍被组织引用，无法删除' })
  async deletePlan(@Param('id', ParseUUIDPipe) id: string) {
    await this.plansService.deletePlan(id);
    return { success: true };
  }
}
