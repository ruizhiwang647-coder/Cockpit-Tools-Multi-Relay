import { CODEX_PROVIDER_GATEWAY_BIND_PREFIX, type InstanceProfile } from '../../types/instance';
import { resolveInstanceEffectiveBindAccountId } from '../../utils/codexLaunchPreviewRoutingBinding';

export function bindingAccountId(instance: InstanceProfile, currentId?: string | null) {
  const binding = resolveInstanceEffectiveBindAccountId({
    isDefaultInstance: Boolean(instance.isDefault),
    followLocalAccount: Boolean(instance.followLocalAccount),
    bindAccountId: instance.bindAccountId,
    localCurrentAccountId: currentId,
  });
  return binding?.startsWith(CODEX_PROVIDER_GATEWAY_BIND_PREFIX)
    ? binding.slice(CODEX_PROVIDER_GATEWAY_BIND_PREFIX.length)
    : binding;
}

export function accountInstanceNames(instances: InstanceProfile[], currentId: string | null, defaultName: string) {
  const result = new Map<string, string[]>();
  for (const instance of instances) {
    const id = bindingAccountId(instance, currentId);
    if (!id) continue;
    const names = result.get(id) ?? [];
    names.push(instance.isDefault ? defaultName : instance.name || instance.id);
    result.set(id, names);
  }
  return result;
}

// A newly started process or a changed binding invalidates the visible impact summary.
export function sameSwitchTarget(before: InstanceProfile | undefined, after: InstanceProfile | undefined) {
  return Boolean(before && after &&
    before.id === after.id && before.isDefault === after.isDefault &&
    before.userDataDir === after.userDataDir && before.name === after.name &&
    before.running === after.running && before.lastPid === after.lastPid &&
    before.followLocalAccount === after.followLocalAccount && before.bindAccountId === after.bindAccountId);
}

export function providerSaveScope(linkedIds: string[], editingAccountId?: string) {
  return [...new Set(editingAccountId ? [editingAccountId, ...linkedIds] : linkedIds)];
}

export function connectionHost(value?: string) {
  try {
    const parsed = new URL(value ?? '');
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.host : '';
  } catch {
    return '';
  }
}
