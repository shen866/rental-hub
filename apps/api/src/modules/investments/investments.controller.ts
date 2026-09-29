import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { CreateInvestmentScenarioDto } from './dto/create-investment-scenario.dto';
import { InvestmentScenarioDto } from './dto/investment-scenario.dto';
import { ListInvestmentScenariosQueryDto } from './dto/list-investment-scenarios-query.dto';
import { UpdateInvestmentScenarioDto } from './dto/update-investment-scenario.dto';
import { InvestmentsService } from './investments.service';

/** 投资测算方案接口（查看需 investment:view，增删改需 investment:manage） */
@ApiTags('Investments')
@Controller('staff/investments')
export class InvestmentsController {
  constructor(private readonly investmentsService: InvestmentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.INVESTMENT_VIEW)
  @ApiOperation({ summary: '测算方案列表（keyword 按名称模糊搜索）' })
  @ApiOkResponse({ type: PaginatedResponse(InvestmentScenarioDto) })
  list(@Query() query: ListInvestmentScenariosQueryDto) {
    return this.investmentsService.list(
      query.keyword,
      query.page,
      query.pageSize,
    );
  }

  @Post()
  @RequirePermissions(PERMISSIONS.INVESTMENT_MANAGE)
  @ApiOperation({ summary: '创建测算方案' })
  @ApiOkResponse({ type: InvestmentScenarioDto })
  create(@Body() dto: CreateInvestmentScenarioDto) {
    return this.investmentsService.create(dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.INVESTMENT_VIEW)
  @ApiOperation({ summary: '测算方案详情' })
  @ApiOkResponse({ type: InvestmentScenarioDto })
  @ApiNotFoundResponse({ description: '测算方案不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.investmentsService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.INVESTMENT_MANAGE)
  @ApiOperation({ summary: '更新测算方案' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '测算方案不存在' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvestmentScenarioDto,
  ) {
    await this.investmentsService.update(id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.INVESTMENT_MANAGE)
  @ApiOperation({ summary: '删除测算方案' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '测算方案不存在' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.investmentsService.remove(id);
    return { success: true };
  }
}
