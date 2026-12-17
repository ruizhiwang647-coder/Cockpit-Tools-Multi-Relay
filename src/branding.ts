import tauriConfig from '../src-tauri/tauri.conf.json';

const bundle: { publisher?: string; homepage?: string } = tauriConfig.bundle;

export const appName = tauriConfig.productName;
export const appPublisher = bundle.publisher;
export const appHomepage = bundle.homepage;
export const appUpdatesEnabled = tauriConfig.plugins.updater.endpoints.length > 0;
export const showUpstreamNews = false;
export const upstreamProjectUrl = 'https://github.com/jlcodes99/cockpit-tools/releases/tag/v1.5.10';
export const licenseUrl = 'https://creativecommons.org/licenses/by-nc-sa/4.0/';
