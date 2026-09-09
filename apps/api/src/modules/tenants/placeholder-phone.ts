/**
 * 占位租客手机号约定：`1990000` 前缀 + 4 位自增序列（共 11 位）。
 * 导入功能为缺租客的房间生成占位租客时使用；正则校验与序号生成分属
 * tenants / imports 两个模块，必须共用本文件，避免前缀单边变更导致静默不一致。
 */
export const PLACEHOLDER_PHONE_PREFIX = '1990000';

/** 序号位数（不足左补 0），决定占位租客数量上限 */
export const PLACEHOLDER_PHONE_SEQ_LENGTH = 4;

/** 占位手机号正则 */
export const PLACEHOLDER_PHONE_PATTERN = new RegExp(
  `^${PLACEHOLDER_PHONE_PREFIX}\\d{${PLACEHOLDER_PHONE_SEQ_LENGTH}}$`,
);

/** 序号上限（含），超出即视为占位池耗尽 */
export const PLACEHOLDER_PHONE_SEQ_MAX = Number(
  '9'.repeat(PLACEHOLDER_PHONE_SEQ_LENGTH),
);

/** 由序号生成占位手机号 */
export const placeholderPhoneOf = (seq: number): string =>
  `${PLACEHOLDER_PHONE_PREFIX}${String(seq).padStart(
    PLACEHOLDER_PHONE_SEQ_LENGTH,
    '0',
  )}`;
