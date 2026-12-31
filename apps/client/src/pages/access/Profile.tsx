import { useAuthControllerGetProfile } from '@rental-hub/api-client';
import { useNavigate, useParams } from 'react-router-dom';
import { useEntry } from '../../auth/entry';
import { LoadingState } from '../../components/ui';
import { Notice } from '../../components/business';
import { AccountCard } from './AccountCard';
import { PersonalInfo } from './PersonalInfo';

export default function Profile({ logout }: { logout: () => void }) {
  const open = useEntry();
  const nav = useNavigate();
  const { section } = useParams();
  const profile = useAuthControllerGetProfile();
  const user = profile.data?.data;
  if (!user)
    return profile.isError ? (
      <Notice error={profile.error} retry={() => void profile.refetch()} />
    ) : (
      <LoadingState>正在读取个人信息…</LoadingState>
    );
  const exit = () => {
    sessionStorage.removeItem('operating-selection:' + user.id);
    logout();
  };
  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-[32rem] tw:pt-lg tw:md:pt-12">
      <AccountCard
        user={user}
        onEdit={() => void nav('/profile/account')}
        onBind={() => open('bind')}
        onExit={exit}
        onPassword={() => open('password')}
      />
      {section === 'account' && (
        <PersonalInfo
          user={user}
          close={() => void nav('/profile', { replace: true })}
        />
      )}
    </div>
  );
}
