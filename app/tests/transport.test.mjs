import test from "node:test";
import assert from "node:assert/strict";
import { build } from "vite";

// Exercise the same compile-time switch as the website, without a server or credentials.
async function client(mode) {
  const output = await build({
    configFile: false, envFile: false, mode, logLevel: "silent",
    build: {
      write: false, minify: false,
      lib: { entry: "src/data.ts", formats: ["es"] },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
  const chunk = [output].flat()[0].output.find(file => file.isEntry);
  return import("data:text/javascript;base64," + Buffer.from(chunk.code).toString("base64"));
}

test("a default build loads the full dashboard without any HTTP fallback", async t => {
  const network = t.mock.method(globalThis, "fetch", () => { throw Error("unexpected network"); });
  globalThis.window = globalThis;
  try {
    const app = await client("production");
    const data = await app.loadDashboard();
    assert.equal(data.overview.generated_from, "synthetic");
    assert.equal(data.daily.count, 42);
    assert.equal(await app.loadDailyDetail("2030-01-01"), null);
    assert.equal((await app.triggerLatestSync()).status, "error");
    assert.equal(network.mock.callCount(), 0);
  } finally {
    delete globalThis.window;
  }
});

test("live mode uses same-origin requests and never treats HTML as a successful sync", async t => {
  const network = t.mock.method(globalThis, "fetch", () => Promise.resolve(new Response("<html></html>")));
  globalThis.window = globalThis;
  try {
    const app = await client("live");
    await assert.rejects(app.triggerLatestSync(), /格式不正确/);
    const [path, options] = network.mock.calls[0].arguments;
    assert.equal(path, "/api/sync/latest");
    assert.equal(options.method, "POST");
    assert.equal(options.mode, "same-origin");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
  } finally {
    delete globalThis.window;
  }
});
