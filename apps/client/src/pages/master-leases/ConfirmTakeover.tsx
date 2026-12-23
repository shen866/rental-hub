import {
  masterLeasesControllerGetById,
  masterLeasesControllerTakeOver,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { Notice, OperatingAction } from '../../components/business';
import {
  Card,
  Drawer,
  Flex,
  Info,
  LoadingState,
  Tag,
  useConfirmation,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';

/** 接管权限与查看合同权限独立，未授权时仅核对公寓。 */
export function ConfirmTakeover({
  id,
  item,
  close,
}: {
  id: string;
  item: string;
  close: () => void;
}) {
  const { can, label, refresh } = useScope();
  const ask = useConfirmation();
  const view = can(id, 'master_lease:view');
  const query = useRead(
    id,
    ['master', item],
    (r) => masterLeasesControllerGetById(item, r),
    view,
  );
  const m = view ? query.data : undefined;
  const name = label(id, m?.apartment?.name);
  const rent = m
    ? { MONTHLY: '每月租金', QUARTERLY: '每季租金', YEARLY: '每年租金' }[
        m.rentCycle
      ]
    : '';
  return (
    <Drawer grouped title="确认接管" onBack={close} onClose={close}>
      {view && query.error ? (
        <Notice
          error={query.error}
          busy={query.isFetching}
          retry={() => void query.refetch()}
        />
      ) : view && !m ? (
        <LoadingState>正在加载合同…</LoadingState>
      ) : m && m.performanceStatus !== 'AWAITING_TAKEOVER' ? (
        <Notice message="合同已不处于待接管状态" />
      ) : (
        <OperatingAction
          id={id}
          title="确认已接管"
          disabled={!can(id, 'master_lease:manage')}
          done={() => {
            close();
            refresh();
          }}
          run={async (_, r) => {
            if (
              !(await ask(
                [name, m?.landlord?.name, m && rent + ' ' + money(m.rentAmount)]
                  .filter(Boolean)
                  .join(' · ') + '。确认已实际接管并进入运营？',
                { title: '确认接管', action: '确认已接管' },
              ))
            )
              return false;
            return masterLeasesControllerTakeOver(item, r);
          }}
        >
          <Card stack>
            <Flex justify="space-between" align="center">
              <h2>{name}</h2>
              <Tag tone="warning">待接管</Tag>
            </Flex>
            {m ? (
              <div>
                <Info label="房东">{m.landlord?.name ?? '—'}</Info>
                <Info label="合同开始日">{m.startDate.slice(0, 10)}</Info>
                <Info label="合同结束日">{m.endDate?.slice(0, 10) ?? '—'}</Info>
                <Info label={rent}>{money(m.rentAmount)}</Info>
                <Info label="房东押金">{money(m.depositAmount)}</Info>
              </div>
            ) : (
              <Info label="合同编号">{item}</Info>
            )}
            <small>
              请核对合同并确认已完成实际交接。接管后公寓进入运营状态，可办理出租。
            </small>
          </Card>
        </OperatingAction>
      )}
    </Drawer>
  );
}
