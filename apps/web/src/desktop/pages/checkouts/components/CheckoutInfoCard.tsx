import { Descriptions, Space } from 'antd';
import { StatusTag } from '../../../components';
import { terminationReasonLabel } from '../../../lib/checkout';
import { formatAmount, formatDate, formatDateTime } from '../../../lib/format';

interface CheckoutInfoCardProps {
  checkout: {
    terminateDate?: string | null;
    inspectionNote?: string | null;
    damageDeduction: number;
    finalWaterReading?: number | null;
    finalPowerReading?: number | null;
    createdAt: string;
  };
  targetLabel: string;
  leasePeriod: string;
  endDate?: string | null;
  early: boolean;
  isTenantSide: boolean;
  /** 租客侧结算口径字段（房东侧为空） */
  settlement?: {
    rentSettlementMode?: string | null;
    dailyRent?: number | null;
    dailyRentDays?: number;
    dailyRentStartDate?: string | null;
    terminationReason?: string | null;
    signedEndDate?: string | null;
    liabilityEndDate?: string | null;
  } | null;
  /** 租客侧押金情况展示文案；房东侧传 null（展示押金清算快照） */
  depositDesc: string;
  landlordDeposit?: { applied: number; returned: number } | null;
  utilityAmount: number;
}

/** 退房信息：退租申请 / 验收定损 / 尾期抄表 合并为一张只读信息卡 */
export default function CheckoutInfoCard({
  checkout,
  targetLabel,
  leasePeriod,
  endDate,
  early,
  isTenantSide,
  settlement,
  depositDesc,
  landlordDeposit,
  utilityAmount,
}: CheckoutInfoCardProps) {
  const isDaily = settlement?.rentSettlementMode === 'DAILY';
  return (
    <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 3 }}>
      <Descriptions.Item label="结算对象">{targetLabel}</Descriptions.Item>
      <Descriptions.Item label="租约/合同期限">{leasePeriod}</Descriptions.Item>
      <Descriptions.Item label="退租/退房日期">
        {formatDate(checkout.terminateDate)}
      </Descriptions.Item>
      <Descriptions.Item label="提前退租">
        {early ? (
          <Space size={8}>
            <StatusTag tone="red">是</StatusTag>
            <span className="ux-note">早于结束日 {formatDate(endDate)}</span>
          </Space>
        ) : (
          '否'
        )}
      </Descriptions.Item>
      {isTenantSide && (
        <>
          <Descriptions.Item label="原始签约到期日">
            {formatDate(settlement?.signedEndDate)}
          </Descriptions.Item>
          <Descriptions.Item label="责任判断到期日">
            {formatDate(settlement?.liabilityEndDate)}
          </Descriptions.Item>
          <Descriptions.Item label="租金结算方式">
            {isDaily ? '转日租结算' : '按完整月结算'}
          </Descriptions.Item>
          {isDaily && (
            <Descriptions.Item label="日租计费依据">
              {formatDate(settlement?.dailyRentStartDate)} 起，{' '}
              {settlement?.dailyRentDays ?? 0} 天 ×{' '}
              {formatAmount(settlement?.dailyRent ?? 0)} 元/天
            </Descriptions.Item>
          )}
          <Descriptions.Item label="退租发起方式">
            {terminationReasonLabel(settlement?.terminationReason)}
          </Descriptions.Item>
        </>
      )}
      <Descriptions.Item label="水表终表读数">
        {checkout.finalWaterReading ?? (
          <span style={{ color: '#9ca3af' }}>未录入</span>
        )}
        {checkout.finalWaterReading != null && (
          <span style={{ fontSize: 12, color: '#9ca3af', marginLeft: 6 }}>
            吨
          </span>
        )}
      </Descriptions.Item>
      <Descriptions.Item label="电表终表读数">
        {checkout.finalPowerReading ?? (
          <span style={{ color: '#9ca3af' }}>未录入</span>
        )}
        {checkout.finalPowerReading != null && (
          <span style={{ fontSize: 12, color: '#9ca3af', marginLeft: 6 }}>
            度
          </span>
        )}
      </Descriptions.Item>
      <Descriptions.Item label="尾期水电费">
        <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
          {formatAmount(utilityAmount)}
        </span>
      </Descriptions.Item>
      <Descriptions.Item label="损坏扣款（定损）">
        <span
          style={{
            color:
              checkout.damageDeduction > 0 ? 'var(--danger)' : 'var(--text-1)',
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatAmount(checkout.damageDeduction)}
        </span>
      </Descriptions.Item>
      {isTenantSide ? (
        <Descriptions.Item label="押金情况" span={2}>
          {depositDesc}
        </Descriptions.Item>
      ) : (
        landlordDeposit && (
          <Descriptions.Item label="押金清算" span={2}>
            被扣 {formatAmount(landlordDeposit.applied)} ／ 退回{' '}
            {formatAmount(landlordDeposit.returned)}
          </Descriptions.Item>
        )
      )}
      <Descriptions.Item label="验收说明" span={3}>
        {checkout.inspectionNote ?? (
          <span style={{ color: '#9ca3af' }}>未填写</span>
        )}
      </Descriptions.Item>
      <Descriptions.Item label="创建时间">
        {formatDateTime(checkout.createdAt)}
      </Descriptions.Item>
    </Descriptions>
  );
}
