import { useAuth } from '../../auth/AuthContext';
import { Eyebrow, ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { HomeFunctionGrid } from './HomeFunctionGrid';

export default function HomePage() {
  const { user } = useAuth();
  const { error, retry } = useRentalData();

  return (
    <div className="page home-page">
      <ListState error={error} onRetry={() => void retry()} />
      <header className="home-header">
        <div>
          <Eyebrow>YUXU · 寓序</Eyebrow>
          <h1>工作台</h1>
          <p>{user?.username ?? '管理员'}，选择一项业务开始处理</p>
        </div>
        <span className="home-brand-mark" aria-hidden="true">
          寓
        </span>
      </header>
      <HomeFunctionGrid />
    </div>
  );
}
