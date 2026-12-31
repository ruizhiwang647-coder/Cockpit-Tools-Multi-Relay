import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, CircleAlert, Mountain, RefreshCw } from 'lucide-react';
import { listInstances } from '../services/codexInstanceService';
import { getCurrentCodexAccount } from '../services/codexService';
import { subscribeApiKeyFunVault } from '../services/apiKeyFunVault';
import { useCodexAccountStore } from '../stores/useCodexAccountStore';
import { usePrivacyMode } from '../hooks/usePrivacyMode';
import { maskSensitiveValue } from '../utils/privacy';
import { bindingSummary, type BindingSummary } from '../utils/bindingSummary';
import { OrbitClock, OrbitMotion, OrbitScene } from './layout/OrbitScene';
import './BindingHero.css';

const ROUTE = 'M564 119 Q666 -2 767 71 Q881 3 1007 30';
const scenePreference = 'cockpit.ridge.scene';

function SignalRidge({ signal }: { signal: number }) {
  return <div className="signal-ridge" aria-hidden="true">
    <svg viewBox="0 0 1200 200" preserveAspectRatio="none" fill="none" stroke="#b6ffef" key={signal}>
      <path d={ROUTE} strokeDasharray="4 5" opacity=".78" />
      <path className="signal-arc" d={ROUTE} pathLength="1" strokeWidth="2"/>
      <g opacity=".55">{[13,21,30].map(r => <circle key={r} cx="1007" cy="30" r={r}/>)}</g>
      {[[564,119],[767,71],[1007,30]].map(([x,y],i) =>
        <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
          <circle className="signal-halo" r="6" style={{ animationDelay: i * 280 + 'ms' }} />
          <circle r={i === 2 ? 5 : 4} strokeWidth="2" fill={i === 2 ? '#aaffe2' : '#124047'} />
        </g>)}
    </svg>
    <i className="signal-meteor" />
  </div>;
}

export function BindingHero({ dashboard = false }: { dashboard?: boolean }) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.toLowerCase().startsWith('zh');
  const tx = (cn: string, en: string) => zh ? cn : en;
  const liveId = useCodexAccountStore(s => s.currentAccount?.id);
  const [summary, setSummary] = useState<BindingSummary>({ state: 'checking' });
  const masked = usePrivacyMode();
  const [revision, setRevision] = useState(0);
  const [signal, setSignal] = useState(0);
  const previous = useRef<string | undefined>(undefined);
  const [scene, setScene] = useState(() => {
    if (!dashboard) return -1;
    const stored = localStorage.getItem(scenePreference) ?? localStorage.getItem('cockpit.orbit.sky');
    return stored && ['0', '1', '2'].includes(stored) ? Number(stored) : -1;
  });

  useEffect(() => {
    let alive = true;
    let generation = 0;
    let lastRead = 0;
    let unsubscribe = () => {};
    const refresh = async (event?: Event) => {
      if (event?.type === 'focus' && Date.now() - lastRead < 1500) return;
      lastRead = Date.now();
      const seq = ++generation;
      unsubscribe();
      if (event?.type !== 'focus') setSummary({ state: 'checking' });
      try {
        const [profiles, account] = await Promise.all([listInstances(), getCurrentCodexAccount()]);
        if (!alive || seq !== generation) return;
        let first = true;
        unsubscribe = subscribeApiKeyFunVault(vault => {
          if (!alive || seq !== generation) return;
          const next = bindingSummary(profiles, account, vault);
          setSummary(next);
          if (first && next.state === 'verified') {
            if ((previous.current && previous.current !== account?.id) || event?.type === 'cockpit-binding-verified') {
              setSignal(n => n + 1);
            }
            previous.current = account?.id;
          }
          first = false;
        });
      } catch {
        if (alive && seq === generation) setSummary({ state:'unavailable' });
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('cockpit-binding-verified', refresh);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('cockpit-binding-verified', refresh);
    };
  }, [liveId, revision]);

  const {state, running, label, keyLabel, isApi, model, plan} = summary;
  const ready = state === 'verified' || state === 'service';
  const accountName = isApi ? [label, keyLabel].filter(Boolean).map(v => maskSensitiveValue(v, masked)).join(' · ')
    : ['ChatGPT', plan && plan.toLowerCase() !== 'chatgpt' ? plan : ''].filter(Boolean).join(' ');
  const title = ({
    checking: tx('正在核对账号…', 'Checking account…'),
    unavailable: tx('暂时无法读取绑定', 'Binding unavailable'),
    unbound: tx('默认实例未指定账号', 'No account assigned'),
    service: tx('Codex API 服务', 'Codex API service'),
    different: tx('实例绑定与当前账号不同', 'Instance binding differs'),
    verified: accountName,
  })[state];
  const detail = state === 'service' ? tx('实例通过本地 API 服务连接', 'Using the local API service') : ready
    ? (isApi ? (model ? tx('启动模型', 'Startup model') + ' · ' + model : tx('API 账号 · 启动模型未指定', 'API account · No startup model specified'))
      : maskSensitiveValue(label, masked) || tx('官方账号', 'Official account'))
    : state === 'different' ? tx('请在「应用多开」核对实例设置', 'Review the binding in Instances')
    : state === 'unbound' ? tx('浏览中转站不会自动改变绑定', 'Browsing relays does not change the binding')
    : tx('以实例和账号的最新读取结果为准', 'Checking the instance and account together');
  const refreshLabel = tx('重新核对默认实例', 'Check the default instance again');
  return <section className={'binding-hero orbit-stage' + (dashboard ? ' binding-overview' : '')} data-state={state}>
    {scene < 0 ? <SignalRidge signal={signal} /> : <OrbitScene variant={scene} />}
    <div className="binding-readout" aria-live="polite" aria-atomic="true">
      <div className="binding-status">
        <span>{ready ? <CheckCircle2 size={15}/> : state === 'checking' ? <RefreshCw size={14} className="spin"/> : <CircleAlert size={15}/>}
          {ready ? tx('已核对绑定','Binding verified') : state === 'checking' ? tx('核对中','Checking') : tx('未确认','Unconfirmed')}</span>
        <span>{tx('Codex 默认实例','Default Codex instance')}</span>
        {typeof running === 'boolean' && <span className="binding-process">{running ? tx('运行中','Running') : tx('未运行','Stopped')}</span>}
      </div>
      <strong key={title} className="binding-name" title={title}>{title}</strong>
      <div className="binding-detail" title={detail}>{detail}</div>
    </div>
    <div className="binding-actions">
      <button type="button" title={refreshLabel} aria-label={refreshLabel} disabled={state === 'checking'} onClick={() => setRevision(i => i + 1)}><RefreshCw size={15} /></button>
      <OrbitMotion/>
    </div>
    {dashboard && <>
      <OrbitClock/>
      <div className="binding-scenes">
        {['ridge', 'sunset', 'polar', 'dawn'].map((name, i) => {
          const hint = i === 0 ? tx('信号山谷','Signal ridge') : t('nav.' + name);
          return <button key={name} type="button" title={hint} aria-label={hint} aria-pressed={scene === i - 1}
            onClick={() => {
              setScene(i - 1);
              localStorage.setItem(scenePreference, String(i - 1));
              if (i > 0) localStorage.setItem('cockpit.orbit.sky', String(i-1));
            }}>{i === 0 ? <Mountain size={15}/> : <i />}</button>;
        })}
      </div>
    </>}
  </section>;
}
