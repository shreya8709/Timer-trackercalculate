const DRAFT_STORAGE_KEY = "time-tracker-draft-entries";
const LOG_STORAGE_KEY = "time-tracker-saved-records";
const RATE_STORAGE_KEY = "time-tracker-hourly-rate";
const CUSTOM_HOURS_STORAGE_KEY = "time-tracker-custom-hours";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_ROWS = 3;

const tableBody = document.getElementById("timeTableBody");
const weeklyHours = document.getElementById("weeklyHours");
const resetButton = document.getElementById("resetButton");
const saveButton = document.getElementById("saveButton");
const calculateButton = document.getElementById("calculateButton");
const addRowButton = document.getElementById("addRowButton");
const saveStatus = document.getElementById("saveStatus");
const logTableBody = document.getElementById("logTableBody");
const monthHours = document.getElementById("monthHours");
const logCount = document.getElementById("logCount");
const logTableTotal = document.getElementById("logTableTotal");
const logTableMeta = document.getElementById("logTableMeta");
const toggleLogButton = document.getElementById("toggleLogButton");
const logContent = document.getElementById("logContent");
const monthFilter = document.getElementById("monthFilter");
const removeLastMonthButton = document.getElementById("removeLastMonthButton");
const downloadImageButton = document.getElementById("downloadImageButton");
const downloadPdfButton = document.getElementById("downloadPdfButton");
const hourlyRateInput = document.getElementById("hourlyRate");
const customHoursInput = document.getElementById("customHours");
const draftAmount = document.getElementById("draftAmount");
const customAmount = document.getElementById("customAmount");

let saveFeedbackTimeout;
let allLogRecords = [];
let selectedMonthKey = getCurrentMonthKey();
let currentRenderedLogRows = [];

const minuteOptions = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const hourOptions = Array.from({ length: 12 }, (_, i) => String(i + 1));

function formatHM(totalMinutes) {
  if (totalMinutes <= 0) return "0:00";
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}:${String(mins).padStart(2, "0")}`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
    .format(value)
    .replace(/\s+/g, "");
}

function formatSavedTime(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function formatDateOnly(dateValue) {
  if (!dateValue) return "-";
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateValue;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function formatMonthLabel(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function toTimeDisplay(hour, minute, period) {
  return `${hour}:${minute} ${period}`;
}

function makeFilenameSuffix() {
  return new Date().toISOString().slice(0, 10);
}

function getCurrentExportLabel() {
  if (monthFilter.value === "all") return "all-months";
  return formatMonthLabel(monthFilter.value).replace(/\s+/g, "-").toLowerCase();
}

function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getLastMonthKey() {
  const now = new Date();
  now.setMonth(now.getMonth() - 1);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getRecordMonthKey(record) {
  if (!record || typeof record.date !== "string") return "";
  return record.date.slice(0, 7);
}

function setSaveStatusText(message) {
  saveStatus.textContent = message;
}

function showSavedState() {
  clearTimeout(saveFeedbackTimeout);
  saveButton.textContent = "Saved";
  saveButton.classList.add("saved");
  saveFeedbackTimeout = setTimeout(() => {
    saveButton.textContent = "Save";
    saveButton.classList.remove("saved");
  }, 1200);
}

function timePartsToMinutes(hour, minute, period) {
  let hour24 = Number(hour) % 12;
  if (period === "PM") hour24 += 12;
  return hour24 * 60 + Number(minute);
}

function calcEntryMinutes(entry) {
  const start = timePartsToMinutes(entry.startHour, entry.startMinute, entry.startPeriod);
  const end = timePartsToMinutes(entry.endHour, entry.endMinute, entry.endPeriod);
  const breakMins = Math.max(0, Number(entry.breakMins) || 0);

  let diff = end - start;
  if (diff < 0) diff += 24 * 60;

  const net = diff - breakMins;
  return net > 0 ? net : 0;
}

function readStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeStorage(key, payload) {
  localStorage.setItem(key, JSON.stringify(payload));
}

function loadHourlyRate() {
  const saved = readStorage(RATE_STORAGE_KEY);
  if (!saved || typeof saved.value !== "number") return 0;
  return Math.max(0, saved.value);
}

function persistHourlyRate(value) {
  writeStorage(RATE_STORAGE_KEY, {
    savedAt: Date.now(),
    value: Math.max(0, Number(value) || 0)
  });
}

function loadCustomHours() {
  const saved = readStorage(CUSTOM_HOURS_STORAGE_KEY);
  if (!saved || typeof saved.value !== "number") return 0;
  return Math.max(0, saved.value);
}

function persistCustomHours(value) {
  writeStorage(CUSTOM_HOURS_STORAGE_KEY, {
    savedAt: Date.now(),
    value: Math.max(0, Number(value) || 0)
  });
}

function defaultEntry() {
  return {
    date: "",
    startHour: "9",
    startMinute: "00",
    startPeriod: "AM",
    endHour: "5",
    endMinute: "30",
    endPeriod: "PM",
    breakMins: 30
  };
}

function normalizeEntry(entry) {
  return {
    date: typeof entry.date === "string" ? entry.date : "",
    startHour: hourOptions.includes(String(entry.startHour)) ? String(entry.startHour) : "9",
    startMinute: minuteOptions.includes(String(entry.startMinute)) ? String(entry.startMinute) : "00",
    startPeriod: entry.startPeriod === "PM" ? "PM" : "AM",
    endHour: hourOptions.includes(String(entry.endHour)) ? String(entry.endHour) : "5",
    endMinute: minuteOptions.includes(String(entry.endMinute)) ? String(entry.endMinute) : "30",
    endPeriod: entry.endPeriod === "AM" ? "AM" : "PM",
    breakMins: Math.max(0, Number(entry.breakMins) || 0)
  };
}

function loadDraftEntries() {
  const saved = readStorage(DRAFT_STORAGE_KEY);
  if (!saved || typeof saved.savedAt !== "number") {
    return Array.from({ length: DEFAULT_ROWS }, defaultEntry);
  }

  if (Date.now() - saved.savedAt > TTL_MS) {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    return Array.from({ length: DEFAULT_ROWS }, defaultEntry);
  }

  if (!Array.isArray(saved.entries) || saved.entries.length === 0) {
    return Array.from({ length: DEFAULT_ROWS }, defaultEntry);
  }

  return saved.entries.map((entry) => normalizeEntry(entry));
}

function loadSavedLog() {
  const saved = readStorage(LOG_STORAGE_KEY);
  if (!saved || !Array.isArray(saved.records)) return [];

  const now = Date.now();
  const validRecords = saved.records.filter((record) => {
    if (!record || typeof record !== "object") return false;
    if (typeof record.savedAt !== "number") return false;
    return now - record.savedAt <= TTL_MS;
  });

  if (validRecords.length !== saved.records.length) {
    writeStorage(LOG_STORAGE_KEY, {
      updatedAt: now,
      records: validRecords
    });
  }

  return validRecords;
}

function persistDraftEntries(entries) {
  writeStorage(DRAFT_STORAGE_KEY, {
    savedAt: Date.now(),
    entries
  });
}

function persistSavedLog(records) {
  writeStorage(LOG_STORAGE_KEY, {
    updatedAt: Date.now(),
    records
  });
}

function optionMarkup(options, selected) {
  return options
    .map((value) => `<option value="${value}"${value === selected ? " selected" : ""}>${value}</option>`)
    .join("");
}

function makeTimeField(type, hour, minute, period) {
  return `
    <div class="time-group" data-kind="${type}">
      <select class="${type}-hour" aria-label="${type} hour">${optionMarkup(hourOptions, hour)}</select>
      <span class="time-sep">:</span>
      <select class="${type}-minute" aria-label="${type} minute">${optionMarkup(minuteOptions, minute)}</select>
      <select class="${type}-period" aria-label="${type} period">
        ${optionMarkup(["AM", "PM"], period)}
      </select>
    </div>
  `;
}

function makeEditorRow(values) {
  const row = document.createElement("tr");
  row.innerHTML = `
    <td data-label="Date">
      <input type="date" class="date" value="${values.date}" aria-label="Entry date" />
    </td>
    <td data-label="Start time">${makeTimeField("start", values.startHour, values.startMinute, values.startPeriod)}</td>
    <td data-label="End time">${makeTimeField("end", values.endHour, values.endMinute, values.endPeriod)}</td>
    <td data-label="Break (mins)">
      <input type="number" class="break" value="${values.breakMins}" min="0" step="5" aria-label="Break minutes" />
    </td>
    <td data-label="Total hours"><div class="total-badge">0:00</div></td>
    <td data-label="Action">
      <button type="button" class="row-delete" aria-label="Delete entry">Delete</button>
    </td>
  `;
  return row;
}

function makeLogRow(record) {
  const row = document.createElement("tr");
  row.innerHTML = `
    <td data-label="Date">${formatDateOnly(record.date)}</td>
    <td data-label="Start">${toTimeDisplay(record.startHour, record.startMinute, record.startPeriod)}</td>
    <td data-label="End">${toTimeDisplay(record.endHour, record.endMinute, record.endPeriod)}</td>
    <td data-label="Break">${record.breakMins} min</td>
    <td data-label="Hours"><div class="log-hours">${formatHM(record.durationMins)}</div></td>
    <td data-label="Saved at">${formatSavedTime(record.savedAt)}</td>
  `;
  return row;
}

function collectEntries() {
  const rows = [...tableBody.querySelectorAll("tr")];
  return rows.map((row) => ({
    date: row.querySelector(".date").value,
    startHour: row.querySelector(".start-hour").value,
    startMinute: row.querySelector(".start-minute").value,
    startPeriod: row.querySelector(".start-period").value,
    endHour: row.querySelector(".end-hour").value,
    endMinute: row.querySelector(".end-minute").value,
    endPeriod: row.querySelector(".end-period").value,
    breakMins: Math.max(0, Number(row.querySelector(".break").value) || 0)
  }));
}

function updateDraftTotal() {
  const rows = [...tableBody.querySelectorAll("tr")];
  let totalMins = 0;

  rows.forEach((row) => {
    const entry = {
      startHour: row.querySelector(".start-hour").value,
      startMinute: row.querySelector(".start-minute").value,
      startPeriod: row.querySelector(".start-period").value,
      endHour: row.querySelector(".end-hour").value,
      endMinute: row.querySelector(".end-minute").value,
      endPeriod: row.querySelector(".end-period").value,
      breakMins: Math.max(0, Number(row.querySelector(".break").value) || 0)
    };

    row.querySelector(".break").value = entry.breakMins;
    const mins = calcEntryMinutes(entry);
    row.querySelector(".total-badge").textContent = formatHM(mins);
    totalMins += mins;
  });

  weeklyHours.textContent = formatHM(totalMins);
  const hourlyRate = Math.max(0, Number(hourlyRateInput.value) || 0);
  const draftTotalAmount = (totalMins / 60) * hourlyRate;
  const enteredHours = Math.max(0, Number(customHoursInput.value) || 0);
  const customTotalAmount = enteredHours * hourlyRate;

  draftAmount.textContent = formatCurrency(draftTotalAmount);
  customAmount.textContent = formatCurrency(customTotalAmount);

  return { totalMins, draftTotalAmount, enteredHours, customTotalAmount };
}

function renderEditor(entries) {
  tableBody.innerHTML = "";
  entries.forEach((entry) => {
    tableBody.appendChild(makeEditorRow(normalizeEntry(entry)));
  });
  updateDraftTotal();
}

function renderSavedLog(records) {
  allLogRecords = [...records];

  const monthKeys = [...new Set(allLogRecords.map(getRecordMonthKey).filter(Boolean))].sort((a, b) =>
    a > b ? -1 : 1
  );
  if (selectedMonthKey !== "all" && !monthKeys.includes(selectedMonthKey)) {
    selectedMonthKey = getCurrentMonthKey();
  }

  monthFilter.innerHTML = `
    <option value="all">All months</option>
    ${monthKeys.map((key) => `<option value="${key}">${formatMonthLabel(key)}</option>`).join("")}
  `;
  monthFilter.value = monthKeys.includes(selectedMonthKey) || selectedMonthKey === "all" ? selectedMonthKey : "all";

  const sorted = [...records].sort((a, b) => {
    if (a.date === b.date) return b.savedAt - a.savedAt;
    return a.date < b.date ? -1 : 1;
  });
  const filtered =
    monthFilter.value === "all" ? sorted : sorted.filter((record) => getRecordMonthKey(record) === monthFilter.value);
  currentRenderedLogRows = filtered;

  logTableBody.innerHTML = "";
  filtered.forEach((record) => logTableBody.appendChild(makeLogRow(record)));

  if (!filtered.length) {
    const emptyRow = document.createElement("tr");
    emptyRow.innerHTML =
      '<td colspan="6" class="empty-log">No records for this month filter. Save entries or change month.</td>';
    logTableBody.appendChild(emptyRow);
  }

  logCount.textContent = `${filtered.length} saved ${filtered.length === 1 ? "entry" : "entries"}`;

  const totalTableMinutes = filtered.reduce((sum, record) => sum + (Number(record.durationMins) || 0), 0);
  logTableTotal.textContent = formatHM(totalTableMinutes);
  logTableMeta.textContent = `${filtered.length} ${filtered.length === 1 ? "entry" : "entries"}`;

  if (monthFilter.value === "all") {
    monthHours.textContent = `${formatHM(totalTableMinutes)} all months`;
  } else {
    monthHours.textContent = `${formatHM(totalTableMinutes)} in ${formatMonthLabel(monthFilter.value)}`;
  }
}

function buildExportCanvas() {
  const rows = currentRenderedLogRows;
  if (!rows.length) return null;

  const monthLabel = monthFilter.value === "all" ? "All months" : formatMonthLabel(monthFilter.value);
  const totalMinutes = rows.reduce((sum, record) => sum + (Number(record.durationMins) || 0), 0);
  const totalHoursDecimal = totalMinutes / 60;
  const hourlyRate = Math.max(0, Number(hourlyRateInput.value) || 0);
  const totalAmount = totalHoursDecimal * hourlyRate;
  const title = `Time Tracker Records (${monthLabel})`;
  const subtitle = `${rows.length} ${rows.length === 1 ? "entry" : "entries"} | Total: ${formatHM(totalMinutes)}`;

  const columns = [
    { label: "Date", width: 170 },
    { label: "Start", width: 130 },
    { label: "End", width: 130 },
    { label: "Break", width: 110 },
    { label: "Hours", width: 100 },
    { label: "Saved At", width: 260 }
  ];
  const tableWidth = columns.reduce((sum, col) => sum + col.width, 0);
  const margin = 36;
  const rowHeight = 30;
  const titleHeight = 72;
  const headerHeight = 34;
  const footerHeight = 44;
  const contentHeight = rows.length * rowHeight;
  const canvasWidth = margin * 2 + tableWidth;
  const canvasHeight = margin * 2 + titleHeight + headerHeight + contentHeight + footerHeight + 20;

  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#fff8f4";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.fillStyle = "#1e1f34";
  ctx.font = "700 27px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText(title, margin, margin + 30);

  ctx.fillStyle = "#5d5770";
  ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText(subtitle, margin, margin + 55);

  const tableX = margin;
  const tableY = margin + titleHeight;

  ctx.fillStyle = "#ff6b4a";
  ctx.fillRect(tableX, tableY, tableWidth, headerHeight);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 14px 'Plus Jakarta Sans', sans-serif";

  let x = tableX;
  columns.forEach((col) => {
    ctx.fillText(col.label, x + 8, tableY + 22);
    x += col.width;
  });

  rows.forEach((record, rowIndex) => {
    const y = tableY + headerHeight + rowIndex * rowHeight;
    ctx.fillStyle = rowIndex % 2 === 0 ? "#fffaf7" : "#ffece2";
    ctx.fillRect(tableX, y, tableWidth, rowHeight);
    ctx.strokeStyle = "#f2bfad";
    ctx.strokeRect(tableX, y, tableWidth, rowHeight);

    const values = [
      formatDateOnly(record.date),
      toTimeDisplay(record.startHour, record.startMinute, record.startPeriod),
      toTimeDisplay(record.endHour, record.endMinute, record.endPeriod),
      `${record.breakMins} min`,
      formatHM(Number(record.durationMins) || 0),
      formatSavedTime(record.savedAt)
    ];

    ctx.fillStyle = "#1f2036";
    ctx.font = "600 13px 'Plus Jakarta Sans', sans-serif";
    let cellX = tableX;
    values.forEach((value, idx) => {
      const maxWidth = columns[idx].width - 12;
      ctx.fillText(String(value), cellX + 8, y + 20, maxWidth);
      cellX += columns[idx].width;
    });
  });

  const footerY = tableY + headerHeight + contentHeight;
  ctx.fillStyle = "#ffd8ca";
  ctx.fillRect(tableX, footerY, tableWidth, footerHeight);
  ctx.strokeStyle = "#efbda8";
  ctx.strokeRect(tableX, footerY, tableWidth, footerHeight);

  ctx.fillStyle = "#5a2218";
  ctx.font = "700 14px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText("INVOICE TOTAL", tableX + 8, footerY + 18);

  ctx.font = "700 13px 'Plus Jakarta Sans', sans-serif";
  const summaryLine = `${rows.length} entries | ${formatHM(totalMinutes)} (${totalHoursDecimal.toFixed(2)}h)`;
  const amountLine = `Rate: ${formatCurrency(hourlyRate)} | Amount: ${formatCurrency(totalAmount)}`;
  ctx.fillText(summaryLine, tableX + 8, footerY + 35);
  ctx.fillText(amountLine, tableX + tableWidth - 320, footerY + 35);

  return canvas;
}

function exportRecordsAsImage() {
  const canvas = buildExportCanvas();
  if (!canvas) {
    setSaveStatusText("No records available for export.");
    return;
  }

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `time-tracker-${getCurrentExportLabel()}-${makeFilenameSuffix()}.png`;
  link.click();
  setSaveStatusText("Image downloaded.");
}

function exportRecordsAsPdf() {
  const canvas = buildExportCanvas();
  if (!canvas) {
    setSaveStatusText("No records available for export.");
    return;
  }

  if (!window.jspdf || !window.jspdf.jsPDF) {
    setSaveStatusText("PDF library failed to load. Please try again.");
    return;
  }

  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4"
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imgData = canvas.toDataURL("image/png");
  const imgWidth = pageWidth - 28;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  let heightLeft = imgHeight;
  let position = 14;

  pdf.addImage(imgData, "PNG", 14, position, imgWidth, imgHeight);
  heightLeft -= pageHeight;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + 14;
    pdf.addPage();
    pdf.addImage(imgData, "PNG", 14, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;
  }

  pdf.save(`time-tracker-${getCurrentExportLabel()}-${makeFilenameSuffix()}.pdf`);
  setSaveStatusText("PDF downloaded.");
}

function autoSaveDraft() {
  const entries = collectEntries();
  persistDraftEntries(entries);
  setSaveStatusText(`Auto-saved draft: ${formatSavedTime(Date.now())}`);
}

function addEditorRow(entry = defaultEntry()) {
  tableBody.appendChild(makeEditorRow(normalizeEntry(entry)));
  updateDraftTotal();
  autoSaveDraft();
}

function resetAll() {
  renderEditor(Array.from({ length: DEFAULT_ROWS }, defaultEntry));
  autoSaveDraft();
}

function commitCurrentEntriesToLog() {
  const entries = collectEntries().map((entry) => normalizeEntry(entry));
  const validEntries = entries.filter((entry) => entry.date);

  if (!validEntries.length) {
    setSaveStatusText("Add a date in at least one row before saving records.");
    return;
  }

  const existingRecords = allLogRecords.length ? allLogRecords : loadSavedLog();
  const now = Date.now();

  const newRecords = validEntries.map((entry, idx) => ({
    id: `${now}-${idx}`,
    ...entry,
    durationMins: calcEntryMinutes(entry),
    savedAt: now
  }));

  const merged = [...existingRecords, ...newRecords];
  persistSavedLog(merged);
  persistDraftEntries(entries);
  renderSavedLog(merged);

  setSaveStatusText(`Saved ${newRecords.length} row${newRecords.length > 1 ? "s" : ""}: ${formatSavedTime(now)}`);
  showSavedState();
}

function setLogExpanded(expanded) {
  logContent.classList.toggle("collapsed", !expanded);
  toggleLogButton.setAttribute("aria-expanded", String(expanded));
  toggleLogButton.textContent = expanded ? "Collapse Records" : "Expand Records";
}

function removeLastMonthRecords() {
  const lastMonthKey = getLastMonthKey();
  const before = allLogRecords.length;
  const updated = allLogRecords.filter((record) => getRecordMonthKey(record) !== lastMonthKey);
  const removed = before - updated.length;

  if (selectedMonthKey === lastMonthKey) {
    selectedMonthKey = getCurrentMonthKey();
  }
  persistSavedLog(updated);
  renderSavedLog(updated);
  setSaveStatusText(
    removed > 0
      ? `Removed ${removed} record${removed > 1 ? "s" : ""} from ${formatMonthLabel(lastMonthKey)}.`
      : `No records found for ${formatMonthLabel(lastMonthKey)}.`
  );
}

function handleDraftChange(event) {
  if (event.target.classList.contains("break")) {
    event.target.value = Math.max(0, Number(event.target.value) || 0);
  }
  updateDraftTotal();
  autoSaveDraft();
}

function handleHourlyRateChange() {
  persistHourlyRate(Math.max(0, Number(hourlyRateInput.value) || 0));
  updateDraftTotal();
}

function handleHourlyRateBlur() {
  hourlyRateInput.value = Math.max(0, Number(hourlyRateInput.value) || 0).toFixed(2);
  persistHourlyRate(Number(hourlyRateInput.value));
  updateDraftTotal();
}

function handleCustomHoursChange() {
  persistCustomHours(Math.max(0, Number(customHoursInput.value) || 0));
  updateDraftTotal();
}

function handleCustomHoursBlur() {
  customHoursInput.value = Math.max(0, Number(customHoursInput.value) || 0).toFixed(2);
  persistCustomHours(Number(customHoursInput.value));
  updateDraftTotal();
}

function calculateDraftAmount() {
  const { totalMins, draftTotalAmount, enteredHours, customTotalAmount } = updateDraftTotal();
  const rate = Math.max(0, Number(hourlyRateInput.value) || 0);
  setSaveStatusText(
    `Draft ${formatHM(totalMins)} = ${formatCurrency(draftTotalAmount)} | Custom ${enteredHours.toFixed(2)}h = ${formatCurrency(customTotalAmount)}`
  );
}

tableBody.addEventListener("input", handleDraftChange);
tableBody.addEventListener("change", handleDraftChange);

tableBody.addEventListener("click", (event) => {
  const deleteBtn = event.target.closest(".row-delete");
  if (!deleteBtn) return;

  const row = deleteBtn.closest("tr");
  if (!row) return;

  row.remove();
  if (!tableBody.querySelector("tr")) {
    addEditorRow();
    return;
  }

  updateDraftTotal();
  autoSaveDraft();
});

addRowButton.addEventListener("click", () => addEditorRow());
resetButton.addEventListener("click", resetAll);
saveButton.addEventListener("click", commitCurrentEntriesToLog);
calculateButton.addEventListener("click", calculateDraftAmount);
toggleLogButton.addEventListener("click", () => {
  setLogExpanded(logContent.classList.contains("collapsed"));
});
monthFilter.addEventListener("change", () => {
  selectedMonthKey = monthFilter.value;
  renderSavedLog(allLogRecords);
});
removeLastMonthButton.addEventListener("click", removeLastMonthRecords);
downloadImageButton.addEventListener("click", exportRecordsAsImage);
downloadPdfButton.addEventListener("click", exportRecordsAsPdf);
hourlyRateInput.addEventListener("input", handleHourlyRateChange);
hourlyRateInput.addEventListener("change", handleHourlyRateBlur);
customHoursInput.addEventListener("input", handleCustomHoursChange);
customHoursInput.addEventListener("change", handleCustomHoursBlur);

hourlyRateInput.value = loadHourlyRate().toFixed(2);
customHoursInput.value = loadCustomHours().toFixed(2);
renderEditor(loadDraftEntries());
renderSavedLog(loadSavedLog());
setLogExpanded(false);
if (!readStorage(DRAFT_STORAGE_KEY)) {
  setSaveStatusText("Auto-save enabled");
}
