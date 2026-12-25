import { labels } from './depositPanels';
export const panelTitles = {
  ...labels,
  home: '租约详情',
  collect: '登记收款',
  incidental: '临时收费',
  deposit: '押金详情',
  depositHistory: '押金记录',
  checkout: '退房结算',
  moveIn: '办理入住',
  renew: '办理续租',
  transfer: '办理换房',
  handover: '换房交接',
  cancelPlan: '取消预约',
  schedule: '预约退房',
  settlement: '结算详情',
  voidSettlement: '作废结算',
  history: '办理记录',
  contract: '合同信息',
  amend: '变更合同',
  recurring: '约定费用',
  tenant: '租客',
};
export type LeasePanel = keyof typeof panelTitles;
