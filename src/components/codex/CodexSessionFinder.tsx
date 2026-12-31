import { useState } from 'react';
import { ChevronRight, RefreshCw, ScanSearch, SlidersHorizontal, Wrench } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { repairSessionVisibilityAcrossInstances } from '../../services/codexInstanceService';
import { readVisibilityFindings, singleInstancePreview } from './sessionDiagnostics';
import { SingleSelectDropdown, type SingleSelectOption } from '../SingleSelectDropdown';

interface Props {
  choices: SingleSelectOption[];
  targetId: string;
  matched: number;
  counts: Map<string, number>;
  filtered: boolean;
  busy: boolean;
  onClear: () => void;
  onCompare: (id: string) => void;
  onTools: () => void;
}

export function CodexSessionFinder({
  choices, targetId, matched, counts, filtered, busy, onClear, onCompare, onTools,
}: Props) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const [choice, setChoice] = useState(targetId);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ id: string; findings: ReturnType<typeof readVisibilityFindings> }>();
  const target = choices.find(item => item.value === choice) ?? choices[0];
  const id = target?.value;
  const findings = id && result?.id === id ? result.findings : undefined;
  const missing = id ? matched - (counts.get(id) ?? 0) : 0;

  async function checkVisibility() {
    if (!id || busy || checking) return;
    setResult(undefined);
    setChecking(true);
    try {
      const preview = await repairSessionVisibilityAcrossInstances(undefined, singleInstancePreview(id));
      setResult({ id, findings: readVisibilityFindings(preview, id) });
    } catch {
      setResult({ id, findings: null });
    } finally {
      setChecking(false);
    }
  }

  const inspection = findings === undefined
    ? zh ? '仅预览该实例的可见性和索引变更，不写入会话。' : 'Preview visibility and index changes for this instance without writing sessions.'
    : findings === null
      ? zh ? '未能检查此实例，请刷新实例后重试。' : 'Could not inspect this instance. Refresh and try again.'
      : [
          findings.changes
            ? zh ? '有可修复项，请在维护工具中核对范围后预览。' : 'Potential changes found. Review scope and preview in Maintenance.'
            : !findings.partial && (zh ? '快速检查未发现需调整的条目。' : 'Quick preview found no changes.'),
          findings.partial && (zh ? '部分文件未能检查，结果可能不完整。' : 'Some files were skipped. Results may be incomplete.'),
        ].filter(Boolean).join(' ');

  return (
    <section className="session-finder" id="codex-session-finder">
      <div className="session-finder-scope">
        <strong>{zh ? '检查哪个实例？' : 'Which instance?'}</strong>
        {target ? <SingleSelectDropdown value={target.value} options={choices} onChange={setChoice}
          ariaLabel={t('codex.sessionManager.targetModal.targetInstance')} disabled={checking || busy} />
          : <span>{zh ? '请先刷新实例列表' : 'Refresh the instance list first'}</span>}
      </div>
      <div className="session-finder-row">
        <SlidersHorizontal size={17} />
        <div><strong>{zh ? '检查筛选范围' : 'Check search filters'}</strong>
          <p>{zh ? '核对 Codex 中的项目、归档及当前实例。也可以清除这里的标题与类型限制。'
            : 'Check project, archive and instance in Codex. Clear the title and type filters here.'}</p></div>
        <button type="button" className="btn btn-secondary" disabled={!filtered || busy || checking} onClick={onClear}>
          {filtered ? zh ? '重置筛选' : 'Reset filters' : zh ? '无限制' : 'All results'}
        </button>
      </div>
      <div className="session-finder-row">
        <ScanSearch size={17} />
        <div><strong>{zh ? '可见性与索引' : 'Visibility and index'}</strong>
          <p role="status">{checking ? zh ? '正在检查…' : 'Checking…' : inspection}</p></div>
        {findings?.changes ? <button type="button" className="btn btn-secondary" onClick={onTools}>
          <Wrench size={15} />{zh ? '维护工具' : 'Maintenance'}
        </button> : <button type="button" className="btn btn-secondary" disabled={!id || busy || checking}
          onClick={() => void checkVisibility()}>
          {checking && <RefreshCw size={14} className="icon-spin" />}{zh ? '只读检查' : 'Read-only check'}
        </button>}
      </div>
      {choices.length > 1 && <div className="session-finder-row">
        <ChevronRight size={17} />
        <div><strong>{zh ? '其他实例中的会话' : 'Conversations on other instances'}</strong>
          <p>{zh ? '当前匹配的 ' + matched + ' 条记录中，' + missing + ' 条未出现在所选实例。查看不会复制会话。'
            : missing + ' of ' + matched + ' matching sessions are missing here. Viewing does not copy them.'}</p></div>
        <button type="button" className="btn btn-secondary" disabled={!id || busy || checking || !missing}
          onClick={() => id && onCompare(id)}>{zh ? '查看差异' : 'View differences'}</button>
      </div>}
    </section>
  );
}
