import { BadRequestException, Injectable } from '@nestjs/common';
import {
  employeePermissionCatalog,
  permissionRequirements,
  PERMISSIONS,
} from './permissions.constants';

/** 租房管家的下游租赁权限也是管理员运营权限的基础。 */
const operationsPermissions = [
  PERMISSIONS.APARTMENT_VIEW,
  PERMISSIONS.ROOM_VIEW,
  PERMISSIONS.LEASE_VIEW,
  PERMISSIONS.LEASE_MANAGE,
  PERMISSIONS.BILL_VIEW,
  PERMISSIONS.PAYMENT_COLLECT,
  PERMISSIONS.METER_RECORD,
  PERMISSIONS.DEPOSIT_VIEW,
  PERMISSIONS.BILL_MANAGE,
];
export const APARTMENT_ROLE_PRESETS = [
  {
    code: 'administrator',
    name: '管理员',
    permissions: [
      ...operationsPermissions,
      PERMISSIONS.APARTMENT_MANAGE,
      PERMISSIONS.ROOM_MANAGE,
      PERMISSIONS.CONTRACT_PHOTO_DELETE,

      PERMISSIONS.PAYMENT_REFUND,
      PERMISSIONS.CHECKOUT_VOID,
      PERMISSIONS.BILL_VOID,
      PERMISSIONS.BILL_WRITE_OFF,
      PERMISSIONS.CONTRACT_VOID,
      PERMISSIONS.METER_TRANSITION_CONFIRM,
      PERMISSIONS.LANDLORD_VIEW,
      PERMISSIONS.LANDLORD_MANAGE,
      PERMISSIONS.MASTER_LEASE_VIEW,
      PERMISSIONS.MASTER_LEASE_MANAGE,
      PERMISSIONS.EXPENSE_VIEW,
      PERMISSIONS.EXPENSE_MANAGE,
      PERMISSIONS.LEDGER_VIEW,
      PERMISSIONS.REPORT_ROOMS,
      PERMISSIONS.REPORT_EVIDENCE,
      PERMISSIONS.IMPORT_MANAGE,
      PERMISSIONS.MASTER_LEASE_EXIT,
      PERMISSIONS.WORK_ORDER_MANAGE,
      PERMISSIONS.WORK_ORDER_VIEW,
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.BILL_ADJUST,
      PERMISSIONS.EXPENSE_ADJUST,
      PERMISSIONS.DISBURSEMENT_PAY,
      PERMISSIONS.DISBURSEMENT_CORRECT,
      PERMISSIONS.WORK_ORDER_ACCEPT,
    ],
  },
  {
    code: 'operator',
    name: '租房管家',
    permissions: operationsPermissions,
  },
  {
    code: 'partner',
    name: '合伙人',
    permissions: [PERMISSIONS.LEDGER_VIEW],
  },
  ...[
    ['r', '房间'],
    ['e', '依据'],
    ['re', '房间及依据'],
    ['ec', '依据及副本'],
    ['rec', '房间、依据及副本'],
  ].map(([flags, title]) => ({
    code: 'partner_' + flags,
    name: '合伙人 · ' + title,
    permissions: [
      PERMISSIONS.LEDGER_VIEW,
      ...(flags.includes('r') ? [PERMISSIONS.REPORT_ROOMS] : []),
      ...(flags.includes('e') ? [PERMISSIONS.REPORT_EVIDENCE] : []),
      ...(flags.includes('c') ? [PERMISSIONS.REPORT_COPY] : []),
    ],
  })),
];

@Injectable()
export class RolesService {
  /** 权限来源由后端统一提供；未知旧值不自动映射为更大权限。 */
  permissionCatalog() {
    return employeePermissionCatalog;
  }
  /** 仅允许可分配权限，并补足所需的读取权限。 */
  normalizePermissions(permissions: string[]) {
    const allowed: string[] = this.permissionCatalog();
    if (permissions.some((permission) => !allowed.includes(permission)))
      throw new BadRequestException('包含无效权限，请从权限目录重新选择');
    return [
      ...new Set(
        permissions.flatMap((code) => [
          code,
          ...(permissionRequirements[code] ?? []),
        ]),
      ),
    ];
  }
}
