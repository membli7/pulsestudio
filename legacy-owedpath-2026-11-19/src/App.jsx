import React, { useEffect, useRef, useState } from 'react';
import {
  base64ToBytes, createEnvelope, downloadEncryptedBundle, isEnvelope, openEnvelope, openEnvelopeWithKey, readBundleFile, sealWithKey, randomHex,
} from './lib/crypto.js';
import { apiHealth, createRemoteVault, deleteRemoteVault, pullRemoteVault, pushRemoteVault } from './lib/api.js';
import { EVIDENCE_TYPES, STAGES, dateLabel, formatAmount, makeCase, newId, relativeDate, stageFor } from './lib/domain.js';

const LOCAL_KEY = 'owedpath:workspace:v1';

const paths = {
  mark: <><path d="M7 19V5h8a6 6 0 0 1 0 12H9"/><path d="M9 11h11"/></>,
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9"/><path d="M9 20v-7h6v7"/></>,
  folder: <><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M3 10h18"/></>,
  activity: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
  route: <><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h3a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3"/><path d="m15 9 2-2 2 2"/></>,
  suitcase: <><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/></>,
  book: <><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 0 5 22z"/><path d="M5 5v17M9 6h7"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11"/><path d="m9 12 2 2 4-4"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  back: <><path d="m15 18-6-6 6-6M9 12h12"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
  note: <><path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="m21.4 4.6-9.5 9.5-4 1 1-4 9.5-9.5a2.1 2.1 0 0 1 3 3z"/></>,
  external: <><path d="M14 3h7v7M10 14 21 3"/><path d="M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/></>,
  check: <><path d="m5 12 4 4L19 6"/></>,
  chevron: <><path d="m9 18 6-6-6-6"/></>,
  close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  dots: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  globe: <><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10"/></>,
  spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  cloud: <><path d="M20 16.2A5 5 0 0 0 17 7h-1.3A7 7 0 1 0 4 16.3"/><path d="M12 12v9m-4-4 4 4 4-4"/></>,
  printer: <><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></>,
  warning: <><path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0z"/><path d="M12 9v4m0 4h.01"/></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
};

function Icon({ name = 'file', size = 18, strokeWidth = 1.7, className = '' }) {
  return <svg className={className} aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.file}</svg>;
}

function Brand({ onClick }) {
  return <a className="brand" href="#home" onClick={(event) => { event.preventDefault(); onClick?.(); }} aria-label="OwedPath home"><span className="brand-mark"><Icon name="mark" size={23} strokeWidth={2.1}/></span><span className="brand-name">OwedPath</span></a>;
}

function demoWorkspace() {
  const eventToday = '2026-11-05';
  return {
    version: 1, createdAt: '2026-11-01T10:00:00.000Z', sync: null,
    cases: [{
      id: 'demo-case-1', employer: 'Harborlight Services (fictional)', role: 'Seasonal kitchen assistant',
      route: 'Example: Philippines → United Arab Emirates', currency: 'AED', amount: 3150,
      workStart: '2026-03-01', workEnd: '2026-08-22', stage: 'followup', nextStep: 'Ask a trusted worker-support adviser what follow-up channel is appropriate.', nextDue: '2026-11-12',
      privateNote: 'This is invented sample text to show how a handoff note can look. Do not treat it as a real worker, employer, country-specific guide, or legal recommendation.',
      createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-05T14:00:00.000Z',
      events: [
        { id: 'demo-event-3', type: 'Support conversation', date: eventToday, note: 'Example only: wrote down the date and the support channel used. No real contact details are shown.' },
        { id: 'demo-event-2', type: 'Case submitted', date: '2026-10-24', note: 'Example only: kept a copy of what was sent and the receipt date.' },
        { id: 'demo-event-1', type: 'Records organized', date: '2026-10-12', note: 'Example only: grouped the schedule record and pay statement by work period.' },
      ],
      evidence: [
        { id: 'demo-proof-1', type: 'Hours, shift, or schedule record', date: '2026-08-15', reference: 'Example file name: shifts-august.pdf', note: 'Fictional reference. Original not stored by this service.' },
        { id: 'demo-proof-2', type: 'Pay statement or wage slip', date: '2026-08-20', reference: 'Example file name: payslip-august.pdf', note: 'Fictional reference. Keep original somewhere safe.' },
      ],
    }],
  };
}

function LandingMock() {
  return <div className="hero-art" aria-label="Illustration of an example private case timeline">
    <div className="art-orbit"/>
    <div className="floating-note left"><div className="note-cap">Your own record</div><div className="note-value">Dates, notes, receipts</div><div className="note-sub">In one timeline you control</div></div>
    <div className="floating-note right"><div className="note-cap">Carry it forward</div><div className="note-value" style={{display:'flex',alignItems:'center',gap:7}}><span style={{width:7,height:7,display:'inline-block',borderRadius:'50%',background:'#9eba60'}}/>Next step saved</div><div className="note-sub">No messages sent for you</div></div>
    <div className="mock-card">
      <div className="mock-top"><span className="mock-small">PRIVATE WORKSPACE · EXAMPLE</span><span className="mock-dot"/></div>
      <div className="mock-heading">The record goes with you.</div><div className="mock-caption">A clear history from work to follow-up.</div>
      <div className="mock-stat"><div className="mock-track"><span>Case timeline</span><span>3 updates</span></div><div className="mock-progress"><span/></div><div className="mock-foot">Your notes · your dates · your choice</div></div>
      <div className="mock-line"/><div className="mock-event"><span className="mock-event-dot"/><span className="mock-event-content">Response received<small>Example entry · November 5</small></span></div>
      <div className="mock-event"><span className="mock-event-dot"/><span className="mock-event-content">Case materials organized<small>Example entry · October 24</small></span></div>
    </div>
  </div>;
}

function Landing({ onCreate, onDemo, onOpenLocal, hasLocal, onImport }) {
  const fileInput = useRef(null);
  return <div className="site-shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <nav className="landing-nav" aria-label="Main navigation">
      <Brand onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}/>
      <div className="landing-nav-actions"><a className="button button-quiet button-small" href="#how">How it works</a><a className="button button-quiet button-small" href="#privacy">Privacy</a>
        {hasLocal ? <button className="button button-primary button-small" onClick={onOpenLocal}>Unlock workspace <Icon name="arrow" size={15}/></button> : <button className="button button-primary button-small" onClick={onCreate}>Create a workspace <Icon name="arrow" size={15}/></button>}
      </div>
    </nav>
    <main id="main" className="landing-main">
      <section className="hero-grid">
        <div className="hero-copy">
          <div className="eyebrow">A clearer path after the last shift</div>
          <h1>Leave the job.<br/><span>Not the evidence.</span></h1>
          <p className="hero-subtitle">A private record for a wage concern that may outlast a job, an adviser, or a country. Keep the story, dates and next step together—and take a copy with you.</p>
          <div className="hero-actions"><button className="button button-primary" onClick={hasLocal?onOpenLocal:onCreate}>{hasLocal?'Unlock your workspace':'Create a private workspace'} <Icon name="arrow" size={16}/></button><button className="button button-quiet" onClick={onDemo}>See the example</button><button className="button button-quiet button-small" onClick={()=>fileInput.current?.click()}>Open encrypted backup</button></div>
          <div className="trust-note"><span className="trust-dot"/>Your record starts on this device. No account or contact details required.</div>
        </div>
        <LandingMock/>
      </section>
      <section className="landing-benefits" id="how">
        <div className="benefit"><div className="benefit-kicker">01 · KEEP THE THREAD</div><h3>One history, not scattered notes</h3><p>Log key dates, who you contacted, what was sent, and the action you want to remember.</p></div>
        <div className="benefit"><div className="benefit-kicker">02 · KEEP IT YOURS</div><h3>Private by design</h3><p>Your passphrase encrypts the workspace in your browser. Optional sync receives only encrypted data.</p></div>
        <div className="benefit"><div className="benefit-kicker">03 · CARRY IT FORWARD</div><h3>A backup you can take with you</h3><p>Download an encrypted copy when you choose. Unlock it on another device with your passphrase.</p></div>
      </section>
    </main>
    <footer className="landing-footer"><span>OwedPath is a record-keeping tool, not a legal service.</span><span className="footer-links"><a className="legal-links" href="https://www.ilo.org/global/topics/labour-migration/publications/WCMS_878456/lang--en/index.htm" target="_blank" rel="noreferrer">ILO wage protection</a><a className="legal-links" href="https://www.migrantjustice.org/wagethefta2j" target="_blank" rel="noreferrer">Migrant Justice Institute</a><a href="#privacy">How data stays private</a></span></footer>
    <section className="landing-main" id="privacy" style={{paddingTop:0,paddingBottom:35}}><div className="small-muted"><strong>Before you start:</strong> do not record passwords, bank details, ID numbers or a full home address. This tool cannot assess legal or immigration risk. Keep original supporting records somewhere safe; OwedPath stores references, not the source files.</div></section>
    <input ref={fileInput} className="sr-only" type="file" accept=".owedpath,.json,application/json" onChange={(event) => { const file=event.target.files?.[0]; if(file) onImport(file); event.target.value=''; }}/>
  </div>;
}

function StatusBadge({ stage }) {
  const item = stageFor(stage);
  return <span className={`status-badge stage-${stage || 'organizing'}`}>{item.label}</span>;
}

function Sidebar({ page, navigate, activeCases, onLock, isDemo }) {
  const links = [
    ['overview', 'Overview', 'home'], ['cases', 'My cases', 'folder'], ['activity', 'Activity', 'activity'], ['carry', 'Take it with you', 'suitcase'], ['guidance', 'Starting points', 'book'], ['privacy', 'Privacy', 'shield'],
  ];
  const shortLabels = { overview:'Home', cases:'Cases', activity:'Log', carry:'Carry', guidance:'Guide', privacy:'Privacy' };
  const currentPage = page === 'detail' ? 'cases' : page;
  return <aside className="sidebar" aria-label="Workspace navigation">
    <Brand onClick={() => navigate('overview')}/>
    <div className="sidebar-label">WORKSPACE</div>
    <nav className="side-nav">{links.map(([id,label,icon]) => <button key={id} className={`side-link ${currentPage===id?'active':''}`} onClick={() => navigate(id)} aria-current={currentPage===id?'page':undefined}><span className="nav-icon"><Icon name={icon} size={18}/></span><span className="nav-label-full">{label}</span><span className="nav-label-short" aria-hidden="true">{shortLabels[id]}</span>{id==='cases'&&activeCases>0&&<span className="nav-count">{activeCases}</span>}</button>)}</nav>
    <div className="side-bottom"><div className="side-safety"><div className="side-safety-title"><Icon name="shield" size={14}/> Yours to control</div><p>Original files stay where you keep them. Your notes are encrypted before saving.</p></div><button className="side-user" onClick={onLock} title={isDemo?'Exit example':'Lock private workspace'}><span className="user-circle">{isDemo?'EX':'OP'}</span><span className="user-text">{isDemo?'Example workspace':'Private workspace'}<span className="user-meta">{isDemo?'Fictional sample':'Lock this device'}</span></span><Icon name="dots" size={16}/></button></div>
  </aside>;
}

function Header({ page, onNew, isDemo, onLock, synced }) {
  const names = { overview:'Overview', cases:'My cases', detail:'Case record', activity:'Activity', carry:'Take it with you', guidance:'Starting points', privacy:'Privacy' };
  return <header className="app-topbar"><div className="top-left"><span className="top-page">{names[page] || 'Overview'}</span><span className="top-sep">/</span><span className="top-breadcrumb-last">{isDemo?'Example':'Private workspace'}</span></div><div className="top-actions"><span className={`sync-indicator ${synced?'':'offline'}`} title={synced?'Encrypted sync is enabled':'This device only'}><i/>{synced?'Encrypted sync':'This device only'}</span>{!isDemo&&<button className="button button-primary button-small" onClick={onNew}><Icon name="plus" size={15}/> New case</button>}{isDemo&&<button className="button button-quiet button-small" onClick={onLock}>Exit example</button>}</div></header>;
}

function Metric({ icon, label, value, caption }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon name={icon} size={15}/></span></div><div className="metric-value">{value}</div><div className="metric-caption">{caption}</div></div>;
}

function sortedEvents(cases, limit=5) {
  return cases.flatMap((record) => record.events.map((event) => ({...event, caseId:record.id, employer:record.employer})))
    .sort((a,b) => `${b.date} ${b.id}`.localeCompare(`${a.date} ${a.id}`)).slice(0,limit);
}

function Dashboard({ state, openCase, onNew, navigate }) {
  const active = state.cases.filter((record) => record.stage !== 'closed');
  const due = active.filter((record) => record.nextDue).sort((a,b) => a.nextDue.localeCompare(b.nextDue))[0];
  const currencies = [...new Set(active.map((record) => record.currency).filter(Boolean))];
  const totals = currencies.length===1 ? active.reduce((sum,record)=>sum+Number(record.amount||0),0) : null;
  const evidenceCount = active.reduce((sum,record)=>sum+record.evidence.length,0);
  const events = sortedEvents(state.cases,4);
  return <>
    <section className="welcome-card"><div className="welcome-copy"><div className="welcome-tag"><i/>{state.cases.length?`${active.length} open ${active.length===1?'case':'cases'} in this workspace`:'YOUR NEXT STEP STARTS HERE'}</div><h2>{state.cases.length?'Keep your next step in reach.':'Your story, ready when you are.'}</h2><p>{state.cases.length?'Small, dated updates can make a handoff easier to explain. Add what changed or choose the next step you want to remember.':'Start with what you know. A clear label and one date are enough to begin building your record.'}</p>{state.cases.length?<button className="button button-lime button-small" onClick={()=>due?openCase(due.id):navigate('cases')}>{due?'View upcoming action':'Review your cases'}<Icon name="arrow" size={14}/></button>:<button className="button button-lime button-small" onClick={onNew}>Add your first case <Icon name="arrow" size={14}/></button>}</div><div className="welcome-visual"><div className="welcome-glow"/><div className="welcome-stamp"><Icon name="route" size={45} strokeWidth={1.25}/></div></div></section>
    <section className="metric-grid" aria-label="Workspace summary"><Metric icon="folder" label="Open cases" value={active.length} caption={state.cases.length?`${state.cases.length} total record${state.cases.length===1?'':'s'}`:'Nothing is due until you add a case'}/><Metric icon="calendar" label="Next action" value={due?relativeDate(due.nextDue):'—'} caption={due?dateLabel(due.nextDue):'Add a date to set a reminder'}/><Metric icon="file" label="Evidence references" value={evidenceCount} caption="Your original files remain with you"/></section>
    <div className="content-grid"><section className="panel"><div className="panel-header"><div><div className="panel-title">Your cases</div><div className="panel-subtitle">A private view of each open thread</div></div><div className="panel-actions"><button className="text-link" onClick={()=>navigate('cases')}>See all <Icon name="arrow" size={12}/></button></div></div>
      {state.cases.length?<div>{state.cases.filter((r)=>r.stage!=='closed').slice(0,4).map((record)=><CaseRow key={record.id} record={record} onOpen={()=>openCase(record.id)}/>)}</div>:<EmptyState icon="folder" title="No cases yet" copy="Give this record a private label, then add a date or a next step when you're ready." action="Add a case" onAction={onNew}/>}</section>
      <section><div className="panel"><div className="panel-header"><div><div className="panel-title">Recent activity</div><div className="panel-subtitle">Your notes, sorted by date</div></div><button className="text-link" onClick={()=>navigate('activity')}>View log</button></div>
        {events.length?<div className="event-list">{events.map((event)=><div className="event-item" key={event.id}><div className="event-title">{event.type}</div><div className="event-meta">{dateLabel(event.date,{month:'short',day:'numeric'})} · {event.employer}</div><div className="event-note">{event.note}</div></div>)}</div>:<div className="empty-state" style={{padding:'25px 18px'}}><p>Your updates will appear here, dated and in one place.</p></div>}</div>
        <div className="next-card"><div className="small-cap">A helpful reminder</div><h3>{due?due.nextStep:'Keep the original records somewhere safe.'}</h3><p>{due?`${relativeDate(due.nextDue)} · ${due.employer}`:'OwedPath stores a reference and your notes, not the original file.'}</p></div>
        <div className="tip-card"><div className="tip-title"><Icon name="shield" size={14}/> Check your safety first</div><p>Rules, services, and potential risks depend on where you worked. Ask a trusted, local worker-support group before acting if your status or safety is uncertain.</p></div></section>
    </div>
    {state.cases.length>0&&<div className="safety-inline"><Icon name="lock" size={14}/><span>Your workspace is encrypted on this device. Only set up sync if you want a second, encrypted copy online.</span></div>}
  </>;
}

function CaseRow({ record, onOpen }) {
  return <div className="case-row"><button className="case-open" onClick={onOpen}><div className="case-titleline"><span className="case-title">{record.employer}</span><StatusBadge stage={record.stage}/></div><div className="case-meta">{record.role||'Work record'}{record.route?` · ${record.route}`:''}</div></button><div className="case-row-right"><div><div className="case-amount">{formatAmount(record.amount,record.currency)}</div><div className="case-due">{record.nextDue?relativeDate(record.nextDue):'No action date'}</div></div><Icon name="chevron" size={16} style={{color:'#929b92'}}/></div></div>;
}

function EmptyState({ icon='folder', title, copy, action, onAction }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} size={21}/></span><h3>{title}</h3><p>{copy}</p>{action&&<button className="button button-quiet button-small" onClick={onAction}>{action}</button>}</div>;
}

function CasesPage({ cases, openCase, onNew }) {
  const [query,setQuery]=useState(''); const [filter,setFilter]=useState('all');
  const shown = cases.filter((record) => (filter==='all'||record.stage===filter) && `${record.employer} ${record.role} ${record.route}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>`${a.nextDue||'9999'} ${a.employer}`.localeCompare(`${b.nextDue||'9999'} ${b.employer}`));
  return <><PageHeading eyebrow="YOUR WORKSPACE" title="My cases" description="Keep the details and next handoff together. Add only what you need." action={<button className="button button-primary button-small" onClick={onNew}><Icon name="plus" size={15}/> New case</button>}/>
    <div className="filters-row"><label className="searchbox"><Icon name="search" size={16}/><input aria-label="Search cases" placeholder="Search employer or role" value={query} onChange={(e)=>setQuery(e.target.value)}/></label><select className="select-control" aria-label="Filter cases" value={filter} onChange={(e)=>setFilter(e.target.value)}><option value="all">All stages</option>{STAGES.map((stage)=><option value={stage.id} key={stage.id}>{stage.label}</option>)}</select></div>
    <div className="panel">{shown.length?<div className="case-list">{shown.map((record)=><div className="case-card" key={record.id}><div><button className="case-card-title" onClick={()=>openCase(record.id)}>{record.employer}</button><div className="case-card-meta">{record.role||'Work record'}{record.route?` · ${record.route}`:''}<br/>Updated {dateLabel((record.updatedAt||'').slice(0,10))}</div></div><StatusBadge stage={record.stage}/><div><div className="case-card-amount">{formatAmount(record.amount,record.currency)}</div><div className="case-card-label">recorded amount</div></div><button className="icon-button" onClick={()=>openCase(record.id)} aria-label={`Open ${record.employer}`}><Icon name="chevron" size={16}/></button></div>)}</div>:<EmptyState icon="search" title={cases.length?'No matching cases':'Your case list is ready'} copy={cases.length?'Try a different search or stage filter.':'Create a record with a private label, then add only the dates and notes you need.'} action={cases.length?undefined:'Create a case'} onAction={onNew}/>}</div>
    <div className="safety-inline"><Icon name="shield" size={14}/><span>Amounts are notes you entered, not a legal determination. Rules and claim deadlines vary; verify them locally.</span></div>
  </>;
}

function PageHeading({eyebrow,title,description,action}) { return <div className="page-heading"><div className="heading-copy"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action&&<div className="heading-actions">{action}</div>}</div>; }

function CaseDetail({ record, onBack, onEvent, onEvidence, onEdit, onPrint }) {
  if (!record) return <EmptyState title="Case not found" copy="This case may have been removed." action="Back to cases" onAction={onBack}/>;
  const progression = ['organizing','advice','submitted','followup','closed'];
  const completion = record.stage==='closed'?100:((progression.indexOf(record.stage)+1)/5)*100;
  const allEvents = [...record.events].sort((a,b)=>`${b.date} ${b.id}`.localeCompare(`${a.date} ${a.id}`));
  return <><button className="back-link" onClick={onBack}><Icon name="back" size={15}/> My cases</button>
    <div className="page-heading case-detail-header"><div className="heading-copy"><div className="eyebrow">PRIVATE CASE RECORD</div><h1>{record.employer}</h1><p>{record.role||'Work record'}{record.route?` · ${record.route}`:''}</p><div className="detail-meta" style={{marginTop:11}}><StatusBadge stage={record.stage}/><span className="pill">Updated {dateLabel((record.updatedAt||'').slice(0,10))}</span></div></div><div className="heading-actions"><button className="button button-quiet button-small" onClick={onPrint}><Icon name="printer" size={15}/> Print summary</button><button className="button button-primary button-small" onClick={onEdit}><Icon name="note" size={14}/> Edit record</button></div></div>
    <div className="detail-grid"><div>
      <section className="detail-summary"><div className="detail-summary-grid"><div><div className="detail-summary-label">Amount you recorded</div><div className="detail-summary-value"><strong>{formatAmount(record.amount,record.currency)}</strong></div></div><div><div className="detail-summary-label">Work period</div><div className="detail-summary-value">{record.workStart?dateLabel(record.workStart,{month:'short',year:'numeric'}):'Not set'}{record.workEnd?` — ${dateLabel(record.workEnd,{month:'short',year:'numeric'})}`:''}</div></div><div><div className="detail-summary-label">Next handoff</div><div className="detail-summary-value">{record.nextDue?relativeDate(record.nextDue):'Not set'}</div></div></div><div className="detail-progress"><span style={{width:`${completion}%`}}/></div></section>
      <section className="panel" style={{marginTop:15}}><div className="panel-header"><div><div className="panel-title">Case history</div><div className="panel-subtitle">Dated events, as you recorded them</div></div><button className="button button-quiet button-small" onClick={onEvent}><Icon name="plus" size={14}/> Log an update</button></div>
        {allEvents.length?allEvents.map((event)=><div className="detail-event" key={event.id}><div className="detail-event-date">{dateLabel(event.date,{month:'short',day:'numeric',year:'numeric'})}</div><div><div className="detail-event-title">{event.type}</div><div className="detail-event-body">{event.note}</div></div></div>):<EmptyState icon="activity" title="No history yet" copy="Add a dated note when you send, receive or learn something new." action="Log an update" onAction={onEvent}/>}</section>
      {record.privateNote&&<section className="panel" style={{marginTop:15}}><div className="panel-header"><div><div className="panel-title">Private handoff note</div><div className="panel-subtitle">Only visible after you unlock this workspace</div></div></div><div style={{padding:'16px 18px',fontSize:11,lineHeight:1.65,color:'#69756c',whiteSpace:'pre-wrap'}}>{record.privateNote}</div></section>}
    </div><div>
      <section className="panel"><div className="panel-header"><div><div className="panel-title">Evidence references</div><div className="panel-subtitle">An index, not a copy of your documents</div></div><button className="icon-button" aria-label="Add evidence reference" onClick={onEvidence}><Icon name="plus" size={17}/></button></div>
        {record.evidence.length?record.evidence.map((item)=><div className="evidence-row" key={item.id}><span className="evidence-icon"><Icon name="file" size={14}/></span><div><div className="evidence-title">{item.type}</div><div className="evidence-meta">{item.reference||'No file reference entered'}{item.date?` · ${dateLabel(item.date)}`:''}{item.note?`\n${item.note}`:''}</div></div></div>):<div className="empty-state" style={{padding:'21px 16px'}}><p>Add a reference to a record you already keep. The original file stays with you.</p><button className="button button-quiet button-small" onClick={onEvidence}>Add a reference</button></div>}</section>
      <div className="next-card"><div className="small-cap">YOUR NEXT STEP</div><h3>{record.nextStep||'Choose one next action to remember.'}</h3><p>{record.nextDue?`${relativeDate(record.nextDue)} · ${dateLabel(record.nextDue)}`:'Add an optional date in Edit record.'}</p><button className="button button-quiet button-small" style={{marginTop:12}} onClick={onEdit}>Update next step</button></div>
      <div className="tip-card"><div className="tip-title"><Icon name="warning" size={14}/> Take care with personal details</div><p>Don't store account passwords, identity numbers, full addresses or details that could expose a person. Original documents are not uploaded to OwedPath.</p></div>
      <div className="safety-inline"><Icon name="shield" size={14}/><span>This record is your own note. It is not proof that a legal claim is valid, and it is not sent to an employer.</span></div>
    </div></div>
  </>;
}

function ActivityPage({ cases, openCase }) {
  const all = sortedEvents(cases,200);
  return <><PageHeading eyebrow="PRIVATE WORKSPACE" title="Activity" description="Your dated notes and updates, across every case."/>
    {all.length?<div className="panel"><div className="panel-header"><div><div className="panel-title">All updates</div><div className="panel-subtitle">Most recent first</div></div><span className="pill">{all.length} {all.length===1?'entry':'entries'}</span></div><div className="event-list">{all.map((event)=><div className="event-item" key={event.id}><button className="case-card-title" onClick={()=>openCase(event.caseId)} style={{fontSize:11}}>{event.employer}</button><div className="event-title" style={{marginTop:6}}>{event.type}</div><div className="event-meta">{dateLabel(event.date)}</div><div className="event-note">{event.note}</div></div>)}</div></div>:<section className="panel"><EmptyState icon="activity" title="No updates yet" copy="Dated notes appear here after you log the first event in a case."/></section>}
  </>;
}

function CarryPage({ state, onExport, onImport, onEnable, onPush, onPull, onDelete, busy }) {
  const [checked,setChecked]=useState(false);
  const importRef=useRef(null);
  const remote=state.sync;
  return <><PageHeading eyebrow="YOUR DATA, ON YOUR TERMS" title="Take it with you" description="An encrypted backup works even if your device, job or location changes." action={<button className="button button-primary button-small" onClick={onExport}><Icon name="download" size={15}/> Download backup</button>}/>
    <div className="content-grid"><div>
      <section className="panel"><div className="panel-header"><div><div className="panel-title">A portable backup</div><div className="panel-subtitle">Encrypted on your device before it downloads</div></div><span className="pill"><Icon name="lock" size={12}/> Encrypted</span></div><div className="settings-section"><h3>Download a private copy</h3><p>Your `.owedpath` file contains encrypted workspace data. Transfer it only through a trusted route. To open it on another device, use the same passphrase.</p><button className="button button-primary button-small" onClick={onExport}><Icon name="download" size={14}/> Download encrypted backup</button></div>
        <div className="settings-section"><h3>Open an existing backup</h3><p>Importing a backup replaces this device's current workspace after you unlock it. Keep a separate copy first if you want to preserve both.</p><input ref={importRef} className="sr-only" type="file" accept=".owedpath,.json,application/json" onChange={(event)=>{const file=event.target.files?.[0];if(file)onImport(file);event.target.value='';}}/><button className="button button-quiet button-small" onClick={()=>importRef.current?.click()}><Icon name="upload" size={14}/> Choose encrypted backup</button></div>
      </section>
      <section className="panel" style={{marginTop:15}}><div className="panel-header"><div><div className="panel-title">Optional encrypted sync</div><div className="panel-subtitle">The remote service cannot read your workspace.</div></div><span className={`pill ${remote?'':'pill-muted'}`}><i style={{width:6,height:6,borderRadius:'50%',background:remote?'#8daa58':'#aab1aa'}}/>{remote?'Enabled':'Off by default'}</span></div>
        {remote?<><div className="settings-section"><h3>Upload this device's encrypted copy</h3><p>Replaces the current remote version. If you also work from another device, retrieve its latest version first. The newer upload wins; changes are not merged.</p><div className="split-actions"><button className="button button-primary button-small" disabled={busy} onClick={onPush}><Icon name="cloud" size={14}/>{busy?'Syncing…':'Upload encrypted copy'}</button><button className="button button-quiet button-small" disabled={busy} onClick={()=>{if(window.confirm('Replace this device with the latest remote encrypted copy? Download a separate backup first if you may need this local version.'))onPull();}}><Icon name="download" size={14}/> Retrieve latest copy</button></div></div><div className="settings-section"><h3>Turn off and clear the remote copy</h3><p>This deletes the remote encrypted workspace and disconnects sync on this device. The local encrypted copy remains until you lock or clear this browser. Download a backup first if you need one.</p><button className="button button-danger button-small" disabled={busy} onClick={()=>{if(window.confirm('Delete the remote encrypted copy now? This also removes its private attachments, if any. The action cannot be undone.'))onDelete();}}>Delete remote copy</button></div></>:<div className="settings-section"><h3>Keep it on this device, or add an encrypted copy</h3><p>You can continue with local encrypted storage only. If you turn on sync, the service receives the encrypted envelope and a random access proof; your passphrase and readable record stay in your browser.</p><label className="checkline" style={{marginBottom:12}}><input type="checkbox" checked={checked} onChange={(e)=>setChecked(e.target.checked)}/><span>I understand that sync is optional, encrypted and manual. A lost passphrase cannot be reset by OwedPath, and remote sync is not a replacement for an offline encrypted backup.</span></label><button className="button button-primary button-small" disabled={!checked||busy} onClick={onEnable}><Icon name="cloud" size={14}/>{busy?'Setting up…':'Create encrypted sync copy'}</button></div>}
      </section>
    </div><div><section className="panel"><div className="panel-header"><div><div className="panel-title">How the lock works</div><div className="panel-subtitle">No email or account registration</div></div><span className="metric-icon"><Icon name="shield" size={15}/></span></div><div className="settings-section"><h3>1. Your passphrase unlocks your data</h3><p>The app encrypts records with AES-GCM-256 and a passphrase-derived key before local save or optional upload.</p></div><div className="settings-section"><h3>2. Keep your encrypted backup</h3><p>The passphrase cannot be reset. Export a backup and store it separately from this device.</p></div><div className="settings-section"><h3>3. Choose what you share</h3><p>Evidence references help you find records. Original documents stay wherever you already keep them; OwedPath never uploads those source files.</p></div></section>
      <div className="tip-card"><div className="tip-title"><Icon name="warning" size={14}/> If you're using a shared device</div><p>Lock the workspace when finished. Avoid saving a backup where an employer or another person can access it. Your records can contain sensitive information even when encrypted.</p></div></div></div>
  </>;
}

function GuidancePage() {
  return <><PageHeading eyebrow="TRUSTED STARTING POINTS" title="Find a local next step" description="These sources explain the landscape; none can determine what applies to your case. Verify details in the country where the work happened."/>
    <div className="content-grid"><section className="panel"><div className="panel-header"><div><div className="panel-title">Read before you act</div><div className="panel-subtitle">Research and support starting points</div></div></div><div className="settings-section prose"><h2>Begin with a worker-led adviser</h2><p>Depending on location and work, this could be a union, a migrant-worker resource centre, legal aid, a worker-support group, or the labour authority in the place where the work occurred. Ask what is safe and available for your specific situation. OwedPath does not submit claims or contact anyone on your behalf.</p><h2>Keep the original records</h2><p>Where it is safe, keep the original contract, payslips, work-hours records and relevant messages. A reference in this workspace is not a substitute for the original. Do not upload identity documents or sensitive originals to this prototype.</p><h2>Check your own risk and timeline</h2><p>Rules, deadlines, available agencies, immigration implications and risks can differ by country and circumstance. Ask an independent local adviser before taking steps if any risk is unclear. A general website or this app is not case-specific legal advice.</p></div></section><section><div className="panel"><div className="panel-header"><div><div className="panel-title">Verified source links</div><div className="panel-subtitle">Background, not personalized advice</div></div></div><div className="settings-section"><a className="source-link" href="https://www.ilo.org/sites/default/files/wcmsp5/groups/public/@ed_protect/@protrav/@migrant/documents/publication/wcms_878456.pdf" target="_blank" rel="noreferrer"><span>ILO · Wage protection for migrant workers<small>Global guidance on wage-protection and claims barriers</small></span><Icon name="external" size={14}/></a><a className="source-link" href="https://www.migrantjustice.org/wagethefta2j" target="_blank" rel="noreferrer" style={{marginTop:9}}><span>Migrant Justice Institute · Access to justice<small>Research on barriers throughout wage claims</small></span><Icon name="external" size={14}/></a><a className="source-link" href="https://www.ilo.org/global/topics/labour-migration/publications/WCMS_878456/lang--en/index.htm" target="_blank" rel="noreferrer" style={{marginTop:9}}><span>International Labour Organization<small>Information about labour migration and wage protection</small></span><Icon name="external" size={14}/></a></div></div><div className="tip-card"><div className="tip-title"><Icon name="warning" size={14}/> No service can guarantee recovery</div><p>Even when an official process exists, the path depends on local law, time limits, evidence, safety and whether a decision can be enforced.</p></div></section></div>
  </>;
}

function PrivacyPage({ onLock }) {
  return <><PageHeading eyebrow="YOUR DATA" title="Privacy, in plain language" description="Private by default. No forced account. No background upload." action={<button className="button button-quiet button-small" onClick={onLock}><Icon name="lock" size={14}/> Lock workspace</button>}/>
    <div className="content-grid"><section className="panel"><div className="panel-header"><div><div className="panel-title">What OwedPath stores</div><div className="panel-subtitle">The details you enter can be sensitive</div></div></div><div className="settings-section prose"><h2>On this device</h2><p>Your case notes are encrypted in the browser. A passphrase is required to unlock them. If browser storage is cleared or the device is lost before you make a separate backup, the local workspace can be lost.</p><h2>If you turn on sync</h2><p>Sync is a deliberate action. It uploads the already-encrypted workspace envelope to a Cloudflare Worker. The server does not receive the passphrase or data-encryption key. It does receive normal web request metadata that the hosting provider may process to serve the site.</p><h2>What the service does not need</h2><p>No contact details, worker identity, passport/ID numbers, bank account, employer login, or source-document upload is required. Avoid putting those details in free-text notes. This prototype has no analytics, advertising or third-party tracking scripts.</p><h2>How to remove a remote copy</h2><p>Use “Take it with you” to delete your optional remote vault and disconnect sync. Download a backup first if needed. Delete the local browser copy by locking the workspace and using the browser's site-data settings. The hosting provider may retain short-lived infrastructure logs under its own policies.</p></div></section><section><div className="panel"><div className="panel-header"><div><div className="panel-title">A quick security checklist</div><div className="panel-subtitle">Before saving a case</div></div></div><div className="settings-section"><ul className="prose" style={{paddingLeft:20,margin:0}}><li>Use a long passphrase that you do not use elsewhere.</li><li>Export an encrypted backup and store it in a separate, trusted place.</li><li>Keep the passphrase separate from the backup file.</li><li>Only turn on remote sync if you want it.</li><li>Lock your workspace on a shared device.</li><li>Leave out full addresses, identity numbers, account credentials and unnecessary names.</li></ul></div></div><div className="alert-banner">This is an early prototype, not an independently audited security service. Do not use it as the only copy of safety-critical or legally time-sensitive records.</div></section></div>
  </>;
}

function Dialog({ title, subtitle, children, onClose, wide=false }) {
  useEffect(()=>{ const close=(event)=>{if(event.key==='Escape')onClose();}; window.addEventListener('keydown',close); return ()=>window.removeEventListener('keydown',close); },[onClose]);
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)onClose();}}><section className={`modal ${wide?'modal-wide':''}`} role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header className="modal-head"><div><h2 id="dialog-title">{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close" size={16}/></button></header><div className="modal-body">{children}</div></section></div>;
}

function CaseForm({ initial, onSave, onCancel, saving }) {
  const [form,setForm]=useState(()=>initial?{employer:initial.employer,role:initial.role||'',route:initial.route||'',currency:initial.currency||'USD',amount:initial.amount??'',workStart:initial.workStart||'',workEnd:initial.workEnd||'',stage:initial.stage||'organizing',nextStep:initial.nextStep||'',nextDue:initial.nextDue||'',privateNote:initial.privateNote||''}:{employer:'',role:'',route:'',currency:'USD',amount:'',workStart:'',workEnd:'',stage:'organizing',nextStep:'',nextDue:'',privateNote:''});
  const [error,setError]=useState('');
  function change(event){setForm((f)=>({...f,[event.target.name]:event.target.value}));}
  function submit(event){event.preventDefault();setError('');try{if(!initial)onSave(makeCase(form));else {if(!form.employer.trim())throw new Error('Add an employer name or a private label to continue.');if(form.amount!==''&&(!Number.isFinite(Number(form.amount))||Number(form.amount)<0))throw new Error('Enter an amount of 0 or more.');if(form.currency&&!/^[A-Za-z]{3}$/.test(form.currency))throw new Error('Use a 3-letter currency code, such as USD or KES.');onSave({...initial,employer:form.employer.trim(),role:form.role.trim(),route:form.route.trim(),currency:form.currency.toUpperCase(),amount:form.amount===''?'':Number(form.amount),workStart:form.workStart,workEnd:form.workEnd,stage:form.stage,nextStep:form.nextStep.trim(),nextDue:form.nextDue,privateNote:form.privateNote.trim(),updatedAt:new Date().toISOString()});}}catch(err){setError(err.message||'Check the details and try again.');}}
  return <form onSubmit={submit}><div className="form-grid"><div className="form-field span-2"><label className="form-label" htmlFor="employer">Employer or private label <small>required</small></label><input autoFocus id="employer" className="form-input" name="employer" value={form.employer} onChange={change} placeholder="Use initials or a label if safer" maxLength={120} required/><div className="field-help">Choose a label that makes sense to you. Avoid names or details that could expose someone unnecessarily.</div></div><div className="form-field"><label className="form-label" htmlFor="role">Role or work type <small>optional</small></label><input id="role" className="form-input" name="role" value={form.role} onChange={change} maxLength={100} placeholder="e.g. kitchen assistant"/></div><div className="form-field"><label className="form-label" htmlFor="route">Countries or route <small>optional</small></label><input id="route" className="form-input" name="route" value={form.route} onChange={change} maxLength={100} placeholder="e.g. Kenya → Qatar"/></div><div className="form-field"><label className="form-label" htmlFor="amount">Amount you want to track <small>optional</small></label><input id="amount" className="form-input" type="number" name="amount" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={change} placeholder="0.00"/></div><div className="form-field"><label className="form-label" htmlFor="currency">Currency <small>3-letter code</small></label><input id="currency" className="form-input" name="currency" value={form.currency} onChange={change} maxLength={3} placeholder="USD" autoCapitalize="characters"/></div><div className="form-field"><label className="form-label" htmlFor="workStart">Work began <small>optional</small></label><input id="workStart" className="form-input" type="date" name="workStart" value={form.workStart} onChange={change}/></div><div className="form-field"><label className="form-label" htmlFor="workEnd">Last day worked <small>optional</small></label><input id="workEnd" className="form-input" type="date" name="workEnd" value={form.workEnd} onChange={change}/></div><div className="form-field span-2"><label className="form-label" htmlFor="stage">Where things stand <small>your own note</small></label><select id="stage" className="form-input" name="stage" value={form.stage} onChange={change}>{STAGES.map((item)=><option key={item.id} value={item.id}>{item.label}</option>)}</select><div className="field-help">This is only a label; it is not an official status or an assessment of your rights.</div></div><div className="form-field span-2"><label className="form-label" htmlFor="nextStep">Next step to remember <small>optional</small></label><input id="nextStep" className="form-input" name="nextStep" value={form.nextStep} onChange={change} maxLength={180} placeholder="What you want to follow up on"/></div><div className="form-field"><label className="form-label" htmlFor="nextDue">Optional follow-up date</label><input id="nextDue" className="form-input" type="date" name="nextDue" value={form.nextDue} onChange={change}/></div><div className="form-field span-2"><label className="form-label" htmlFor="privateNote">Private handoff note <small>optional</small></label><textarea id="privateNote" className="form-input form-textarea" name="privateNote" value={form.privateNote} onChange={change} maxLength={2000} placeholder="What will you want to remember when you speak with someone next?"/><div className="field-help">Avoid passwords, identity numbers, account details and full addresses.</div></div></div><div className="safe-inline"><Icon name="lock" size={14}/><span>Encrypted in your browser. Not sent to an employer, support group or public agency.</span></div>{error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="button button-quiet button-small" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary button-small" disabled={saving}>{saving?'Saving…':initial?'Save changes':'Create private case'}</button></div></form>;
}

function EventForm({ onSave, onCancel }) {
  const [form,setForm]=useState({type:'Conversation or follow-up',date:new Date().toISOString().slice(0,10),note:''}); const [error,setError]=useState('');
  function submit(event){event.preventDefault();if(!form.note.trim()){setError('Add a short note about what happened.');return;}onSave({id:newId(),type:form.type,date:form.date,note:form.note.trim()});}
  return <form onSubmit={submit}><div className="form-grid"><div className="form-field"><label className="form-label" htmlFor="eventType">Type of update</label><select id="eventType" className="form-input" value={form.type} onChange={(e)=>setForm({...form,type:e.target.value})}><option>Conversation or follow-up</option><option>Records organized</option><option>Claim submitted</option><option>Response received</option><option>Payment received</option><option>Next action</option><option>Other update</option></select></div><div className="form-field"><label className="form-label" htmlFor="eventDate">Date</label><input id="eventDate" className="form-input" type="date" required value={form.date} onChange={(e)=>setForm({...form,date:e.target.value})}/></div><div className="form-field span-2"><label className="form-label" htmlFor="eventNote">What should you remember?</label><textarea id="eventNote" className="form-input form-textarea" value={form.note} onChange={(e)=>setForm({...form,note:e.target.value})} maxLength={1500} placeholder="Write your own note. Do not include passwords, account numbers or identity details." required/></div></div>{error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="button button-quiet button-small" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary button-small">Save update</button></div></form>;
}

function EvidenceForm({ onSave, onCancel }) {
  const [form,setForm]=useState({type:EVIDENCE_TYPES[0],date:'',reference:'',note:''});const [error,setError]=useState('');
  function submit(event){event.preventDefault();if(!form.reference.trim()&&!form.note.trim()){setError('Add a reference or a short note so you can find the record later.');return;}onSave({id:newId(),type:form.type,date:form.date,reference:form.reference.trim(),note:form.note.trim()});}
  return <form onSubmit={submit}><div className="form-grid"><div className="form-field span-2"><label className="form-label" htmlFor="evidenceType">What kind of record?</label><select id="evidenceType" className="form-input" value={form.type} onChange={(e)=>setForm({...form,type:e.target.value})}>{EVIDENCE_TYPES.map((item)=><option key={item}>{item}</option>)}</select></div><div className="form-field"><label className="form-label" htmlFor="evidenceDate">Date on the record <small>optional</small></label><input id="evidenceDate" className="form-input" type="date" value={form.date} onChange={(e)=>setForm({...form,date:e.target.value})}/></div><div className="form-field"><label className="form-label" htmlFor="evidenceRef">How to find it later <small>optional</small></label><input id="evidenceRef" className="form-input" value={form.reference} onChange={(e)=>setForm({...form,reference:e.target.value})} maxLength={140} placeholder="A filename, folder or paper record"/></div><div className="form-field span-2"><label className="form-label" htmlFor="evidenceNote">A short reminder <small>optional</small></label><textarea id="evidenceNote" className="form-input form-textarea" value={form.note} onChange={(e)=>setForm({...form,note:e.target.value})} maxLength={600} placeholder="Which shift or pay period does it relate to?"/></div></div><div className="alert-banner">OwedPath does not upload the original file. Keep it in a trusted place you control, and only share it when you choose.</div>{error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="button button-quiet button-small" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary button-small">Add reference</button></div></form>;
}

function UnlockPanel({ mode, importedEnvelope, onCreate, onUnlock, onImport, onCancel, busy }) {
  const [passphrase,setPassphrase]=useState('');const [confirm,setConfirm]=useState('');const [error,setError]=useState(''); const [file,setFile]=useState(null);
  const title=mode==='create'?'Create your private workspace':mode==='unlock'?'Unlock your workspace':'Open an encrypted backup';
  async function submit(event){event.preventDefault();setError('');try{if(mode==='create'){if(passphrase.length<12)throw new Error('Choose at least 12 characters. A longer phrase is easier to remember.');if(passphrase!==confirm)throw new Error('The passphrases do not match.');await onCreate(passphrase);}else if(mode==='importFile'){if(!file&&!importedEnvelope)throw new Error('Choose your encrypted .owedpath backup file.');const envelope=importedEnvelope||await readBundleFile(file);await onImport(envelope,passphrase);}else{await onUnlock(passphrase);}}catch(err){setError(mode==='unlock'?'Passphrase not accepted, or this file is damaged. Your data was not changed.':err.message||'Could not continue.');}}
  const isCreate=mode==='create';
  return <div className="site-shell"><nav className="landing-nav"><Brand onClick={onCancel}/><button className="button button-quiet button-small" onClick={onCancel}>Back</button></nav><main className="landing-main" style={{maxWidth:590,paddingTop:35,paddingBottom:65}}><div className="eyebrow">PRIVATE WORKSPACE · {isCreate?'THIS DEVICE':mode==='importFile'?'PORTABLE BACKUP':'ENCRYPTED'}</div><h1 style={{fontSize:'clamp(36px,6vw,54px)',letterSpacing:'-.07em',lineHeight:1.05,margin:'14px 0 12px'}}>{title}</h1><p style={{fontSize:13,lineHeight:1.6,color:'#6d7971',margin:'0 0 22px'}}>{isCreate?'Your passphrase is the only key to your workspace. It is never sent to the service. Start with local encrypted storage; sync is optional.' :mode==='importFile'?'Select the encrypted backup from your other device. It can only be read with the passphrase used to create it.' :'Enter the passphrase you chose for this workspace. It is not recoverable by OwedPath.'}</p>
      <form className="panel" style={{padding:22}} onSubmit={submit}>
        {mode==='importFile'&&!importedEnvelope&&<div className="form-field" style={{marginBottom:14}}><label className="form-label" htmlFor="backup-file">Encrypted backup file</label><input id="backup-file" className="form-input" type="file" accept=".owedpath,.json,application/json" onChange={(e)=>setFile(e.target.files?.[0]||null)} required/></div>}
        {isCreate&&<div className="alert-banner"><strong>Important:</strong> if you forget this passphrase, OwedPath cannot unlock your data. Export a backup after setup and keep the passphrase separate from the file.</div>}
        <div className="form-field" style={{marginTop:12}}><label className="form-label" htmlFor="passphrase">Passphrase <small>{isCreate?'12 or more characters':'required'}</small></label><input autoFocus id="passphrase" className="form-input" type="password" autoComplete={isCreate?'new-password':'current-password'} value={passphrase} onChange={(e)=>setPassphrase(e.target.value)} required minLength={isCreate?12:1} maxLength={256} placeholder={isCreate?'Use a long phrase you can remember':'Your workspace passphrase'}/><div className="field-help">Your passphrase does not leave this browser.</div></div>
        {isCreate&&<div className="form-field" style={{marginTop:13}}><label className="form-label" htmlFor="confirm-passphrase">Confirm passphrase</label><input id="confirm-passphrase" className="form-input" type="password" autoComplete="new-password" value={confirm} onChange={(e)=>setConfirm(e.target.value)} required minLength={12} maxLength={256}/></div>}
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="button button-primary" style={{marginTop:18,width:'100%'}} disabled={busy}>{busy?<span className="spinner" aria-label="Working"/>:isCreate?'Create private workspace':mode==='importFile'?'Unlock and open backup':'Unlock workspace'}</button>
      </form>
      <div className="safe-inline" style={{marginTop:15}}><Icon name="shield" size={15}/><span>OwedPath has no password reset. A separate encrypted backup is the safest way to protect against device loss.</span></div>
    </main></div>;
}

function App() {
  const [mode,setMode]=useState('landing');const [envelope,setEnvelope]=useState(null);const [workspace,setWorkspace]=useState(null);const [vaultKey,setVaultKey]=useState(null);const [salt,setSalt]=useState(null);const [page,setPage]=useState('overview');const [activeCase,setActiveCase]=useState(null);const [modal,setModal]=useState(null);const [toast,setToast]=useState(null);const [busy,setBusy]=useState(false);const [demo,setDemo]=useState(false);const [pendingEnvelope,setPendingEnvelope]=useState(null);const [syncHealth,setSyncHealth]=useState(false);
  const toastTimer=useRef();

  useEffect(()=>{try{const stored=localStorage.getItem(LOCAL_KEY);if(stored){const parsed=JSON.parse(stored);if(isEnvelope(parsed)){setEnvelope(parsed);setMode('unlock');}}}catch{localStorage.removeItem(LOCAL_KEY);setMode('landing');}},[]);
  useEffect(()=>()=>clearTimeout(toastTimer.current),[]);
  useEffect(()=>{apiHealth().then(()=>setSyncHealth(true)).catch(()=>setSyncHealth(false));},[]);
  const notify=(message,kind='ok')=>{setToast({message,kind});clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(null),3600);};
  const goHome=()=>{setDemo(false);setWorkspace(null);setVaultKey(null);setSalt(null);setPage('overview');setActiveCase(null);setModal(null);setMode(envelope?'unlock':'landing');};
  const activeWorkspace=workspace;
  const isSynced=Boolean(activeWorkspace?.sync?.vaultId);
  const currentCase=activeWorkspace?.cases.find((record)=>record.id===activeCase);

  async function createWorkspace(passphrase){
    setBusy(true);
    try{const data={version:1,createdAt:new Date().toISOString(),sync:null,cases:[]};const created=await createEnvelope(data,passphrase);localStorage.setItem(LOCAL_KEY,JSON.stringify(created.envelope));setEnvelope(created.envelope);setWorkspace(data);setVaultKey(created.key);setSalt(base64ToBytes(created.envelope.salt));setMode('app');setPage('overview');notify('Your private workspace is ready on this device.');}
    finally{setBusy(false);}
  }

  async function unlockWorkspace(passphrase,sourceEnvelope=envelope){
    setBusy(true);
    try{const opened=await openEnvelope(sourceEnvelope,passphrase);setEnvelope(sourceEnvelope);localStorage.setItem(LOCAL_KEY,JSON.stringify(sourceEnvelope));setWorkspace(opened.state);setVaultKey(opened.key);setSalt(opened.salt);setMode('app');setPage('overview');setPendingEnvelope(null);notify('Workspace unlocked on this device.');}
    finally{setBusy(false);}
  }

  async function importEncryptedBackup(file){
    try{const candidate=await readBundleFile(file);setPendingEnvelope(candidate);setMode('importFile');notify('Backup file selected. Enter its passphrase to open it.');}
    catch(error){notify(error.message||'Could not open this backup file.','error');}
  }

  async function unlockImported(candidate,passphrase){
    if(!candidate)throw new Error('Choose a recognized encrypted backup file.');
    await unlockWorkspace(passphrase,candidate);
  }

  async function persist(next){
    if(demo){setWorkspace(next);return;}
    if(!vaultKey||!salt)throw new Error('Unlock your workspace again before changing it.');
    const fresh=await sealWithKey(next,vaultKey,salt);
    localStorage.setItem(LOCAL_KEY,JSON.stringify(fresh));setEnvelope(fresh);setWorkspace(next);
  }

  async function saveCase(record){
    setBusy(true);try{await persist({...workspace,cases:[record,...workspace.cases]});setModal(null);setActiveCase(record.id);setPage('detail');notify('Private case record added.');}catch(error){notify(error.message,'error');}finally{setBusy(false);}
  }

  async function updateCase(record){
    setBusy(true);try{await persist({...workspace,cases:workspace.cases.map((item)=>item.id===record.id?record:item)});setModal(null);setPage('detail');notify('Case record updated.');}catch(error){notify(error.message,'error');}finally{setBusy(false);}
  }

  async function appendEvent(event){
    if(!currentCase)return;const updated={...currentCase,events:[event,...currentCase.events],updatedAt:new Date().toISOString()};
    try{await persist({...workspace,cases:workspace.cases.map((item)=>item.id===updated.id?updated:item)});setModal(null);notify('Dated update saved.');}catch(error){notify(error.message,'error');}
  }

  async function appendEvidence(item){
    if(!currentCase)return;const updated={...currentCase,evidence:[item,...currentCase.evidence],updatedAt:new Date().toISOString()};
    try{await persist({...workspace,cases:workspace.cases.map((record)=>record.id===updated.id?updated:record)});setModal(null);notify('Evidence reference saved.');}catch(error){notify(error.message,'error');}
  }

  function openCase(id){setActiveCase(id);setPage('detail');window.scrollTo({top:0,behavior:'smooth'});}
  function navigate(target){setPage(target);setActiveCase(null);window.scrollTo({top:0,behavior:'smooth'});}

  async function enableSync(){
    if(!syncHealth){notify('The sync service is not reachable. Your local copy is unchanged.','error');return;}
    setBusy(true);
    const remote={vaultId:randomHex(32),token:randomHex(32)};
    try{
      const next={...workspace,sync:remote};const newEnvelope=await sealWithKey(next,vaultKey,salt);
      await createRemoteVault(remote.vaultId,remote.token,newEnvelope);
      localStorage.setItem(LOCAL_KEY,JSON.stringify(newEnvelope));setEnvelope(newEnvelope);setWorkspace(next);notify('Encrypted sync copy created. Keep a separate backup too.');
    }catch(error){notify(error.message||'Sync setup did not finish. Local data is unchanged.','error');}
    finally{setBusy(false);}
  }

  async function pushSync(){
    if(!workspace?.sync)return;setBusy(true);
    try{const current=JSON.parse(localStorage.getItem(LOCAL_KEY));await pushRemoteVault(workspace.sync.vaultId,workspace.sync.token,current);notify('Encrypted copy uploaded.');}
    catch(error){notify(error.message||'Upload did not finish. Your local copy is still available.','error');}
    finally{setBusy(false);}
  }

  async function pullSync(){
    if(!workspace?.sync)return;setBusy(true);
    try{const latest=await pullRemoteVault(workspace.sync.vaultId,workspace.sync.token);const opened=await openEnvelopeWithKey(latest,vaultKey);
      if(opened.state.sync?.vaultId!==workspace.sync.vaultId)throw new Error('That remote copy belongs to a different workspace. Your local copy is unchanged.');
      localStorage.setItem(LOCAL_KEY,JSON.stringify(latest));setEnvelope(latest);setWorkspace(opened.state);setVaultKey(opened.key);setSalt(opened.salt);notify('Latest encrypted copy retrieved.');
    }catch(error){notify(error.message||'Could not retrieve the remote copy. Your local copy is unchanged.','error');}
    finally{setBusy(false);}
  }

  async function eraseRemote(){
    if(!workspace?.sync)return;setBusy(true);
    try{await deleteRemoteVault(workspace.sync.vaultId,workspace.sync.token);const next={...workspace,sync:null};const nextEnvelope=await sealWithKey(next,vaultKey,salt);localStorage.setItem(LOCAL_KEY,JSON.stringify(nextEnvelope));setEnvelope(nextEnvelope);setWorkspace(next);notify('Remote encrypted copy deleted; local data remains.');}
    catch(error){notify(error.message||'Could not delete remote copy.','error');}
    finally{setBusy(false);}
  }

  async function importFromCarry(file){
    if(!file)return;const candidate=await readBundleFile(file).catch((error)=>{notify(error.message,'error');return null;});if(!candidate)return;
    if(workspace?.cases?.length&&!window.confirm('Open this backup instead of the current private workspace? Download a separate backup first if you need both.'))return;
    setPendingEnvelope(candidate);setEnvelope(candidate);setMode('importFile');setPage('overview');setWorkspace(null);setVaultKey(null);setSalt(null);notify('Backup loaded. Enter its passphrase to unlock.');
  }

  function downloadBackup(){
    if(!envelope){notify('There is no unlocked encrypted workspace to export.','error');return;}
    downloadEncryptedBundle(envelope);notify('Encrypted backup downloaded. The passphrase is still required to open it.');
  }

  function printCase(){window.print();}

  if(mode==='unlock'&&envelope&&!workspace)return <UnlockPanel mode="unlock" onUnlock={unlockWorkspace} onCancel={()=>setMode('landing')} busy={busy}/>;
  if(mode==='create')return <UnlockPanel mode="create" onCreate={createWorkspace} onCancel={()=>setMode('landing')} busy={busy}/>;
  if(mode==='importFile')return <UnlockPanel mode="importFile" importedEnvelope={pendingEnvelope} onImport={unlockImported} onCancel={()=>{setMode(workspace?'app':envelope?'unlock':'landing');setPendingEnvelope(null);}} busy={busy}/>;
  if(mode==='landing'||!activeWorkspace)return <Landing onCreate={()=>setMode('create')} onDemo={()=>{setDemo(true);setWorkspace(demoWorkspace());setMode('app');setPage('overview');}} onOpenLocal={()=>setMode('unlock')} onImport={importEncryptedBackup} hasLocal={Boolean(envelope)}/>;

  const content = page==='overview'?<Dashboard state={activeWorkspace} openCase={openCase} onNew={()=>setModal('new')} navigate={navigate}/>
    :page==='cases'?<CasesPage cases={activeWorkspace.cases} openCase={openCase} onNew={()=>setModal('new')}/>
    :page==='detail'?<CaseDetail record={currentCase} onBack={()=>navigate('cases')} onEvent={()=>setModal('event')} onEvidence={()=>setModal('evidence')} onEdit={()=>setModal('edit')} onPrint={printCase}/>
    :page==='activity'?<ActivityPage cases={activeWorkspace.cases} openCase={openCase}/>
    :page==='carry'?<CarryPage state={activeWorkspace} onExport={downloadBackup} onImport={importFromCarry} onEnable={enableSync} onPush={pushSync} onPull={pullSync} onDelete={eraseRemote} busy={busy}/>
    :page==='privacy'?<PrivacyPage onLock={goHome}/>
    :<GuidancePage/>;

  return <div className="app-frame"><Sidebar page={page} navigate={navigate} activeCases={activeWorkspace.cases.filter((record)=>record.stage!=='closed').length} onLock={goHome} isDemo={demo}/><div className="workspace-main"><Header page={page} onNew={()=>setModal('new')} isDemo={demo} onLock={goHome} synced={isSynced}/><main className="app-content" id="main"><div className="print-header"><Brand/><p>Private case record · prepared by the workspace owner · verify details independently</p></div>{content}</main></div>
    {modal==='new'&&<Dialog title="Create a private case" subtitle="Start with a label and the details you want to remember. You can add more later." onClose={()=>setModal(null)} wide><CaseForm onSave={saveCase} onCancel={()=>setModal(null)} saving={busy}/></Dialog>}
    {modal==='edit'&&currentCase&&<Dialog title="Edit case record" subtitle="Update the private record and next handoff." onClose={()=>setModal(null)} wide><CaseForm initial={currentCase} onSave={updateCase} onCancel={()=>setModal(null)} saving={busy}/></Dialog>}
    {modal==='event'&&currentCase&&<Dialog title="Log a dated update" subtitle="A short, factual note can make a future handoff easier to explain." onClose={()=>setModal(null)}><EventForm onSave={appendEvent} onCancel={()=>setModal(null)}/></Dialog>}
    {modal==='evidence'&&currentCase&&<Dialog title="Add an evidence reference" subtitle="Index an original record you already keep. OwedPath never uploads it." onClose={()=>setModal(null)}><EvidenceForm onSave={appendEvidence} onCancel={()=>setModal(null)}/></Dialog>}
    {toast&&<div className={`toast ${toast.kind==='error'?'error':''}`} role="status" aria-live="polite">{toast.message}</div>}
    <button className="sr-only" aria-label="Privacy information" onClick={()=>navigate('privacy')}/></div>;
}

export default App;
