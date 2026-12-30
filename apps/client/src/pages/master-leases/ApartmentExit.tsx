import {
  ApiError,
  masterLeasesControllerExit,
  masterLeasesControllerPreviewExit,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { TaskDrawer, Notice, OperatingAction } from '../../components/business';
import {
  ActionGrid,
  Button,
  Card,
  DateField,
  Drawer,
  DrawerFooter,
  FormStack,
  Info,
  TextInput,
  Empty,
  LoadingState,
} from '../../components/ui';
import { money } from '../../lib/money';
import { today } from '../../lib/today';
import { useRead } from '../../auth/useRead';
const steps = [
  { id: 'impact', label: '核对影响' },
  { id: 'cash', label: '登记收支' },
  { id: 'review', label: '确认退出' },
];
const lists = { leases: '在履租约', balances: '未结账款' };
/** 进入登记后固定预览版本。影响变化时必须重新确认，保留时间和两项金额。 */
export function ApartmentExit({
  id,
  contract,
  close,
}: {
  id: string;
  contract: string;
  close: () => void;
}) {
  const { label } = useScope();
  const query = useRead(id, ['exitImpact', contract], (r) =>
    masterLeasesControllerPreviewExit(contract, r),
  );
  const [step, go] = useState(0);
  const [token, remember] = useState('');
  const [list, show] = useState<keyof typeof lists>();
  const [date, setDate] = useState('');
  const [income, receive] = useState('0');
  const [expense, pay] = useState('0');
  const [changed, warn] = useState(false);
  const data = query.data;
  const back = () => (step ? go(step - 1) : close());
  if (!data || query.error)
    return (
      <Drawer title="退出经营" onBack={close} onClose={close}>
        {query.error ? (
          <Notice error={query.error} retry={() => void query.refetch()} />
        ) : (
          <LoadingState>核对影响中…</LoadingState>
        )}
      </Drawer>
    );
  const leases = data.leases;
  const sum = (key: 'arrears' | 'deposit' | 'prepaid') =>
    money(leases.reduce((n, l) => n + l[key], 0));
  const rows =
    list === 'leases'
      ? leases
      : leases.filter((l) => l.arrears || l.deposit || l.prepaid);
  if (list)
    return (
      <Drawer
        title={lists[list]}
        grouped
        onBack={() => show(undefined)}
        onClose={close}
      >
        {rows.map((l) => (
          <Card stack key={l.id}>
            <h3>
              {l.room} · {l.ref}
            </h3>
            {list === 'leases' ? (
              <>
                <Info label="租期">
                  {l.start} 至 {l.end ?? '长期'}
                </Info>
                <small>
                  {l.start > today()
                    ? '待入住'
                    : l.end && l.end < today()
                      ? '到期仍占房'
                      : '在租中'}{' '}
                  {l.checkout && ' · 退房 ' + l.checkout}{' '}
                  {l.transfer && ' · 换房 ' + l.transfer}
                </small>
              </>
            ) : (
              <>
                <Info label="未收账款">{money(l.arrears)}</Info>
                <Info label="押金余额">{money(l.deposit)}</Info>
                <Info label="预付款余额">{money(l.prepaid)}</Info>
              </>
            )}
          </Card>
        ))}
        {!rows.length && <Empty>暂无{lists[list]}</Empty>}
      </Drawer>
    );
  const impact = (
    <Card stack>
      <h3>
        {label(id)} · {contract.slice(-8)}
      </h3>
      <Info label="将结束租约">{leases.length} 份</Info>
      <Info label="将释放占用">{leases.length} 间</Info>
      <Info label="将取消计划">
        退房 {leases.filter((l) => l.checkout).length} 份 · 换房{' '}
        {data.transfers} 份
      </Info>
      <Info label="未收账款">{sum('arrears')}</Info>
      <Info label="押金余额">{sum('deposit')}</Info>
      <Info label="预付款余额">{sum('prepaid')}</Info>
    </Card>
  );
  const stale = step > 0 && token !== data.token;
  return (
    <TaskDrawer
      grouped
      title={step === 2 ? '核对退出经营' : '退出经营'}
      progress={{ steps, current: stale ? 0 : step }}
      onBack={stale ? close : back}
      onClose={close}
    >
      {step === 0 || stale ? (
        <>
          {impact}
          <p>
            整栋 {data.rooms}{' '}
            间房将停止经营，包含到期仍占房和待入住租约。保留历史账款，不自动结清。
          </p>
          {(changed || stale) && (
            <p role="alert" className="tw:text-error-fg">
              退出影响已变化，请重新核对。
            </p>
          )}
          <ActionGrid
            secondary
            items={[
              {
                id: 'leases',
                label: lists.leases,
                icon: 'Terms',
                onClick: () => show('leases'),
              },
              {
                id: 'balances',
                label: lists.balances,
                icon: 'Bill',
                onClick: () => show('balances'),
              },
            ]}
          />
          <DrawerFooter>
            <Button
              disabled={query.isFetching}
              onClick={() => {
                remember(data.token);
                warn(false);
                go(1);
              }}
            >
              下一步 · 登记收支
            </Button>
          </DrawerFooter>
        </>
      ) : step === 1 ? (
        <FormStack
          onSubmit={(ev) => {
            ev.preventDefault();
            go(2);
          }}
        >
          <h3>{label(id)}</h3>
          <DateField
            label="实际退出时间（北京时间）"
            showLabel
            name="exitedAt"
            withTime
            required
            value={date}
            onChange={setDate}
          />
          <TextInput
            label="退出结算收入（元）"
            required
            min={0}
            decimal
            value={income}
            onChange={(ev) => receive(ev.target.value)}
          />
          <TextInput
            label="退出结算支出（元）"
            required
            min={0}
            decimal
            value={expense}
            onChange={(ev) => pay(ev.target.value)}
          />
          <small>只登记实际收支，无收支填 0。</small>
          <DrawerFooter>
            <Button appearance="soft" onClick={back}>
              上一步
            </Button>
            <Button type="submit">核对退出经营</Button>
          </DrawerFooter>
        </FormStack>
      ) : (
        <>
          {impact}
          <Card stack>
            <Info label="退出时间">{date.replace('T', ' ')}</Info>
            <Info label="收入">{money(Number(income))}</Info>
            <Info label="支出">{money(Number(expense))}</Info>
            <Info label="净额">{money(Number(income) - Number(expense))}</Info>
          </Card>
          <OperatingAction
            id={id}
            title="确认整栋退出"
            confirm={
              '确认退出 ' +
              label(id) +
              '？将结束 ' +
              leases.length +
              ' 份租约，保留未结账款。'
            }
            done={close}
            run={async (_, r) => {
              try {
                return await masterLeasesControllerExit(
                  contract,
                  {
                    previewToken: token,
                    exitedAt: new Date(date + ':00+08:00').toISOString(),
                    income: Number(income),
                    expense: Number(expense),
                  },
                  r,
                );
              } catch (error) {
                if (error instanceof ApiError && error.status === 409) {
                  warn(true);
                  go(0);
                  await query.refetch();
                  return false;
                }
                throw error;
              }
            }}
          >
            <Button appearance="soft" onClick={back}>
              返回修改
            </Button>
          </OperatingAction>
        </>
      )}
    </TaskDrawer>
  );
}
