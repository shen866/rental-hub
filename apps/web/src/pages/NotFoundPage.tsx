import { Button, Result } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';

/** 未匹配到业务路由时，提供返回公寓列表的入口。 */
export default function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <main className="max-w-155 my-[clamp(var(--space-16),5vh,64px)] mx-auto px-(--page-gutter)">
      <Result
        className="card-frame"
        status="info"
        title={<h1>页面不存在</h1>}
        description={
          <div className="grid justify-items-center gap-3">
            <p className="supporting-text">
              链接可能已失效，请检查地址或重新选择公寓。
            </p>
            <Button
              size="middle"
              color="primary"
              fill="solid"
              onClick={() => void navigate('/', { replace: true })}
            >
              返回公寓列表
            </Button>
          </div>
        }
      />
    </main>
  );
}
