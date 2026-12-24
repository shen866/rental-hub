import { tenantsControllerRemove } from '@rental-hub/api-client';
import { DeleteRecord } from '../../../components/business';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { tenantsControllerUpdate } from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { ContactFields } from '../../../components/business/ContactFields';
import { createPortal } from 'react-dom';
import { useScope } from '../../../auth/useScope';
import { OperationError } from '../../../components/business';
import {
  DrawerFooter,
  Disclosure,
  Grid,
  ActionGrid,
  type Action,
  Card,
  Drawer,
  Info,
  Button,
  FormStack,
  TextInput,
} from '../../../components/ui';
import { useLeaseWrite } from './useLeaseWrite';

type Task = Pick<Action, 'icon' | 'label'> & {
  render: (close: () => void) => ReactNode;
};

/** 租客页签使用当前租约的详情快照。 */
export function TenantProfile({
  removed,
  lease,
  manage,
  apartmentId,
  changed,
  loading,
}: {
  removed: () => void;
  lease: LeaseDetailResponseDto;
  manage: boolean;
  apartmentId: string;
  changed: () => Promise<void>;
  loading: boolean;
}) {
  const { label: apartmentLabel } = useScope();
  const { tenant } = lease;
  const write = useLeaseWrite(apartmentId, changed);
  const busy = write.isPending || loading;
  const [openTask, setOpenTask] = useState<string>();
  const fields = [
    ['name', '姓名'],
    ['phone', '手机号'],
    ['idNumber', '证件号码'],
    ['emergencyContact', '紧急联系人'],
    ['note', '档案备注'],
  ] as const;
  const subject =
    apartmentLabel(apartmentId) +
    ' · ' +
    tenant.name +
    ' · ' +
    lease.room.roomNo;
  const tasks: Task[] = manage
    ? [
        {
          label: '编辑档案',
          icon: 'EditS',
          render: (close) => (
            <>
              <OperationError error={write.error} />
              <FormStack
                onSubmit={(e) => {
                  e.preventDefault();
                  if (busy) return;
                  const form = new FormData(e.currentTarget);
                  const read = (k: string) => (form.get(k) as string).trim();
                  write.mutate(
                    (req) =>
                      tenantsControllerUpdate(
                        tenant.id,
                        {
                          name: read('name'),
                          phone: read('phone'),
                          idNumber: read('idNumber') || null,
                          emergencyContact: read('emergencyContact') || null,
                          note: read('note') || null,
                        },
                        req,
                      ),
                    { onSuccess: close },
                  );
                }}
              >
                <Card stack>
                  <h3>租客信息</h3>
                  <ContactFields
                    label="租客姓名"
                    name={tenant.name}
                    phone={tenant.phone}
                  />
                </Card>
                <Disclosure card open summary="补充信息（选填）">
                  <Grid columns={1}>
                    {fields.slice(2).map(([key, label]) => (
                      <TextInput
                        key={key}
                        label={label}
                        name={key}
                        defaultValue={tenant[key] ?? ''}
                      />
                    ))}
                  </Grid>
                </Disclosure>
                <DrawerFooter>
                  <Button type="submit" disabled={busy}>
                    保存租客档案
                  </Button>
                </DrawerFooter>
              </FormStack>
            </>
          ),
        },
      ]
    : [];
  const current = tasks.find((task) => task.label === openTask);
  const close = () => setOpenTask(undefined);
  return (
    <>
      <Card>
        {fields.map(([key, label]) => (
          <Info key={key} label={label}>
            {tenant[key] || '未填写'}
          </Info>
        ))}
      </Card>
      {manage && (
        <>
          <ActionGrid
            items={tasks.map(({ icon, label }) => ({
              id: label,
              icon,
              label,
              disabled: busy,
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
                busy={busy}
              >
                <div className="tw:grid tw:gap-md tw:wrap-anywhere">
                  <div className="tw:text-caption tw:text-secondary">
                    {subject}
                  </div>
                  {current.render(close)}
                </div>
              </Drawer>,
              document.body,
            )}
        </>
      )}
      <DeleteRecord
        apartmentId={apartmentId}
        title="删除租客"
        disabled={busy}
        subject={tenant.name + ' · ' + (tenant.phone || lease.room.roomNo)}
        target={tenant.id}
        impact="将清除该租客在本公寓的全部租约，包括其他房间、续租及换房合同，以及关联预订、抄表、账单、收付款、押金和结算记录。"
        remove={(r) => tenantsControllerRemove(tenant.id, r)}
        done={removed}
      />
    </>
  );
}
