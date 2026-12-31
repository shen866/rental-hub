import { SettingsHeading } from './SettingsHeading';
import { businessTime } from '@rental-hub/ui/calendar';
import { quotaLabel } from './platformLabels';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { apartmentNames } from '@rental-hub/frontend/apartmentNames';
import { ListEmpty } from '@rental-hub/frontend/ListEmpty';
import Notice from '@rental-hub/frontend/Notice';
import {
  SettingsRow,
  Tag,
  Grid,
  FieldStack,
  LoadingState,
} from '@rental-hub/ui';
import { Submit } from '@rental-hub/frontend/Submit';
import { PlatformQuota } from './PlatformQuota';
import type { Can } from './platformShared';

/** 停复用携带版本，恢复后的中断记录单独核对。 */
export function PlatformApartments({ can }: { can: Can }) {
  const q = api.usePlatformControllerApartments();
  const [term, set] = useState('');
  if (q.error || !q.data)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取公寓…</LoadingState>
    );
  const display = apartmentNames(q.data.data);
  const rows = q.data.data.filter((a) =>
    [display(a), a.address, a.owner]
      .join(' ')
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  return (
    <FieldStack>
      <SettingsHeading
        title="公寓目录"
        count={rows.length}
        search="搜索公寓、地址或所有者"
        term={term}
        setTerm={set}
      />
      {!rows.length && (
        <ListEmpty
          message="没有匹配的公寓"
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {rows.map((a) => (
        <SettingsRow
          icon="Building"
          key={a.apartmentId}
          title={a.name}
          description={
            <>
              {a.addressDetail && (
                <span className="tw:block">{a.addressDetail}</span>
              )}
              所有者 · {a.owner}
            </>
          }
          status={
            <Tag compact tone={a.suspended ? 'error' : 'success'}>
              {a.suspended ? '已停用' : '使用中'}
            </Tag>
          }
        >
          <Grid
            columns={2}
            className="tw:rounded-control tw:bg-page tw:p-md tw:tabular-nums"
          >
            <span>
              成员{' '}
              <strong>
                {a.memberCount}/{quotaLabel(a.members)}
              </strong>
            </span>
            <span>
              房间 <strong>{a.roomCount} 间</strong>
            </span>
          </Grid>
          {can('apartmentQuota') && (
            <SettingsRow inline icon="Team" title="成员上限">
              <PlatformQuota
                scope="apartment"
                id={a.apartmentId}
                values={{ apartments: 0, members: a.members, rooms: a.rooms }}
              />
            </SettingsRow>
          )}
          {can(a.suspended ? 'restore' : 'suspend') && (
            <SettingsRow inline icon="Lock" title="经营访问权限">
              <Submit
                danger={!a.suspended}
                label={a.suspended ? '恢复公寓' : '停用公寓'}
                confirm={
                  '确认' +
                  (a.suspended ? '恢复' : '停用') +
                  '公寓「' +
                  display(a) +
                  '」的经营访问权限？'
                }
                save={() =>
                  api.platformControllerAccess(a.apartmentId, {
                    enabled: a.suspended,
                    expectedVersion: a.accessVersion,
                  })
                }
              />
            </SettingsRow>
          )}
          {a.breaks.map((b) => (
            <div key={b.accessVersion}>
              中断 {businessTime(b.suspendedAt)} 至{' '}
              {b.restoredAt ? businessTime(b.restoredAt) : '尚未恢复'}
              {b.confirmed
                ? ' · 已核对'
                : can('restore') && (
                    <Submit
                      label="确认补跑核对"
                      confirm="已核对中断期间的业务数据？"
                      save={() =>
                        api.platformControllerConfirmBreak(
                          a.apartmentId,
                          b.accessVersion,
                          {},
                        )
                      }
                    />
                  )}
            </div>
          ))}
        </SettingsRow>
      ))}
    </FieldStack>
  );
}
