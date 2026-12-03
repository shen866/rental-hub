import { Button, Result } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import layout from '../styles/layout.module.css';

/** 未匹配到业务路由时，提供返回工作台的入口。 */
export default function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <main className={layout.setupPage}>
      <Result
        status="info"
        title={<h1>页面不存在</h1>}
        description={
          <Button
            size="small"
            color="primary"
            fill="none"
            onClick={() => void navigate('/')}
          >
            返回工作台
          </Button>
        }
      />
    </main>
  );
}
