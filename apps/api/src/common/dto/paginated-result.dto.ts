import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** 分页结果（items + total），经 TransformInterceptor 包装后最终响应为 { data: { items, total } } */
export class PaginatedResult<T> {
  items: T[];
  total: number;
}

/** Swagger 用：描述分页响应外层的 factory（配合 @ApiOkResponse 使用） */
export function PaginatedResponse<T>(ItemClass: new () => T) {
  const name = `Paginated${ItemClass.name}`;
  class Paginated {
    @ApiProperty({ type: ItemClass, isArray: true })
    @Type(() => ItemClass)
    @ValidateNested({ each: true })
    items: T[];

    @ApiProperty()
    total: number;
  }
  Object.defineProperty(Paginated, 'name', { value: name });
  return Paginated;
}
