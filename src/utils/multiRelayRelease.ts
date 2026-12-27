import { parseUpdaterReleaseNotes } from './updaterReleaseNotes';

// Only stable, three-part release tags. Never follow links from a release body.
export function compareRelayRelease(tag: string, installed: string) {
  const parse = (value: string) => {
    const match = /^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.exec(value);
    if (!match) throw new Error('invalid');
    return match.slice(1).map(Number);
  };
  const remote = parse(tag);
  const local = parse(installed);
  const different = remote.findIndex((part, i) => part !== local[i]);
  return {
    tag,
    version: remote.join('.'),
    state: different === -1 ? 'current' : remote[different] > local[different] ? 'available' : 'ahead',
  } as const;
}

export type RelayReleaseInfo = { tag: string; body: string | null };

export function readRelayRelease(info: RelayReleaseInfo, installed: string) {
  if (typeof info?.tag !== 'string') throw new Error('invalid');
  return {
    ...compareRelayRelease(info.tag, installed),
    body: typeof info.body === 'string' ? info.body.slice(0, 128_000) : '',
  };
}

// Render plain text only. URLs for downloads are built separately from the validated tag.
function noteText(text: string) {
  return text
    .replace(/(!?)\[([^\[\]\n]*)\]\([^)\n]*\)/g, (_, image, label) => image ? '' : label)
    .replace(/<[^<>\n]*>/g, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const changelog = /^(?:本次更新|更新摘要|更新内容|更新日志|版本更新|主要变更|what['’]s (?:new|changed)|changelog|release notes|changes|highlights)\s*[:：]?$/i;
const otherSection = /^(?:下载|安装|致谢|免责|校验|测试结果|验证结果|downloads?\b|install(?:ation)?\b|checksums?\b|acknowledg|credits\b|new contributors\b|disclaimer\b)/i;

export function relayReleaseChanges(body: string, language: string): string[] {
  const localized = parseUpdaterReleaseNotes(body);
  const notes = language.toLowerCase().startsWith('zh')
    ? localized.releaseNotesZh || localized.releaseNotes
    : localized.releaseNotes || localized.releaseNotesZh;
  const lines = notes.replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const entries: string[] = [];
  const paragraphs: string[] = [];
  let sectionDepth = 0;
  let excludedDepth = 0;
  let inCode = false;
  let continuation = false;

  for (const line of lines) {
    const text = line.trim();
    const codeFence = /^(?:```|~~~)/.test(text);
    if (codeFence) inCode = !inCode;
    if (inCode || codeFence || !text || /^(?:---|\*\*\*)$/.test(text)) {
      continuation = false;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(text);
    if (heading) {
      const depth = heading[1].length;
      const title = noteText(heading[2]);
      continuation = false;
      if (sectionDepth && depth <= sectionDepth) break;
      if (excludedDepth && depth <= excludedDepth) excludedDepth = 0;
      if (!sectionDepth && changelog.test(title)) {
        // This project's release notes begin with platform-specific installation instructions.
        sectionDepth = depth;
        excludedDepth = 0;
        entries.length = paragraphs.length = 0;
      } else if (otherSection.test(title)) {
        excludedDepth = depth;
      }
      continue;
    }
    if (excludedDepth) continue;
    const bullet = /^(?:[-*+•]|\d+[.)、])\s+/.exec(text);
    const content = noteText(text.slice(bullet?.[0].length ?? 0));
    if (!content || /^(?:https?:\/\/|full changelog\s*[:：])/i.test(content)) continue;
    if (bullet) {
      entries.push(content);
      continuation = true;
    } else if (continuation && /^\s/.test(line)) {
      entries[entries.length - 1] += ' ' + content;
    } else {
      paragraphs.push(content);
      continuation = false;
    }
  }
  return entries.length ? entries : paragraphs;
}
