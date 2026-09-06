/**
 * 收款方式。DEPOSIT_DEDUCT 为历史遗留值（退租押金抵扣已废弃，不再产生新数据），
 * 保留仅为兼容存量流水与枚举列。
 *
 * 独立成文件（而非定义在 payment.entity.ts）的原因：该枚举被 leases /
 * master-leases / expenses 多个模块的实体引用，若随实体文件导出，会在
 * TypeORM 加载实体时形成循环导入（bill → lease → deposit → deposit-transaction
 * → payment），导致装饰器执行时枚举为 undefined（typeorm 1.1 校验会直接报错）。
 * 本文件不导入任何实体，是纯枚举模块，可被任意实体安全引用。
 */
export enum PaymentMethod {
  CASH = 'CASH',
  WECHAT = 'WECHAT',
  ALIPAY = 'ALIPAY',
  BANK_TRANSFER = 'BANK_TRANSFER',
  OTHER = 'OTHER',
  DEPOSIT_DEDUCT = 'DEPOSIT_DEDUCT',
}
