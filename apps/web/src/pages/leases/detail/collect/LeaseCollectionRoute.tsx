import { useSearchParams } from 'react-router-dom';
import BusinessCollectionPage from './BusinessCollectionPage';
import CollectionPage from './CollectionPage';

export default function LeaseCollectionRoute() {
  const [params] = useSearchParams();
  const purpose = params.get('purpose');
  if (purpose === 'incidental' || purpose === 'keys' || purpose === 'transfer')
    return <BusinessCollectionPage key={purpose} purpose={purpose} />;
  return <CollectionPage />;
}
