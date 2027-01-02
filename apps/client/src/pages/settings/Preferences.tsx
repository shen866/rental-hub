import {
  Button,
  SettingGroup,
  LoadingState,
  SettingToggle,
  PreferenceNumber,
} from '@rental-hub/ui';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { ApartmentData } from '../apartments/ApartmentData';
import { usePreferences } from './usePreferences';

export default function Preferences({ id }: { id: string }) {
  const { can } = useScope();
  const [deleting, setDeleting] = useState(false);
  const { query: q, settings: d, save, saving } = usePreferences(id);
  if (!d)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取高级设置…</LoadingState>
    );
  return (
    <div className="tw:grid tw:grid-cols-1 tw:gap-lg">
      <SettingGroup title="出账与抄表" flush>
        <PreferenceNumber
          min={0}
          max={30}
          unit="天"
          label="提前出账"
          aria-label="提前出账天数"
          value={d.billingLeadDays}
          onSave={(billingLeadDays) => save({ billingLeadDays })}
        />
        <PreferenceNumber
          min={0}
          max={30}
          unit="天"
          label="提前提醒抄表"
          aria-label="提前提醒抄表天数"
          value={d.meterReadingReminderDays}
          onSave={(meterReadingReminderDays) =>
            save({ meterReadingReminderDays })
          }
        />
      </SettingGroup>
      <SettingGroup title="工单验收">
        <SettingToggle
          description="开启后，无维修费用的工单完工即完成。有费用或已进入待验收的工单仍需验收。"
          label="零成本维修跳过验收"

          checked={d.skipWorkOrderAcceptance}
          onChange={(skipWorkOrderAcceptance) =>
            save({ skipWorkOrderAcceptance })
          }
        />
      </SettingGroup>
      <span role="status" className="tw:sr-only">
        {saving ? '正在保存设置' : ''}
      </span>
      {can(id, 'apartment:delete') && (
        <>
          <Button
            className="tw:w-full"
            tone="danger"
            icon="Trash"
            onClick={() => setDeleting(true)}
          >
            删除公寓
          </Button>
          {deleting && (
            <ApartmentData key={id} id={id} close={() => setDeleting(false)} />
          )}
        </>
      )}
    </div>
  );
}
