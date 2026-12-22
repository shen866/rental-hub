import { read } from '../../lib/operations';

export type Can = (grant: string) => boolean;
export const reason = (f: FormData) => read(f, 'reason');
