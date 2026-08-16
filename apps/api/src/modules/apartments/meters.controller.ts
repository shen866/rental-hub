import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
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
import { CreateMeterDto } from './dto/create-meter.dto';
import { MetersService } from './meters.service';

/** 表计管理接口（分表挂房间、总表挂公寓） */
@ApiTags('Meters')
@ApiOrganizationId()
@Controller('apartments/:apartmentId/meters')
export class MetersController {
  constructor(private readonly metersService: MetersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓表计列表（总表 + 各房间分表）' })
  list(
    @OrgId() orgId: string,
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
  ) {
    return this.metersService.listByApartment(orgId, apartmentId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '创建表计' })
  @ApiNotFoundResponse({ description: '公寓或房间不存在' })
  @ApiBadRequestResponse({ description: '分表必须指定房间' })
  create(
    @OrgId() orgId: string,
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
    @Body() dto: CreateMeterDto,
  ) {
    return this.metersService.create(orgId, apartmentId, dto);
  }

  @Delete(':meterId')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '删除表计' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '表计不存在' })
  async remove(
    @OrgId() orgId: string,
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
    @Param('meterId', ParseUUIDPipe) meterId: string,
  ) {
    await this.metersService.remove(orgId, apartmentId, meterId);
    return { success: true };
  }
}
