import { Button } from 'antd-mobile';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import type { BillStatementDto } from '@rental-hub/api-client';

/** 进入租约收款页并预选当前账单，登记完成后返回来源页。 */
export default function StatementCollectButton({
  statement,
}: {
  statement: BillStatementDto;
}) {
  const navigate = useBusinessNavigate();
  return (
    <Button
      size="middle"
      block
      color="primary"
      onClick={() =>
        void navigate(
          `/leases/${statement.leaseId}/collect?statementId=${statement.id}`,
        )
      }
    >
      登记收款
    </Button>
  );
}
