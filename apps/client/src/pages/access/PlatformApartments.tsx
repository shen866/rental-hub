import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Disclosure, FieldStack } from '../../components/ui';
import { Submit } from './Submit';
import { PlatformQuota } from './PlatformQuota';
import { reason, type Can } from './platformShared';

/** 停复用携带版本，恢复后的中断记录单独核对。 */
export function PlatformApartments({ can }: { can: Can }) {
  const q = api.usePlatformControllerApartments();
  if (!q.data)
    return (
      <Notice error={q.error} message={q.error ? undefined : '正在读取公寓…'} />
    );
  return (
    <FieldStack>
      {q.data.data.map((a) => (
        <Disclosure
          card
          key={a.apartmentId}
          summary={a.name + (a.suspended ? ' · 已停用' : ' · 使用中')}
        >
          <p>
            {a.address} · {a.owner}
          </p>
          <p>
            成员 {a.memberCount}/{a.members} · 房间 {a.roomCount}/{a.rooms}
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
            <Submit
              reason
              label={a.suspended ? '恢复公寓' : '停用公寓'}
              confirm={'确认变更 ' + a.name + ' 的经营访问权限？'}
              save={(f) =>
                api.platformControllerAccess(a.apartmentId, {
                  enabled: a.suspended,
                  expectedVersion: a.accessVersion,
                  reason: reason(f),
                })
              }
            />
          )}
          {a.breaks.map((b) => (
            <div key={b.accessVersion}>
              中断 {b.suspendedAt} 至 {b.restoredAt}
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
