// ─── Power BI Semantic Model Integration ──────────────────────────────────────
// Uses MSAL.js v2 (browser) for Azure AD authentication and the Power BI
// REST API executeQueries endpoint to pull data via DAX.

const PBI_CONFIG_KEY = "dataInsights.pbiConfig";
const PBI_SCOPES = ["https://analysis.windows.net/powerbi/api/Dataset.Read.All"];
const PBI_API_BASE = "https://api.powerbi.com/v1.0/myorg";

const pbiState = {
  msalInstance: null,
  account: null,
  accessToken: null,
  workspaceId: null,
  datasetId: null,
  tables: [],
  selectedTable: null
};

const pbiEls = {};

// ─── Initialization ───────────────────────────────────────────────────────────

function initPbi() {
  cachePbiElements();
  bindPbiEvents();
  hydratePbiConfig();
}

function cachePbiElements() {
  pbiEls.sourceTabs = Array.from(document.querySelectorAll("[data-source]"));
  pbiEls.sourceUpload = document.getElementById("source-upload");
  pbiEls.sourcePbi = document.getElementById("source-powerbi");
  pbiEls.configToggle = document.getElementById("pbiConfigToggle");
  pbiEls.configForm = document.getElementById("pbiConfigForm");
  pbiEls.configStatus = document.getElementById("pbiConfigStatus");
  pbiEls.configDot = document.getElementById("pbiConfigDot");
  pbiEls.clientIdInput = document.getElementById("pbiClientId");
  pbiEls.tenantIdInput = document.getElementById("pbiTenantId");
  pbiEls.configSaveBtn = document.getElementById("pbiConfigSave");
  pbiEls.urlInput = document.getElementById("pbiUrlInput");
  pbiEls.connectBtn = document.getElementById("pbiConnectButton");
  pbiEls.tableList = document.getElementById("pbiTableList");
  pbiEls.manualTableInput = document.getElementById("pbiManualTable");
  pbiEls.loadBtn = document.getElementById("pbiLoadButton");
  pbiEls.pbiStatus = document.getElementById("pbiConnectionStatus");
}

function bindPbiEvents() {
  pbiEls.sourceTabs.forEach((tab) => {
    tab.addEventListener("click", () => switchDataSource(tab.dataset.source));
  });
  pbiEls.configToggle.addEventListener("click", () => {
    pbiEls.configForm.classList.toggle("hidden");
  });
  pbiEls.configSaveBtn.addEventListener("click", handlePbiConfigSave);
  pbiEls.connectBtn.addEventListener("click", handlePbiConnect);
  pbiEls.loadBtn.addEventListener("click", handlePbiLoadAndAnalyze);
}

// ─── Data source switching ────────────────────────────────────────────────────

function switchDataSource(source) {
  pbiEls.sourceTabs.forEach((tab) => {
    const isActive = tab.dataset.source === source;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-pressed", String(isActive));
  });
  pbiEls.sourceUpload.classList.toggle("active", source === "upload");
  pbiEls.sourcePbi.classList.toggle("active", source === "powerbi");
}

// ─── Configuration persistence ────────────────────────────────────────────────

function loadPbiConfig() {
  try {
    return JSON.parse(localStorage.getItem(PBI_CONFIG_KEY)) || {};
  } catch {
    return {};
  }
}

function savePbiConfig(config) {
  localStorage.setItem(PBI_CONFIG_KEY, JSON.stringify(config));
}

function hydratePbiConfig() {
  const config = loadPbiConfig();
  if (config.clientId) {
    pbiEls.clientIdInput.value = config.clientId;
  }
  if (config.tenantId) {
    pbiEls.tenantIdInput.value = config.tenantId;
  }
  updatePbiConfigStatus(!!config.clientId);
}

function updatePbiConfigStatus(isConfigured) {
  if (isConfigured) {
    pbiEls.configStatus.textContent = "Azure AD Configured";
    pbiEls.configStatus.classList.add("connected");
    pbiEls.configDot.classList.add("connected");
  } else {
    pbiEls.configStatus.textContent = "Azure AD Not Configured";
    pbiEls.configStatus.classList.remove("connected");
    pbiEls.configDot.classList.remove("connected");
  }
}

function handlePbiConfigSave() {
  const clientId = pbiEls.clientIdInput.value.trim();
  const tenantId = pbiEls.tenantIdInput.value.trim();

  if (!clientId) {
    showToast("Enter your Azure AD Application (Client) ID.");
    return;
  }

  savePbiConfig({ clientId, tenantId });
  updatePbiConfigStatus(true);
  pbiEls.configForm.classList.add("hidden");

  // Reset MSAL instance so it re-initializes with new config
  pbiState.msalInstance = null;
  pbiState.account = null;
  pbiState.accessToken = null;

  showToast("Power BI configuration saved.");
}

// ─── URL parsing ──────────────────────────────────────────────────────────────

function parsePbiUrl(url) {
  if (!url) return null;

  // https://app.powerbi.com/groups/{workspaceId}/datasets/{datasetId}
  const workspaceMatch = url.match(
    /groups\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/datasets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  if (workspaceMatch) {
    return { workspaceId: workspaceMatch[1], datasetId: workspaceMatch[2] };
  }

  // https://app.powerbi.com/datasets/{datasetId} (My Workspace)
  const datasetMatch = url.match(
    /datasets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  if (datasetMatch) {
    return { workspaceId: null, datasetId: datasetMatch[1] };
  }

  // Bare GUID
  const guidMatch = url.trim().match(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  );
  if (guidMatch) {
    return { workspaceId: null, datasetId: guidMatch[0] };
  }

  return null;
}

// ─── MSAL authentication ──────────────────────────────────────────────────────

async function ensureMsalInitialized() {
  if (pbiState.msalInstance) return;

  if (typeof msal === "undefined") {
    throw new TypeError("MSAL library is still loading. Please try again in a moment.");
  }

  const config = loadPbiConfig();
  if (!config.clientId) {
    throw new Error("Configure your Azure AD Application ID first (click 'Configure Azure AD').");
  }

  const msalConfig = {
    auth: {
      clientId: config.clientId,
      authority: `https://login.microsoftonline.com/${config.tenantId || "common"}`,
      redirectUri: globalThis.location.origin + globalThis.location.pathname
    },
    cache: {
      cacheLocation: "sessionStorage",
      storeAuthStateInCookie: false
    }
  };

  pbiState.msalInstance = new msal.PublicClientApplication(msalConfig);
  await pbiState.msalInstance.handleRedirectPromise();
}

async function acquirePbiToken() {
  await ensureMsalInitialized();

  const accounts = pbiState.msalInstance.getAllAccounts();
  if (accounts.length > 0) {
    pbiState.account = accounts[0];
    try {
      const response = await pbiState.msalInstance.acquireTokenSilent({
        scopes: PBI_SCOPES,
        account: pbiState.account
      });
      pbiState.accessToken = response.accessToken;
      return response.accessToken;
    } catch {
      // Silent acquisition failed — fall through to popup
    }
  }

  const response = await pbiState.msalInstance.loginPopup({
    scopes: PBI_SCOPES
  });

  pbiState.account = response.account;
  pbiState.accessToken = response.accessToken;
  return response.accessToken;
}

// ─── Power BI REST API ────────────────────────────────────────────────────────

function buildPbiApiUrl(path) {
  if (pbiState.workspaceId) {
    return `${PBI_API_BASE}/groups/${encodeURIComponent(pbiState.workspaceId)}${path}`;
  }
  return `${PBI_API_BASE}${path}`;
}

async function pbiApiCall(method, path, body) {
  const url = buildPbiApiUrl(path);
  const options = {
    method,
    headers: {
      "Authorization": `Bearer ${pbiState.accessToken}`,
      "Content-Type": "application/json"
    }
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);

  if (response.status === 401) {
    // Token expired — re-acquire and retry once
    await acquirePbiToken();
    options.headers["Authorization"] = `Bearer ${pbiState.accessToken}`;
    const retry = await fetch(url, options);
    if (!retry.ok) {
      const text = await retry.text();
      throw new Error(`Power BI API error (${retry.status}): ${text}`);
    }
    return retry.json();
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Power BI API error (${response.status}): ${text}`);
  }

  return response.json();
}

async function executeDAX(daxQuery) {
  return pbiApiCall("POST", `/datasets/${encodeURIComponent(pbiState.datasetId)}/executeQueries`, {
    queries: [{ query: daxQuery }],
    serializerSettings: { includeNulls: true }
  });
}

// ─── Table discovery ──────────────────────────────────────────────────────────

async function discoverTables() {
  try {
    const data = await executeDAX(
      "EVALUATE SELECTCOLUMNS(FILTER(INFO.TABLES(), NOT [IsHidden] && NOT [IsPrivate]), \"Name\", [Name])"
    );
    const rows = data.results?.[0]?.tables?.[0]?.rows || [];
    return rows.map((r) => r["[Name]"]).filter(Boolean);
  } catch {
    // DMV query not supported on this dataset — return empty
    return [];
  }
}

// ─── Data loading ─────────────────────────────────────────────────────────────

async function loadTableData(tableName) {
  const safeName = tableName.replaceAll("'", "''");
  const data = await executeDAX(`EVALUATE '${safeName}'`);
  const rows = data.results?.[0]?.tables?.[0]?.rows || [];

  if (!rows.length) {
    throw new Error(`Table "${tableName}" returned no data.`);
  }

  return pbiRowsToCsv(rows);
}

function pbiRowsToCsv(rows) {
  if (!rows.length) return "";

  const rawHeaders = Object.keys(rows[0]);
  const cleanHeaders = rawHeaders.map((h) => {
    // PBI returns headers like 'TableName'[ColumnName] — extract the column name
    const match = /\[([^\]]+)\]$/.exec(h);
    return match ? match[1] : h;
  });

  const csvLines = [cleanHeaders.map((h) => csvEscapeField(h)).join(",")];

  for (const row of rows) {
    const values = rawHeaders.map((h) => {
      const val = row[h];
      return csvEscapeField(val === null || val === undefined ? "" : val);
    });
    csvLines.push(values.join(","));
  }

  return csvLines.join("\n");
}

// ─── UI handlers ──────────────────────────────────────────────────────────────

function updatePbiConnectionStatus(text, isConnected) {
  if (pbiEls.pbiStatus) {
    pbiEls.pbiStatus.textContent = text;
    pbiEls.pbiStatus.className = isConnected ? "pbi-conn-status connected" : "pbi-conn-status";
  }
}

async function handlePbiConnect() {
  const url = pbiEls.urlInput.value.trim();
  if (!url) {
    showToast("Enter a Power BI Semantic Model URL or dataset ID.");
    return;
  }

  const parsed = parsePbiUrl(url);
  if (!parsed) {
    showToast("Could not parse the URL. Use a Power BI dataset URL or a dataset GUID.");
    return;
  }

  pbiState.workspaceId = parsed.workspaceId;
  pbiState.datasetId = parsed.datasetId;

  pbiEls.connectBtn.disabled = true;
  pbiEls.connectBtn.textContent = "Authenticating...";
  updatePbiConnectionStatus("Authenticating...", false);

  try {
    await acquirePbiToken();
    updatePbiConnectionStatus("Authenticated — discovering tables...", false);

    pbiEls.connectBtn.textContent = "Discovering tables...";
    const tables = await discoverTables();
    pbiState.tables = tables;

    renderPbiTableList(tables);
    const tableLabel = tables.length === 1 ? "table" : "tables";
    updatePbiConnectionStatus(
      `Connected — ${tables.length || "0"} ${tableLabel} found`,
      true
    );
    const toastMsg = tables.length
      ? `Connected! ${tables.length} ${tableLabel} discovered.`
      : "Connected! Enter a table name manually to load data.";
    showToast(toastMsg);
  } catch (error) {
    updatePbiConnectionStatus("Connection failed", false);
    showToast(error.message || "Failed to connect to Power BI.");
  } finally {
    pbiEls.connectBtn.disabled = false;
    pbiEls.connectBtn.textContent = "Connect & Authenticate";
  }
}

function renderPbiTableList(tables) {
  if (!tables.length) {
    pbiEls.tableList.innerHTML =
      '<p class="muted">No tables discovered automatically. Enter a table name below.</p>';
    pbiEls.loadBtn.disabled = false;
    return;
  }

  pbiEls.tableList.innerHTML = tables
    .map(
      (name, i) => `
      <label class="pbi-table-item">
        <input type="radio" name="pbiTable" value="${escapeHtml(name)}" ${i === 0 ? "checked" : ""} />
        <span>${escapeHtml(name)}</span>
      </label>`
    )
    .join("");

  pbiState.selectedTable = tables[0];
  pbiEls.loadBtn.disabled = false;

  // Bind radio change
  pbiEls.tableList.querySelectorAll("input[name='pbiTable']").forEach((radio) => {
    radio.addEventListener("change", () => {
      pbiState.selectedTable = radio.value;
    });
  });
}

async function handlePbiLoadAndAnalyze() {
  // Determine which table to load
  const manualName = pbiEls.manualTableInput.value.trim();
  const tableName = manualName || pbiState.selectedTable;

  if (!tableName) {
    showToast("Select a table or enter a table name.");
    return;
  }

  if (!pbiState.accessToken) {
    showToast("Connect and authenticate first.");
    return;
  }

  pbiEls.loadBtn.disabled = true;
  pbiEls.loadBtn.textContent = "Loading data...";

  try {
    const csvData = await loadTableData(tableName);

    // Populate the textarea with the fetched CSV so the user can see/edit it
    elements.csvTextarea.value = csvData;

    // Count rows for the toast
    const rowCount = csvData.split("\n").length - 1;
    showToast(`Loaded ${rowCount} rows from "${tableName}". Running analysis...`);

    // Trigger the existing analysis pipeline
    handleAnalyze();
  } catch (error) {
    showToast(error.message || "Failed to load table data.");
  } finally {
    pbiEls.loadBtn.disabled = false;
    pbiEls.loadBtn.textContent = "Load Data & Analyze";
  }
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────
// Called after DOM is ready and app.js has run
initPbi();
