import { useLocation, useNavigate } from 'react-router-dom';
import { useBusinessNavigate } from '../lib/businessRoutes';

type Entry = { idx?: number; homeIndex?: number; homePath?: string };

/** 返回原来的列表记录，避免切换公寓后浏览器又退回旧公寓。 */
export function useApartmentHome() {
  const navigate = useNavigate();
  return (path: string) => {
    const entry = window.history.state as Entry | null;
    const distance = (entry?.idx ?? 0) - (entry?.homeIndex ?? 0);
    if (entry?.homePath === path && distance > 0) void navigate(-distance);
    else void navigate(path, { replace: true });
  };
}

/** 有来源时逐层退回，直接打开或已退至历史起点时按路由层级替换。 */
export default function usePageBack() {
  const location = useLocation();
  const navigate = useBusinessNavigate();
  return (fallback: string) => {
    const entry = window.history.state as Entry | null;
    if (location.key === 'default' || !entry?.idx) {
      void navigate(fallback, {
        replace: true,
        state: { returnToParent: true },
      });
    } else {
      void navigate(-1);
    }
  };
}
