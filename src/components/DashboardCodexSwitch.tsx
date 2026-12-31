import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle, Repeat2 } from 'lucide-react';
import { listInstances } from '../services/codexInstanceService';
import { getCurrentCodexAccount } from '../services/codexService';
import { useCodexAccountStore } from '../stores/useCodexAccountStore';
import { bindingSummary } from '../utils/bindingSummary';
import { resolveCodexAccountDisplayName } from '../utils/codexAccountDisplayName';
import type { CodexAccount } from '../types/codex';

interface Props {
  current?: CodexAccount | null;
  target: CodexAccount;
  mask: (value?: string | null) => string;
  onDismiss: () => void;
}

export function DashboardCodexSwitch({current, target, mask, onDismiss}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [original] = useState(current);
  const [phase, setPhase] = useState<'preview'|'busy'|'verified'|'unknown'>('preview');
  const { i18n } = useTranslation();
  const tx = (cn: string, en: string) => i18n.language.startsWith('zh') ? cn : en;
  const busy = phase === 'busy';
  const finished = phase === 'verified' || phase === 'unknown';

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function describe(account?: CodexAccount | null) {
    if (!account) return tx('暂无当前账号', 'No current account');
    const label = resolveCodexAccountDisplayName(account);
    return (account.openai_api_key && label.includes(account.openai_api_key)) || /sk-[\w-]{12,}/i.test(label)
      ? tx('已隐藏', 'Hidden') : mask(label);
  }

  async function apply() {
    if (phase !== 'preview') return;
    setPhase('busy');
    try {
      await useCodexAccountStore.getState().switchAccount(target.id, { reconcileAfterSwitch: true });
      const [profiles, account] = await Promise.all([listInstances(), getCurrentCodexAccount()]);
      if (account?.id === target.id && bindingSummary(profiles, account).state === 'verified') {
        window.dispatchEvent(new Event('cockpit-binding-verified'));
        setPhase('verified');
      } else setPhase('unknown');
    } catch {
      setPhase('unknown');
    }
  }

  return <dialog ref={dialog} className="overview-switch" aria-labelledby="overview-switch-title"
    onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}>
    <h2 id="overview-switch-title"><Repeat2 size={19}/>{tx('切换 Codex 账号', 'Switch Codex account')}</h2>
    <div className="switch-path">
      <div><small>{tx('切换前', 'From')}</small><strong>{describe(original)}</strong></div>
      <ArrowRight size={19}/>
      <div><small>{tx('目标账号', 'To')}</small><strong>{describe(target)}</strong></div>
    </div>
    <p role="status" data-phase={phase}>
      {phase === 'preview' && tx('请先保存工作，切换可能重启 Codex。继续旧对话时，历史上下文可能会发送至目标服务。', 'Save your work first. Codex may restart and continuing a chat may send its history to the destination service.')}
      {busy && <><LoaderCircle size={17} className="spin"/>{tx('正在切换并核对默认实例…', 'Switching and checking the default instance…')}</>}
      {phase === 'verified' && <><CircleCheck size={17}/>{tx('已确认默认实例绑定目标账号。', 'Default instance binding verified.')}</>}
      {phase === 'unknown' && <><CircleAlert size={17}/>{tx('未能确认切换结果。请在「应用多开」核对默认实例及账号状态，再决定是否重试。', 'Switch unconfirmed. Check the default instance and account before retrying.')}</>}
    </p>
    <footer>
      {!finished && <button type="button" disabled={busy} className="btn btn-secondary" onClick={onDismiss}>{tx('取消','Cancel')}</button>}
      <button type="button" disabled={busy} className="btn btn-primary" onClick={finished ? onDismiss : apply}>
        {finished ? tx('关闭','Close') : busy ? tx('切换中…','Switching…') : tx('确认切换','Switch account')}
      </button>
    </footer>
  </dialog>;
}
