import { Descriptions, Drawer, Spin } from 'antd';
import { useLedgerControllerApartmentPeriod } from '@rental-hub/api-client';
import { formatAmount, formatPercent } from '../../../lib/format';
import { useIsMobile } from '../../../hooks/useResponsive';

interface ReconcileDrawerProps {
  /** 当前对账的公寓 id；null 时抽屉关闭 */
  apartmentId: string | null;
  apartmentName: string;
  period: string;
  onClose: () => void;
}

/** 对账抽屉：单公寓账期明细（应收 / 应付 / 毛利 / 押金等） */
export default function ReconcileDrawer({
  apartmentId,
  apartmentName,
  period,
  onClose,
}: ReconcileDrawerProps) {
  const isMobile = useIsMobile();
  const detailQuery = useLedgerControllerApartmentPeriod(
    apartmentId ?? '',
    { period },
    { query: { enabled: apartmentId !== null } },
  );
  const detail = detailQuery.data?.data ?? null;

  return (
    <Drawer
      title={`对账：${apartmentName}（${period}）`}
      open={apartmentId !== null}
      onClose={onClose}
      styles={{ wrapper: { width: isMobile ? '100%' : 560 } }}
    >
      <Spin spinning={detailQuery.isLoading}>
        <Descriptions
          column={1}
          bordered
          size="small"
          items={[
            { key: 'period', label: '账期', children: detail?.period ?? '-' },
            {
              key: 'receivable',
              label: '应收',
              children: formatAmount(detail?.receivable),
            },
            {
              key: 'payable',
              label: '应付',
              children: formatAmount(detail?.payable),
            },
            {
              key: 'grossProfit',
              label: '毛利',
              children: (
                <span
                  style={{
                    color:
                      detail?.grossProfit !== undefined &&
                      detail.grossProfit < 0
                        ? 'var(--danger)'
                        : 'var(--text-1)',
                    fontWeight: 600,
                  }}
                >
                  {formatAmount(detail?.grossProfit)}
                </span>
              ),
            },
            {
              key: 'utilityDiff',
              label: '水电差价',
              children: formatAmount(detail?.utilityDiff),
            },
            {
              key: 'vacancyCost',
              label: '空置成本',
              children: formatAmount(detail?.vacancyCost),
            },
            {
              key: 'occupancy',
              label: '出租率',
              children: formatPercent(detail?.occupancy),
            },
            {
              key: 'rentCoverage',
              label: '租金覆盖度',
              children: formatPercent(detail?.rentCoverage ?? undefined),
            },
            {
              key: 'tenantDepositNet',
              label: '租客押金净额',
              children: formatAmount(detail?.tenantDepositNet),
            },
            {
              key: 'landlordDepositNet',
              label: '房东押金净额',
              children: formatAmount(detail?.landlordDepositNet),
            },
            {
              key: 'depositNetPosition',
              label: '押金净头寸',
              children: formatAmount(detail?.depositNetPosition),
            },
            {
              key: 'effectiveLeaseCount',
              label: '生效租约数',
              children: detail?.effectiveLeaseCount ?? '-',
            },
          ]}
        />
      </Spin>
    </Drawer>
  );
}
