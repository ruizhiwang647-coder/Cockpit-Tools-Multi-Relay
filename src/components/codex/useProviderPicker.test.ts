import test from "node:test";
import assert from "node:assert/strict";
import { deferred, loadHookModule, settlePromises } from "../../../tests/helpers/reactHookHarness";
import * as access from "../../utils/codexDeepSeekAccess";

const relay = {
  id: "a", auth_mode: "apikey", api_provider_mode: "custom",
  api_base_url: "https://relay.example/v1",
};

function createPicker(listModelProviderModels: (input: { launchAccountId: string }) => Promise<unknown>) {
  return loadHookModule(new URL("./useProviderPicker.ts", import.meta.url), {
    "../../utils/codexDeepSeekAccess": access,
    "../../services/modelProviderUsageService": { listModelProviderModels },
  });
}

test("empty catalog discovers only for the current gateway, ignoring late responses", async () => {
  const first = deferred<unknown>();
  const second = deferred<unknown>();
  const requests: string[] = [];
  const hook = createPicker(({ launchAccountId }) => {
    requests.push(launchAccountId);
    return launchAccountId === "a" ? first.promise : second.promise;
  });
  hook.render(() => hook.exports.useProviderPicker(relay, false));
  hook.render(() => hook.exports.useProviderPicker({ ...relay, auth_mode: "chatgpt" }, true));
  assert.deepEqual(requests, []);
  assert.equal(hook.render(() => hook.exports.useProviderPicker(relay, true)).blocked, true);
  hook.render(() => hook.exports.useProviderPicker({ ...relay, id: "b" }, true));
  second.resolve({ models: [{ id: "GLM-5.3" }, { id: "Qwen3.8-Flash" }] });
  await settlePromises();
  hook.flush().choose("Qwen3.8-Flash");
  first.resolve({ models: [{ id: "unrelated" }] });
  await settlePromises();
  const picker = hook.flush();
  assert.deepEqual(requests, ["a", "b"]);
  assert.equal(picker.selected, "Qwen3.8-Flash");
  assert.deepEqual([...picker.ids], ["GLM-5.3", "Qwen3.8-Flash"]);
  assert.equal(picker.blocked, false);
});

test("saved choices survive a failed refresh, and missing models fall back on success", async () => {
  let calls = 0;
  const hook = createPicker(async () => {
    if (++calls === 1) throw new Error("offline");
    return { models: [{ id: "new-model" }] };
  });
  const start = hook.render(() => hook.exports.useProviderPicker({
    ...relay, api_model_catalog: ["first", "second"], api_startup_model: "second",
  }, true));
  assert.equal(calls, 0);
  start.refresh();
  assert.equal(hook.flush().blocked, true);
  await settlePromises();
  const fallback = hook.flush();
  assert.equal(fallback.failed, true);
  assert.equal(fallback.selected, "second");
  assert.equal(fallback.blocked, false);
  fallback.refresh();
  hook.flush();
  await settlePromises();
  assert.equal(hook.flush().selected, "new-model");
});

test("an empty response cannot launch with a foreign catalog", async () => {
  const hook = createPicker(async () => ({ models: [] }));
  hook.render(() => hook.exports.useProviderPicker(relay, true));
  await settlePromises();
  const state = hook.flush();
  assert.equal(state.failed, true);
  assert.equal(state.blocked, true);
  assert.equal(state.selected, undefined);
});
