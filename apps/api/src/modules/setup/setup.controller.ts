import { Body, Controller, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { InitializeResultDto } from './dto/initialize-result.dto';
import { InitializeSystemDto } from './dto/initialize-system.dto';
import { SetupStatusDto } from './dto/setup-status.dto';
import { SetupService } from './setup.service';

@ApiTags('Setup')
@Controller('setup')
export class SetupController {
  constructor(private readonly setupService: SetupService) {}

  @Public()
  @Get('status')
  @ApiOperation({ summary: '查询系统初始化状态' })
  @ApiOkResponse({ type: SetupStatusDto })
  getStatus() {
    return this.setupService.getStatus();
  }

  @Public()
  @Post()
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: '首次初始化：创建组织与管理员账号' })
  @ApiCreatedResponse({ type: InitializeResultDto })
  @ApiConflictResponse({ description: '系统已完成初始化' })
  initialize(@Body() dto: InitializeSystemDto) {
    return this.setupService.initialize(dto);
  }
}
