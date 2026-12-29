import { useEffect, useMemo, useRef, useState } from 'react';
import { Channel, invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { ArrowUpRight, ChevronRight, CircleCheck, CircleAlert, CloudDownload, Github, Radio, RefreshCw, Sparkles, X } from 'lucide-react';
import config from '../../src-tauri/tauri.conf.json';
import { readRelayRelease, relayReleaseChanges, type RelayReleaseInfo } from '../utils/multiRelayRelease';
import './MultiRelayUpdates.css';
import { isPlatformRuntimeSupported } from '../utils/platformRuntimeSupport';

type Release = ReturnType<typeof readRelayRelease>;
type Progress = 'idle' | 'checking' | 'ready' | 'failed';
type Transfer = 'idle' | 'preparing' | 'downloading' | 'verifying' | 'downloaded' | 'installing' | 'failed' | 'cancelling';
type DownloadProgress = { received: number; total: number | null; verifying: boolean };
const releases = config.bundle.homepage + '/releases';
const directUpdate = isPlatformRuntimeSupported('windows-only');
const cacheKey = 'multi-relay.release.v1';
type Result = { release?: Release; checkedAt?: number };
function restore(): Result {
  try {
    const { tag, body, checkedAt } = JSON.parse(localStorage.getItem(cacheKey) || '{}');
    if (typeof tag === 'string' && typeof body === 'string' && Number.isFinite(checkedAt) && checkedAt <= Date.now()
      && Date.now() - checkedAt < 86400000) {
      return { release: readRelayRelease({ tag, body }, config.version), checkedAt };
    }
  } catch { /* Ignore stale or unavailable local storage. */ }
  return {};
}

const initial = restore();
const useChannel = create<Result & {
  open: boolean; phase: Progress; reason?: string; reminders: boolean; snoozed?: string;
  transfer: Transfer; percent?: number; error?: string;
}>(() => ({ ...initial, phase: initial.release ? 'ready' : 'idle', open: false, reminders: false, transfer: 'idle' }));

function transferActive(transfer: Transfer) {
  return transfer !== 'idle' && transfer !== 'failed';
}

let requestNumber = 0;

async function cancelUpdate() {
  const { transfer, release } = useChannel.getState();
  if (!transferActive(transfer) || transfer === 'installing' || transfer === 'cancelling') return;
  ++requestNumber;
  useChannel.setState({ transfer: 'cancelling', error: undefined, percent: undefined });
  try {
    await invoke('cancel_multi_relay_update');
    useChannel.setState({ transfer: 'idle', snoozed: release?.tag });
  } catch {
    useChannel.setState({ transfer: 'failed', error: 'cancelFailed', snoozed: undefined });
  }
}

async function downloadUpdate() {
  const { phase, release, transfer } = useChannel.getState();
  if (phase !== 'ready' || release?.state !== 'available' || transferActive(transfer)) return;
  const request = ++requestNumber;
  useChannel.setState({ transfer: 'preparing', percent: undefined, error: undefined });
  const onProgress = new Channel<DownloadProgress>();
  onProgress.onmessage = ({ received, total, verifying }) => {
    if (request !== requestNumber) return;
    const current = useChannel.getState().transfer;
    if (current !== 'preparing' && current !== 'downloading') return;
    const percent = total && total > 0 ? Math.min(100, Math.floor(received * 100 / total)) : undefined;
    useChannel.setState({ transfer: verifying ? 'verifying' : 'downloading', percent });
  };
  try {
    await invoke('download_multi_relay_update', { version: release.version, onProgress });
    if (request !== requestNumber) return;
    // Only the native updater can mark the package as verified.
    useChannel.setState({ transfer: 'downloaded', percent: 100, snoozed: undefined });
  } catch (error) {
    if (request !== requestNumber) return;
    const reason = String(error);
    useChannel.setState({ transfer: 'failed', snoozed: undefined, error: ['offline', 'noPackage', 'unverified'].includes(reason) ? reason : 'downloadFailed' });
  }
}

async function installUpdate() {
  const { release, transfer } = useChannel.getState();
  if (transfer !== 'downloaded' || release?.state !== 'available') return;
  useChannel.setState({ transfer: 'installing' });
  try {
    await invoke('install_multi_relay_update', { version: release.version });
  } catch {
    useChannel.setState({ transfer: 'failed', error: 'installFailed', snoozed: undefined });
  }
}

async function check() {
  const { phase, transfer } = useChannel.getState();
  if (phase === 'checking' || transferActive(transfer)) return;
  useChannel.setState({ phase: 'checking', reason: undefined, transfer: 'idle', error: undefined });
  try {
    const info = await invoke<RelayReleaseInfo>('check_multi_relay_release');
    const release = readRelayRelease(info, config.version);
    const checkedAt = Date.now();
    useChannel.setState({ phase: 'ready', release, checkedAt });
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ tag: release.tag, body: release.body, checkedAt }));
    } catch { /* In-memory only. */ }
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
  const { reminders, phase, release, transfer, percent } = useChannel();
  const available = (reminders || transfer !== 'idle') && release?.state === 'available' && phase === 'ready';
  const progress = transfer === 'downloading' && percent != null ? percent + '%' : '';
  const message = transfer === 'failed' ? 'attention' : transfer === 'downloaded' ? 'readyToInstall'
    : transfer === 'idle' ? 'new' : transfer;
  const label = available ? [t('releaseHub.' + message, { version: release.version }), progress].join(' ').trim() : t('settings.about.checkUpdate');
  return <button type="button" className="release-trigger" onClick={openReleaseCenter} title={label} aria-label={label}
    data-available={available && !progress} aria-haspopup="dialog">
    {progress ? <b className="release-mini-progress">{progress}</b> : phase === 'checking' ? <RefreshCw className="spin" /> : <CloudDownload />}
  </button>;
}

function useReleaseChanges(release?: Release) {
  const { i18n } = useTranslation();
  const body = release?.body;
  return useMemo(() => body ? relayReleaseChanges(body, i18n.language) : [], [body, i18n.language]);
}

export function ReleaseCard() {
  const { t } = useTranslation();
  const { phase, reason, checkedAt, release, transfer, percent, error } = useChannel();
  const [fallback, setFallback] = useState('');
  const status = phase === 'ready' && release ? release.state : phase;
  const newer = status === 'available';
  const busy = transferActive(transfer);
  const downloaded = transfer === 'downloaded';
  const transferring = transfer === 'preparing' || transfer === 'downloading' || transfer === 'verifying';
  const changes = useReleaseChanges(release);
  const notesLabel = t('releaseHub.changes', { version: release?.version });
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
      <p>{phase === 'failed' ? t('releaseHub.' + reason) : t('releaseHub.' + (newer ? directUpdate ? 'confirmFirst' : 'noPackage' : 'manual'))}</p>
    </div>
    <div className="release-trace">
      <span>{t('releaseHub.installed')} <b>v{config.version}</b></span>
      <span>{t('releaseHub.latest')} <b>{phase === 'ready' && release ? 'v' + release.version : '—'}</b></span>
      {checkedAt && phase === 'ready' && <time dateTime={new Date(checkedAt).toISOString()}>{t('releaseHub.checked')} {new Date(checkedAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</time>}
    </div>
    {phase === 'ready' && release &&
      <section className="relay-release-notes" aria-label={notesLabel}>
        <h4>
          <Sparkles size={15} aria-hidden="true" />{notesLabel}
          {changes.length > 0 && <span>{t('releaseHub.changeCount', { count: changes.length })}</span>}
        </h4>
        {changes.length ? (
          <ol key={release.tag} tabIndex={0} aria-label={notesLabel}>
            {changes.map((change, index) => <li key={index}>{change}</li>)}
          </ol>
        ) : <p>{t('releaseHub.noChanges')}</p>}
      </section>}
    {newer && transfer !== 'idle' &&
      <div className="release-transfer" role="status" data-phase={transfer}>
        <span>{t('releaseHub.' + (error ?? transfer))}</span>
        {transfer === 'downloading' && percent != null && <b>{percent}%</b>}
        {transferring && <progress value={percent} max={100} aria-label={t('releaseHub.downloading')} />}
      </div>}
    <div className="release-buttons">
      {newer && directUpdate && <button type="button" className="btn btn-primary release-pull" disabled={busy && !downloaded}
        onClick={downloaded ? installUpdate : downloadUpdate}>
        {busy && !downloaded ? <RefreshCw size={15} className="spin"/> : <CloudDownload size={16}/>}
        {t('releaseHub.' + (downloaded ? 'installNow' : busy ? transfer : error ? 'retry' : 'pull'))}
      </button>}
      {(transferring || downloaded) && <button type="button" className="btn btn-secondary release-cancel" onClick={() => void cancelUpdate()}>
        {t(downloaded ? 'releaseHub.discard' : 'releaseHub.cancelPull')}
      </button>}
      {!busy && <button type="button" className={'btn ' + (newer ? 'btn-secondary' : 'btn-primary')} onClick={() => { setFallback(''); void check(); }} disabled={phase === 'checking'}>
        <RefreshCw size={15} className={phase === 'checking' ? 'spin' : ''}/>{t('settings.about.checkUpdate')}
      </button>}
      <button type="button" className="btn release-visit btn-ghost" onClick={visit} disabled={transfer === 'installing'}>
        {t(newer ? 'releaseHub.download' : 'releaseHub.history')}<ArrowUpRight size={16}/>
      </button>
    </div>
    {fallback && <p role="alert" className="release-fallback">{t('releaseHub.copy')} <code>{fallback}</code></p>}
  </section>;
}

export function ReleaseCenter({ reminders }: { reminders: boolean }) {
  const { t } = useTranslation();
  const { open, release, snoozed, phase, transfer, error } = useChannel();
  const dialog = useRef<HTMLDialogElement>(null);
  const [holding, setHolding] = useState(false);
  const notify = (reminders || transfer === 'failed' || transfer === 'downloaded') && !open && phase === 'ready' && release?.state === 'available' && release.tag !== snoozed
    && (!transferActive(transfer) || transfer === 'downloaded');
  const changes = useReleaseChanges(notify ? release : undefined);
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
        <button type="button" onClick={openReleaseCenter} aria-haspopup="dialog">
          <CloudDownload size={19} aria-hidden="true"/>
          <span className="release-preview" aria-live="polite">
            <strong>{t(error ? 'releaseHub.attention' : transfer === 'downloaded' ? 'releaseHub.readyToInstall' : 'releaseHub.new', { version: release.version })}</strong>
            <span>{error ? t('releaseHub.' + error) : transfer === 'downloaded' ? t('releaseHub.downloaded') : changes[0] || t('releaseHub.noChanges')}</span>
            <span className="release-more">{t(error ? 'releaseHub.retryDetails' : 'releaseHub.viewChanges')}<ChevronRight size={13} aria-hidden="true"/></span>
          </span>
        </button>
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
