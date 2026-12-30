import { businessTime } from '../../lib/today';
import { quotaLabel } from './platformLabels';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { apartmentNames } from '../../auth/apartmentNames';
import { ListEmpty, Notice } from '../../components/business';
import {
  Disclosure,
  FieldStack,
  SearchField,
  LoadingState,
} from '../../components/ui';
import { Submit } from './Submit';
import { PlatformQuota } from './PlatformQuota';
import { reason, type Can } from './platformShared';

/** 停复用携带版本，恢复后的中断记录单独核对。 */
export function PlatformApartments({ can }: { can: Can }) {
  const q = api.usePlatformControllerApartments();
  const [term, set] = useState('');
  if (!q.data)
    return q.error ? (
      <Notice error={q.error} />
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
      <SearchField label="搜索公寓、地址或所有者" value={term} onChange={set} />
      {!rows.length && (
        <ListEmpty
          message="没有匹配的公寓"
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {rows.map((a) => (
        <Disclosure
          card
          key={a.apartmentId}
          className="tw:wrap-anywhere"
          summary={
            <>
              <span>
                {display(a) + (a.suspended ? ' · 已停用' : ' · 使用中')}
              </span>
              <small className="tw:block">{a.address}</small>
            </>
          }
        >
          <p>所有者 · {a.owner}</p>
          <p>
            成员 {a.memberCount}/{quotaLabel(a.members)} · 房间 {a.roomCount}/
            {quotaLabel(a.rooms)}
          </p>
          {can('apartmentQuota') && (
            <Disclosure summary="公寓配额">
              <PlatformQuota
                scope="apartment"
                id={a.apartmentId}
                values={{ apartments: 0, members: a.members, rooms: a.rooms }}
              />
            </Disclosure>
          )}
          {can(a.suspended ? 'restore' : 'suspend') && (
            <Disclosure summary="经营访问权限">
              <Submit
                reason
                label={a.suspended ? '恢复公寓' : '停用公寓'}
                confirm={
                  '确认' +
                  (a.suspended ? '恢复' : '停用') +
                  '公寓「' +
                  display(a) +
                  '」的经营访问权限？'
                }
                save={(f) =>
                  api.platformControllerAccess(a.apartmentId, {
                    enabled: a.suspended,
                    expectedVersion: a.accessVersion,
                    reason: reason(f),
                  })
                }
              />
            </Disclosure>
          )}
          {a.breaks.map((b) => (
            <div key={b.accessVersion}>
              中断 {businessTime(b.suspendedAt)} 至{' '}
              {b.restoredAt ? businessTime(b.restoredAt) : '尚未恢复'}
              {b.confirmed
                ? ' · 已核对'
                : can('restore') && (
                    <Submit
                      reason
                      label="确认补跑核对"
                      confirm="已核对中断期间的业务数据？"
                      save={(f) =>
                        api.platformControllerConfirmBreak(
                          a.apartmentId,
                          b.accessVersion,
                          { reason: reason(f) },
                        )
                      }
                    />
                  )}
            </div>
          ))}
        </Disclosure>
      ))}
    </FieldStack>
  );
}
