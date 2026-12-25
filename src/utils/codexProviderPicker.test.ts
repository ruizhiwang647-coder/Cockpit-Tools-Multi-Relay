import test from "node:test";
import assert from "node:assert/strict";
import { buildCodexProviderGatewayBindId } from "../types/instance.ts";
import {
  providerPickerModels, providerStartupModel, resolveCodexProviderAccessMode,
  resolveCodexProviderBindAccountId, supportsProviderPicker,
} from "./codexDeepSeekAccess.ts";

const relay = {
  id: "provider-a", api_provider_mode: "custom" as const, auth_mode: "apikey",
  api_base_url: "https://relay.example/v1",
};

test("custom relay launches with its own gateway even before discovery", () => {
  assert.equal(resolveCodexProviderAccessMode(relay), "gateway");
  assert.equal(resolveCodexProviderBindAccountId(relay), buildCodexProviderGatewayBindId(relay.id));
  const other = { ...relay, id: "provider-b", api_model_catalog: ["other-model"] };
  assert.equal(resolveCodexProviderBindAccountId(other), buildCodexProviderGatewayBindId(other.id));
});

test("manual transport choices and subscription/official accounts stay separate", () => {
  for (const mode of ["direct", "cdp"]) {
    const account = { ...relay, api_instance_access_mode: mode };
    assert.equal(resolveCodexProviderAccessMode(account), mode);
    assert.equal(resolveCodexProviderBindAccountId(account), relay.id);
  }
  for (const override of [
    { auth_mode: "chatgpt" }, { api_provider_mode: "openai_builtin" as const },
    { api_base_url: "https://api.openai.com/v1" }, { api_provider_id: "cockpit_chatgpt_plan" },
    { api_credential_ref: "linked" }, { upstream_grok_account_id: "linked" },
  ]) {
    assert.equal(supportsProviderPicker({ ...relay, ...override }), false);
    assert.equal(resolveCodexProviderAccessMode({ ...relay, ...override }), undefined);
  }
});

test("picker retains upstream spelling and never carries an unavailable selection across relays", () => {
  const school = providerPickerModels([" DeepSeek-V4.1-Flash ", "GLM-5.3", "glm-5.3", "GLM-5.3-Flash", "", "Qwen3.8-Flash"]);
  assert.deepEqual(school, ["DeepSeek-V4.1-Flash", "GLM-5.3", "GLM-5.3-Flash", "Qwen3.8-Flash"]);
  assert.equal(providerStartupModel(school, "glm-5.3"), "GLM-5.3");
  assert.equal(providerStartupModel(["another-model"], "GLM-5.3"), "another-model");
  assert.equal(providerStartupModel([], "GLM-5.3"), undefined);
});
