import { Empty, List, Popup } from 'antd-mobile';
import type { LeaseContractResponseDto } from '@rental-hub/api-client';
import { date } from '../../lib/format';

const sideText = (side: LeaseContractResponseDto['side']) =>
  side === 'LANDLORD' ? '房东侧' : '租客侧';

/** 在租约详情内展示真实合同照片档案入口。 */
export default function LeaseContracts({
  contracts,
  open,
  onClose,
}: {
  contracts: LeaseContractResponseDto[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Popup
      visible={open}
      onMaskClick={onClose}
      className="form-popup"
      bodyClassName="form-popup-body"
    >
      <div className="popup-title lease-contract-title">
        <div>
          <span>CONTRACT</span>
          <h2>合同照片</h2>
        </div>
      </div>
      {contracts.length ? (
        <List>
          {contracts.map((contract) => (
            <List.Item
              key={contract.id}
              description={`${sideText(contract.side)} · ${date(contract.createdAt)}`}
            >
              {contract.originalName}
            </List.Item>
          ))}
        </List>
      ) : (
        <Empty description="暂未上传合同照片" />
      )}
    </Popup>
  );
}
