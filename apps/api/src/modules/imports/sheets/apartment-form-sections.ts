import type { ApartmentImportRowField } from '../types/apartment-row.type';

export const apartmentFormSections: {
  title: string;
  note?: string;
  fields: ApartmentImportRowField[][];
}[] = [
  {
    title: '公寓与房东',
    fields: [['apartmentName', 'address', 'landlordName', 'landlordPhone']],
  },
  {
    title: '租客通用费用',
    note: '租约留空时继承，填 0 表示免收',
    fields: [
      [
        'defaultWaterUnitPrice',
        'defaultPowerUnitPrice',
        'defaultMonthlyManagementFee',
        'defaultMonthlyNetworkFee',
        'defaultMonthlySanitationFee',
      ],
    ],
  },
  {
    title: '拿房合同与付款',
    fields: [
      ['startDate', 'endDate', 'rentAmount', 'rentCycle', 'paymentDay'],
      [
        'rentStartDate',
        'settledThroughMonth',
        'depositAmount',
        'depositPaidAmount',
        'escalations',
      ],
      ['takenOverOn'],
    ],
  },
];
