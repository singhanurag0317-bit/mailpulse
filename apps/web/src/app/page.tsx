import { redirect } from 'next/navigation';
import {
  ArrowRight, Bell, BriefcaseBusiness, CalendarClock, ChevronDown, Inbox,
  Layers, Mail, Menu, Play, Search,
} from 'lucide-react';
import Image from 'next/image';
import styles from './landing.module.css';

export const metadata = {
  title: 'MailPulse — Your inbox, wherever you are.',
  description: 'See your Gmail accounts together, track applications and set reminders. Explore MailPulse with a sample inbox.',
};

const examples = [
  ['Avery Chen', 'alex', 'Interview invitation', '9:41'],
  ['Northstar Design', 'work', 'Project brief and timeline', '9:18'],
  ['Maya Patel', 'campus', 'Team review notes', '8:55'],
  ['Studio Weekly', 'studio', 'Your design digest', '8:24'],
];

const features = [
  [Inbox, 'One inbox', 'Read and reply across Gmail accounts. Each conversation shows which address received it.'],
  [BriefcaseBusiness, 'Application tracker', 'Save an opportunity from an email and follow it from application to interview.'],
  [CalendarClock, 'Follow-up reminders', 'Set a reminder on a conversation so you can return to it when a reply is due.'],
] as const;

function Brand() {
  return <span className={styles.brand}><Mail size={34} aria-hidden="true"/>MailPulse</span>;
}

function PhonePreview() {
  return (
    <div className={styles.phone} aria-hidden="true">
      <div className={styles.phoneBar}><Brand/><Search size={18}/><Menu size={18}/></div>
      <div className={styles.phoneBody}>
        <div className={styles.row}><strong>Inbox</strong><span>Compose</span></div>
        <div className={styles.account}><Layers size={18}/>All accounts · 4<ChevronDown size={16}/></div>
        <div className={styles.tabs}><b>All</b>Unread<span>Files</span></div>
        {examples.map(([sender, inbox, subject, time]) => (
          <div key={inbox} className={styles.message}>
            <span>{sender[0]}</span>
            <div><b>{sender}</b><small>{inbox}@example.com</small></div>
            <small>{time} AM</small>
            <p>{subject}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const staging = process.env.MAILPULSE_DEMO_ONLY === '1';
const registration = staging && process.env.MAILPULSE_REGISTRATION==='enabled';
const beta = !staging && process.env.MAILPULSE_MEMBER_BETA === 'enabled' && !!process.env.MAILPULSE_MEMBER_URL && !!process.env.MAILPULSE_MEMBER_PUBLISHABLE_KEY;
const signIn = registration?'/workspace/?signin=1':staging?'/workspace/':beta?'/beta':'/inbox';
function MobileLink() {
  if(staging)return null;
  return (
    <a className={styles.qr} href="#mobile">
      <Image src={beta?"/member-qr.svg":"/mobile-qr.svg"} alt="" width={82} height={82} unoptimized/>
      <span><b>{beta?'App for mobile':'MailPulse for Android'}</b><small>Scan for mobile access</small></span>
    </a>
  );
}

type Query = Record<string, string | string[] | undefined>;

export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  // Preserve existing Gmail callback and Android account-management links.
  const query = await searchParams;
  const legacy = new URLSearchParams();
  for (const key of ['oauth', 'accounts']) {
    const value = query[key];
    if (typeof value === 'string') legacy.set(key, value);
  }
  if (!staging && legacy.size) redirect('/inbox?' + legacy.toString());

  return (
    <div className={styles.landing}>
      <header id="home">
        <nav className={styles.wrap} aria-label="Main navigation">
          <a href="#home"><Brand/></a>
          <a href="#features">Features</a>
          <a href="#mobile">Mobile app</a>
          <a href="/privacy">Privacy</a>
          <a className={styles.signin} href={signIn}>{staging?"Open workspace":"Sign in"} <ArrowRight size={15}/></a>
          <details className={styles.menu}>
            <summary aria-label="Menu"><Menu size={24}/></summary>
            <div>
              <a href="#features">Features</a><a href="#mobile">Mobile app</a>
              <a href="/privacy">Privacy</a><a href="/demo">Explore demo</a><a href={signIn}>{staging?"Open workspace":"Sign in"}</a>
            </div>
          </details>
        </nav>
      </header>
      <main>
        <div className={styles.hero}>
          <div className={styles.wrap}>
            <div className={styles.copy}>
              <h1>Your inbox,<br/>wherever<br/>you are.</h1>
              <p> {registration?'Track applications and reminders across devices with your own account. You can also work in this browser without signing in.':staging?'Review job emails, track applications and plan follow-ups in this browser. No account needed. Gmail sign-in is off.':'Start on your laptop. Pick up on your phone with the same inbox, reminders and applications.'}</p>
              <div className={styles.desktopActions}>
                <a className={styles.primary} href={beta||staging?signIn:"#start"}>Get started <ArrowRight size={18}/></a>
                <a className={styles.secondary} href="/demo"><Play size={15}/> Explore demo</a>
              </div>
              <div className={styles.phoneActions}>
                <a className={styles.primary} href={beta||staging?signIn:"#mobile"}>{staging?"Open mobile app":beta?"Install mobile app":"Get the Android app"} <ArrowRight size={17}/></a>
                <a className={styles.secondary} href={staging?"/demo":beta?signIn:"#start"}>{staging?"Explore demo":"Continue in browser"} <ArrowRight size={16}/></a>
              </div>
              <MobileLink/>
            </div>
            <PhonePreview/>
          </div>
        </div>
        <div className={styles.wrap}>
          <section id="features" className={styles.features}>
            <h2>What you can do with MailPulse</h2>
            <div> {(staging?[
              [Inbox,'Email review','Paste a job update to find important dates and suggested next steps.'],
              [BriefcaseBusiness,'Application tracker','Record your progress from application to offer and export a CSV.'],
              [CalendarClock,'Follow-up reminders','Set a reminder and see what’s due when you open MailPulse.'],
            ] as const:beta?[
              [Inbox,'Your inbox','Read and search your own Gmail messages with optional read-only access.'],
              [BriefcaseBusiness,'Application tracker','Keep your applications and interview stages in one place.'],
              [CalendarClock,'Follow-up reminders','Set private reminders and check them in your workspace.'],
            ] as const:features).map(([Icon, title, body]) => (
              <article key={title}><Icon size={24}/><h3>{title}</h3><p>{body}</p></article>
            ))}</div>
          </section>
          <section id="mobile" className={styles.info}>
            <div>
              <Bell size={24}/>
              {staging?<><h2>App for mobile</h2>
              <p>Open the workspace on your phone and add it to your home screen. {registration?'Sign in to see your saved applications.':'Each browser keeps its own records.'}</p>
              <a href={signIn}>Open workspace <ArrowRight size={16}/></a></>:beta?<><h2>App for mobile</h2>
              <p>Open the beta on Android or iPhone and choose Install MailPulse on your phone. You can also keep using the browser.</p>
              <a href="/beta">Open the beta <ArrowRight size={16}/></a></>:<><h2>MailPulse for Android</h2>
              <p>The Android app is in private testing. Public downloads aren’t available yet. You can explore the demo in your phone’s browser on Android or iPhone.</p>
              <a href="/demo">Explore demo <ArrowRight size={16}/></a></>}
            </div>
            <MobileLink/>
          </section>
          <section id="start" className={styles.info}>
            <div>
              <h2>Get started</h2>
              {beta?<p>Sign in with Google for your own tracker and reminders. Connect one Gmail account for read-only access.</p>:<p>Try the sample inbox without connecting Gmail.  {registration?'Sign in for access across devices, or choose local storage.':staging?'Your workspace is saved locally. Use a personal device.':'The live inbox is currently reserved for the owner and requires an access key.'}</p>}
            </div>
            <div className={styles.actions}>
              <a className={styles.primary} href="/demo"><Play size={15}/> Explore demo</a>
              <a className={styles.secondary} href={signIn}>{staging?"Open workspace":"Sign in"} <ArrowRight size={16}/></a>
            </div>
          </section>
          <footer>
            <a href="#home"><Brand/></a>
            <a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a>
          </footer>
        </div>
      </main>
    </div>
  );
}
