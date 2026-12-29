const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const dir = path.join(root, ".qa");
fs.mkdirSync(dir, { recursive: true });
const api = "http://127.0.0.1:8104/api/v1";
const baseURL = "http://127.0.0.1:3104";
const backend = spawn(
  path.join(
    root,
    "backend/.venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  ),
  ["-m", "tests.preview"],
  { cwd: path.join(root, "backend"), stdio: "inherit", windowsHide: true },
);
const frontend = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3104"],
  { stdio: "inherit", windowsHide: true },
);
async function ready(url) {
  for (let i = 0; i < 50; i++) {
    if (frontend.exitCode !== null || backend.exitCode !== null)
      throw Error("Fixture process exited");
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw Error("Server unavailable");
}
async function run() {
  await Promise.all([ready(api + "/health"), ready(baseURL)]);
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await browser.newPage({
      baseURL,
      viewport: { width: 1440, height: 930 },
    });
    await p.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return [baseURL, new URL(api).origin].includes(origin)
        ? route.continue()
        : route.abort();
    });
    p.setDefaultTimeout(9000);
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const snap = (name) =>
      p.screenshot({ path: path.join(dir, name + ".png") });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.log("console", m.text().slice(0, 170));
    });
    p.on("response", (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url().split("?")[0]);
    });
    try {
      await p.goto("/");
      await p.getByLabel("Work email").waitFor();
      await snap("login");
      await p.getByLabel("Work email").fill("owner@example.com");
      await p.locator("[name=password]").fill("fixture value");
      await btn("Sign in").click();
      await p.getByText("Revenue overview", { exact: true }).waitFor();
      await p.waitForTimeout(850);
      await snap("desktop");
      const header = await p.locator("header").elementHandle();
      const calls = [];
      const track = (request) => {
        if (request.url().startsWith(api + "/")) calls.push(request.url());
      };
      p.on("request", track);
      for (const section of ["Tasks", "Projects", "Orders", "Overview"]) {
        await btn(section).click();
        await p.getByRole("heading", { name: section, exact: true }).waitFor();
        assert.ok(await header.evaluate((node) => node.isConnected));
      }
      p.off("request", track);
      assert.deepEqual(calls, []);
      console.log("Sidebar navigation retained the workspace and made zero API calls");
      for (const width of [320, 375, 390, 768, 1024, 1366, 1440, 1920]) {
        await p.setViewportSize({ width, height: 900 });
        await p.waitForTimeout(330);
        const overflow = await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        console.log(width, overflow);
        if (width === 390 || overflow) await snap("screen" + width);
        assert.equal(overflow, 0);
      }
      await p.setViewportSize({ width: 1366, height: 900 });
      const baseline = await p.locator(".metric strong").first().innerText();
      const res = await p.request.post(api + "/public/inquiries", {
        data: {
          name: "Cedar Example",
          email: "cedar@example.com",
          service: "Design",
          message: "Refresh our booking experience",
        },
      });
      assert.equal(res.status(), 201);
      await p.goto("/inquiries");
      await p
        .getByText("Cedar Example", { exact: true })
        .locator("..")
        .locator(".primary-link")
        .click();
      p.on("dialog", (dialog) => dialog.accept());
      await btn("Convert to client").click();
      await btn("Create order").click();
      await p.locator("[name=advance]").fill("250.50");
      await p.locator(".lineitem input").first().fill("Design");
      await p.locator(".lineitem input").nth(2).fill("1200");
      async function submit(kind, button = "Save") {
        const response = p.waitForResponse(
          (r) =>
            r.url() === api + "/" + kind && r.request().method() === "POST",
        );
        await btn(button).click();
        const result = await response;
        assert.equal(result.status(), 201, await result.text());
        await p.locator(".editor").waitFor({ state: "hidden" });
        return result.json();
      }
      const order = await submit("orders");
      await p.goto("/orders/" + order.id);
      await btn("Create project").click();
      const project = await submit("projects");
      await p.goto("/projects/" + project.id);
      await btn("Add task").click();
      await p.locator("[name=name]").fill("Build a booking page");
      await submit("tasks");
      await p.goto("/orders/" + order.id);
      await btn("Generate invoice").click();
      await submit("invoices", "Issue invoice");
      await p.goto("/");
      await p.getByText("Revenue overview", { exact: true }).waitFor();
      const revenue = await p.locator(".metric strong").first().innerText();
      const num = (x) => Number(x.replace(/[^0-9.]/g, ""));
      assert.equal(num(revenue) - num(baseline), 250.5);
      console.log("Verified inquiry through invoice and revenue increase");
      await p.keyboard.press("Control+k");
      await p.getByPlaceholder("Search workspace…").fill("Ari Stone");
      await p.keyboard.press("Escape");
      for (const k of [
        "inquiries",
        "leads",
        "orders",
        "clients",
        "projects",
        "tasks",
        "demos",
        "invoices",
        "payments",
        "expenses",
        "services",
        "portfolio",
        "notifications",
        "settings",
      ]) {
        await p.goto("/" + k);
        await p.locator("h1").first().waitFor();
        if (k !== "settings") await p.locator(".heading").first().waitFor();
        if (k === "orders") {
          await p.waitForTimeout(400);
          await snap("orders");
          await p.locator(".primary-link").first().click();
          await btn("Record payment").waitFor();
        }
        if (k === "tasks") {
          await btn("Calendar").click();
          await p.locator(".calendar").waitFor();
        }
        if (k === "leads") {
          await btn("Board").click();
          await p.locator(".lane").first().waitFor();
        }
        if (k === "clients") {
          await btn("New client").click();
          await p.locator("[name=name]").fill("Test Browser");
          await btn("Save").click();
          await p.getByText("Test Browser", { exact: true }).first().waitFor();
        }
        if (k === "projects") {
          await p.setViewportSize({ width: 320, height: 760 });
          await p.waitForTimeout(400);
          await snap("mobile-list");
          assert.equal(
            await p.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
            0,
          );
          await btn("Toggle Sidebar").first().click();
          await p.getByRole("dialog").waitFor();
          await p.keyboard.press("Escape");
          await p.setViewportSize({ width: 1366, height: 900 });
        }
      }
      assert.deepEqual(errors, []);
      console.log("UI checks passed");
    } catch (e) {
      await snap("failure");
      console.log(errors);
      throw e;
    }
  } finally {
    await browser.close();
  }
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    backend.kill();
    frontend.kill();
  });
