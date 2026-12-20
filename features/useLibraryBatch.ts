import { useEffect, useState, useCallback } from 'react';

const step=48;
export function useLibraryBatch(key:string) {
  const [state,set]=useState({key,count:step});
  const limit=state.key===key ? state.count : step;
  useEffect(()=>{set(prev=>prev.key===key?prev:{key,count:step});},[key]);
  const more=useCallback(()=>set({key,count:limit+step}),[key,limit]);
  return {limit,more};
}
