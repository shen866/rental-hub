import { usePermission } from '../../auth/AuthContext';
import { Divider } from 'antd';
import type { LeaseContractResponseDto } from '@rental-hub/api-client';
import { LEASE_CONTRACT_SIDE } from '../../constants/enums';
import ContractSideSection from './ContractSideSection';

interface LeaseContractsTabProps {
  leaseId: string;
  contracts: LeaseContractResponseDto[];
  canManage: boolean;
  onChanged: () => void;
}

/** 租约合同 Tab：租客侧 / 房东侧合同照片的上传与预览 */
export default function LeaseContractsTab({
  leaseId,
  contracts,
  canManage,
  onChanged,
}: LeaseContractsTabProps) {
  const allowed = usePermission();
  const sides = Object.keys(LEASE_CONTRACT_SIDE) as Array<
    LeaseContractResponseDto['side']
  >;

  return (
    <div>
      {sides
        .filter((side) => side === 'TENANT' || allowed('master_lease:view'))
        .map((side, index) => (
          <div key={side}>
            {index > 0 && <Divider style={{ margin: '24px 0' }} />}
            <ContractSideSection
              leaseId={leaseId}
              side={side}
              contracts={contracts.filter((contract) => contract.side === side)}
              canManage={
                canManage &&
                (side === 'TENANT' || allowed('master_lease:manage'))
              }
              onChanged={onChanged}
            />
          </div>
        ))}
    </div>
  );
}
