import { Button, Card, Result, Steps } from 'antd-mobile';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import { useLeasesControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { formatMoney } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { canChangeLease, isCheckoutSettlementDue } from '../../leases/lease';
import CheckoutSettleForm from './CheckoutSettleForm';

const titles = ['填写退租情况', '确认退租结算单', '支付或退款'];

/** 办理已到期退租计划的验收、结算与收付。 */
export default function CheckoutWorkflowPage() {
  const { id = '' } = useParams();
  return <CheckoutWorkflow key={id} id={id} />;
}

/** 按租约隔离办理状态，结束后保留收付结果。 */
function CheckoutWorkflow({ id }: { id: string }) {
  const { user, apartment } = useAuth();
  const navigate = useBusinessNavigate();
  const [step, setStep] = useState(0);
  const [net, setNet] = useState<number>();
  const allowed =
    hasPermission(user, 'lease:manage') && hasPermission(user, 'lease:view');
  const query = useLeasesControllerGetById(id, { query: { enabled: allowed } });
  const lease = query.data?.data || undefined;
  const plan = lease?.checkoutPlan;
  return (
    <main className="min-h-dvh bg-page px-4 pb-8 pt-[env(safe-area-inset-top)] mx-auto max-w-205">
      <DetailPageLayout
        footer={
          allowed &&
          net !== undefined && (
            <Button
              block
              color="primary"
              size="middle"
              onClick={() => void navigate(`/leases/${id}`, { replace: true })}
            >
              查看租约
            </Button>
          )
        }
        desktopDrawer
        title="退租结算"
        back={`/leases/${id}`}
      >
        {!allowed ? (
          <p>当前账号没有办理退租结算的权限。</p>
        ) : net !== undefined ? (
          <Result
            className="card-frame"
            status="success"
            title="退租结算已完成"
            description={
              net === 0
                ? '本次收支两清'
                : `${net > 0 ? '结算补收' : '已退付'} ${formatMoney(Math.abs(net))}`
            }
          />
        ) : (
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            onRetry={() => void query.refetch()}
            empty={!lease}
            emptyDescription="未找到租约"
          >
            {lease &&
              (!canChangeLease(lease) ? (
                <p>该租约当前无法办理退租结算。</p>
              ) : !plan ? (
                <p>请先在租约详情登记退租计划。</p>
              ) : !isCheckoutSettlementDue(plan.terminateDate) ? (
                <p>请于 {plan.terminateDate} 起办理退租结算。</p>
              ) : (
                <>
                  <Card className="card-frame">
                    <h2>
                      {[
                        !apartment && lease.room?.apartment?.name,
                        lease.room?.roomNo,
                        lease.tenant?.name,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </h2>
                    <p className="text-muted">
                      约定退租日 {plan.terminateDate}
                    </p>
                    <Steps current={step} className="mt-4">
                      {titles.map((title) => (
                        <Steps.Step key={title} title={title} />
                      ))}
                    </Steps>
                  </Card>
                  <CheckoutSettleForm
                    leaseId={id}
                    terminateDate={plan.terminateDate}
                    rentPeriod={lease.checkoutRentPeriod}
                    inspection={plan.inspection}
                    step={step}
                    onStep={setStep}
                    onComplete={setNet}
                  />
                </>
              ))}
          </AsyncContent>
        )}
      </DetailPageLayout>
    </main>
  );
}
