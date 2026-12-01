import { Tag } from 'antd';
import { statusTone, type MasterLease } from '@rental-hub/api-client';
import { MASTER_LEASE_STATUS } from '../../constants/enums';

export default function MasterLeaseStatusTag({
  lease,
}: {
  lease: MasterLease;
}) {
  const status = lease.isTerminating ? 'TERMINATING' : lease.status;
  return (
    <Tag color={statusTone(status)}>
      {lease.isTerminating
        ? '清退中'
        : (MASTER_LEASE_STATUS[lease.status]?.label ?? lease.status)}
    </Tag>
  );
}
