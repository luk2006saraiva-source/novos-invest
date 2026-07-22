const STORAGE_KEY = "controle-investimentos-v1";
const MONTHLY_STORAGE_KEY = "controle-investimentos-naju-meses-v1";

const form = document.querySelector("#investmentForm");
const fields = {
  id: document.querySelector("#investmentId"),
  name: document.querySelector("#name"),
  startDate: document.querySelector("#startDate"),
  type: document.querySelector("#type"),
  initialAmount: document.querySelector("#initialAmount"),
  monthlyAmount: document.querySelector("#monthlyAmount"),
  annualRate: document.querySelector("#monthlyRate"),
  years: document.querySelector("#months"),
};

const ranges = {
  initialAmount: document.querySelector("#initialRange"),
  monthlyAmount: document.querySelector("#monthlyRange"),
  annualRate: document.querySelector("#rateRange"),
  years: document.querySelector("#monthsRange"),
};

const previews = {
  initialAmount: document.querySelector("#initialPreview"),
  monthlyAmount: document.querySelector("#monthlyPreview"),
  annualRate: document.querySelector("#ratePreview"),
  years: document.querySelector("#termPreview"),
};

const projectionBody = document.querySelector("#projectionBody");
const projectionHead = document.querySelector("#projectionHead");
const projectionTable = document.querySelector("#projectionTable");
const chartView = document.querySelector("#chartView");
const savedList = document.querySelector("#savedList");
const emptyState = document.querySelector("#emptyState");
const cancelEdit = document.querySelector("#cancelEdit");
const importCsv = document.querySelector("#importCsv");
const monthlyEntryForm = document.querySelector("#monthlyEntryForm");
const entryMonth = document.querySelector("#entryMonth");
const entryAmount = document.querySelector("#entryAmount");
const monthSavedPreview = document.querySelector("#monthSavedPreview");
const monthHistory = document.querySelector("#monthHistory");

let investments = loadInvestments();
let monthlyEntries = loadMonthlyEntries();
let activeView = "monthly";

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const monthLabel = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  year: "numeric",
});

fields.startDate.valueAsDate = new Date();
entryMonth.value = monthInputValue(new Date());
setupFieldSync();
updatePreviews();
setupTabs();
render();

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const years = Math.max(Number(fields.years.value) || 1, 1);
  const investment = {
    id: fields.id.value || createId(),
    name: fields.name.value.trim() || "Investimento Naju",
    startDate: fields.startDate.value,
    type: fields.type.value || "Simulação",
    initialAmount: toNumber(fields.initialAmount.value),
    monthlyAmount: toNumber(fields.monthlyAmount.value),
    monthlyRate: toNumber(fields.annualRate.value),
    months: years * 12,
  };

  if (!investment.startDate) return;

  const existingIndex = investments.findIndex((item) => item.id === investment.id);
  if (existingIndex >= 0) {
    investments[existingIndex] = investment;
  } else {
    investments = [investment, ...investments];
  }

  saveInvestments();
  resetForm();
  render();
});

cancelEdit.addEventListener("click", resetForm);

document.querySelector("#clearData").addEventListener("click", () => {
  if (!investments.length && !monthlyEntries.length) return;
  const confirmed = confirm("Tem certeza que deseja apagar todos os planos e registros mensais salvos?");
  if (!confirmed) return;
  investments = [];
  monthlyEntries = [];
  saveInvestments();
  saveMonthlyEntries();
  resetForm();
  render();
});

monthlyEntryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const month = entryMonth.value;
  if (!month) return;

  saveMonthlyAmount(month, toNumber(entryAmount.value));
  updateMonthlyEntryPreview();
  render();
});

document.querySelector("#exportCsv").addEventListener("click", () => {
  const rows = [
    ["nome", "data_inicial", "tipo", "valor_inicial", "investimento_mensal", "rentabilidade_anual_percentual", "meses"],
    ...investments.map((item) => [
      item.name,
      item.startDate,
      item.type,
      item.initialAmount,
      item.monthlyAmount,
      item.monthlyRate,
      item.months,
    ]),
  ];

  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "investimento-naju.csv";
  link.click();
  URL.revokeObjectURL(url);
});

importCsv.addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;

  const text = await file.text();
  const rows = parseCsv(text).slice(1);
  const imported = rows
    .filter((row) => row.length >= 7 && row[0])
    .map((row) => ({
      id: createId(),
      name: row[0],
      startDate: row[1],
      type: row[2],
      initialAmount: toNumber(row[3]),
      monthlyAmount: toNumber(row[4]),
      monthlyRate: toNumber(row[5]),
      months: Number(row[6]) || 12,
    }));

  investments = [...imported, ...investments];
  saveInvestments();
  render();
  event.target.value = "";
});

function setupFieldSync() {
  pairInputAndRange(fields.initialAmount, ranges.initialAmount);
  pairInputAndRange(fields.monthlyAmount, ranges.monthlyAmount);
  pairInputAndRange(fields.annualRate, ranges.annualRate);
  pairInputAndRange(fields.years, ranges.years);
  fields.startDate.addEventListener("input", renderLivePreview);
  entryMonth.addEventListener("input", updateMonthlyEntryPreview);
}

function pairInputAndRange(input, range) {
  input.addEventListener("input", () => {
    range.value = clampForRange(input.value, range);
    updatePreviews();
    renderLivePreview();
  });

  range.addEventListener("input", () => {
    input.value = range.value;
    updatePreviews();
    renderLivePreview();
  });
}

function renderLivePreview() {
  const draft = {
    id: "draft",
    name: "Investimento Naju",
    startDate: fields.startDate.value || dateInputValue(new Date()),
    type: "Simulação",
    initialAmount: toNumber(fields.initialAmount.value),
    monthlyAmount: toNumber(fields.monthlyAmount.value),
    monthlyRate: toNumber(fields.annualRate.value),
    months: Math.max(Number(fields.years.value) || 1, 1) * 12,
  };

  renderProjection([draft]);
  renderSummary([draft]);
}

function render() {
  const visibleInvestments = investments.length ? investments : [draftInvestment()];
  renderSummary(visibleInvestments);
  renderProjection(visibleInvestments);
  renderSavedList();
  renderMonthHistory();
  updateMonthlyEntryPreview();
}

function renderSummary(source = investments) {
  const projection = buildProjection(source);
  const last = projection.at(-1) || { invested: 0, accumulatedYield: 0, balance: 0 };

  document.querySelector("#projectedBalance").textContent = money.format(last.balance);
  document.querySelector("#investedToday").textContent = money.format(last.invested);
  document.querySelector("#yieldToday").textContent = money.format(last.accumulatedYield);
  document.querySelector("#investmentCount").textContent =
    investments.length === 1 ? "1 registro" : `${investments.length} registros`;
}

function renderProjection(source = investments) {
  const projection = buildProjection(source);
  chartView.hidden = activeView !== "chart";
  projectionTable.hidden = activeView === "chart";

  if (activeView === "chart") {
    renderChart(projection);
    return;
  }

  if (activeView === "annual") {
    renderAnnualProjection(projection);
    return;
  }

  projectionHead.innerHTML = `
    <th>Mês</th>
    <th>Investiu no mês</th>
    <th>Total investido</th>
    <th>Juros do mês</th>
    <th>Juros acumulados</th>
    <th>Patrimônio</th>
  `;
  projectionBody.innerHTML = projection
    .map(
      (row) => `
        <tr class="${row.status === "Atual" ? "is-current" : ""}">
          <td>${row.month}</td>
          <td>
            <input
              class="table-money-input"
              type="number"
              min="0"
              step="0.01"
              value="${roundMoney(row.monthlyInvested)}"
              data-month="${row.monthKey}"
              aria-label="Valor investido em ${row.month}"
            />
          </td>
          <td>${money.format(row.invested)}</td>
          <td class="positive">${money.format(row.monthlyYield)}</td>
          <td class="positive">${money.format(row.accumulatedYield)}</td>
          <td>${money.format(row.balance)}</td>
        </tr>
      `,
    )
    .join("");

  if (!projection.length) {
    projectionBody.innerHTML = `
      <tr>
        <td colspan="6">Sem dados para projetar.</td>
      </tr>
    `;
  }

  projectionBody.querySelectorAll(".table-money-input").forEach((input) => {
    input.addEventListener("change", () => {
      saveMonthlyAmount(input.dataset.month, toNumber(input.value));
      entryMonth.value = input.dataset.month;
      updateMonthlyEntryPreview();
      render();
    });
  });
}

function renderAnnualProjection(projection) {
  const annualRows = [];

  projection.forEach((row) => {
    const year = row.year;
    const previous = annualRows.at(-1);
    if (!previous || previous.year !== year) {
      annualRows.push({
        year,
        monthlyInvested: 0,
        invested: row.invested,
        yearlyYield: 0,
        accumulatedYield: row.accumulatedYield,
        balance: row.balance,
      });
    }

    const current = annualRows.at(-1);
    current.monthlyInvested += row.monthlyInvested;
    current.yearlyYield += row.monthlyYield;
    current.invested = row.invested;
    current.accumulatedYield = row.accumulatedYield;
    current.balance = row.balance;
  });

  projectionHead.innerHTML = `
    <th>Ano</th>
    <th>Investiu no ano</th>
    <th>Total investido</th>
    <th>Juros do ano</th>
    <th>Juros acumulados</th>
    <th>Patrimônio</th>
  `;

  projectionBody.innerHTML = annualRows
    .map(
      (row) => `
        <tr>
          <td>${row.year}</td>
          <td>${money.format(row.monthlyInvested)}</td>
          <td>${money.format(row.invested)}</td>
          <td class="positive">${money.format(row.yearlyYield)}</td>
          <td class="positive">${money.format(row.accumulatedYield)}</td>
          <td>${money.format(row.balance)}</td>
        </tr>
      `,
    )
    .join("");
}

function renderChart(projection) {
  const visible = projection.slice(-12);
  const maxBalance = Math.max(...visible.map((row) => row.balance), 1);

  chartView.innerHTML = visible
    .map(
      (row) => `
        <div class="chart-bar" title="${money.format(row.balance)}">
          <span style="--height: ${Math.max((row.balance / maxBalance) * 230, 6).toFixed(0)}px"></span>
          <small>${row.month.split(" ")[0]}</small>
        </div>
      `,
    )
    .join("");
}

function renderSavedList() {
  emptyState.classList.toggle("is-visible", investments.length === 0);

  savedList.innerHTML = investments
    .map(
      (item) => `
        <article class="investment-item">
          <div>
            <p class="investment-title">${escapeHtml(item.name)}</p>
            <div class="investment-meta">
              <span>Inicial: ${money.format(item.initialAmount)}</span>
              <span>Investe por mês: ${money.format(item.monthlyAmount)}</span>
              <span>Rentabilidade anual: ${formatPercent(item.monthlyRate)}</span>
              <span>Prazo: ${formatYears(item.months / 12)}</span>
            </div>
          </div>
          <div class="item-actions">
            <button class="secondary" type="button" data-action="edit" data-id="${item.id}">Editar</button>
            <button class="danger" type="button" data-action="delete" data-id="${item.id}">Excluir</button>
          </div>
        </article>
      `,
    )
    .join("");

  savedList.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      const { action, id } = button.dataset;
      if (action === "edit") editInvestment(id);
      if (action === "delete") deleteInvestment(id);
    });
  });
}

function renderMonthHistory() {
  if (!monthlyEntries.length) {
    monthHistory.innerHTML = "";
    return;
  }

  monthHistory.innerHTML = monthlyEntries
    .slice(0, 8)
    .map(
      (item) => `
        <div class="month-chip">
          <span>${formatMonthKey(item.month)}</span>
          <strong>${money.format(item.amount)}</strong>
        </div>
      `,
    )
    .join("");
}

function buildProjection(source = investments) {
  if (!source.length) return [];

  const currentMonth = monthStart(new Date());
  const starts = source.map((item) => monthStart(new Date(`${item.startDate}T00:00:00`)));
  const firstMonth = new Date(Math.min(...starts.map((date) => date.getTime())));
  const totalMonths = source.reduce((max, item) => {
    const start = monthStart(new Date(`${item.startDate}T00:00:00`));
    return Math.max(max, monthDiff(firstMonth, start) + item.months);
  }, 0);

  const states = new Map();
  const rows = [];

  for (let monthIndex = 0; monthIndex < totalMonths; monthIndex += 1) {
    const date = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + monthIndex, 1);
    let monthlyInvested = 0;
    let invested = 0;
    let monthlyYield = 0;
    let balance = 0;

    source.forEach((item, itemIndex) => {
      const start = monthStart(new Date(`${item.startDate}T00:00:00`));
      const elapsed = monthDiff(start, date);
      if (elapsed < 0 || elapsed >= item.months) return;

      const state = states.get(item.id) || { invested: 0, balance: 0 };
      const monthKey = monthInputValue(date);
      const registeredAmount = getRegisteredMonthAmount(monthKey);
      const investNow =
        registeredAmount !== null && itemIndex === 0
          ? registeredAmount
          : elapsed === 0
            ? item.initialAmount
            : item.monthlyAmount;
      const rate = monthlyRateFromAnnual(item.monthlyRate);
      const newBalanceBeforeYield = state.balance + investNow;
      const yieldNow = newBalanceBeforeYield * rate;
      const newBalance = newBalanceBeforeYield + yieldNow;
      const newInvested = state.invested + investNow;

      states.set(item.id, {
        invested: newInvested,
        balance: newBalance,
      });

      monthlyInvested += investNow;
      invested += newInvested;
      monthlyYield += yieldNow;
      balance += newBalance;
    });

    rows.push({
      month: monthIndex === 0 ? "Início" : titleCase(monthLabel.format(date)),
      monthKey: monthInputValue(date),
      year: date.getFullYear(),
      status: getMonthStatus(date, currentMonth),
      monthlyInvested,
      invested,
      monthlyYield,
      accumulatedYield: Math.max(balance - invested, 0),
      balance,
    });
  }

  return rows;
}

function setupTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeView = tab.dataset.view;
      document.querySelectorAll(".tab").forEach((item) => item.classList.remove("is-active"));
      tab.classList.add("is-active");
      render();
    });
  });
}

function updateMonthlyEntryPreview() {
  const current = getRegisteredMonthAmount(entryMonth.value);
  monthSavedPreview.textContent = money.format(current || 0);
  if (document.activeElement !== entryAmount) {
    entryAmount.value = current === null ? "" : current;
  }
}

function saveMonthlyAmount(month, amount) {
  const existingIndex = monthlyEntries.findIndex((item) => item.month === month);
  const entry = { month, amount, updatedAt: new Date().toISOString() };

  if (existingIndex >= 0) {
    monthlyEntries[existingIndex] = entry;
  } else {
    monthlyEntries = [entry, ...monthlyEntries];
  }

  monthlyEntries.sort((a, b) => b.month.localeCompare(a.month));
  saveMonthlyEntries();
}

function draftInvestment() {
  return {
    id: "draft",
    name: "Investimento Naju",
    startDate: fields.startDate.value || dateInputValue(new Date()),
    type: "Simulação",
    initialAmount: toNumber(fields.initialAmount.value),
    monthlyAmount: toNumber(fields.monthlyAmount.value),
    monthlyRate: toNumber(fields.annualRate.value),
    months: Math.max(Number(fields.years.value) || 1, 1) * 12,
  };
}

function editInvestment(id) {
  const item = investments.find((investment) => investment.id === id);
  if (!item) return;

  fields.id.value = item.id;
  fields.name.value = item.name;
  fields.startDate.value = item.startDate;
  fields.type.value = item.type;
  fields.initialAmount.value = item.initialAmount;
  fields.monthlyAmount.value = item.monthlyAmount;
  fields.annualRate.value = item.monthlyRate;
  fields.years.value = Math.max(Math.round(item.months / 12), 1);
  syncRangesFromInputs();
  updatePreviews();
  cancelEdit.hidden = false;
  fields.initialAmount.focus();
}

function deleteInvestment(id) {
  investments = investments.filter((item) => item.id !== id);
  saveInvestments();
  render();
}

function resetForm() {
  form.reset();
  fields.id.value = "";
  fields.name.value = "Investimento Naju";
  fields.type.value = "Simulação";
  fields.initialAmount.value = 400;
  fields.monthlyAmount.value = 400;
  fields.annualRate.value = 10;
  fields.years.value = 1;
  fields.startDate.valueAsDate = new Date();
  syncRangesFromInputs();
  updatePreviews();
  cancelEdit.hidden = true;
}

function syncRangesFromInputs() {
  ranges.initialAmount.value = clampForRange(fields.initialAmount.value, ranges.initialAmount);
  ranges.monthlyAmount.value = clampForRange(fields.monthlyAmount.value, ranges.monthlyAmount);
  ranges.annualRate.value = clampForRange(fields.annualRate.value, ranges.annualRate);
  ranges.years.value = clampForRange(fields.years.value, ranges.years);
}

function updatePreviews() {
  previews.initialAmount.textContent = money.format(toNumber(fields.initialAmount.value));
  previews.monthlyAmount.textContent = money.format(toNumber(fields.monthlyAmount.value));
  previews.annualRate.textContent = formatPercent(toNumber(fields.annualRate.value));
  previews.years.textContent = formatYears(Number(fields.years.value) || 1);
}

function loadInvestments() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveInvestments() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(investments));
}

function loadMonthlyEntries() {
  try {
    return JSON.parse(localStorage.getItem(MONTHLY_STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveMonthlyEntries() {
  localStorage.setItem(MONTHLY_STORAGE_KEY, JSON.stringify(monthlyEntries));
}

function monthStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function monthDiff(start, end) {
  return (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
}

function monthInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getRegisteredMonthAmount(month) {
  const entry = monthlyEntries.find((item) => item.month === month);
  return entry ? entry.amount : null;
}

function getMonthStatus(date, currentMonth) {
  const diff = monthDiff(currentMonth, date);
  if (diff === 0) return "Atual";
  return diff < 0 ? "Realizado" : "Futuro";
}

function monthlyRateFromAnnual(annualRate) {
  return (1 + toNumber(annualRate) / 100) ** (1 / 12) - 1;
}

function toNumber(value) {
  return Number(String(value).replace(",", ".")) || 0;
}

function roundMoney(value) {
  return Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;
}

function clampForRange(value, range) {
  const number = toNumber(value);
  return Math.min(Math.max(number, Number(range.min)), Number(range.max));
}

function formatPercent(value) {
  return `${toNumber(value).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function formatYears(value) {
  const years = Number(value) || 1;
  return years === 1 ? "1 ano" : `${years} anos`;
}

function dateInputValue(date) {
  return date.toISOString().slice(0, 10);
}

function titleCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatMonthKey(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return titleCase(monthLabel.format(new Date(year, monthNumber - 1, 1)));
}

function createId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function parseCsv(text) {
  const rows = [];
  let cell = "";
  let row = [];
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}
