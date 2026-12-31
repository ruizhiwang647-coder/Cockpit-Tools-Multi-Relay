import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Columns2, PanelBottom, PanelLeft, PanelLeftOpen } from 'lucide-react';
import { useSideNavLayoutStore } from '../../stores/useSideNavLayoutStore';
import {
  selectLayout, setCompactLayout, useWorkspaceLayout, type NavigationStyle,
} from '../../components/layout/workspaceLayout';
import './WorkspaceAppearance.css';

export function WorkspaceAppearance() {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const mode = useSideNavLayoutStore(s => s.mode);
  const setMode = useSideNavLayoutStore(s => s.setMode);
  const { layout, compact } = useWorkspaceLayout(mode);
  const id = useId();
  const layouts = [
    { value: 'rail', label: zh ? '工作区' : 'Workspace', icon: Columns2 },
    { value: 'dock', label: t('nav.dockMode'), icon: PanelBottom },
    { value: 'classic', label: t('settings.general.sideNavLayoutClassic'), icon: PanelLeftOpen },
    { value: 'original', label: t('settings.general.sideNavLayoutOriginal'), icon: PanelLeft },
  ] as const;
  const labels: Record<NavigationStyle, string> = {
    rail: zh ? '左侧按任务导航，顶部选择平台。' : 'Choose tasks on the left and platforms at the top.',
    dock: zh ? '底部显示常用平台，顶部保留工具。' : 'Pinned platforms below, with tools at the top.',
    classic: zh ? '可折叠的侧栏显示常用平台和名称。' : 'A collapsible sidebar with pinned platforms and labels.',
    original: zh ? '使用悬浮图标侧栏。' : 'Use the floating icon sidebar.',
  };

  return <section className="settings-group workspace-appearance">
    <div className="settings-row" data-search-label={t('settings.general.sideNavLayout')}>
      <div className="row-label">
        <div className="row-title" id={id}>{zh ? '导航布局' : 'Navigation'}</div>
        <div className="row-desc">{labels[layout]}</div>
      </div>
      <div className="workspace-choices" role="radiogroup" aria-labelledby={id}>
        {layouts.map(({ value, icon: Icon, label }) =>
          <label key={value}>
            <input type="radio" name={id} checked={layout === value} onChange={() => selectLayout(value, setMode)} />
            <Icon size={17} /><span>{label}</span>
            {layout === value && <Check size={14} />}
          </label>)}
      </div>
    </div>
    {layout === 'rail' && <div className="settings-row">
      <div className="row-label">
        <div className="row-title" id={id + '-density'}>{zh ? '导航密度' : 'Navigation density'}</div>
        <div className="row-desc">{zh ? '小窗口会自动缩窄侧栏。' : 'The rail narrows automatically on smaller windows.'}</div>
      </div>
      <div className="workspace-choices" role="radiogroup" aria-labelledby={id + '-density'}>
        {[false, true].map(value => <label key={String(value)}>
          <input type="radio" name={id + '-density'} checked={compact === value} onChange={() => setCompactLayout(value)} />
          <span>{value ? (zh ? '紧凑' : 'Compact') : (zh ? '舒适' : 'Comfortable')}</span>
          {compact === value && <Check size={14} />}
        </label>)}
      </div>
    </div>}
  </section>;
}
