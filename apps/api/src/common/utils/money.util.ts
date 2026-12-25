/** 金额运算工具：number 运算后统一保留两位小数，避免浮点误差 */

/** 四舍五入到分 */
export const roundMoney = (value: number): number =>
  Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;

/** 多笔金额求和 */
export const addMoney = (...values: number[]): number =>
  roundMoney(values.reduce((sum, value) => sum + value, 0));

/** 金额相减 a - b */
export const subMoney = (a: number, b: number): number => roundMoney(a - b);

/** 金额相乘（单价 × 用量） */
export const mulMoney = (a: number, b: number): number => roundMoney(a * b);
