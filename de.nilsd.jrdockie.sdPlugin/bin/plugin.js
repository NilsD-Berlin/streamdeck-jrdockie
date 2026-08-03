/*
 * Dock Layouts for OBS - Stream Deck plugin
 * Companion for the jrDockie OBS plugin by dcmouser.
 *
 * Runs on the Node runtime (not the browser sandbox) so it can read the
 * .dockset files and offer a real dropdown instead of guesswork.
 *
 * jrDockie's vendor requests:
 *   vendorName "jrDockie"  <- lowercase j; the DLL says JrDockie internally,
 *                             but that spelling is NOT the registered name
 *   LoadDockset  { filename: "<set name, without .dockset>" }
 *   CycleDockset {}
 */
"use strict";

const fs     = require("fs");
const path   = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const WS = require("./ws.js");

const ACTION_LOAD  = "de.nilsd.jrdockie.load";
const ACTION_CYCLE = "de.nilsd.jrdockie.cycle";

/* ---- command line from Stream Deck --------------------------------------- */
function arg(name) {
  const i = process.argv.indexOf("-" + name);
  return i >= 0 ? process.argv[i + 1] : null;
}
const SD_PORT     = arg("port");
const SD_UUID     = arg("pluginUUID");
const SD_REGISTER = arg("registerEvent");

/* ======================================================================
   Stream Deck side
   ====================================================================== */
const SD = {
  ws: null,
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); },
  log(msg) { this.send({ event: "logMessage", payload: { message: "[DockLayouts] " + msg } }); },
  ok(context) { this.send({ event: "showOk", context }); },
  alert(context) { this.send({ event: "showAlert", context }); },
  title(context, t) { this.send({ event: "setTitle", context, payload: { title: t, target: 0 } }); },
  toPI(action, context, payload) {
    this.send({ event: "sendToPropertyInspector", action, context, payload });
  },
  applyTitle(context, settings) {
    if (settings && settings.showTitle !== false) this.title(context, settings.dockset || "");
  }
};

let globalSettings = {};
const openInspectors = new Set();      // contexts whose PI is currently open

function connectStreamDeck() {
  const ws = WS.connect("ws://127.0.0.1:" + SD_PORT);
  SD.ws = ws;

  ws.onopen = () => {
    SD.send({ event: SD_REGISTER, uuid: SD_UUID });
    SD.send({ event: "getGlobalSettings", context: SD_UUID });
    OBS.connect();
  };

  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    const ctx = m.context, payload = m.payload || {};

    switch (m.event) {

      case "didReceiveGlobalSettings": {
        const s = payload.settings || {};
        const folderChanged = (s.folder || "") !== (globalSettings.folder || "");
        globalSettings = s;
        OBS.setConfig(s);
        if (folderChanged) { docksetDir = null; setupDocksetList(); }
        break;
      }

      case "willAppear":
      case "didReceiveSettings":
        if (m.action === ACTION_LOAD) SD.applyTitle(ctx, payload.settings);
        break;

      case "propertyInspectorDidAppear":
        openInspectors.add(ctx);
        break;

      case "propertyInspectorDidDisappear":
        openInspectors.delete(ctx);
        break;

      case "keyDown": {
        const settings = payload.settings || {};

        if (m.action === ACTION_CYCLE) {
          OBS.cycleDockset()
             .then(() => SD.ok(ctx))
             .catch(err => { SD.alert(ctx); SD.log("Cycle failed: " + explain(err)); });
          break;
        }

        const name = (settings.dockset || "").trim().replace(/\.dockset$/i, "");
        if (!name) {
          SD.alert(ctx);
          SD.log("No dockset selected - open the key settings and pick one");
          break;
        }
        OBS.loadDockset(name)
           .then(() => SD.ok(ctx))
           .catch(err => { SD.alert(ctx); SD.log("Loading '" + name + "' failed: " + explain(err)); });
        break;
      }

      case "sendToPlugin":
        if (payload.probe) sendStatus(m.action, ctx);
        break;
    }
  };

  ws.onclose = () => { SD.ws = null; process.exit(0); };
}

function sendStatus(action, ctx) {
  OBS.probeDockie().then(dockie => {
    SD.toPI(action, ctx, {
      connected: OBS.ready,
      dockie,
      error: OBS.ready ? "" : (OBS.lastError || "Not connected to OBS"),
      folder: docksetDir || "",
      docksets: docksetDir ? listDocksets(docksetDir) : []
    });
  });
}

/* Push a fresh list to every property inspector that is open right now. */
function broadcastList() {
  if (!openInspectors.size) return;
  const payload = {
    connected: OBS.ready, dockie: OBS.dockieSeen !== false,
    error: OBS.ready ? "" : (OBS.lastError || "Not connected to OBS"),
    folder: docksetDir || "",
    docksets: docksetDir ? listDocksets(docksetDir) : []
  };
  openInspectors.forEach(ctx => SD.toPI(ACTION_LOAD, ctx, payload));
}

/* ======================================================================
   Dockset list
   ====================================================================== */
let docksetDir = null, watcher = null, refreshTimer = null;

/* Portable OBS keeps its config next to the binary:
   <root>\bin\64bit\obs64.exe  ->  <root>\config\obs-studio\...
   The only reliable way to find <root> is to ask the running process. */
function portableDocksetDir() {
  try {
    const exe = execFileSync("powershell",
      ["-NoProfile", "-NonInteractive", "-Command",
       "(Get-Process obs64 -ErrorAction SilentlyContinue | Select-Object -First 1).Path"],
      { encoding: "utf8", timeout: 6000, windowsHide: true }).trim();
    if (!exe) return null;
    const root = path.resolve(path.dirname(exe), "..", "..");
    return path.join(root, "config", "obs-studio", "plugin_config", "jrdockie", "docksets");
  } catch (e) { return null; }
}

function resolveDocksetDir() {
  const tried = [];
  const push = p => { if (p && !tried.includes(p)) tried.push(p); };

  push((globalSettings.folder || "").trim());
  if (process.env.APPDATA)
    push(path.join(process.env.APPDATA, "obs-studio", "plugin_config", "jrdockie", "docksets"));
  push(portableDocksetDir());

  for (const dir of tried) {
    try { if (fs.statSync(dir).isDirectory()) return dir; } catch (e) {}
  }
  SD.log("No dockset folder found. Tried: " + (tried.join(" | ") ||
         "(nothing - set the folder in the key settings)"));
  return null;
}

function listDocksets(dir) {
  try {
    return fs.readdirSync(dir)
      .filter(f => f.toLowerCase().endsWith(".dockset"))
      .map(f => f.slice(0, -8))
      .sort((a, b) => a.localeCompare(b));
  } catch (e) { return []; }
}

function setupDocksetList() {
  if (!docksetDir) docksetDir = resolveDocksetDir();
  if (watcher) { try { watcher.close(); } catch (e) {} watcher = null; }

  if (docksetDir) SD.log("Found " + listDocksets(docksetDir).length +
                         " dockset(s) in " + docksetDir);
  broadcastList();

  if (!docksetDir) return;
  try {
    /* Saving or deleting a dockset in OBS refreshes the list by itself.
       Debounced because one save fires several filesystem events. */
    watcher = fs.watch(docksetDir, () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(broadcastList, 600);
    });
  } catch (e) { SD.log("Cannot watch the dockset folder: " + e.message); }
}

/* ======================================================================
   obs-websocket 5.x side
   ====================================================================== */
const sha256b64 = s => crypto.createHash("sha256").update(s, "utf8").digest("base64");
const obsAuth = (pw, salt, challenge) => sha256b64(sha256b64(pw + salt) + challenge);

const OBS = {
  ws: null, ready: false, rid: 0, pending: new Map(), timer: null,
  cfg: { host: "127.0.0.1", port: 4455, password: "" },
  lastError: "", dockieSeen: null,

  setConfig(c) {
    const next = { host: (c.host || "127.0.0.1").trim() || "127.0.0.1",
                   port: +c.port || 4455, password: c.password || "" };
    const changed = next.host !== this.cfg.host || next.port !== this.cfg.port
                 || next.password !== this.cfg.password;
    this.cfg = next;
    if (changed) this.reconnect();
  },

  reconnect() {
    this.ready = false; this.dockieSeen = null;
    if (this.ws) { try { this.ws.onclose = null; this.ws.close(); } catch (e) {} }
    this.ws = null;
    clearTimeout(this.timer);
    this.connect();
  },

  connect() {
    if (this.ws) return;
    clearTimeout(this.timer);

    let sock;
    try { sock = WS.connect("ws://" + this.cfg.host + ":" + this.cfg.port); }
    catch (e) { this.lastError = "Invalid address"; this.retry(); return; }
    this.ws = sock;

    sock.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }

      if (m.op === 0) {                                   // Hello
        const d = { rpcVersion: 1, eventSubscriptions: 0 };
        const a = m.d.authentication;
        if (a) {
          if (!this.cfg.password) {
            this.lastError = "OBS requires a password";
            SD.log("obs-websocket requires authentication but no password is set");
            try { sock.close(); } catch (e) {}
            return;
          }
          d.authentication = obsAuth(this.cfg.password, a.salt, a.challenge);
        }
        sock.send(JSON.stringify({ op: 1, d }));
        return;
      }

      if (m.op === 2) {                                   // Identified
        this.ready = true; this.lastError = "";
        SD.log("Connected to OBS at " + this.cfg.host + ":" + this.cfg.port);
        /* OBS is up now - a portable install can finally be located. */
        if (!docksetDir) setupDocksetList(); else broadcastList();
        return;
      }

      if (m.op === 7) {                                   // RequestResponse
        const p = this.pending.get(m.d.requestId);
        if (!p) return;
        this.pending.delete(m.d.requestId);
        const st = m.d.requestStatus || {};
        if (st.result) p.res(m.d.responseData || {});
        else {
          const err = new Error(st.comment || ("Code " + st.code));
          err.code = st.code;
          p.rej(err);
        }
      }
    };

    sock.onerror = () => { this.lastError = "OBS not reachable"; };
    sock.onclose = () => {
      this.ready = false; this.ws = null; this.dockieSeen = null;
      this.pending.forEach(p => p.rej(new Error("Connection lost")));
      this.pending.clear();
      this.retry();
    };
  },

  retry() { clearTimeout(this.timer); this.timer = setTimeout(() => this.connect(), 4000); },

  request(type, data) {
    return new Promise((res, rej) => {
      if (!this.ready) {
        const e = new Error(this.lastError || "Not connected to OBS"); e.code = 0; rej(e); return;
      }
      const id = "sd" + (++this.rid);
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ op: 6, d: {
        requestType: type, requestId: id, requestData: data || {} } }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          const e = new Error("Timed out"); e.code = 0; rej(e);
        }
      }, 4000);
    });
  },

  vendor(requestType, requestData) {
    return this.request("CallVendorRequest", {
      vendorName: "jrDockie", requestType, requestData: requestData || {} })
      .then(r => { this.dockieSeen = true; return r; })
      .catch(err => { if (err.code === 600) this.dockieSeen = false; throw err; });
  },

  loadDockset(name) { return this.vendor("LoadDockset", { filename: name }); },
  cycleDockset()    { return this.vendor("CycleDockset", {}); },

  /* Harmless presence check: an empty filename makes jrDockie log
     "could not find dock file" and change nothing, but it still proves
     the vendor is registered. A missing plugin answers with code 600. */
  probeDockie() {
    if (!this.ready) return Promise.resolve(false);
    return this.vendor("LoadDockset", { filename: "" })
      .then(() => true).catch(err => err.code !== 600);
  }
};

const explain = err =>
  err.code === 600
    ? "the jrDockie plugin is not installed in OBS (or is older than v1.3)"
    : err.message;

/* ====================================================================== */
process.on("uncaughtException", err => {
  try { SD.log("Unexpected error: " + (err && err.message)); } catch (e) {}
});

if (!SD_PORT || !SD_UUID || !SD_REGISTER) {
  console.error("Missing Stream Deck arguments - this plugin is started by Stream Deck.");
  process.exit(1);
}
connectStreamDeck();
