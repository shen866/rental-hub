import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import { nullableText } from '../utils/nullable-text';

/** 局部更新文本：省略保留原值，空白及 null 清空，有内容时继续执行字段校验。 */
export const NullableTextField = () =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? nullableText(value) : value,
    ),
    IsOptional(),
  );
