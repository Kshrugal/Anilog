import { createContext } from 'react';

// Account-scoped, already loaded records for relationship badges. No per-card reads.
export const TitleLibraryContext = createContext<Record<string,any>[]>([]);
