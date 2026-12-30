import { useLocation, useNavigate } from 'react-router-dom';

/** 仅目录点击产生来源标记。外部深链接和模块内操作沿用各自的退出逻辑。 */
export function useDirectoryReturn(): (() => void) | undefined {
  const { state } = useLocation() as {
    state: { fromDirectory?: boolean } | null;
  };
  const navigate = useNavigate();
  return state?.fromDirectory === true ? () => void navigate(-1) : undefined;
}
