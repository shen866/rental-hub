import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import type { Can } from './platformShared';
import { PlatformQuota } from './PlatformQuota';

export function PlatformDefaults({ can }: { can: Can }) {
  const q = api.usePlatformControllerDefaults();
  const d = q.data?.data;
  return !d ? (
    <Notice error={q.error} message={q.error ? undefined : '正在读取配额…'} />
  ) : can('defaults') ? (
    <PlatformQuota values={d} scope="defaults" />
  ) : (
    <p>
      公寓 {d.apartments} · 成员 {d.members} · 房间 {d.rooms}
    </p>
  );
}
