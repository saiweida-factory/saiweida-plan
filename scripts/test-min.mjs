import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const quotesFile = path.join(root, "data", "quotes.json");
const quotesText = fs.readFileSync(quotesFile, "utf8");
const quotePayload = JSON.parse(quotesText);

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...values) {
    values.forEach((value) => this.values.add(value));
  }

  remove(...values) {
    values.forEach((value) => this.values.delete(value));
  }

  toggle(value, force) {
    if (force === true) {
      this.values.add(value);
      return true;
    }
    if (force === false) {
      this.values.delete(value);
      return false;
    }
    if (this.values.has(value)) {
      this.values.delete(value);
      return false;
    }
    this.values.add(value);
    return true;
  }

  contains(value) {
    return this.values.has(value);
  }
}

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.hidden = false;
    this.open = false;
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.paused = true;
    this.muted = false;
    this.scrollTop = 0;
    this.offsetWidth = 0;
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = new FakeClassList();
    this.attributes = {};
    this.files = [];
    this.children = [];
    this.events = {};
  }

  addEventListener(type, handler) {
    if (!this.events[type]) this.events[type] = [];
    this.events[type].push(handler);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  hasAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name);
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  remove() {}
  focus() {}
  select() {}
  click() {}
  close() {
    this.open = false;
  }
  showModal() {
    this.open = true;
  }
  reset() {}
  scrollIntoView() {}
  pause() {
    this.paused = true;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  closest() {
    return null;
  }
}

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(String(key), String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
    clear() {
      values.clear();
    }
  };
}

function createBrowserContext() {
  const ids = [...indexHtml.matchAll(/\bid="([^"]+)"/g)]
    .map((match) => match[1]);
  const elements = new Map(ids.map((id) => [id, new FakeElement(id)]));
  elements.get("appShell").hidden = true;
  elements.get("passwordGate").hidden = true;
  elements.get("showDailyQuoteInput").checked = true;
  elements.get("backgroundMusicEnabledInput").checked = true;
  elements.get("audioPanel").hidden = true;
  elements.get("updateBanner").hidden = true;
  elements.get("capsuleDueBanner").hidden = true;

  const localStorage = createStorage({
    "life-editor-onboarding-v1": JSON.stringify({
      done: true,
      completedAt: 1
    })
  });
  const document = {
    readyState: "complete",
    visibilityState: "visible",
    body: new FakeElement("body"),
    documentElement: new FakeElement("html"),
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new FakeElement(id));
      return elements.get(id);
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    addEventListener() {}
  };

  let nextId = 1;
  const window = {
    document,
    localStorage,
    innerHeight: 844,
    innerWidth: 390,
    devicePixelRatio: 1,
    scrollTo() {},
    addEventListener() {},
    requestAnimationFrame() {},
    setInterval() {
      return 1;
    },
    clearInterval() {},
    setTimeout() {
      return 1;
    },
    clearTimeout() {},
    history: {
      state: {},
      pushState(state) {
        this.state = state;
      },
      back() {}
    },
    location: {
      href: "http://localhost/",
      search: "",
      assign() {}
    },
    navigator: {
      userAgent: "node-test",
      language: "zh-CN"
    },
    crypto: {
      randomUUID() {
        nextId += 1;
        return `test-id-${nextId}`;
      }
    },
    confirm() {
      return true;
    },
    alert() {},
    visualViewport: {
      height: 844,
      offsetTop: 0,
      addEventListener() {}
    },
    fetch: async () => ({
      ok: true,
      status: 200,
      async json() {
        return JSON.parse(quotesText);
      }
    })
  };
  window.window = window;
  window.self = window;
  window.globalThis = window;
  window.HTMLElement = FakeElement;
  window.URL = URL;
  window.Blob = Blob;
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;

  return {
    window,
    document,
    localStorage,
    elements
  };
}

function instrumentAppScript(script) {
  const injection = `
      window.__lifeEditorTest = {
        state,
        getSecurityState: () => securityState,
        getDailyGrid: () => dailyGrid,
        getTimeCapsuleStore: () => timeCapsuleStore,
        getBodyRecordStore: () => bodyRecordStore,
        getQuotesState: () => quotesState,
        loadSettings,
        loadQuotesIfNeeded,
        reloadSecurityState() {
          securityState = loadSecurityState();
          return securityState;
        },
        requiresPasswordOnOpen,
        verifyPassword,
        fallbackPasswordHash,
        isGridDayDone,
        toggleGridDate,
        phaseForDay,
        phaseRange,
        phaseHasEnded,
        phaseGridMetrics,
        syncPhaseSettlementDraftsForMonth,
        syncTimeCapsules,
        dueTimeCapsules,
        normalizeTimeCapsuleStore,
        buildExportPayload,
        normalizeImportedBackup,
        resetDataForTest(fixture = {}) {
          window.localStorage.clear();
          dailyGrid = normalizeDailyGrid(fixture.dailyGrid || null);
          timeCapsuleStore = normalizeTimeCapsuleStore(
            fixture.timeCapsules || null
          );
          yearbookSnapshots = normalizeYearbookStore(
            fixture.yearbooks || null
          );
          entitlementState = normalizeEntitlement(
            fixture.entitlement || null
          );
          bodyRecordStore = normalizeBodyRecordStore(
            fixture.bodyRecords || null
          );
          Object.entries(fixture.months || {}).forEach(
            ([monthKey, documentData]) => {
              storageSet(
                monthStorageKey(monthKey),
                JSON.stringify(
                  normalizeMonthDocument(documentData, monthKey)
                )
              );
            }
          );
          state.todayKey = fixture.todayKey || state.todayKey;
          state.selectedMonth = state.todayKey.slice(0, 7);
          state.settings = {
            ...state.settings,
            ...(fixture.settings || {})
          };
          if (fixture.dailyGrid) saveDailyGrid();
          if (fixture.timeCapsules) saveTimeCapsules();
          if (fixture.yearbooks) saveYearbookSnapshots();
          if (fixture.entitlement) saveEntitlement();
          return true;
        }
      };
`;
  return script.replace(/\}\)\(\);\s*$/, `${injection}    })();\n`);
}

const browser = createBrowserContext();
const context = vm.createContext({
  ...browser.window,
  console
});
context.window = context;
context.globalThis = context;
context.self = context;
const scriptMatch = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, "index.html must contain an inline application script");
const applicationScript = instrumentAppScript(scriptMatch[1]);
vm.runInContext(applicationScript, context, {
  filename: "index.html"
});
const api = context.__lifeEditorTest;
assert.ok(api, "application test bridge was not created");

const groups = [
  {
    name: "quotes-365-unique",
    async run() {
      assert.equal(quotePayload.version, 1);
      assert.equal(quotePayload.quotes.length, 365);
      assert.equal(
        new Set(quotePayload.quotes.map((item) => String(item).trim())).size,
        365
      );
      assert.ok(
        quotePayload.quotes.every((item) => String(item || "").trim())
      );
      const loaded = await api.loadQuotesIfNeeded(true);
      assert.equal(loaded.length, 365);
      assert.equal(api.getQuotesState().quotes.length, 365);
    }
  },
  {
    name: "import-export-roundtrip",
    run() {
      const monthDocument = {
        month: "2027-01",
        coreGoal: "ROUNDTRIP-GOAL",
        tasks: [
          {
            id: "task-roundtrip",
            date: "2027-01-02",
            name: "ROUNDTRIP-TASK",
            status: "done",
            statusBeforeDone: "todo",
            progressNote: "",
            description: "",
            planTime: "",
            reminderEnabled: false,
            reminderTime: "",
            remindedOn: "",
            createdAt: 1,
            updatedAt: 2,
            completedAt: 2
          }
        ],
        phaseSummaries: {
          1: {
            text: "ROUNDTRIP-SUMMARY",
            updatedAt: 3,
            phaseArchived: true,
            archivedAt: 3,
            archiveLevel: "phase",
            archiveMarker: "阶段级归档"
          }
        },
        phaseSettlementDrafts: {},
        phaseArchives: {
          1: {
            month: "2027-01",
            phase: 1,
            completed: 1,
            total: 10,
            due: 9,
            summaryText: "ROUNDTRIP-SUMMARY",
            archivedAt: 3,
            readyForExcerpt: true
          }
        },
        archivedAt: 0,
        revision: 1,
        createdAt: 1,
        updatedAt: 2
      };
      api.resetDataForTest({
        todayKey: "2027-01-15",
        months: { "2027-01": monthDocument },
        dailyGrid: {
          version: 1,
          days: {
            "2027-01-02": {
              done: true,
              completedAt: 2,
              makeup: true,
              updatedAt: 2
            }
          }
        },
        timeCapsules: {
          version: 1,
          capsules: [
            {
              id: "capsule-roundtrip",
              title: "ROUNDTRIP-CAPSULE",
              content: "ROUNDTRIP-CONTENT",
              termYears: 1,
              createdDate: "2026-01-01",
              createdYear: "2026",
              dueDate: "2027-01-01",
              status: "archived",
              unlockedAt: 5,
              archivedAt: 5,
              readyForExcerpt: true
            }
          ]
        },
        bodyRecords: {
          version: 1,
          records: {
            "2027-01-15": {
              weightKg: 66.6,
              mood: 4
            }
          }
        }
      });
      context.localStorage.setItem(
        "life-editor-body-v1",
        JSON.stringify({
          version: 1,
          records: {
            "2027-01-15": {
              note: "BODY-PRIVATE-SENTINEL"
            }
          }
        })
      );
      const exported = api.buildExportPayload();
      const serialized = JSON.stringify(exported);
      assert.ok(!serialized.includes("BODY-PRIVATE-SENTINEL"));
      assert.ok(!Object.hasOwn(exported, "bodyRecords"));
      const parsed = JSON.parse(serialized);
      const normalized = api.normalizeImportedBackup(parsed);
      assert.equal(normalized.report.months, 1);
      assert.equal(normalized.report.tasks, 1);
      assert.equal(normalized.report.dailyDays, 1);
      assert.equal(normalized.report.capsules, 1);
      assert.equal(
        normalized.documents.get("2027-01").tasks[0].name,
        "ROUNDTRIP-TASK"
      );
      assert.equal(
        normalized.documents.get("2027-01").phaseArchives[1].summaryText,
        "ROUNDTRIP-SUMMARY"
      );
      assert.equal(
        normalized.dailyGrid.days["2027-01-02"].done,
        true
      );
      assert.equal(
        normalized.timeCapsules.capsules[0].title,
        "ROUNDTRIP-CAPSULE"
      );
    }
  },
  {
    name: "check-in-and-phases",
    run() {
      api.resetDataForTest({
        todayKey: "2027-01-05",
        dailyGrid: { version: 1, days: {} }
      });
      api.toggleGridDate("2027-01-05");
      assert.equal(api.isGridDayDone("2027-01-05"), true);
      api.toggleGridDate("2027-01-02");
      assert.equal(api.isGridDayDone("2027-01-02"), true);
      assert.equal(
        JSON.parse(
          context.localStorage.getItem("life-editor-daily-grid-v1")
        ).days["2027-01-02"].makeup,
        true
      );
      assert.equal(api.phaseForDay(1), 1);
      assert.equal(api.phaseForDay(10), 1);
      assert.equal(api.phaseForDay(11), 2);
      assert.equal(api.phaseForDay(20), 2);
      assert.equal(api.phaseForDay(21), 3);
      assert.deepEqual({ ...api.phaseRange("2027-02", 3) }, {
        start: 21,
        end: 28
      });
      assert.equal(api.phaseHasEnded("2027-01", 1, "2027-01-11"), true);
      api.state.todayKey = "2027-01-15";
      api.state.selectedMonth = "2027-01";
      api.syncPhaseSettlementDraftsForMonth("2027-01");
      const storedMonth = JSON.parse(
        context.localStorage.getItem(
          "monthly-plan-board-v2-month:2027-01"
        )
      );
      assert.equal(storedMonth.phaseSettlementDrafts["1"].completed, 2);
      assert.equal(storedMonth.phaseSettlementDrafts["1"].due, 8);
    }
  },
  {
    name: "time-capsule-due",
    run() {
      api.resetDataForTest({
        todayKey: "2027-01-15",
        timeCapsules: {
          version: 1,
          capsules: [
            {
              id: "capsule-due",
              title: "已到期",
              content: "DUE-CONTENT",
              termYears: 1,
              createdDate: "2026-01-15",
              createdYear: "2026",
              dueDate: "2027-01-15",
              status: "locked"
            },
            {
              id: "capsule-future",
              title: "未到期",
              content: "FUTURE-CONTENT",
              termYears: 1,
              createdDate: "2026-06-01",
              createdYear: "2026",
              dueDate: "2028-01-01",
              status: "locked"
            }
          ]
        }
      });
      api.syncTimeCapsules("2027-01-15");
      const store = api.getTimeCapsuleStore();
      const due = store.capsules.find((item) => item.id === "capsule-due");
      const future = store.capsules.find(
        (item) => item.id === "capsule-future"
      );
      assert.equal(due.status, "archived");
      assert.equal(due.readyForExcerpt, true);
      assert.equal(due.archivedAt > 0, true);
      assert.equal(future.status, "locked");
      assert.equal(api.dueTimeCapsules("2027-01-15").length, 1);
    }
  },
  {
    name: "optional-lock-default-off",
    async run() {
      api.resetDataForTest();
      let security = api.reloadSecurityState();
      assert.equal(security.requirePasswordOnOpen, false);
      assert.equal(api.requiresPasswordOnOpen(), false);
      assert.equal(api.loadSettings().bodyRecordsEnabled, false);

      const legacyHash = api.fallbackPasswordHash("712518");
      context.localStorage.setItem(
        "life-editor-security-v1",
        JSON.stringify({
          passwordHash: legacyHash,
          hasPassword: true,
          autoLockMinutes: 15
        })
      );
      security = api.reloadSecurityState();
      assert.equal(security.passwordHash, legacyHash);
      assert.equal(security.requirePasswordOnOpen, false);
      assert.equal(api.requiresPasswordOnOpen(), false);
      assert.equal(await api.verifyPassword("712518"), true);

      context.localStorage.setItem(
        "life-editor-security-v1",
        JSON.stringify({
          passwordHash: legacyHash,
          hasPassword: true,
          requirePasswordOnOpen: true,
          autoLockMinutes: 15
        })
      );
      security = api.reloadSecurityState();
      assert.equal(api.requiresPasswordOnOpen(), true);
      context.localStorage.setItem(
        "life-editor-security-v1",
        JSON.stringify({
          passwordHash: legacyHash,
          hasPassword: true,
          requirePasswordOnOpen: false,
          autoLockMinutes: 15
        })
      );
      security = api.reloadSecurityState();
      assert.equal(api.requiresPasswordOnOpen(), false);
      assert.equal(security.passwordHash, legacyHash);
    }
  }
];

let failed = 0;
for (const group of groups) {
  try {
    await group.run();
    console.log(`PASS ${group.name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${group.name}: ${error.message}`);
  }
}

if (failed) {
  console.error(`${failed} test group(s) failed`);
  process.exitCode = 1;
} else {
  console.log(`All ${groups.length} minimum test groups passed.`);
}
