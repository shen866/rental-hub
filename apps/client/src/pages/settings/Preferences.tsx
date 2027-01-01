import {
  apartmentAdminControllerSettings,
  apartmentAdminControllerUpdateSettings,
} from '@rental-hub/api-client';
import { Notice, OperatingAction } from '../../components/business';
import { Button, Card, TextInput, LoadingState } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { ApartmentData } from '../apartments/ApartmentData';
import { useRead } from '../../auth/useRead';

/** 经营参数只应用于当前公寓，切换时重新读取。 */
export default function Preferences({
  id,
  onSaved,
}: {
  id: string;
  onSaved?: () => void;
}) {
  const { can } = useScope();
  const [advanced, setAdvanced] = useState(false);
  const q = useRead(id, ['settings'], (r) =>
    apartmentAdminControllerSettings(r),
  );
  const d = q.data;
  if (!d)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取经营设置…</LoadingState>
    );
  return (
    <>
      <Card stack>
        <h2>出账与工单</h2>
        <OperatingAction
          id={id}
          title="保存经营设置"
          done={onSaved}
          run={(f, r) =>
            apartmentAdminControllerUpdateSettings(
              {
                billingLeadDays: Number(read(f, 'billingLeadDays')),
                meterReadingReminderDays: Number(
                  read(f, 'meterReadingReminderDays'),
                ),
                skipWorkOrderAcceptance: f.has('skipWorkOrderAcceptance'),
              },
              r,
            )
          }
        >
          <TextInput
            label="提前出账天数"
            name="billingLeadDays"
            type="number"
            min={0}
            max={30}
            required
            defaultValue={d.billingLeadDays}
          />
          <TextInput
            label="提前提醒抄表天数"
            name="meterReadingReminderDays"
            type="number"
            min={0}
            max={30}
            required
            defaultValue={d.meterReadingReminderDays}
          />
          <TextInput
            label="零成本维修完工后跳过验收"
            name="skipWorkOrderAcceptance"
            type="checkbox"
            defaultChecked={d.skipWorkOrderAcceptance}
          />
          <small>
            开启后，维修成本为 0
            元的工单在登记完工时直接完成。有费用的工单仍需验收，已进入待验收的工单不受影响。
          </small>
        </OperatingAction>
      </Card>
      {can(id, 'apartment:delete') && (
        <>
          <Button
            appearance="plain"
            icon="Config"
            onClick={() => setAdvanced(true)}
          >
            公寓高级设置
          </Button>
          {advanced && (
            <ApartmentData id={id} close={() => setAdvanced(false)} />
          )}
        </>
      )}
    </>
  );
}
