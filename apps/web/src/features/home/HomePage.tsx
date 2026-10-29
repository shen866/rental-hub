import { Avatar } from 'antd-mobile';
import { useAuth } from '../../auth/AuthContext';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { HomeFunctionGrid } from './HomeFunctionGrid';

export default function HomePage() {
  const { user } = useAuth();
  const { error, retry } = useRentalData();
  const username = user?.username ?? '管理员';

  return (
    <div className="page home-page">
      <ListState error={error} onRetry={() => void retry()} />
      <header className="home-header">
        <Avatar
          className="home-avatar"
          src=""
          fallback={
            <span className="home-avatar-fallback">{username.slice(0, 1)}</span>
          }
          alt={`${username}的头像`}
        />
        <strong className="home-username">{username}</strong>
      </header>
      <HomeFunctionGrid />
    </div>
  );
}
