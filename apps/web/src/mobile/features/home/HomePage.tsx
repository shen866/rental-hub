import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { HomeFunctionGrid } from './HomeFunctionGrid';

/** 工作台：头像与名称由全局 header 呈现，页面只承载功能入口。 */
export default function HomePage() {
  const { error, retry } = useRentalData();

  return (
    <div className="page home-page">
      <ListState error={error} onRetry={() => void retry()} />
      <HomeFunctionGrid />
    </div>
  );
}
