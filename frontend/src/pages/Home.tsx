import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../context/i18nContext';
import { analyticsService } from '../services/api';
import type { AnalyticsSummary } from '../types';
import {ArrowRight,ArrowUpRight,Building2,Search} from 'lucide-react'
import {District} from '../District'

export const Home: React.FC = () => {
  const {lang,t}=useI18n()
  const [unavailable,setUnavailable]=useState(false)
  const navigate = useNavigate();
  const [stats, setStats] = useState<AnalyticsSummary | null>(null);
  const [trackingInput, setTrackingInput] = useState('');

  useEffect(() => {
    analyticsService.getSummary()
      .then((data) => setStats(data))
      .catch(()=>setUnavailable(true));
  }, []);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (trackingInput.trim()) {
      navigate(`/track?id=${encodeURIComponent(trackingInput.trim())}`);
    }
  };

  return (
    <div className="cr-home">
      <section className="cr-hero">
        <div>
          <div className="eyebrow"><Building2 size={16}/> {t('app_name')}</div>
          <h1>{lang==='en'?<>Your city.<br/><em>Your voice.</em></>:t('hero_title')}</h1>
          <p>{lang==='en'?'Report a local problem, follow its progress and see how your city responds.':t('hero_subtitle')}</p>
          <Link className="cr-cta" to="/report">{t('report_issue')}<ArrowUpRight size={19}/></Link>
        </div>
        <District/>
      </section>
      <form className="cr-lookup" onSubmit={handleTrackSubmit}>
        <Search size={20}/>
        <input aria-label={t('track_issue')} placeholder={t('search_placeholder')} required value={trackingInput} onChange={e=>setTrackingInput(e.target.value)}/>
        <button disabled={!trackingInput.trim()}>{t('track_issue')} <ArrowRight size={17}/></button>
      </form>
      <div className="cr-section"><h2>{t('live_stats')}</h2><Link to="/analytics">{t('analytics')} <ArrowUpRight size={16}/></Link></div>
      {stats ? <div className="cr-stats">
        <div><small>{t('total_reported')}</small><b>{stats.total_complaints}</b></div>
        <div><small>{t('total_resolved')}</small><b>{stats.resolved_count}</b></div>
        <div><small>{t('sla_rate')}</small><b>{stats.total_complaints ? (100-stats.sla_breach_rate).toFixed(1)+'%' : '—'}</b></div>
        <div><small>{lang==='hi'?'एस्केलेट किए गए':lang==='es'?'Escalados':'Escalated'}</small><b>{stats.escalated_count}</b></div>
      </div> : unavailable ? <p role="status">Statistics unavailable. <button onClick={()=>window.location.reload()}>Retry</button></p> : <div className="cr-wait" aria-label="Loading" role="status"/>}
    </div>
  )
}
