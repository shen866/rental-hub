import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { CreateMeterDto } from './dto/create-meter.dto';
import { ListMetersQueryDto } from './dto/list-meters-query.dto';
import { Meter } from './entities/meter.entity';
import { MetersService } from './meters.service';

/** 表计管理接口（分表挂房间、总表挂公寓） */
@ApiTags('Meters')
@Controller('staff/apartments/:apartmentId/meters')
export class MetersController {
  constructor(private readonly metersService: MetersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({
    summary: '公寓表计列表（总表 + 各房间分表，服务端分页）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Meter) })
  list(
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
    @Query() query: ListMetersQueryDto,
  ) {
    return this.metersService.listByApartment(apartmentId, query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '创建表计' })
  @ApiNotFoundResponse({ description: '公寓或房间不存在' })
  @ApiBadRequestResponse({ description: '分表必须指定房间' })
  create(
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
    @Body() dto: CreateMeterDto,
  ) {
    return this.metersService.create(apartmentId, dto);
  }

  @Delete(':meterId')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '删除表计' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '表计不存在' })
  async remove(
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
    @Param('meterId', ParseUUIDPipe) meterId: string,
  ) {
    await this.metersService.remove(apartmentId, meterId);
    return { success: true };
  }
}
