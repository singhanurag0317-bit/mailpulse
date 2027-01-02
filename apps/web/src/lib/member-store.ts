import type { SupabaseClient } from '@supabase/supabase-js';
import { buildGoogleCalendarUrl, type ApplicationRecord, type ReminderItem } from '@mailpulse/shared';

type Draft = Pick<ApplicationRecord, 'company'|'role'|'status'|'notes'>;
type Row = Draft & Pick<ApplicationRecord,'history'|'id'> & { updated_at: string };
function application({updated_at, ...rest}: Row): ApplicationRecord {
  return {...rest, updatedAt: updated_at, evidence: null, sourceThreadId: null};
}

// RLS enforces ownership. Also constrain queries to the user who mounted this
// view so a sign-in change in another tab cannot redirect an in-flight edit.
export function memberStore(client: SupabaseClient, userId: string) {
  const columns = 'id,company,role,status,notes,history,updated_at';
  const tracker = () => client.from('member_applications');
  const reminders = () => client.from('member_reminders');
  return {
    async list(page: number) {
      const start = page * 100;
      const { data, error } = await tracker().select(columns).eq('owner_id', userId)
        .order('updated_at', {ascending:false}).order('id').range(start, start+100);
      if (error) throw new Error('Unable to load your applications. Please retry.');
      return { applications: data.slice(0,100).map(application), hasMore: data.length > 100 };
    },
    async save(draft: Draft, record?: ApplicationRecord) {
      const query = record
        ? tracker().update(draft).eq('owner_id', userId).eq('id', record.id).eq('updated_at', record.updatedAt)
        : tracker().insert({...draft, owner_id: userId});
      const {data,error} = await query.select(columns).single();
      if (error) throw new Error('Unable to save. Refresh your tracker before trying again.');
      return application(data);
    },
    async remove(record: ApplicationRecord) {
      const {error} = await tracker().delete().eq('owner_id',userId).eq('id',record.id)
        .eq('updated_at',record.updatedAt).select('id').single();
      if (error) throw new Error('Unable to delete. Refresh your tracker before trying again.');
    },
    async reminders(): Promise<ReminderItem[]> {
      const items: ReminderItem[] = [];
      for (let start=0; ; start+=100) {
        const {data,error} = await reminders().select('id,title,due_at,created_at,completed')
          .eq('owner_id',userId).order('due_at').order('id').range(start,start+99);
        if (error) throw new Error('Unable to load reminders.');
        for (const row of data) items.push({
          id:row.id, title:row.title, dueAt:row.due_at, createdAt:row.created_at, completed:row.completed, threadId:null,
          calendarUrl:buildGoogleCalendarUrl({title:row.title,date:new Date(row.due_at),hasTime:true,details:'Created from MailPulse'}),
        });
        if (data.length < 100) return items;
      }
    },
    async add({title,dueAt}: {title:string;dueAt:string}) {
      const {error} = await reminders().insert({owner_id:userId,title,due_at:dueAt}).select('id').single();
      if (error) throw new Error('Unable to create reminder.');
    },
    async change(id:string, completed?:boolean) {
      const query = completed === undefined ? reminders().delete() : reminders().update({completed});
      const {error} = await query.eq('owner_id',userId).eq('id',id).select('id').single();
      if (error) throw new Error('Unable to update reminder.');
    },
  };
}
export type MemberStore = ReturnType<typeof memberStore>;
