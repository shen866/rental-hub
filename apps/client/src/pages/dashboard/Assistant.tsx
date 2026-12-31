import { useScope } from '../../auth/useScope';
import { AssistantChat } from './AssistantChat';

export default function Assistant() {
  const { scope } = useScope();
  return <AssistantChat key={JSON.stringify(scope.queryKey)} />;
}
