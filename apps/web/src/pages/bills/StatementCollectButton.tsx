import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { BillStatementDto } from '@rental-hub/api-client';

/** 进入租约收款页并预选当前账单，登记完成后返回来源页。 */
export default function StatementCollectButton({
  statement,
}: {
  statement: BillStatementDto;
}) {
  const navigate = useNavigate();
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
