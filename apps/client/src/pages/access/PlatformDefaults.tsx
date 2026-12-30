import { LoadingState } from '../../components/ui';
import { quotaLabel } from './platformLabels';
import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import type { Can } from './platformShared';
import { PlatformQuota } from './PlatformQuota';

export function PlatformDefaults({ can }: { can: Can }) {
  const q = api.usePlatformControllerDefaults();
  const d = q.data?.data;
  return !d ? (
    q.error ? (
      <Notice error={q.error} />
    ) : (
      <LoadingState>正在读取配额…</LoadingState>
    )
  ) : can('defaults') ? (
    <PlatformQuota values={d} scope="defaults" />
  ) : (
    <p>
      公寓 {quotaLabel(d.apartments)} · 成员 {quotaLabel(d.members)} · 房间{' '}
      {quotaLabel(d.rooms)}
    </p>
  );
}
