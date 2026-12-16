import { SessionScope } from '../../../common/decorators/session-scope.decorator';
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
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireAny } from '../../../common/decorators/require-any-permissions.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { ListOptionDto } from '../../../common/dto/list-option.dto';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { FeeTypeNameDto } from '../dto/fee-type.dto';
import { FeeTypesService } from '../services/fee-types.service';

@ApiTags('FeeTypes')
@SessionScope('business')
@Controller('staff/fee-types')
export class FeeTypesController {
  constructor(private readonly types: FeeTypesService) {}

  @Get()
  @RequireAny(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: '查询可选租约附加费类型' })
  @ApiOkResponse({ type: ListOptionDto, isArray: true })
  list() {
    return this.types.list();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiCreatedResponse({ type: ListOptionDto })
  create(@Body() dto: FeeTypeNameDto) {
    return this.types.save(dto.name);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOkResponse({ type: ListOptionDto })
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FeeTypeNameDto) {
    return this.types.save(dto.name, id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOkResponse({ type: SuccessResponseDto })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.types.remove(id);
  }
}
