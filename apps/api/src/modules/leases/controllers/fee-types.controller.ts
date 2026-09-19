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
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { CreateFeeTypeDto, UpdateFeeTypeDto } from '../dto/fee-type.dto';
import { FeeType } from '../entities/fee-type.entity';
import { FeeTypesService } from '../services/fee-types.service';

/** 附加费类型字典接口 */
@ApiTags('FeeTypes')
@ApiBearerAuth()
@Controller('staff/fee-types')
export class FeeTypesController {
  constructor(private readonly feeTypesService: FeeTypesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '附加费类型列表（签约选项）' })
  @ApiOkResponse({ type: [FeeType] })
  list(): Promise<FeeType[]> {
    return this.feeTypesService.list();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '新增附加费类型' })
  create(@Body() dto: CreateFeeTypeDto): Promise<FeeType> {
    return this.feeTypesService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '重命名附加费类型' })
  @ApiNotFoundResponse({ description: '附加费类型不存在' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFeeTypeDto,
  ): Promise<FeeType> {
    return this.feeTypesService.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '删除附加费类型' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '附加费类型不存在' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.feeTypesService.remove(id);
    return { success: true };
  }
}
