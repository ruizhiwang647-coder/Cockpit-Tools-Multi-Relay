import type { SettingsPageViewProps } from '../SettingsPageView';

export type SettingsTab = SettingsPageViewProps['activeTab'];

// Suggest a destination from translated labels only. Mounting inactive panels
// just to search them would load accounts, scan storage and start other effects.
export function settingSearchHints(t: (key: string) => string, zh: boolean): Record<SettingsTab, string[]> {
  const labels = (prefix: string, keys: string) => keys.split(/\s+/).map(key => t(prefix + '.' + key));
  const general = (keys: string) => labels('settings.general', keys);
  return {
    general: [
      zh ? '导航布局' : 'Navigation', zh ? '工作区' : 'Workspace', t('nav.dockMode'),
      ...general('sideNavLayout sideNavLayoutClassic sideNavLayoutOriginal theme themeColor reducedMotion uiScale language'),
      ...general('defaultTerminal closeBehavior startupMinimized rememberMainWindowState timeDisplayMode showTrayIcon'),
      ...general('hideDockIcon trayIconStyle menuBarQuota appAutoLaunch tokenKeeper autoImportFromLocal startupPage'),
      ...general('floatingCardStartup floatingCardAlwaysOnTop floatingCardStyle floatingCardOpacity floatingCardShowNow'),
      ...labels('settings.background', 'title description builtInSkins mySkins strength blur position'),
    ],
    platforms: [
      ...general('antigravitySettingsTitle claudeSettingsTitle githubCopilotSettingsTitle windsurfSettingsTitle kiroSettingsTitle'),
      ...general('codebuddySettingsTitle codebuddyCnSettingsTitle workbuddyAiSettingsTitle orcaTitle t3codeTitle'),
      ...general('autoRefresh autoSwitchAccountScope codexSettingsTitle codexAutoRefresh codexLocalAccessEntryVisible'),
      ...general('codexOAuthAppVersion codexSyncWsl codexWslConfigDir codexAppUiInjection codexAppPath codexLaunchOnSwitch'),
      ...general('codexAutomaticSessionRepair codexAutoRestoreTakeoverOnLaunch codexRestartSpecifiedAppOnSwitch codexHideRelayQuota'),
      ...general('opencodeAuthOverwrite openclawAuthOverwrite hermesAuthOverwrite opencodeRestart opencodeAppPath'),
      ...labels('quickSettings', 'qoder.title qoderCn.title zcode.title trae.title workbuddy.title minimaxCode.title zed.title cursor.title grok.title'),
      ...labels('quickSettings', 'autoSwitch.enable autoSwitch.threshold quotaAlert.enable quotaAlert.threshold'),
      t('nav.gemini'),
    ],
    network: [
      ...general('externalNetwork webdavAllowedDomains'),
      ...labels('settings.network', 'wsService preferredPort currentPort reportTitle reportService reportPort reportToken proxyTitle'),
    ],
    data: [
      ...general('errorReporting dataDir accountManagement'),
      ...labels('settings.storageOverview', 'title estimated'),
      ...labels('settings.transfer', 'backup.directoryTitle backup.title exportTitle importTitle'),
      ...labels('settings.webdav', 'groupTitle urlTitle usernameTitle remoteDirTitle passwordTitle retentionTitle statusTitle remoteListTitle'),
    ],
    about: [
      t('releaseHub.auto'), t('settings.general.updateReminder'),
      ...labels('settings.commandLine', 'title description aiSetup mcpTitle skillTitle'),
    ],
  };
}

export function visibleSettingMatches(root: Element, text: string) {
  const targets = [
    '.settings-row', '.group-title', '.background-settings-heading',
    '.background-settings h4', '.background-adjustments > *',
  ];
  return Array.from(root.querySelectorAll<HTMLElement>(targets.join(', '))).filter(row => {
    if (!row.getClientRects().length) return false;
    // Never search input values, account selectors, generated links or tokens.
    const labels = row.matches('.settings-row')
      ? row.querySelectorAll('.row-title, .row-label > .row-desc, .workspace-choices span, .settings-desktop-cli-info > p')
      : [row.matches('.background-adjustments > *') ? row.querySelector(':scope > span') ?? row : row];
    return row.dataset.searchLabel?.toLowerCase().includes(text)
      || Array.from(labels).some(label => label.textContent?.toLowerCase().includes(text));
  });
}
