import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';

/** Swagger 用：描述字典列表响应外层（配合 @ApiOkResponse 使用） */
export function ListOptionsResponse<T>(ItemClass: new () => T) {
  const name = `ListOptions${ItemClass.name}`;
  class ListOptions {
    @ApiProperty({ type: ItemClass, isArray: true })
    @Type(() => ItemClass)
    @ValidateNested({ each: true })
    items: T[];

    @ApiProperty()
    total: number;
  }
  Object.defineProperty(ListOptions, 'name', { value: name });
  return ListOptions;
}
