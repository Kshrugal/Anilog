import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import type { restorePlan } from './library-care';

type Rows=ReturnType<typeof restorePlan>['entries'];

// Check existence in the same transaction as creation, even after a long review.
// Chunks are bounded so retrying a connection failure never rewrites earlier work.
export async function restoreMissing(db:Firestore,appId:string,uid:string,rows:Rows,guard:()=>void,progress:(created:number,checked:number)=>void) {
  let created=0;
  const root='artifacts/'+appId;
  for(let i=0;i<rows.length;i+=25) {
    guard();
    const batch=rows.slice(i,i+25);
    const added=await runTransaction(db,async tx=>{
      guard();
      const refs=batch.map(row=>doc(db,row.game?root+'/privateUsers/'+uid+'/journal':root+'/public/data/users/'+uid+'/animeList',row.id));
      const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
      guard();
      let count=0;
      snapshots.forEach((snap,index)=>{
        if(snap.exists()) return;
        tx.set(refs[index],{...batch[index].data,updatedAt:Date.now()});
        count++;
      });
      return count;
    });
    created+=added;
    progress(created,i+batch.length);
  }
  return created;
}
