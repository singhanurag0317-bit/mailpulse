import type {MemberStore} from './member-store';
import {buildGoogleCalendarUrl,type ApplicationRecord,type ReminderItem} from '@mailpulse/shared';

type Table='applications'|'reminders';
async function transaction<T>(table:Table,mode:IDBTransactionMode,work:(store:IDBObjectStore,finish:(value:T)=>void)=>void){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('mailpulse-device-v1',1);
    request.onupgradeneeded=()=>{
      for(const name of ['applications','reminders'])request.result.createObjectStore(name,{keyPath:'id'});
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(Error('Device storage is unavailable.'));
  });
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(table,mode);
      let result:T;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(Error('Unable to save. Check browser storage or refresh your records.'));
      work(tx.objectStore(table),value=>{result=value;});
    });
  }finally{db.close();}
}

export const deviceStore:MemberStore={
  async list(page){
    const rows=await transaction<ApplicationRecord[]>('applications','readonly',(store,done)=>{
      const all=store.getAll();
      all.onsuccess=()=>done(all.result);
    });
    rows.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    return {applications:rows.slice(page*100,page*100+100),hasMore:rows.length>(page+1)*100};
  },
  async save(draft,record){
    return transaction<ApplicationRecord>('applications','readwrite',(store,done)=>{
      const id=record?.id||crypto.randomUUID();
      const existing=store.get(id);
      existing.onsuccess=()=>{
        if(existing.result?.updatedAt!==record?.updatedAt){store.transaction.abort();return;}
        const stamp=new Date().toISOString();
        const history=record?.history||[];
        const row={...draft,id,updatedAt:stamp,evidence:null,sourceThreadId:null,
          history:record?.status===draft.status?history:[...history,{status:draft.status,at:stamp}]};
        store.put(row);done(row);
      };
    });
  },
  async remove(record){
    await transaction<void>('applications','readwrite',(store,done)=>{
      const existing=store.get(record.id);
      existing.onsuccess=()=>{
        if(existing.result?.updatedAt!==record.updatedAt){store.transaction.abort();return;}
        store.delete(record.id);done();
      };
    });
  },
  async reminders(){
    return transaction<ReminderItem[]>('reminders','readonly',(store,done)=>{
      const all=store.getAll();
      all.onsuccess=()=>done(all.result.map(({title,id,dueAt,createdAt,completed})=>({
        title,id,dueAt,createdAt,completed,threadId:null,
        calendarUrl:buildGoogleCalendarUrl({title,date:new Date(dueAt),hasTime:true,details:'Created from MailPulse'})
      })));
    });
  },
  async add({title,dueAt}){
    await transaction<void>('reminders','readwrite',(store,done)=>{
      store.add({title,dueAt,id:crypto.randomUUID(),createdAt:new Date().toISOString(),completed:false});done();
    });
  },
  async change(id,completed){
    await transaction<void>('reminders','readwrite',(store,done)=>{
      const existing=store.get(id);
      existing.onsuccess=()=>{
        if(!existing.result){store.transaction.abort();return;}
        if(completed===undefined)store.delete(id);
        else store.put({...existing.result,completed});
        done();
      };
    });
  },
};
