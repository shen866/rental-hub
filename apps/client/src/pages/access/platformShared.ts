import { read } from '../../lib/read';

export type Can = (grant: string) => boolean;
export const reason = (f: FormData) => read(f, 'reason');
