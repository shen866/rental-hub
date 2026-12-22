import { Link, type LinkProps } from 'react-router-dom';
import { optionClasses } from '../../components/ui/styles';

export function OptionLink(props: LinkProps) {
  return <Link className={optionClasses} {...props} />;
}
