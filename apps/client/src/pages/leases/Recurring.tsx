import {
  leaseChargesControllerCreate,
  leaseChargesControllerStop,
  leaseChargesControllerSummary,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  DrawerFooter,
  ActionGrid,
  type Action,
  Button,
  Drawer,
  FormStack,
  Info,
  Choice,
  FormItem,
  Note,
  useConfirmation,
  useDrawerBusy,
  useSuccess,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read, useRead } from '../../lib/operations';

import { MonthlyFees } from './MonthlyFees';
type Task = Pick<Action, 'icon' | 'label'> & {
  render: (close: () => void) => ReactNode;
};

/** 合同内费用随条款展示，合同外服务按月开通、停用。 */
export default function Recurring({
  lease,
  apartmentId,
  today,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  today: string;
}) {
  const { scope, can, label } = useScope();
  const ask = useConfirmation();
  const { id } = lease;
  const manage = lease.canSettle && can(apartmentId, 'bill:manage');
  const [openTask, setOpenTask] = useState<string>();
  const startDate =
    today < lease.startDate.slice(0, 10) ? lease.startDate.slice(0, 10) : today;
  const query = useRead(
    apartmentId,
    ['lease-fees', id],
    (r) => leaseChargesControllerSummary(id, r),
    can(apartmentId, 'bill:view'),
  );
  const success = useSuccess();
  const save = useMutation({
    mutationFn: async (input: FormData | string) => {
      const { request } = await scope.enter(apartmentId);
      if (typeof input === 'string')
        await leaseChargesControllerStop(
          id,
          input,
          { stopDate: today },
          request,
        );
      else
        await leaseChargesControllerCreate(
          id,
          {
            name: read(input, 'name'),
            monthlyAmount: Number(input.get('amount')),
            startDate,
          },
          request,
        );
    },
    onSuccess: async () => {
      success('约定费用已更新');
      await query.refetch();
    },
  });
  useDrawerBusy(save.isPending);
  const tasks: Task[] = [];
  const charges = query.data?.charges ?? [];
  const active = charges.filter((c) => !c.stopDate);
  const fees = lease.effectiveFees ?? lease.fees;
  if (manage && query.data) {
    tasks.push({
      label: '新增费用',
      icon: 'Extra',
      render: (close) => (
        <>
          <OperationError error={save.error} />
          <FormStack
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (save.isPending) return;
              const data = new FormData(form);
              void ask(
                read(data, 'name') +
                  ' · 每月 ' +
                  money(Number(data.get('amount'))) +
                  '，确认增加约定费用？',
                { title: '核对费用', action: '确认增加' },
              ).then((ok) => {
                if (ok && form.isConnected)
                  save.mutate(data, { onSuccess: close });
              });
            }}
          >
            <MonthlyFees
              rows={[
                { key: 'charge', nameField: 'name', amountField: 'amount' },
              ]}
              hint={'可自定义费用名称，' + startDate + ' 起生效。'}
            />
            <DrawerFooter>
              <Button type="submit" disabled={save.isPending}>
                增加约定费用
              </Button>
            </DrawerFooter>
          </FormStack>
        </>
      ),
    });
    if (active.length)
      tasks.push({
        label: '停用费用',
        icon: 'Cancel',
        render: (close) => (
          <>
            <OperationError error={save.error} />
            <FormStack
              onSubmit={(e) => {
                e.preventDefault();
                const selected = read(new FormData(e.currentTarget), 'charge');
                const charge = active.find((c) => c.id === selected);
                if (!charge || save.isPending) return;
                void ask('确认停用 ' + charge.name + '？已出账金额不变。').then(
                  (ok) => {
                    if (ok) save.mutate(charge.id, { onSuccess: close });
                  },
                );
              }}
            >
              <FormItem label="选择费用">
                <Choice
                  label="选择费用"
                  name="charge"
                  required
                  defaultValue=""
                  options={[
                    { value: '', label: '请选择要停用的费用', disabled: true },
                    ...active.map((c) => ({
                      value: c.id,
                      label: c.name + ' · ' + money(c.monthlyAmount) + ' / 月',
                    })),
                  ]}
                />
              </FormItem>
              <DrawerFooter>
                <Button type="submit" tone="danger" disabled={save.isPending}>
                  停用费用
                </Button>
              </DrawerFooter>
            </FormStack>
          </>
        ),
      });
  }
  const current = tasks.find((task) => task.label === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {label(apartmentId)} · {lease.tenant.name} · {lease.room.roomNo} ·{' '}
      {lease.ref}
      <p>变更自下次出账起生效，不影响已出账金额。</p>
    </>
  );
  return (
    <>
      <h3>
        {lease.tenant.name} · {lease.room.roomNo} · {lease.ref}
      </h3>
      {query.isLoading && <Note>正在读取费用…</Note>}
      {fees.map((f) => (
        <Info key={f.name} label={f.name}>
          {money(f.amount)} / 期 · 合同内
        </Info>
      ))}
      {charges.map((c) => (
        <Info key={c.id} label={c.name}>
          {money(c.monthlyAmount)} / 月 {c.stopDate ? '· 已停用' : ''}
        </Info>
      ))}
      {!fees.length && query.data && !charges.length && (
        <Note>暂无约定费用</Note>
      )}
      {query.error && (
        <Notice
          error={query.error}
          busy={query.isFetching}
          retry={() => void query.refetch()}
        />
      )}
      <ActionGrid
        items={tasks.map(({ icon, label }) => ({
          id: label,
          icon,
          label,
          disabled: save.isPending,
          onClick: () => setOpenTask(label),
        }))}
      />
      {current &&
        createPortal(
          <Drawer
            grouped
            title={current.label}
            onBack={close}
            onClose={close}
            busy={save.isPending}
          >
            <div className="tw:grid tw:gap-md tw:wrap-anywhere">
              <div className="tw:text-caption tw:text-secondary">{subject}</div>
              {current.render(close)}
            </div>
          </Drawer>,
          document.body,
        )}
    </>
  );
}
