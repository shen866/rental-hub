/** 标准月费及旧版每期金额在公寓默认值和租约行中的字段。 */
export const standardFeeRates = [
  {
    name: '管理费',
    monthly: 'monthlyManagementFee',
    periodic: 'managementFee',
    defaultMonthly: 'defaultMonthlyManagementFee',
    defaultPeriodic: 'defaultManagementFee',
  },
  {
    name: '网费',
    monthly: 'monthlyNetworkFee',
    periodic: 'networkFee',
    defaultMonthly: 'defaultMonthlyNetworkFee',
    defaultPeriodic: 'defaultNetworkFee',
  },
  {
    name: '卫生费',
    monthly: 'monthlySanitationFee',
    periodic: 'sanitationFee',
    defaultMonthly: 'defaultMonthlySanitationFee',
    defaultPeriodic: 'defaultSanitationFee',
  },
] as const;

export const utilityDefaults = [
  ['defaultWaterUnitPrice', 'waterUnitPrice', '水费单价'],
  ['defaultPowerUnitPrice', 'powerUnitPrice', '电费单价'],
] as const;

export const apartmentLeaseDefaults = [
  ...utilityDefaults,
  ...standardFeeRates.map(
    (fee) => [fee.defaultMonthly, fee.monthly, fee.name + '（元/月）'] as const,
  ),
] as const;

export const legacyFeeDefaults = standardFeeRates.map(
  (fee) => [fee.defaultPeriodic, fee.periodic, fee.name] as const,
);

export type ApartmentLeaseDefaults = Partial<
  Record<
    | (typeof apartmentLeaseDefaults)[number][0]
    | (typeof legacyFeeDefaults)[number][0],
    number
  >
>;
