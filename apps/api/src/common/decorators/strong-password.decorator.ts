import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 72;

/** 新建密码统一策略：12–72 位，同时包含字母和数字。 */
export const StrongPassword = () =>
  applyDecorators(
    IsString(),
    MinLength(PASSWORD_MIN_LENGTH),
    MaxLength(PASSWORD_MAX_LENGTH),
    Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
      message: '密码须同时包含字母和数字',
    }),
  );
