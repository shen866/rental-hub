import { Button, Result } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';

/** 未匹配到业务路由时，提供返回工作台的入口。 */
export default function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <main className="max-w-155 my-[clamp(var(--space-16),5vh,64px)] mx-auto px-(--page-gutter)">
      <Result
        status="info"
        title={<h1>页面不存在</h1>}
        description={
          <Button
            size="small"
            color="primary"
            fill="none"
            onClick={() => void navigate('/dashboard')}
          >
            返回工作台
          </Button>
        }
      />
    </main>
  );
}
