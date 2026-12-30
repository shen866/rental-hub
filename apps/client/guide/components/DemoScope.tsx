import { Outlet } from 'react-router-dom';
import { useSuccess } from '../../src/components/ui/FeedbackProvider/FeedbackProvider';
import { scope } from './sample-api';
export function DemoScope() {
  const success = useSuccess();
  return <Outlet context={{ scope, refresh: () => success('已刷新示例') }} />;
}
