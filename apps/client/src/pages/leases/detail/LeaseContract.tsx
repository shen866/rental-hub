import { read } from '../../../lib/read';
import { type LeasePanel } from '../leasePanels';
import { clsx } from 'clsx';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { leasesControllerVoid } from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../../auth/useScope';
import {
  PendingRentChange,
  OperatingAction,
  Reason,
  OperationError,
} from '../../../components/business';
import { ActionGrid, Drawer, Flex, type Action } from '../../../components/ui';
import { money } from '../../../lib/money';
import { ContractFiles } from './ContractFiles';
import { MAX_FILES } from './contractFilesLimit';
import { UploadContract } from './UploadContract';
import { useLeaseWrite } from './useLeaseWrite';

import { LeaseTerms } from './LeaseTerms';
type TaskId =
  | `correct-${string}`
  | `cancel-${string}`
  | 'void'
  | 'upload'
  | 'landlord'
  | 'edit'
  | 'term'
  | 'deposit';
type Task = Pick<Action, 'icon' | 'label'> & {
  id: TaskId;
  render: (close: () => void) => ReactNode;
};

/** 合同信息页签使用当前租约的详情快照。 */
export function LeaseContract({
  lease,
  title,
  period,
  monthlyRent,
  openRelated,
  go,
  manage,
  active,
  info,
  apartmentId,
  changed,
  loading,
}: {
  lease: LeaseDetailResponseDto;
  title: string;
  period: string;
  monthlyRent: number;
  openRelated: (id: string) => void;
  go: (name: LeasePanel) => void;
  manage: boolean;
  active: boolean;
  info: {
    id: string;
    apartmentId: string;
    apartmentName: string;
    roomNo: string;
    tenantName: string;
  };
  apartmentId: string;
  changed: () => Promise<void>;
  loading: boolean;
}) {
  const { can, refresh } = useScope();
  const navigate = useNavigate();
  const id = lease.id;
  const { tenant } = lease;
  const [openTask, setOpenTask] = useState<TaskId>();
  const write = useLeaseWrite(apartmentId, changed);
  const busy = write.isPending || loading;
  const cycles = { MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' };
  const cycle = cycles[lease.rentCycle];
  // 服务端返回当前合同版本可调整的待生效记录，排除旧合同和已撤销的变更。
  const pending =
    active &&
    lease.rentChanges?.find((change) =>
      lease.editableRentChangeIds?.includes(change.id),
    );
  const terms = [
    ['联系电话', tenant.phone || '未填写'],
    ['租期', period],
    ['自动续住', lease.autoRenew ? '开启' : '关闭'],
    ...(pending
      ? [
          [
            '待生效变更',
            pending.effectiveDate +
              ' 起' +
              (pending.rentAmount != null
                ? ' · ' +
                  cycles[pending.rentCycle ?? lease.rentCycle] +
                  ' ' +
                  money(pending.rentAmount)
                : ' · 详见办理记录'),
          ],
        ]
      : []),
    [
      '租金支付',
      `${cycle} ${money(lease.rentAmount)} · ${lease.paymentDay} 日付`,
    ],
    [
      '水电单价',
      `水 ${money(lease.waterUnitPrice)} · 电 ${money(lease.powerUnitPrice)}`,
    ],
    ...(lease.effectiveFees ?? lease.fees).map((f) => [
      f.name,
      money(f.amount),
    ]),
    ...(lease.note ? [['备注', lease.note]] : []),
  ];
  const files = lease.contracts.filter((c) => c.side === 'TENANT');
  const landlordFiles = lease.contracts.filter((c) => c.side === 'LANDLORD');
  const seeLandlord = can(apartmentId, 'master_lease:view');
  const tasks: Task[] = [];
  if (manage && pending) {
    const legacy =
      pending.endDate !== undefined ||
      pending.depositAmount !== undefined ||
      pending.rentCycle !== undefined;
    for (const cancel of [false, true]) {
      if (legacy && !cancel) continue;
      tasks.push({
        id: cancel ? `cancel-${pending.id}` : `correct-${pending.id}`,
        label: cancel ? '撤销变更' : '更正变更',
        icon: cancel ? 'Cancel' : 'EditS',
        render: (close) => (
          <PendingRentChange
            kind="tenant"
            change={pending}
            apartmentId={apartmentId}
            contractId={id}
            cycle={lease.rentCycle}
            cancel={cancel}
            done={close}
          />
        ),
      });
    }
  }
  if (manage) {
    const addTermTask = (id: 'edit' | 'term' | 'deposit', label: string) =>
      tasks.push({
        id,
        label,
        icon: 'EditS',
        render: (close) => (
          <LeaseTerms
            mode={id}
            lease={lease}
            apartmentId={apartmentId}
            changed={changed}
            close={close}
          />
        ),
      });
    if (lease.canEdit) addTermTask('edit', '待入住更正');
    if (
      active &&
      !pending &&
      !lease.checkoutPlan &&
      !lease.plannedTransferDate
    ) {
      addTermTask('term', '调整租期与续住');
      if (can(apartmentId, 'bill:adjust'))
        addTermTask('deposit', '调整约定押金');
    }
  }
  if (
    manage &&
    seeLandlord &&
    can(apartmentId, 'master_lease:manage') &&
    landlordFiles.length < MAX_FILES
  )
    tasks.push({
      id: 'landlord',
      label: '添加房东附件',
      icon: 'Upload',
      render: (close) => (
        <UploadContract
          id={id}
          side="LANDLORD"
          apartmentId={apartmentId}
          changed={changed}
          close={close}
        />
      ),
    });
  if (manage && files.length < MAX_FILES)
    tasks.push({
      id: 'upload',
      label: '添加附件',
      icon: 'Upload',
      render: (close) => (
        <UploadContract
          side="TENANT"
          id={id}
          apartmentId={apartmentId}
          changed={changed}
          close={close}
        />
      ),
    });
  const actions: Action[] = [
    {
      id: 'fees',
      icon: 'Terms',
      label: '约定费用',
      onClick: () => go('recurring'),
    },
    {
      id: 'history',
      icon: 'History',
      label: '办理记录',
      onClick: () => go('history'),
    },
    {
      id: 'tenant',
      icon: 'User',
      label: '租客档案',
      onClick: () => go('tenant'),
    },
  ];
  if (manage && active) {
    actions.unshift({
      id: 'change',
      icon: 'EditS',
      label: '协商变更',
      primary: true,
      disabled: busy || !!pending,
      onClick: () => go('amend'),
    });
  }
  if (can(apartmentId, 'bill:view')) {
    actions.push({
      id: 'bills',
      icon: 'Bill',
      label: '查看账单',
      onClick: () =>
        void navigate('/bills', { state: { ...info, leaseId: id } }),
    });
  }
  if (can(apartmentId, 'contract:void') && lease.canVoid)
    tasks.push({
      id: 'void',
      icon: 'Cancel',
      label: '作废合同',
      render: (close) => (
        <OperatingAction
          id={apartmentId}
          title="确认作废"
          confirm="确认作废本合同并释放房间？已核销首款的合同不可作废。"
          run={(f, req) =>
            leasesControllerVoid(id, { reason: read(f, 'reason') }, req)
          }
          done={() => {
            close();
            refresh();
          }}
        >
          <Reason />
        </OperatingAction>
      ),
    });
  const current = tasks.find((task) => task.id === openTask);
  const close = () => setOpenTask(undefined);
  const subject =
    title + ' · ' + (tenant.name ?? '未登记姓名') + ' · ' + lease.ref;
  return (
    <Flex direction="column" gap="card-gap">
      <OperationError error={write.error} />
      <section
        data-drawer-surface=""
        className={clsx(
          'tw:bg-lease tw:rounded-card tw:shadow-card',
          'tw:text-inverse tw:wrap-anywhere tw:tabular-nums',
          'tw:p-card-pad',
        )}
      >
        <Flex align="center" justify="space-between" gap="sm" wrap>
          <h2 className="tw:text-xl tw:font-semibold tw:wrap-anywhere">
            {tenant.name ?? '未登记姓名'}
          </h2>
          <span className="tw:text-caption tw:text-inverse/85">
            {lease.ref}
          </span>
        </Flex>
        <p className="tw:text-inverse/85 tw:text-caption tw:wrap-anywhere">
          {title}
        </p>
        <dl className="tw:grid tw:grid-cols-2 tw:gap-sm tw:py-md tw:my-md tw:border-y tw:border-inverse/20">
          <div>
            <dt className="tw:text-caption tw:text-inverse/85">当前月租</dt>
            <dd className="tw:m-0 tw:text-lg tw:font-semibold">
              {money(monthlyRent)}
            </dd>
          </div>
          <div>
            <dt className="tw:text-caption tw:text-inverse/85">约定押金</dt>
            <dd className="tw:m-0 tw:text-lg tw:font-semibold">
              {money(lease.depositAmount)}
            </dd>
          </div>
        </dl>
        <dl className="tw:grid tw:gap-sm">
          {terms.map(([label, value], index) => (
            <div
              key={index}
              className="tw:flex tw:justify-between tw:gap-md tw:items-baseline"
            >
              <dt className="tw:text-caption tw:text-inverse/85 tw:max-w-1/3 tw:shrink-0">
                {label}
              </dt>
              <dd className="tw:m-0 tw:text-right tw:whitespace-pre-wrap">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <ContractFiles
        key={id}
        lease={lease}
        openRelated={openRelated}
        files={files}
        apartmentId={apartmentId}
        write={write}
        busy={busy}
      />
      {seeLandlord && (
        <ContractFiles
          landlord
          lease={lease}
          openRelated={openRelated}
          files={landlordFiles}
          apartmentId={apartmentId}
          write={write}
          busy={busy}
        />
      )}
      <ActionGrid
        items={[
          ...tasks.map(({ id: taskId, icon, label }) => ({
            id: taskId,
            danger: taskId === 'void' || taskId.startsWith('cancel-'),
            icon,
            label,
            disabled: busy,
            onClick: () => setOpenTask(taskId),
          })),
          ...actions,
        ]}
      />
      {current &&
        createPortal(
          <Drawer
            title={current.label}
            onBack={close}
            onClose={close}
            busy={busy}
          >
            <div className="tw:grid tw:gap-md tw:wrap-anywhere">
              <div className="tw:text-caption tw:text-secondary">{subject}</div>
              {current.render(close)}
            </div>
          </Drawer>,
          document.body,
        )}
    </Flex>
  );
}
