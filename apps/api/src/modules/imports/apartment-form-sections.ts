import type { ApartmentImportRowField } from './types/apartment-row.type';

export const apartmentFormSections: {
  title: string;
  fields: ApartmentImportRowField[][];
}[] = [
  {
    title: '公寓与房东',
    fields: [['apartmentName', 'address', 'landlordName', 'landlordPhone']],
  },
  {
    title: '租客通用费用',
    fields: [
      [
        'defaultWaterUnitPrice',
        'defaultPowerUnitPrice',
        'defaultManagementFee',
        'defaultNetworkFee',
        'defaultSanitationFee',
      ],
    ],
  },
  {
    title: '拿房合同与付款',
    fields: [
      ['startDate', 'endDate', 'rentAmount', 'rentCycle', 'paymentDay'],
      [
        'rentStartDate',
        'billedThroughMonth',
        'depositAmount',
        'depositPaidAmount',
        'escalations',
      ],
    ],
  },
  {
    title: '房东总表',
    fields: [
      ['waterUnitPrice', 'powerUnitPrice', 'waterBaseline', 'powerBaseline'],
    ],
  },
];
