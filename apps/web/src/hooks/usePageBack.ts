import { useLocation, useNavigate } from 'react-router-dom';

/** 返回上一条应用内历史记录；直接打开页面时跳转到指定的上级页面。 */
export default function usePageBack() {
  const location = useLocation();
  const navigate = useNavigate();
  return (fallback: string) => {
    const entry = window.history.state as { idx?: number } | null;
    if (location.key === 'default' || entry?.idx === 0) {
      void navigate(fallback, {
        replace: true,
        state: { returnToParent: true },
      });
    } else {
      void navigate(-1);
    }
  };
}
