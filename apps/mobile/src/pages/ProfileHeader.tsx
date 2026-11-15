import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';

/** 个人中心集中展示当前账号、所属组织与角色。 */
export default function ProfileHeader() {
  const { user } = useAuth();
  const setup = useSetupControllerGetStatus();
  const organization = setup.data?.data.organizationName;
  return (
    <header className="profile-header">
      <div className="profile-heading">
        <h1>我的</h1>
      </div>
      <div className="profile-identity">
        <span className="avatar">{user?.username?.slice(0, 1) ?? '用'}</span>
        <div>
          <h2>{user?.username ?? '当前用户'}</h2>
          {organization && <p>{organization}</p>}
          {user?.phone && <p>{user.phone}</p>}
          <span>{user?.role?.name ?? '未配置角色'}</span>
        </div>
      </div>
    </header>
  );
}
