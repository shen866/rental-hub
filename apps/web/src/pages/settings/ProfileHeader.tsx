import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';

/** 个人中心集中展示当前账号、所属组织与角色。 */
export default function ProfileHeader() {
  const { user } = useAuth();
  const setup = useSetupControllerGetStatus();
  const organization = setup.data?.data.organizationName;
  return (
    <section className="py-6 px-5 [background:var(--summary-gradient)] [color:var(--summary-ink)] rounded-ui-summary">
      <div className="flex items-center gap-3 [&_p]:mt-1 [&_p]:text-inherit [&_p]:text-ui-meta [&>div]:min-w-0 [&>div]:[overflow-wrap:anywhere]">
        <span
          className="w-13 h-13 grid place-items-center rounded-[16px] shrink-0 text-inherit
            [background:rgb(255_255_255_/_16%)] [border:1px_solid_var(--summary-divider)] text-ui-title
            font-bold"
        >
          {user?.username?.slice(0, 1) ?? '用'}
        </span>
        <div>
          <div className="flex flex-wrap items-baseline gap-2 [&_h2]:m-0 [&_h2]:text-ui-title [&_span]:text-inherit [&_span]:text-ui-caption">
            <h2>{user?.username ?? '当前用户'}</h2>
            <span>{user?.role?.name ?? '未配置角色'}</span>
          </div>
          <p>登录账号：{user?.account ?? '—'}</p>
          {organization && <p>{organization}</p>}
        </div>
      </div>
    </section>
  );
}
