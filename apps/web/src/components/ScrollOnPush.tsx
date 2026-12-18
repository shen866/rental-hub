import { useLayoutEffect } from 'react';
import {
  NavigationType,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

/** 新页面从文档首屏开始，历史返回交由浏览器恢复滚动位置。 */
export default function ScrollOnPush() {
  const location = useLocation();
  const action = useNavigationType();
  useLayoutEffect(() => {
    if (action === NavigationType.Push) window.scrollTo(0, 0);
  }, [action, location.key]);
  return null;
}
