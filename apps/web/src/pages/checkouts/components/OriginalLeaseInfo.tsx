import { Descriptions } from 'antd';
import { formatAmount, formatDate } from '../../../lib/format';

interface OriginalLeaseInfoProps {
  lease: {
    startDate: string;
    /** null = 自动续租中的不定期租约 */
    endDate: string | null;
    rentAmount: number;
    depositAmount: number;
    keyDepositAmount: number;
    waterUnitPrice: number;
    powerUnitPrice: number;
  } | null;
}

/** 办理结算时的原始租约快照：租期 / 租金 / 押金 / 水电单价，作为结算口径参照 */
export default function OriginalLeaseInfo({ lease }: OriginalLeaseInfoProps) {
  if (!lease) return null;
  return (
    <Descriptions
      size="small"
      column={{ xs: 1, sm: 2, md: 3 }}
      style={{ marginBottom: 16 }}
    >
      <Descriptions.Item label="原始租期">
        {formatDate(lease.startDate)} ~{' '}
        {lease.endDate ? formatDate(lease.endDate) : '不定期'}
      </Descriptions.Item>
      <Descriptions.Item label="月租金">
        {formatAmount(lease.rentAmount)} 元
      </Descriptions.Item>
      <Descriptions.Item label="水电单价">
        水 {formatAmount(lease.waterUnitPrice)} 元/吨 ／ 电{' '}
        {formatAmount(lease.powerUnitPrice)} 元/度
      </Descriptions.Item>
      <Descriptions.Item label="押金" span={3}>
        房租押金 {formatAmount(lease.depositAmount)} 元 ＋ 钥匙押金{' '}
        {formatAmount(lease.keyDepositAmount)} 元
      </Descriptions.Item>
    </Descriptions>
  );
}
