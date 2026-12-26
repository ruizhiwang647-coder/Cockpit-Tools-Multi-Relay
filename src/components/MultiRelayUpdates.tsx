import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { ArrowUpRight, CircleCheck, CircleAlert, CloudDownload, Github, Radio, RefreshCw, X } from 'lucide-react';
import config from '../../src-tauri/tauri.conf.json';
import { compareRelayRelease } from '../utils/multiRelayRelease';
import './MultiRelayUpdates.css';

type Release = ReturnType<typeof compareRelayRelease>;
type Progress = 'idle' | 'checking' | 'ready' | 'failed';
const releases = config.bundle.homepage + '/releases';
const cacheKey = 'multi-relay.release.v1';
type Result = { release?: Release; checkedAt?: number };
function restore(): Result {
  try {
    const { tag, checkedAt } = JSON.parse(localStorage.getItem(cacheKey) || '{}');
    if (typeof tag === 'string' && Number.isFinite(checkedAt) && checkedAt <= Date.now()
      && Date.now() - checkedAt < 86400000) {
      return { release: compareRelayRelease(tag, config.version), checkedAt };
    }
  } catch { /* Ignore stale or unavailable local storage. */ }
  return {};
}

const initial = restore();
const useChannel = create<Result & {
  open: boolean; phase: Progress; reason?: string; reminders: boolean; snoozed?: string;
}>(() => ({ ...initial, phase: initial.release ? 'ready' : 'idle', open: false, reminders: false }));

async function check() {
  if (useChannel.getState().phase === 'checking') return;
  useChannel.setState({ phase: 'checking', reason: undefined });
  try {
    const tag = await invoke<string>('check_multi_relay_release');
    const release = compareRelayRelease(tag, config.version);
    const checkedAt = Date.now();
    useChannel.setState({ phase: 'ready', release, checkedAt });
    try { localStorage.setItem(cacheKey, JSON.stringify({ tag, checkedAt })); } catch { /* In-memory only. */ }
    await invoke('update_last_check_time').catch(() => {});
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    useChannel.setState({ phase: 'failed', reason: ['offline','invalid','missing','limited'].includes(reason) ? reason : 'network' });
  }
}

export function openReleaseCenter() {
  useChannel.setState({ open: true });
  const { phase, release } = useChannel.getState();
  if (phase !== 'ready' || release?.state !== 'available') void check();
}

function close() {
  useChannel.setState({ open: false, snoozed: useChannel.getState().release?.tag });
}

export function ReleaseButton() {
  const { t } = useTranslation();
  const { reminders, phase, release } = useChannel();
  const available = reminders && release?.state === 'available' && phase === 'ready';
  const label = available ? t('releaseHub.new', { version: release.version }) : t('settings.about.checkUpdate');
  return <button type="button" className="release-trigger" onClick={openReleaseCenter} title={label} aria-label={label}
    data-available={available} aria-haspopup="dialog">
    {phase === 'checking' ? <RefreshCw className="spin" /> : <CloudDownload />}
  </button>;
}

export function ReleaseCard() {
  const { t } = useTranslation();
  const { phase, reason, checkedAt, release } = useChannel();
  const [fallback, setFallback] = useState('');
  const status = phase === 'ready' && release ? release.state : phase;
  const newer = status === 'available';
  const visit = async () => {
    const url = newer && release ? releases + '/tag/' + release.tag : releases;
    setFallback('');
    try { await openUrl(url); } catch { setFallback(url); }
  };
  return <section className="release-card" data-state={status}>
    <div className="release-visual" aria-hidden="true">
      <div className="release-dish"><i/><i/><i/>
        {newer ? <CloudDownload/> : phase === 'failed' ? <CircleAlert/> : phase === 'ready' ? <CircleCheck/> : <Radio/>}
      </div>
    </div>
    <div className="release-copy">
      <div className="release-channel"><Github size={14} /> GitHub &nbsp; / &nbsp; {t('releaseHub.stable')}</div>
      <h3 aria-live="polite">{newer ? t('releaseHub.new', { version: release?.version }) : t('releaseHub.' + status)}</h3>
      <p>{phase === 'failed' ? t('releaseHub.' + reason) : t('releaseHub.manual')}</p>
    </div>
    <div className="release-trace">
      <span>{t('releaseHub.installed')} <b>v{config.version}</b></span>
      <span>{t('releaseHub.latest')} <b>{phase === 'ready' && release ? 'v' + release.version : '—'}</b></span>
      {checkedAt && phase === 'ready' && <time dateTime={new Date(checkedAt).toISOString()}>{t('releaseHub.checked')} {new Date(checkedAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</time>}
    </div>
    <div className="release-buttons">
      <button type="button" className={'btn ' + (newer ? 'btn-secondary' : 'btn-primary')} onClick={() => { setFallback(''); void check(); }} disabled={phase === 'checking'}>
        <RefreshCw size={15} className={phase === 'checking' ? 'spin' : ''}/>{t('settings.about.checkUpdate')}
      </button>
      <button type="button" className={'btn release-visit ' + (newer ? 'btn-primary' : 'btn-ghost')} onClick={visit}>
        {t(newer ? 'releaseHub.download' : 'releaseHub.history')}<ArrowUpRight size={16}/>
      </button>
    </div>
    {fallback && <p role="alert" className="release-fallback">{t('releaseHub.copy')} <code>{fallback}</code></p>}
  </section>;
}

export function ReleaseCenter({ reminders }: { reminders: boolean }) {
  const { t } = useTranslation();
  const { open, release, snoozed, phase } = useChannel();
  const dialog = useRef<HTMLDialogElement>(null);
  const [holding, setHolding] = useState(false);
  const notify = reminders && !open && phase === 'ready' && release?.state === 'available' && release.tag !== snoozed;
  useEffect(() => {
    if (!notify || holding) return;
    const timer = window.setTimeout(() => useChannel.setState({ snoozed: release.tag }), 12000);
    return () => window.clearTimeout(timer);
  }, [notify, release, holding]);
  useEffect(() => { useChannel.setState({ reminders }); }, [reminders]);
  useEffect(() => {
    let stopped = false;
    let lastPoll = 0;
    async function poll() {
      if (document.hidden || useChannel.getState().open || Date.now() - lastPoll < 300_000) return;
      lastPoll = Date.now();
      const due = await invoke<boolean>('should_check_updates').catch(() => false);
      if (!stopped && due && !useChannel.getState().open) void check();
    }
    const first = window.setTimeout(poll, 4000);
    const timer = window.setInterval(poll, 30 * 60_000);
    const onVisible = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return <>
    {notify &&
      <aside className="release-nudge" onMouseEnter={() => setHolding(true)} onMouseLeave={() => setHolding(false)}
        onFocus={() => setHolding(true)} onBlur={() => setHolding(false)}>
        <button type="button" onClick={openReleaseCenter}><CloudDownload size={19}/>{t('releaseHub.new', { version: release.version })}<ArrowUpRight size={15}/></button>
        <button type="button" aria-label={t('common.close')} onClick={close}><X size={15}/></button>
      </aside>}
    <dialog className="release-sheet" ref={dialog} aria-label={t('settings.about.checkUpdate')}
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      {open && <div>
        <button type="button" className="release-close" onClick={close} aria-label={t('common.close')}><X size={16}/></button>
        <ReleaseCard/>
      </div>}
    </dialog>
  </>;
}
