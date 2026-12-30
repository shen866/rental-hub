import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { User } from '../identity/entities/user.entity';
import { ApartmentGroupsService } from './apartment-groups.service';
import {
  ApartmentGroupDto,
  CreateApartmentGroupDto,
  RenameApartmentGroupDto,
  ReorderApartmentGroupsDto,
  ReplaceGroupItemsDto,
} from './apartment-groups.dto';

@ApiTags('ApartmentGroups')
@ApiBearerAuth()
@Authenticated()
@SessionScope('account')
@Controller('staff/auth/apartment-groups')
export class ApartmentGroupsController {
  constructor(private readonly groups: ApartmentGroupsService) {}
  @Get()
  @ApiOperation({
    summary: '本人组合及当前可见公寓，全部公寓由账号公寓列表提供',
  })
  @ApiOkResponse({ type: ApartmentGroupDto, isArray: true })
  list(@CurrentUser() user: User) {
    return this.groups.list(user.id);
  }
  @Post()
  @ApiOperation({ summary: '创建自定义公寓组合' })
  @ApiCreatedResponse({ type: ApartmentGroupDto })
  create(@CurrentUser() user: User, @Body() dto: CreateApartmentGroupDto) {
    return this.groups.create(user.id, dto);
  }
  @Put('order')
  @ApiOperation({ summary: '按当前版本重排全部自定义组合' })
  @ApiOkResponse({ type: ApartmentGroupDto, isArray: true })
  reorder(@CurrentUser() user: User, @Body() dto: ReorderApartmentGroupsDto) {
    return this.groups.reorder(user.id, dto.groups);
  }
  @Get(':id')
  @ApiOperation({ summary: '查看自定义组合' })
  @ApiOkResponse({ type: ApartmentGroupDto })
  detail(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.groups.detail(user.id, id);
  }
  @Patch(':id')
  @ApiOperation({ summary: '重命名自定义组合' })
  @ApiOkResponse({ type: ApartmentGroupDto })
  rename(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenameApartmentGroupDto,
  ) {
    return this.groups.rename(user.id, id, dto);
  }
  @Put(':id/items')
  @ApiOperation({ summary: '按顺序替换组合内当前可见的公寓' })
  @ApiOkResponse({ type: ApartmentGroupDto })
  replace(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceGroupItemsDto,
  ) {
    return this.groups.replace(user.id, id, dto);
  }
  @Delete(':id')
  @ApiOperation({ summary: '删除自定义组合，保留公寓及其业务记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  remove(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version', ParseIntPipe) version: number,
  ) {
    return this.groups.remove(user.id, id, version);
  }
}
