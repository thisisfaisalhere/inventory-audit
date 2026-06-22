const state = {
  parsedRows: [],
  headers: [],
  master: new Map(),
  itemDetails: new Map(),
  counts: new Map(),
  results: [],
  activeFilter: "all",
};

const els = {
  masterFile: document.querySelector("#masterFile"),
  fileStatus: document.querySelector("#fileStatus"),
  mappingGrid: document.querySelector("#mappingGrid"),
  idColumn: document.querySelector("#idColumn"),
  quantityColumn: document.querySelector("#quantityColumn"),
  loadMaster: document.querySelector("#loadMaster"),
  scanForm: document.querySelector("#scanForm"),
  scanInput: document.querySelector("#scanInput"),
  addScan: document.querySelector("#addScan"),
  manualQuantity: document.querySelector("#manualQuantity"),
  finishAudit: document.querySelector("#finishAudit"),
  exportCsv: document.querySelector("#exportCsv"),
  resetAudit: document.querySelector("#resetAudit"),
  masterStatus: document.querySelector("#masterStatus"),
  masterCount: document.querySelector("#masterCount"),
  countedCount: document.querySelector("#countedCount"),
  totalCounted: document.querySelector("#totalCounted"),
  mismatchCount: document.querySelector("#mismatchCount"),
  resultsBody: document.querySelector("#resultsBody"),
  resultsHelp: document.querySelector("#resultsHelp"),
  filterButtons: document.querySelectorAll(".filter-button"),
};

els.masterFile.addEventListener("change", handleFileSelect);
els.loadMaster.addEventListener("click", loadMasterFromSelection);
els.scanForm.addEventListener("submit", addScan);
els.finishAudit.addEventListener("click", finishAudit);
els.exportCsv.addEventListener("click", exportResults);
els.resetAudit.addEventListener("click", resetAll);
els.filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    state.activeFilter = button.dataset.filter;
    els.filterButtons.forEach((item) => item.classList.toggle("active", item === button));
    renderResults();
  });
});

async function handleFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    els.fileStatus.textContent = `Reading ${file.name}`;
    const rows = await readInventoryFile(file);
    if (!rows.length) throw new Error("The file does not contain any rows.");

    state.parsedRows = rows;
    state.headers = Object.keys(rows[0]);
    renderColumnSelectors();
    els.mappingGrid.hidden = false;
    els.fileStatus.textContent = `${file.name} loaded for mapping`;
  } catch (error) {
    els.fileStatus.textContent = error.message;
    els.mappingGrid.hidden = true;
  }
}

async function readInventoryFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const text = await file.text();
  return parseDelimited(text, extension === "tsv" ? "\t" : detectDelimiter(text));
}

function parseDelimited(text, delimiter) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  const usefulRows = rows.filter((item) => item.some((cell) => String(cell).trim() !== ""));
  if (!usefulRows.length) return [];

  const headers = usefulRows[0].map((header, index) => String(header || `Column ${index + 1}`).trim());
  return usefulRows.slice(1).map((cells) => {
    return headers.reduce((record, header, index) => {
      record[header] = cells[index] ?? "";
      return record;
    }, {});
  });
}

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim()) || "";
  const commaCount = (firstLine.match(/,/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  return tabCount > commaCount ? "\t" : ",";
}

function renderColumnSelectors() {
  const options = state.headers
    .map((header) => `<option value="${escapeHtml(header)}">${escapeHtml(header)}</option>`)
    .join("");

  els.idColumn.innerHTML = options;
  els.quantityColumn.innerHTML = options;

  chooseLikelyColumn(els.idColumn, ["sku", "item id", "item_id", "id", "barcode", "code"]);
  chooseLikelyColumn(els.quantityColumn, ["quantity", "qty", "stock", "expected", "count"]);
}

function chooseLikelyColumn(select, candidates) {
  const normalized = state.headers.map((header) => normalizeHeader(header));
  const matchIndex = normalized.findIndex((header) => candidates.includes(header));
  if (matchIndex >= 0) select.selectedIndex = matchIndex;
}

function normalizeHeader(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, " ");
}

function findLikelyHeader(candidates) {
  return state.headers.find((header) => candidates.includes(normalizeHeader(header)));
}

function loadMasterFromSelection() {
  const idKey = els.idColumn.value;
  const quantityKey = els.quantityColumn.value;
  const master = new Map();
  const itemDetails = new Map();
  const titleKey = findLikelyHeader(["title", "name", "item name", "product name"]);
  const deletedKey = findLikelyHeader(["deleted", "is deleted", "is_deleted"]);

  state.parsedRows.forEach((row) => {
    if (deletedKey && isTruthy(row[deletedKey])) return;

    const id = cleanId(row[idKey]);
    if (!id) return;

    const quantity = parseQuantity(row[quantityKey]);
    master.set(id, (master.get(id) || 0) + quantity);
    itemDetails.set(id, {
      title: titleKey ? cleanId(row[titleKey]) : "",
    });
  });

  if (!master.size) {
    els.fileStatus.textContent = "No item IDs found in the selected column.";
    return;
  }

  state.master = master;
  state.itemDetails = itemDetails;
  state.counts.clear();
  state.results = [];
  enableAudit();
  updateStats();
  renderEmptyResults("Master loaded. Start scanning or typing item IDs.");
}

function enableAudit() {
  els.scanInput.disabled = false;
  els.addScan.disabled = false;
  els.manualQuantity.disabled = false;
  els.finishAudit.disabled = false;
  els.exportCsv.disabled = true;
  els.masterStatus.textContent = "Master loaded";
  els.masterStatus.classList.add("ready");
  els.scanInput.focus();
}

function addScan(event) {
  event.preventDefault();
  const id = cleanId(els.scanInput.value);
  const amount = Math.max(1, parseQuantity(els.manualQuantity.value));

  if (!id) return;

  state.counts.set(id, (state.counts.get(id) || 0) + amount);
  els.scanInput.value = "";
  state.results = [];
  els.exportCsv.disabled = true;
  updateStats();
  renderRecentScan(id, amount);
}

function finishAudit() {
  const allIds = new Set([...state.master.keys(), ...state.counts.keys()]);

  state.results = [...allIds].sort().map((id) => {
    const expected = state.master.get(id) || 0;
    const counted = state.counts.get(id) || 0;
    const difference = counted - expected;
    return {
      id,
      expected,
      counted,
      difference,
      title: state.itemDetails.get(id)?.title || "",
      status: getStatus(expected, counted),
    };
  });

  els.exportCsv.disabled = !state.results.length;
  updateStats();
  renderResults();
}

function getStatus(expected, counted) {
  if (expected === counted) return "Matched";
  if (expected > 0 && counted === 0) return "Missing";
  if (expected === 0 && counted > 0) return "Extra";
  return "Mismatch";
}

function updateStats() {
  const totalCounted = [...state.counts.values()].reduce((sum, quantity) => sum + quantity, 0);
  const mismatchCount = state.results.length
    ? state.results.filter((row) => row.status !== "Matched").length
    : 0;

  els.masterCount.textContent = state.master.size;
  els.countedCount.textContent = state.counts.size;
  els.totalCounted.textContent = totalCounted;
  els.mismatchCount.textContent = mismatchCount;
}

function renderRecentScan(id, amount) {
  els.resultsHelp.textContent = `Added ${amount} for ${id}. Finish the audit to compare with master.`;
  els.resultsBody.innerHTML = `
    <tr>
      <td>${escapeHtml(id)}</td>
      <td colspan="5">Current counted quantity: ${state.counts.get(id)}</td>
    </tr>
  `;
}

function renderResults() {
  if (!state.results.length) {
    renderEmptyResults("No audit results yet.");
    return;
  }

  const rows = state.results.filter((row) => {
    if (state.activeFilter === "all") return true;
    return row.status.toLowerCase() === state.activeFilter;
  });

  els.resultsHelp.textContent = `${state.results.length} item IDs compared.`;
  els.resultsBody.innerHTML = rows.length
    ? rows.map(renderResultRow).join("")
    : `<tr><td colspan="6" class="empty-state">No rows for this filter.</td></tr>`;
}

function renderResultRow(row) {
  const statusClass = `status-${row.status.toLowerCase()}`;
  return `
    <tr>
      <td>${escapeHtml(row.id)}</td>
      <td>${escapeHtml(row.title || "-")}</td>
      <td>${row.expected}</td>
      <td>${row.counted}</td>
      <td>${formatDifference(row.difference)}</td>
      <td class="${statusClass}">${row.status}</td>
    </tr>
  `;
}

function renderEmptyResults(message) {
  els.resultsHelp.textContent = message;
  els.resultsBody.innerHTML = `<tr><td colspan="6" class="empty-state">${escapeHtml(message)}</td></tr>`;
}

function exportResults() {
  if (!state.results.length) return;

  const header = ["Item ID", "Title", "Expected", "Counted", "Difference", "Status"];
  const rows = state.results.map((row) => [
    row.id,
    row.title,
    row.expected,
    row.counted,
    row.difference,
    row.status,
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `inventory-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function resetAll() {
  state.parsedRows = [];
  state.headers = [];
  state.master.clear();
  state.itemDetails.clear();
  state.counts.clear();
  state.results = [];
  state.activeFilter = "all";

  els.masterFile.value = "";
  els.fileStatus.textContent = "No file selected";
  els.mappingGrid.hidden = true;
  els.scanInput.value = "";
  els.scanInput.disabled = true;
  els.addScan.disabled = true;
  els.manualQuantity.value = "1";
  els.manualQuantity.disabled = true;
  els.finishAudit.disabled = true;
  els.exportCsv.disabled = true;
  els.masterStatus.textContent = "Master not loaded";
  els.masterStatus.classList.remove("ready");
  els.filterButtons.forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
  updateStats();
  renderEmptyResults("Load a master file, enter counts, then finish the audit.");
}

function parseQuantity(value) {
  const numeric = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
}

function isTruthy(value) {
  return ["1", "true", "yes", "y"].includes(String(value ?? "").trim().toLowerCase());
}

function cleanId(value) {
  return String(value ?? "").trim();
}

function formatDifference(value) {
  if (value > 0) return `+${value}`;
  return String(value);
}

function csvCell(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
