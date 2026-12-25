import { useEffect, useMemo, useState } from "react";
import type { CodexAccount } from "../../types/codex";
import { listModelProviderModels } from "../../services/modelProviderUsageService";
import { providerPickerModels, providerStartupModel, supportsProviderPicker } from "../../utils/codexDeepSeekAccess";

export function useProviderPicker(account: CodexAccount | null | undefined, gateway: boolean) {
  const enabled = gateway && supportsProviderPicker(account);
  const savedIds = JSON.stringify(account?.api_model_catalog ?? []);
  const source = useMemo(() => ({
    id: account?.id, saved: providerPickerModels(JSON.parse(savedIds)),
    preferred: account?.api_startup_model,
  }), [account?.id, account?.api_base_url, account?.api_provider_id, account?.api_wire_api,
    account?.api_auth_scheme, account?.openai_api_key, account?.api_startup_model, savedIds]);
  const [request, setRequest] = useState<typeof source | null>(null);
  const [result, setResult] = useState<{
    source: typeof source; models?: string[]; failed: boolean;
  }>();
  const [choice, setChoice] = useState<{ source: typeof source; id: string }>();
  const current = result?.source === source ? result : undefined;
  const ids = current?.models ?? source.saved;
  const selected = providerStartupModel(ids, choice?.source === source ? choice.id : source.preferred);
  const pending = enabled && (request === source || (!current && !source.saved.length));

  useEffect(() => {
    if (!pending || !source.id) return;
    let cancelled = false;
    // The backend resolves the URL and credentials from this account alone.
    void listModelProviderModels({ launchAccountId: source.id, baseUrl: "", apiKey: "" })
      .then(response => {
        const models = providerPickerModels(response.models.map(model => model.id));
        if (!models.length) throw new Error("EMPTY_CATALOG");
        if (!cancelled) setResult({ source, models, failed: false });
      })
      .catch(() => {
        if (!cancelled) setResult(previous => ({
          source, models: previous?.source === source ? previous.models : undefined, failed: true,
        }));
      })
      .finally(() => { if (!cancelled) setRequest(null); });
    return () => { cancelled = true; };
  }, [pending, source]);

  return {
    enabled, ids, selected, pending,
    failed: current?.failed, refreshed: current?.models,
    refresh: () => setRequest(source),
    choose: (id: string) => setChoice({ source, id }),
    blocked: enabled && (pending || !selected),
  };
}
