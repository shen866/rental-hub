import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import profileStyles from './ProfileHeader.module.css';

/** 个人中心集中展示当前账号、所属组织与角色。 */
export default function ProfileHeader() {
  const { user } = useAuth();
  const setup = useSetupControllerGetStatus();
  const organization = setup.data?.data.organizationName;
  return (
    <header className={profileStyles.profileHeader}>
      <div className={profileStyles.profileIdentity}>
        <span className={profileStyles.avatar}>
          {user?.username?.slice(0, 1) ?? '用'}
        </span>
        <div>
          <div className={profileStyles.profileName}>
            <h1>{user?.username ?? '当前用户'}</h1>
            <span>{user?.role?.name ?? '未配置角色'}</span>
          </div>
          {organization && <p>{organization}</p>}
        </div>
      </div>
    </header>
  );
}
