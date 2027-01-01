import {Local} from './local';
import {MemberWorkspace} from '../beta/workspace';
export const metadata={title:'My workspace | MailPulse',icons:{apple:'/icon-192.png'}};
export const dynamic='force-dynamic';
export default function Workspace(){
  const key=process.env.MAILPULSE_PUBLIC_MEMBER_KEY;
  if(process.env.MAILPULSE_DEMO_ONLY==='1'&&process.env.MAILPULSE_REGISTRATION==='enabled'&&key&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)){
    return <MemberWorkspace url="https://quiozhzhcbfniisuegfv.supabase.co" publishableKey={key} background={false}
      publicSite gmail={process.env.MAILPULSE_PUBLIC_GMAIL==='enabled'}/>;
  }
  return <Local/>;
}
