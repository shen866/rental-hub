/** 公寓通用租客费率与租约字段的对应关系。总表水电单价另用于房东结算。 */
export const apartmentLeaseDefaults = [
  ['defaultWaterUnitPrice', 'waterUnitPrice', '水费单价'],
  ['defaultPowerUnitPrice', 'powerUnitPrice', '电费单价'],
  ['defaultManagementFee', 'managementFee', '管理费'],
  ['defaultNetworkFee', 'networkFee', '网费'],
  ['defaultSanitationFee', 'sanitationFee', '卫生费'],
] as const;

export type ApartmentLeaseDefaults = Partial<
  Record<(typeof apartmentLeaseDefaults)[number][0], number>
>;
