import React, { useEffect, useState } from 'react';
import { Alert, Share, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { applicationCsv } from './mailbox';
import { APPLICATION_STATUSES, ApplicationCandidate, ApplicationRecord, ApplicationStatus, fetchApplications, removeApplication, saveApplication } from './api';
import { ThemeColors, formatRelativeTime } from './theme';

type Props = { c: ThemeColors; candidate: ApplicationCandidate | null; clear: () => void; followUp: (title: string) => void };

export function ApplicationsPanel({c, candidate, clear, followUp}: Props) {
  const [items,setItems] = useState<ApplicationRecord[]>([]);
  const [query,setQuery] = useState('');
  const [edit,setEdit] = useState<ApplicationRecord>();
  const [form,setForm] = useState(!!candidate);
  const [company,setCompany] = useState('');
  const [role,setRole] = useState('');
  const [notes,setNotes] = useState('');
  const [status,setStatus] = useState<ApplicationStatus | null>(null);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [reload,setReload] = useState(0);
  const message = (e: unknown) => e instanceof Error ? e.message : 'Tracker unavailable';
  useEffect(()=>{
    let cancelled = false;
    async function load() {
      setBusy(true); setError('');
      const rows: ApplicationRecord[] = [];
      for (let page=0; !cancelled; page++) {
        const result = await fetchApplications(page);
        rows.push(...result.applications);
        if (!result.hasMore) break;
      }
      if (!cancelled) setItems(rows);
    }
    void load().catch(e=>{if(!cancelled)setError(message(e));}).finally(()=>{if(!cancelled)setBusy(false);});
    return ()=>{cancelled=true;};
  },[reload]);
  function start(row?: ApplicationRecord) {
    setEdit(row); setCompany(row?.company || ''); setRole(row?.role || '');
    setNotes(row?.notes || ''); setStatus(row?.status || null); setForm(true);
  }
  function close(){ setForm(false); clear(); setEdit(undefined); }
  async function save(){
    if (!company.trim() || !role.trim() || !status) return Alert.alert('Enter company, role and status.');
    setBusy(true);
    try {
      const row=await saveApplication({company,role,status,notes},edit,candidate?.sourceId);
      setItems(prev=>[row,...prev.filter(r=>r.id!==row.id)]); setQuery(''); close();
    } catch(e){Alert.alert('Could not save',message(e));} finally {setBusy(false);}
  }
  async function remove(row: ApplicationRecord){
    setBusy(true);
    try { await removeApplication(row); setItems(prev=>prev.filter(r=>r.id!==row.id)); close(); }
    catch(e){Alert.alert('Could not remove', message(e));} finally {setBusy(false);}
  }
  const input = {borderWidth:1,borderColor:c.control,borderRadius:13,color:c.ink,padding:12,fontSize:16,minHeight:46};
  const title = {color:c.ink,fontSize:30,letterSpacing:-0.8,fontWeight:'700' as const};
  const meta = {color:c.muted,fontSize:14,lineHeight:21};
  const rowStyle = {flexDirection:'row' as const,flexWrap:'wrap' as const,gap:8,alignItems:'center' as const};
  const button = (label:string, press:()=>void, active=false) =>
    <Pressable key={label} accessibilityRole="button" disabled={busy} onPress={press}
      style={{borderRadius:13,borderWidth:1,borderColor:active?c.accent:c.control,backgroundColor:active?c.accent:c.panel,paddingHorizontal:13,minHeight:44,justifyContent:'center'}}>
      <Text style={{fontWeight:'600',fontSize:14,color:active?c.accentText:c.accent}}>{label}</Text>
    </Pressable>;
  const duplicate = candidate && items.find(r=>r.sourceThreadId===candidate.sourceId);
  const visible = items.filter(r=>[r.company,r.role,r.status,r.notes].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
  async function shareVisible() {
    try { await Share.share({ title: 'MailPulse applications', message: applicationCsv(visible) }); }
    catch { Alert.alert('Could not share these records. Try a smaller selection.'); }
  }
  return <ScrollView key={form?'edit':'list'} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12}}>
    <Text style={title}>{form ? edit?'Edit application':'New application' : 'Applications'}</Text>
    {busy && <Text style={meta}>Updating tracker…</Text>}
    {!!error && <View><Text style={{color:c.danger}}>{error}</Text>{button('Retry',()=>setReload(n=>n+1))}</View>}
    {form ? <>
      {candidate && <View style={{backgroundColor:c.accentSoft,padding:14,borderRadius:16,gap:6}}>
        <Text style={{color:c.ink,fontWeight:'600'}}>{candidate.subject}</Text>
        <Text style={meta}>{candidate.evidence}</Text>
        <Text style={{color:c.ink}}>{candidate.suggestedStatus ? 'Suggested status · '+candidate.suggestedStatus : 'Check the email before selecting a status.'}</Text>
        {duplicate && button('Already tracked · Open record',()=>{clear();start(duplicate);})}
      </View>}
      <TextInput placeholder="Company" placeholderTextColor={c.muted} style={input} value={company} maxLength={120} onChangeText={setCompany}/>
      <TextInput placeholder="Role" placeholderTextColor={c.muted} style={input} value={role} maxLength={160} onChangeText={setRole}/>
      <Text style={meta}>Confirm status</Text>
      <View style={rowStyle}>{APPLICATION_STATUSES.map(s=>button(s,()=>setStatus(s),status===s))}</View>
      <TextInput multiline placeholder="Notes" placeholderTextColor={c.muted} style={input} value={notes} maxLength={2000} onChangeText={setNotes}/>
      <View style={rowStyle}>{!duplicate && button('Save',save,true)}{button('Cancel',close)}
        {edit && button('Delete',()=>Alert.alert('Delete application?',edit.company,[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void remove(edit)}]))}
      </View>
      {edit?.history.map((h,i)=><Text key={i} style={meta}>{h.status} · {formatRelativeTime(h.at)}</Text>)}
    </> : <>
      <View style={rowStyle}>{button('Add application',()=>start(),true)}{button('Refresh',()=>setReload(n=>n+1))}
        {!!visible.length && !error && button('Share CSV',shareVisible)}
      </View>
      <TextInput placeholder="Search company, role or status" placeholderTextColor={c.muted} style={input} value={query} onChangeText={setQuery}/>
      {!busy && !error && <Text style={meta}>{visible.length} applications · All accounts</Text>}
      {visible.map(r=><View key={r.id} style={{padding:16,gap:8,borderWidth:1,borderColor:c.line,borderRadius:14,backgroundColor:c.panel}}>
        <Text style={[title,{fontSize:19}]}>{r.company}</Text><Text style={meta}>{r.role}</Text>
        <Text style={{color:c.accent,fontWeight:'700'}}>{r.status} · {formatRelativeTime(r.updatedAt)}</Text>
        {!!r.notes && <Text style={meta}>{r.notes}</Text>}
        <View style={rowStyle}>{button('Edit',()=>start(r))}{button('Follow up',()=>followUp('Follow up with '+r.company+' · '+r.role))}</View>
      </View>)}
    </>}
  </ScrollView>;
}
