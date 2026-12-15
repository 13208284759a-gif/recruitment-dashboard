function initLinkedDashboard(bundle) {
const T = {
  north1: "北一区",
  north2: "北二区",
  east1: "东一区",
  east2: "东二区",
  east: "东区",
  south: "南区",
  west: "西区",
  rm: "大区经理",
  dm: "地区经理",
  done: "已完成",
  incoming: "待入职",
  offer: "Offer中",
  interviewing: "面试中",
  searching: "简历搜寻中",
  paused: "暂缓",
  overview: "总览视图",
  overviewTitle: "战区编制空岗分布",
  detail: "区域详情",
  headcount: "总编制",
  active: "在岗",
  vacant: "待招",
  source: "来源",
  location: "工作地",
  owner: "负责人",
  channel: "渠道",
  onboard: "入职",
  candidate: "候选人",
  progress: "进展",
  remark: "备注",
  none: "暂无更多招聘备注。"
};

const REGION_GROUPS = [
  { key: T.east, titleClass: "top-east", description: "东一区 + 东二区合并视图", sourceRegions: [T.east1, T.east2] },
  { key: T.south, titleClass: "top-south", description: "南区编制与管理岗明细", sourceRegions: [T.south] },
  { key: T.west, titleClass: "top-west", description: "西区编制与管理岗明细", sourceRegions: [T.west] },
  { key: T.north1, titleClass: "top-north", description: "北一区编制与管理岗明细", sourceRegions: [T.north1] },
  { key: T.north2, titleClass: "top-north", description: "北二区编制与管理岗明细", sourceRegions: [T.north2] }
];

const overviewHighlights = document.getElementById("overviewHighlights");
const roleLevelOverview = document.getElementById("roleLevelOverview");
const regionGrid = document.getElementById("regionGrid");
const insightList = document.getElementById("insightList");
const overviewActions = document.getElementById("overviewActions");
const interviewBoardPanel = document.getElementById("interviewBoardPanel");
const dashboardGrid = document.querySelector(".dashboard-grid");
const backButton = document.getElementById("backButton");
const refreshButton = document.getElementById("refreshButton");
const overviewView = document.getElementById("overviewView");
const interviewDetailView = document.getElementById("interviewDetailView");
const detailView = document.getElementById("detailView");
const regionalManagerView = document.getElementById("regionalManagerView");
const districtManagerView = document.getElementById("districtManagerView");
const specialistView = document.getElementById("specialistView");
const viewKicker = document.getElementById("viewKicker");
const viewTitle = document.getElementById("viewTitle");
const dataStatus = document.getElementById("dataStatus");
const headerPressureNote = document.getElementById("headerPressureNote");
const sidebar = document.querySelector(".sidebar");
const detailHero = document.getElementById("detailHero");
const detailMetrics = document.getElementById("detailMetrics");
const detailStatusPills = document.getElementById("detailStatusPills");
const regionalManagerList = document.getElementById("regionalManagerList");
const regionalManagerHero = document.getElementById("regionalManagerHero");
const regionalManagerPageTitle = document.getElementById("regionalManagerPageTitle");
const regionalManagerPageRoster = document.getElementById("regionalManagerPageRoster");
const districtManagerHero = document.getElementById("districtManagerHero");
const districtManagerPageTitle = document.getElementById("districtManagerPageTitle");
const districtManagerPageRoster = document.getElementById("districtManagerPageRoster");
const districtManagerList = document.getElementById("districtManagerList");
const specialistHero = document.getElementById("specialistHero");
const specialistPageTitle = document.getElementById("specialistPageTitle");
const specialistPageList = document.getElementById("specialistPageList");
const interviewDetailHero = document.getElementById("interviewDetailHero");
const interviewDetailTitle = document.getElementById("interviewDetailTitle");
const interviewDetailList = document.getElementById("interviewDetailList");

let regionData = [];
let lastDashboardSyncAt = null;
let dashboardLoadPending = false;
let interviewBoards = [];
let activeInterviewBoardId = null;
let activeRegionKey = null;
let activeDistrictManagerKey = null;
let currentView = "overview";
let candidateSearchTimer = null;
let candidateWorkbenchState = createCandidateWorkbenchState();
let regionOverviewState = createRegionOverviewState();
let districtDetailState = createDistrictDetailState();
let specialistCoverageState = createSpecialistCoverageState();
let pendingDistrictAreaFocus = null;
let activeSubareaName = null;

function createCandidateWorkbenchState(boardId = null) {
  return {
    boardId,
    search: "",
    region: "all",
    territory: "all",
    position: "all",
    status: "all",
    priority: "all",
    sort: "waiting-desc",
    quickFilter: "all",
    page: 1,
    pageSize: 10,
    selectedCandidateId: null,
    drawerOpen: false,
    actionMessage: ""
  };
}

function createRegionOverviewState() {
  return {
    filter: "all",
    sort: "vacancy-rate"
  };
}

function createDistrictDetailState() {
  return {
    managerStatus: "all",
    pressure: "all",
    vacancyBand: "all",
    sort: "vacancy-rate"
  };
}

function createSpecialistCoverageState() {
  return {
    tab: "seats",
    status: "all",
    risk: "all",
    sort: "risk"
  };
}

backButton.addEventListener("click", () => {
  if (currentView === "interview-detail") {
    activeInterviewBoardId = null;
    renderOverview();
    return;
  }

  if (currentView === "regional-manager") {
    showDetail(activeRegionKey);
    return;
  }

  if (currentView === "district-manager") {
    showDetail(activeRegionKey);
    return;
  }

  if (currentView === "specialist") {
    showDistrictManagerPage(activeRegionKey, activeSubareaName);
    return;
  }

  activeRegionKey = null;
  activeDistrictManagerKey = null;
  activeSubareaName = null;
  renderOverview();
});

function applyDashboardPayload(payload) {
  // Do not redraw an unchanged snapshot and interrupt the user's current view.
  const updatedAt = payload.meta?.sourceUpdatedAt;
  if (updatedAt && updatedAt === lastDashboardSyncAt) return;
  window.dispatchEvent(new CustomEvent("hiring:data", { detail: payload }));
  interviewBoards = payload.interviewBoards || [];
  regionData = REGION_GROUPS.map((group) =>
    buildRegionGroup(
      group,
      payload.summary,
      payload.positions,
      payload.roster || { regionalManagers: [], districtManagers: [] },
      payload.specialists || []
    )
  );

  if (currentView === "overview") {
    renderOverview();
  } else if (currentView === "interview-detail" && activeInterviewBoardId) {
    showInterviewDetailPage(activeInterviewBoardId);
  } else if (activeRegionKey) {
    if (currentView === "regional-manager") {
      showRegionalManagerPage(activeRegionKey);
    } else if (currentView === "district-manager") {
      showDistrictManagerPage(activeRegionKey, activeSubareaName);
    } else if (currentView === "specialist" && activeDistrictManagerKey) {
      showSpecialistPage(activeRegionKey, activeDistrictManagerKey);
    } else {
      showDetail(activeRegionKey);
    }
  } else {
    renderOverview();
  }
  lastDashboardSyncAt = updatedAt || null;
}

function buildRegionGroup(group, summary, positions, roster, specialists) {
  const metrics = group.sourceRegions.reduce((accumulator, regionName) => {
    const source = summary[regionName] || createEmptyMetrics();
    accumulator.headcount += source.headcount;
    accumulator.active += source.active;
    accumulator.incoming += source.incoming;
    accumulator.vacant += source.vacant;
    accumulator.regionalManager.planned += source.regionalManager.planned;
    accumulator.regionalManager.active += source.regionalManager.active;
    accumulator.regionalManager.incoming += source.regionalManager.incoming;
    accumulator.regionalManager.vacant += source.regionalManager.vacant;
    accumulator.districtManager.planned += source.districtManager.planned;
    accumulator.districtManager.active += source.districtManager.active;
    accumulator.districtManager.incoming += source.districtManager.incoming;
    accumulator.districtManager.vacant += source.districtManager.vacant;
    accumulator.representative.planned += source.representative.planned;
    accumulator.representative.active += source.representative.active;
    accumulator.representative.incoming += source.representative.incoming;
    accumulator.representative.vacant += source.representative.vacant;
    return accumulator;
  }, createEmptyMetrics());

  const groupPositions = positions
    .filter((item) => group.sourceRegions.includes(item.region))
    .sort((left, right) => statusRank(left.status) - statusRank(right.status) || String(left.title).localeCompare(String(right.title), "zh-CN"));

  const rosterRegionalManagers = (roster.regionalManagers || [])
    .filter((item) => group.sourceRegions.includes(item.topRegion))
    .sort((left, right) => String(left.areaName).localeCompare(String(right.areaName), "zh-CN"));

  const rosterDistrictManagers = (roster.districtManagers || [])
    .filter((item) => group.sourceRegions.includes(item.topRegion))
    .sort((left, right) => {
      if (left.areaName !== right.areaName) {
        return String(left.areaName).localeCompare(String(right.areaName), "zh-CN");
      }
      return String(left.title).localeCompare(String(right.title), "zh-CN");
    });

  const specialistAssignments = (specialists || [])
    .filter((item) => group.sourceRegions.includes(item.topRegion))
    .sort((left, right) => {
      if (left.areaName !== right.areaName) {
        return String(left.areaName).localeCompare(String(right.areaName), "zh-CN");
      }
      return String(left.territory).localeCompare(String(right.territory), "zh-CN");
    });

  const summaryMap = new Map();
  groupPositions.forEach((item) => summaryMap.set(item.status, (summaryMap.get(item.status) || 0) + 1));

  return {
    ...group,
    metrics,
    positions: groupPositions,
    rosterRegionalManagers,
    rosterDistrictManagers,
    specialistAssignments,
    statusSummary: Array.from(summaryMap.entries()).map(([status, count]) => ({ status, count }))
  };
}


function showDetail(regionKey) {
  const shouldResetRegionFilters = currentView === "overview" || activeRegionKey !== regionKey;
  activeRegionKey = regionKey;
  activeDistrictManagerKey = null;
  activeSubareaName = null;
  if (shouldResetRegionFilters) {
    regionOverviewState = createRegionOverviewState();
  }
  currentView = "detail";
  document.body.classList.remove("candidate-workbench-active");
  if (dashboardGrid) {
    dashboardGrid.classList.add("overview-full");
  }
  if (sidebar) {
    sidebar.classList.add("hidden");
  }
  const region = regionData.find((item) => item.key === regionKey);
  if (!region) {
    return;
  }

  viewKicker.textContent = `${T.detail} / ${region.key}`;
  viewTitle.textContent = `${region.key}大区管理总览`;
  backButton.textContent = "返回总览";
  backButton.classList.remove("hidden");
  overviewView.classList.remove("active");
  interviewDetailView.classList.remove("active");
  detailView.classList.add("active");
  regionalManagerView.classList.remove("active");
  districtManagerView.classList.remove("active");
  specialistView.classList.remove("active");

  detailHero.className = "region-command-view";
  detailMetrics.classList.add("hidden");
  detailStatusPills.closest(".status-panel")?.classList.add("hidden");
  regionalManagerList.closest(".role-section")?.classList.add("hidden");
  districtManagerList.closest(".role-section")?.classList.add("hidden");

  detailHero.innerHTML = renderRegionCommandOverview(region);
  bindRegionCommandOverviewEvents(region);
}

function renderRegionCommandOverview(region) {
  const subareas = buildRegionSubareaRows(region);
  const filteredSubareas = filterRegionSubareas(subareas);
  const sortedSubareas = sortRegionSubareas(filteredSubareas);
  const pressureCounts = countSubareaPressure(subareas);

  const totalDistrictSeats = subareas.reduce((sum, item) => sum + item.districtManager.totalSeats, 0);

  const vacancyRate = computeReadiness(region.metrics.headcount, region.metrics.vacant);
  const activeRate = computeReadiness(region.metrics.headcount, region.metrics.active);
  const incomingRate = computeReadiness(region.metrics.headcount, region.metrics.incoming);

  return `
    <header class="district-detail-titlebar"><div><p class="section-kicker">全国 / ${esc(region.key)}</p><h3>${esc(region.key)}｜大区经理与团队编制</h3></div>
      <button class="district-inline-back" type="button" data-region-home>← 返回总览</button>
    </header>

    <section class="region-command-kpis" aria-label="${region.key}概览指标">
      ${renderRegionKpiCard("总编制", region.metrics.headcount, `地区经理编制 ${region.metrics.districtManager.planned}`, "briefcase")}
      ${renderRegionKpiCard("在岗", region.metrics.active, `占编制 ${activeRate}%`, "users", "healthy")}
      ${renderRegionKpiCard("空岗", region.metrics.vacant, `占编制 ${vacancyRate}%`, "search", "risk")}
      ${renderRegionKpiCard("待入职", region.metrics.incoming, `占编制 ${incomingRate}%`, "clock", "warm")}
      ${renderRegionKpiCard("空岗率", `${vacancyRate}%`, "招聘快照", "chart", "risk strong")}
    </section>
    ${attainment(region.key,perf.regions[region.key])}
    ${workTabs('area',region.key)}
    <section class="region-subarea-panel">
      <div class="subarea-toolbar">
        <div class="subarea-tabs" aria-label="大区筛选">
          ${renderSubareaTab("all", `全部（${subareas.length}）`)}
          ${renderSubareaTab("high", `高压（${pressureCounts.high}）`)}
          ${renderSubareaTab("medium", `中压（${pressureCounts.medium}）`)}
          ${renderSubareaTab("stable", `平稳（${pressureCounts.stable}）`)}
          ${renderSubareaTab("dm-vacant", `有地区经理缺口（${pressureCounts.withVacancy}）`)}
        </div>
        <label class="subarea-sort">
          <span>排序</span>
          <select data-subarea-sort aria-label="大区排序">
            ${renderSortOption("vacancy-rate", "按代表空岗率排序")}
            ${renderSortOption("vacant", "按代表空岗人数排序")}
            ${renderSortOption("incoming", "按代表待入职排序")}
            ${renderSortOption("c5", "C5 达成率从高到低")}
            ${renderSortOption("h2", "H2 YTD 达成率从高到低")}
            ${renderSortOption("name", "按大区名称排序")}
          </select>
        </label>
      </div>
      <div class="region-section-heading subarea-list-heading">
        <div>
          <p class="section-kicker">大区清单</p>
          <h3>大区管理总览</h3>
        </div>
        <span>${false?"":""}筛选结果 ${sortedSubareas.length} 个大区</span>
      </div>
      <div class="subarea-list">
        <div class="subarea-list-head" aria-hidden="true">
          <span>大区名称 / 大区经理</span>
          <span>地区经理到岗情况</span>
          <span>代表团队编制汇总</span>
          <span>代表空岗率</span>
          <span>当前压力</span>
          <span>操作</span>
        </div>
        ${sortedSubareas.map((item) => renderSubareaRow(item)).join("") || `<div class="empty-state">当前筛选下没有匹配的大区。</div>`}
      </div>
      <p class="region-command-tip">点击大区整行查看地区经理和各地区业绩。</p>
    </section>
  `;
}

function renderRegionKpiCard(label, value, note, icon, tone = "") {
  return `
    <article class="region-kpi-card ${tone ? `tone-${tone}` : ""}">
      <span class="region-kpi-icon" aria-hidden="true">${getDashboardIcon(icon)}</span>
      <span>${label}</span>
      <strong>${value}</strong>
      <p>${note}</p>
    </article>
  `;
}


function renderSubareaTab(value, label) {
  const active = regionOverviewState.filter === value ? "active" : "";
  return `<button class="subarea-tab ${active}" type="button" data-subarea-filter="${value}">${label}</button>`;
}

function renderSortOption(value, label) {
  const selected = regionOverviewState.sort === value ? "selected" : "";
  return `<option value="${value}" ${selected}>${label}</option>`;
}

function renderSubareaRow(item) {
  const manager = item.districtManager;
  const representative = item.representative;
  const vacancyRateText = representative.hasData ? `${representative.vacancyRate}%` : "暂无";
  const vacancyRateWidth = representative.hasData ? representative.vacancyRate : 0;
  return `
    <article tabindex="0" role="button" data-drill class="subarea-row tone-${item.pressure.tone}">
      <div class="subarea-identity">
        <span class="pressure-dot"></span>
        <div>
          <strong>${escapeHtml(item.name)}</strong>
          <p>${escapeHtml(item.regionalManagerName)}</p>
        </div>
      </div>
      <div class="subarea-config">
        <div class="subarea-config-copy">
          <span class="subarea-card-label">地区经理到岗情况</span>
          <strong>总席位 ${manager.totalSeats || "暂无"} 席</strong>
          <div class="subarea-mini-stats">
            <span class="is-active">到位 ${manager.active}</span>
            <span class="is-vacant">空缺 ${manager.vacant}</span>
            <span class="is-incoming">待入职 ${manager.incoming}</span>${manager.review?`<span class="is-incoming">待核 ${manager.review}</span>`:""}
          </div>
        </div>
        <div class="coverage-ring" style="--coverage:${manager.onboardRate}%">
          <strong>${manager.hasData ? `${manager.onboardRate}%` : "--"}</strong>
          <span>到岗率</span>
        </div>
      </div>
      ${renderRepresentativeSummary(representative)}
      <div class="subarea-vacancy-rate">
        <strong>${vacancyRateText}</strong>
        <div class="subarea-progress"><span style="width:${vacancyRateWidth}%"></span></div>
      </div>
      <div><span class="pressure-pill tone-${item.pressure.tone}">${item.pressure.label}</span></div>
      <button tabindex="-1" class="subarea-detail-button" type="button" data-subarea-detail="${escapeHtml(item.name)}">地区清单 ›</button>
      ${salesLine(perf.areas[item.name],null,null,forScope("area",activeRegionKey,item.name).length,"大区经理")}
    </article>
  `;
}

function renderRepresentativeSummary(summary) {
  if (!summary.hasData) {
    return `
      <div class="subarea-rep-summary is-empty">
        <span class="subarea-card-label">代表团队编制汇总</span>
        <strong>暂无代表编制数据</strong>
      </div>
    `;
  }

  return `
    <div class="subarea-rep-summary">
      <span class="subarea-card-label">代表团队编制汇总</span>
      <div class="subarea-rep-stats">
        <span><em>编制</em><strong>${summary.headcount}</strong></span>
        <span class="is-active"><em>在岗</em><strong>${summary.active}</strong></span>
        <span class="is-vacant"><em>空岗</em><strong>${summary.vacant}</strong></span>
        <span class="is-incoming"><em>待入职</em><strong>${summary.incoming}</strong></span>
        <span class="is-hospital"><em>覆盖医院</em><strong>${summary.coveredHospitalCount}</strong></span>
      </div>
    </div>
  `;
}

function buildRegionSubareaRows(region) {
  const areas = new Map();

  region.rosterRegionalManagers.forEach((item) => {
    const name = item.areaName || "未归类大区";
    if (!areas.has(name)) {
      areas.set(name, createSubareaDraft(name));
    }
    areas.get(name).regionalManager = item;
  });

  region.rosterDistrictManagers.forEach((item) => {
    const name = item.areaName || "未归类大区";
    if (!areas.has(name)) {
      areas.set(name, createSubareaDraft(name));
    }
    areas.get(name).districtManagers.push(item);
  });

  region.specialistAssignments.forEach((item) => {
    const name = item.areaName || "未归类大区";
    if (!areas.has(name)) {
      areas.set(name, createSubareaDraft(name));
    }
    areas.get(name).specialistAssignments.push(item);
  });

  return Array.from(areas.values()).map((draft) => normalizeSubareaRow(region, draft));
}

function createSubareaDraft(name) {
  return {
    name,
    regionalManager: null,
    districtManagers: [],
    specialistAssignments: []
  };
}

function normalizeSubareaRow(region, draft) {
  const districtManager = managerSummary(normalizeDistrictDetailData(region,draft.name));
  const representative = calculateRepresentativeSummary(draft.specialistAssignments, draft.name);
  const regionalManagerName = rosterLabel(draft.regionalManager);
  const pressure = getSubareaPressure(representative.vacancyRate);

  return {
    name: draft.name,
    regionalManagerName,
    districtManager,
    representative,
    pressure
  };
}


function calculateRepresentativeSummary(assignments, subareaName) {
  const seats = new Map();
  const hospitals = new Set();

  assignments.forEach((assignment, assignmentIndex) => {
    const districtName = assignment.territory || `未识别地区-${assignmentIndex}`;
    (assignment.specialists || []).forEach((specialist, specialistIndex) => {
      const rawName = String(specialist.rawName || specialist.name || "").trim();
      const normalizedName = normalizeLooseText(rawName);
      const isIncoming = normalizedName.includes(T.incoming);
      const isVacant = !isIncoming && (specialist.isVacant || isVacantPersonName(rawName));
      const employeeId = specialist.employeeId || specialist.personId || specialist.id || "";
      const key = employeeId
        ? `id:${employeeId}`
        : [normalizeLooseText(subareaName), normalizeLooseText(districtName), normalizedName || `seat-${assignmentIndex}-${specialistIndex}`].join("__");

      const current = seats.get(key);
      if (!current || (current.isVacant && !isVacant)) {
        seats.set(key, { isVacant, isIncoming });
      }

      normalizeHospitalValues(specialist.hospitals || specialist.hospital || specialist.hospitalName)
        .forEach((hospital) => hospitals.add(hospital));
    });
  });

  let active = 0;
  let vacant = 0;
  let incoming = 0;
  seats.forEach((seat) => {
    if (seat.isIncoming) {
      incoming += 1;
    } else if (seat.isVacant) {
      vacant += 1;
    } else {
      active += 1;
    }
  });

  const headcount = seats.size;
  return {
    hasData: headcount > 0,
    headcount,
    active,
    vacant,
    incoming,
    coveredHospitalCount: hospitals.size,
    vacancyRate: headcount ? computeReadiness(headcount, vacant) : null
  };
}

function isVacantPersonName(value) {
  const text = normalizeLooseText(value);
  return !text || /待招|空缺|人员空缺|暂无|未配置/.test(text) || text === "-" || text === "——";
}

function normalizeHospitalValues(value) {
  const values = Array.isArray(value) ? value : [value];
  return uniqueTextArray(values.flatMap((item) =>
    String(item || "")
      .split(/[、,，;；\n\r]+/)
      .map((hospital) => hospital.trim())
      .filter(Boolean)
  ));
}

function getSubareaPressure(vacancyRate) {
  if (vacancyRate === null || vacancyRate === undefined) {
    return { label: "暂无数据", tone: "neutral" };
  }
  if (vacancyRate >= 40) {
    return { label: "高压", tone: "high" };
  }
  if (vacancyRate >= 20) {
    return { label: "中压", tone: "medium" };
  }
  return { label: "平稳", tone: "stable" };
}

function countSubareaPressure(subareas) {
  return subareas.reduce((result, item) => {
    if (Object.prototype.hasOwnProperty.call(result, item.pressure.tone)) {
      result[item.pressure.tone] += 1;
    }
    if (item.districtManager.vacant > 0) {
      result.withVacancy += 1;
    }
    return result;
  }, { high: 0, medium: 0, stable: 0, withVacancy: 0 });
}

function filterRegionSubareas(subareas) {
  return subareas.filter((item) => {
    if (regionOverviewState.filter === "all") {
      return true;
    }
    if (regionOverviewState.filter === "dm-vacant") {
      return item.districtManager.vacant > 0;
    }
    return item.pressure.tone === regionOverviewState.filter;
  });
}

function sortRegionSubareas(subareas) {
  return [...subareas].sort((left, right) => {
    const leftRate = left.representative.vacancyRate ?? -1;
    const rightRate = right.representative.vacancyRate ?? -1;
    if (["c5","h2"].includes(regionOverviewState.sort)) return salesOrder(perf.areas[left.name],perf.areas[right.name],regionOverviewState.sort);
    if (regionOverviewState.sort === "vacant") {
      return right.representative.vacant - left.representative.vacant || rightRate - leftRate;
    }
    if (regionOverviewState.sort === "incoming") {
      return right.representative.incoming - left.representative.incoming || rightRate - leftRate;
    }
    if (regionOverviewState.sort === "name") {
      return left.name.localeCompare(right.name, "zh-CN");
    }
    return rightRate - leftRate || right.representative.vacant - left.representative.vacant;
  });
}

function bindRegionCommandOverviewEvents(region) {
  const homeButton = detailHero.querySelector("[data-region-home]");
  if (homeButton) {
    homeButton.addEventListener("click", renderOverview);
  }

  detailHero.querySelectorAll("[data-subarea-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      regionOverviewState.filter = button.dataset.subareaFilter;
      showDetail(region.key);
    });
  });

  const sortSelect = detailHero.querySelector("[data-subarea-sort]");
  if (sortSelect) {
    sortSelect.addEventListener("change", () => {
      regionOverviewState.sort = sortSelect.value;
      showDetail(region.key);
    });
  }

  detailHero.querySelectorAll("[data-subarea-detail]").forEach((button) => {
    button.addEventListener("click", () => {
      activeSubareaName = button.dataset.subareaDetail;
      pendingDistrictAreaFocus = activeSubareaName;
      showDistrictManagerPage(region.key, activeSubareaName);
    });
  });
}


function showDistrictManagerPage(regionKey, subareaName = activeSubareaName || pendingDistrictAreaFocus) {
  if(currentView!=="district-manager" && currentView!=="specialist" || subareaName!==activeSubareaName) districtDetailState = createDistrictDetailState();
  activeRegionKey = regionKey;
  activeDistrictManagerKey = null;
  currentView = "district-manager";
  if (dashboardGrid) {
    dashboardGrid.classList.remove("overview-full");
  }
  if (sidebar) {
    sidebar.classList.remove("hidden");
  }
  const region = regionData.find((item) => item.key === regionKey);
  if (!region) {
    return;
  }

  const resolvedSubareaName = resolveSubareaName(region, subareaName);
  if (resolvedSubareaName) {
    activeSubareaName = resolvedSubareaName;
    renderDistrictSubareaDetailPage(region, resolvedSubareaName);
    pendingDistrictAreaFocus = null;
    return;
  }

  showDetail(regionKey);
}

function renderDistrictSubareaDetailPage(region, subareaName) {
  document.body.classList.remove("candidate-workbench-active");
  if (dashboardGrid) {
    dashboardGrid.classList.add("overview-full");
  }
  if (sidebar) {
    sidebar.classList.add("hidden");
  }

  const allRows = normalizeDistrictDetailData(region, subareaName);
  const filteredRows = sortDistrictDetailRows(filterDistrictDetailRows(allRows));
  const summary = buildDistrictDetailSummary(allRows);

  viewKicker.textContent = `区域详情 / ${region.key} / ${subareaName}`;
  viewTitle.textContent = `${subareaName}｜地区经理与代表编制明细`;
  backButton.textContent = `返回${region.key}大区总览`;
  backButton.classList.remove("hidden");
  overviewView.classList.remove("active");
  interviewDetailView.classList.remove("active");
  detailView.classList.remove("active");
  regionalManagerView.classList.remove("active");
  districtManagerView.classList.add("active");
  specialistView.classList.remove("active");

  districtManagerPageRoster.closest(".status-panel").hidden = false;
  districtManagerHero.className = "district-detail-dashboard";
  districtManagerHero.innerHTML = renderDistrictDetailOverview(region, subareaName, allRows, summary);
  districtManagerPageTitle.textContent = "地区清单明细";
  const headingKicker = districtManagerPageTitle.closest(".panel-heading")?.querySelector(".section-kicker");
  if (headingKicker) {
    headingKicker.textContent = "地区清单";
  }
  districtManagerPageRoster.className = "district-detail-table-shell";
  districtManagerPageRoster.innerHTML = renderDistrictDetailTable(filteredRows, allRows.length);
  bindDistrictDetailEvents(region, subareaName);
}

function resolveSubareaName(region, subareaName) {
  const target = String(subareaName || "").trim();
  if (!target) {
    return "";
  }

  const names = [
    ...region.rosterRegionalManagers.map((item) => item.areaName),
    ...region.rosterDistrictManagers.map((item) => item.areaName),
    ...region.specialistAssignments.map((item) => item.areaName)
  ].filter(Boolean);
  const uniqueNames = [...new Set(names)];
  return uniqueNames.find((name) => name === target)
    || uniqueNames.find((name) => normalizeLooseText(name) === normalizeLooseText(target))
    || target;
}

function normalizeLooseText(value) {
  return String(value || "").replace(/\s+/g, "").replace(/[（）()]/g, "");
}

function districtEntries(region,area){
  const entries=new Map();
  const get=(name)=>{
    const key=normalizeLooseText(name);
    if(!entries.has(key)) entries.set(key,{});
    return entries.get(key);
  };
  for (const m of region.rosterDistrictManagers.filter(m=>m.areaName===area)) get(m.title).manager=m;
  for (const a of region.specialistAssignments.filter(a=>a.areaName===area)) {
    const row=get(a.territory);
    row.assignment=row.assignment ? mergeSpecialistAssignments(row.assignment,a) : a;
  }
  return [...entries.values()].map(({manager,assignment})=>({manager,assignment,key:[area, manager?.title || assignment?.territory].join('|')}));
}
function normalizeDistrictDetailData(region, subareaName) {
  return districtEntries(region,subareaName).map(({manager,assignment,key})=>normalizeDistrictDetailRow(region,subareaName,manager,assignment,key))
    .sort((a,b)=>a.districtName.localeCompare(b.districtName,'zh-CN'));
}

function buildSpecialistDistrictMergeKey(assignment) {
  return [
    normalizeLooseText(assignment?.topRegion),
    normalizeLooseText(assignment?.areaName),
    normalizeLooseText(assignment?.territory)
  ].join("__");
}

function mergeSpecialistAssignments(left, right) {
  const primary = chooseSpecialistAssignmentPrimary(left, right);
  const secondary = primary === left ? right : left;
  const specialists = mergeSpecialistRows(secondary?.specialists || [], primary?.specialists || []);

  return {
    ...primary,
    isVacant: Boolean(primary?.isVacant) && Boolean(secondary?.isVacant),
    managerName: !primary?.isVacant ? primary?.managerName : (secondary?.managerName || primary?.managerName),
    rawManagerName: !primary?.isVacant ? primary?.rawManagerName : (secondary?.rawManagerName || primary?.rawManagerName),
    specialists
  };
}

function chooseSpecialistAssignmentPrimary(left, right) {
  if (Boolean(left?.isVacant) !== Boolean(right?.isVacant)) {
    return left?.isVacant ? right : left;
  }
  const leftCount = left?.specialists?.length || 0;
  const rightCount = right?.specialists?.length || 0;
  return rightCount > leftCount ? right : left;
}

function mergeSpecialistRows(...groups) {
  const specialistMap = new Map();
  groups.flat().forEach((specialist) => {
    const key = normalizeLooseText(specialist?.rawName || specialist?.name) || `vacant-${specialistMap.size}`;
    if (!specialistMap.has(key)) {
      specialistMap.set(key, {
        ...specialist,
        hospitals: uniqueTextArray(specialist?.hospitals || [])
      });
      return;
    }

    const existing = specialistMap.get(key);
    specialistMap.set(key, {
      ...existing,
      isVacant: Boolean(existing.isVacant) && Boolean(specialist?.isVacant),
      onboardDate: existing.onboardDate || specialist?.onboardDate,
      hospitals: uniqueTextArray([...(existing.hospitals || []), ...(specialist?.hospitals || [])])
    });
  });

  return Array.from(specialistMap.values())
    .sort((left, right) => (left.name || left.rawName || "").localeCompare(right.name || right.rawName || "", "zh-CN"));
}

function normalizeDistrictDetailRow(region, subareaName, manager, specialistEntry, key) {
  const districtName=manager?.title || specialistEntry?.territory || '未识别地区';
  const managerStatus=managerStatusFor(subareaName,districtName,manager,specialistEntry);
  const managerName=managerStatus.label==='待核' ? '两表不一致' : rosterLabel(manager || specialistEntry);
  const specialists = specialistEntry?.specialists || [];
  const hasRepData = specialists.length > 0;
  const repHeadcount = hasRepData ? specialists.length : null;
  const repOnboard = hasRepData ? specialists.filter(i=>getRepSeatStatus(i).label==='已到位').length : null;
  const pendingOnboard = hasRepData ? specialists.filter(i=>getRepSeatStatus(i).label==='待入职').length : null;
  const repVacancy = hasRepData ? repHeadcount-repOnboard-pendingOnboard : null;
  const pendingInterview = forScope('rep',region.key,subareaName,districtName).length;
  const vacancyRate = hasRepData ? computeReadiness(repHeadcount, repVacancy) : null;
  const onboardRate = hasRepData ? computeReadiness(repHeadcount, repOnboard) : null;
  const pressure = getDistrictRepPressure(vacancyRate);

  return {
    key,
    regionKey: region.key,
    sourceRegion: manager?.topRegion || specialistEntry?.topRegion || "",
    subareaName,
    districtName,
    managerName,
    managerStatus,
    repHeadcount,
    repOnboard,
    repVacancy,
    pendingOnboard,
    pendingInterview,
    vacancyRate,
    onboardRate,
    pressure
  };
}


function getDistrictRepPressure(vacancyRate) {
  if (vacancyRate === null || vacancyRate === undefined) {
    return { label: "暂无数据", tone: "neutral" };
  }
  if (vacancyRate >= 40) {
    return { label: "高压", tone: "high" };
  }
  if (vacancyRate >= 20) {
    return { label: "中压", tone: "medium" };
  }
  return { label: "平稳", tone: "stable" };
}

function buildDistrictDetailSummary(rows) {
  const districtCount = rows.length;
  const managerSeats = districtCount;
  const managerActive = rows.filter((item) => item.managerStatus.label === "已到位").length;
  const managerIncoming = rows.filter((item) => item.managerStatus.label === "待入职").length;
  const managerVacant = rows.filter((item) => ["空缺", "招聘中"].includes(item.managerStatus.label)).length;
  const repRows = rows.filter((item) => item.repHeadcount !== null);
  const repHeadcount = repRows.reduce((sum, item) => sum + Number(item.repHeadcount || 0), 0);
  const repOnboard = repRows.reduce((sum, item) => sum + Number(item.repOnboard || 0), 0);
  const repVacancy = repRows.reduce((sum, item) => sum + Number(item.repVacancy || 0), 0);
  const pendingOnboard = rows.reduce((sum, item) => sum + Number(item.pendingOnboard || 0), 0);
  const pendingInterview = rows.reduce((sum, item) => sum + Number(item.pendingInterview || 0), 0);
  const vacancyRate = repHeadcount ? computeReadiness(repHeadcount, repVacancy) : null;
  const onboardRate = repHeadcount ? computeReadiness(repHeadcount, repOnboard) : null;
  const pressureCounts = rows.reduce((result, item) => {
    result[item.pressure.tone] = (result[item.pressure.tone] || 0) + 1;
    return result;
  }, { high: 0, medium: 0, stable: 0, neutral: 0 });

  return {
    districtCount,
    managerSeats,
    managerActive,
    managerIncoming,
    managerVacant,
    repHeadcount,
    repOnboard,
    repVacancy,
    pendingOnboard,
    pendingInterview,
    vacancyRate,
    onboardRate,
    pressureCounts
  };
}

function renderDistrictDetailOverview(region, subareaName, rows, summary) {

  return `
    <section class="district-detail-titlebar">
      <div>
        <p class="section-kicker">区域详情 / ${escapeHtml(region.key)} / ${escapeHtml(subareaName)}</p>
        <h3>${escapeHtml(subareaName)}｜地区经理与代表编制明细</h3>
      </div>
      <button class="district-inline-back" type="button" data-district-detail-back>← 返回${escapeHtml(region.key)}大区总览</button>
    </section>

    ${areaStrip(rows,summary)}
    ${attainment(subareaName,perf.areas[subareaName])}
    ${workTabs('district',region.key,subareaName)}
    ${renderDistrictDetailFilters()}
  `;
}


function renderDistrictDetailFilters() {
  return `
    <section class="district-filter-panel">
      <div class="district-filter-head">
        <div>
          <p class="section-kicker">快速筛选</p>
          <h3>按状态与压力聚焦地区</h3>
        </div>
        <button class="candidate-clear-button" type="button" data-district-filter-reset>重置筛选</button>
      </div>
      <div class="district-filter-grid">
        ${renderDistrictFilterSelect("managerStatus", "地区经理状态", [
          ["all", "全部"],
          ["已到位", "已到位"],
          ["待核", "待核"],
          ["空缺", "空缺"],
          ["待入职", "待入职"]
        ])}
        ${renderDistrictFilterSelect("pressure", "当前压力", [
          ["all", "全部"],
          ["high", "高压"],
          ["medium", "中压"],
          ["stable", "平稳"]
        ])}
        ${renderDistrictFilterSelect("vacancyBand", "代表在岗率", [
          ["all", "全部"],
          ["high", "<=60%"],
          ["medium", "61%-79%"],
          ["stable", ">=80%"]
        ])}
        ${renderDistrictFilterSelect("sort", "排序", [
          ["vacancy-rate", "按代表在岗率排序"],
          ["c5", "C5 达成率从高到低"],
          ["h2", "H2 YTD 达成率从高到低"],
          ["vacancy-count", "按代表空岗人数排序"],
          ["name", "按地区名称排序"],
          ["manager-status", "按地区经理状态排序"]
        ])}
      </div>
    </section>
  `;
}

function renderDistrictFilterSelect(key, label, options) {
  return `
    <label class="candidate-filter-select district-filter-select">
      <span>${label}</span>
      <select data-district-filter="${key}">
        ${options.map(([value, text]) => `<option value="${value}" ${districtDetailState[key] === value ? "selected" : ""}>${text}</option>`).join("")}
      </select>
    </label>
  `;
}

function filterDistrictDetailRows(rows) {
  return rows.filter((item) => {
    if (districtDetailState.managerStatus !== "all" && item.managerStatus.label !== districtDetailState.managerStatus) {
      return false;
    }
    if (districtDetailState.pressure !== "all" && item.pressure.tone !== districtDetailState.pressure) {
      return false;
    }
    if (districtDetailState.vacancyBand !== "all" && item.pressure.tone !== districtDetailState.vacancyBand) {
      return false;
    }
    return true;
  });
}

function sortDistrictDetailRows(rows) {
  return [...rows].sort((left, right) => {
    if (["c5","h2"].includes(districtDetailState.sort)) return salesOrder(perf.districts[left.key],perf.districts[right.key],districtDetailState.sort);
    if (districtDetailState.sort === "vacancy-count") {
      return (right.repVacancy || 0) - (left.repVacancy || 0) || (right.vacancyRate || 0) - (left.vacancyRate || 0);
    }
    if (districtDetailState.sort === "name") {
      return left.districtName.localeCompare(right.districtName, "zh-CN");
    }
    if (districtDetailState.sort === "manager-status") {
      const rank = { "空缺": 4, "招聘中": 3, "待入职": 2, "已到位": 1 };
      return (rank[right.managerStatus.label] || 0) - (rank[left.managerStatus.label] || 0);
    }
    return compareNullableNumber(left.onboardRate, right.onboardRate, false) || (right.repVacancy || 0) - (left.repVacancy || 0);
  });
}

function renderDistrictDetailTable(rows, totalCount) {
  if (!rows.length) {
    return `<div class="candidate-empty-state">${candidateIcon("search")}<strong>没有匹配的地区</strong><span>请调整筛选条件后重试。</span></div>`;
  }

  return `
    <div class="district-table-meta">共 ${totalCount} 个地区，当前显示 ${rows.length} 个</div>
    <div class="district-detail-table">
      <div class="district-detail-table-head">
        <span>地区名称</span>
        <span>地区经理</span>
        <span>地区经理状态</span>
        <span>代表配置（编制 / 在岗 / 空岗 / 待入职 / 待面试）</span>
        <span>代表在岗率</span>
        <span>当前压力</span>
        <span>操作</span>
      </div>
      <div class="district-detail-table-body">
        ${rows.map((item) => renderDistrictDetailRow(item)).join("")}
      </div>
    </div>
  `;
}

function renderDistrictDetailRow(item) {
  return `
    <article tabindex="0" role="button" data-drill class="district-detail-row tone-${item.pressure.tone}">
      <div class="district-detail-name">
        <span class="pressure-dot"></span>
        <div>
          <strong>${escapeHtml(item.districtName)}</strong>
          <p>大区：${escapeHtml(item.subareaName)}</p>
        </div>
      </div>
      <div class="district-manager-name">${escapeHtml(item.managerName)}</div>
      <div>${renderManagerStatusBadge(item.managerStatus)}</div>
      <div class="rep-stat-grid">
        ${renderRepStat("编制", item.repHeadcount, "blue")}
        ${renderRepStat("在岗", item.repOnboard, "green")}
        ${renderRepStat("空岗", item.repVacancy, "red")}
        ${renderRepStat("待入职", item.pendingOnboard, "orange")}
        ${renderRepStat("待面试", item.pendingInterview, "purple")}
      </div>
      <div class="district-rate-cell">
        <b>${formatNullablePercent(item.onboardRate)}</b>
        <div class="subarea-progress"><span style="width:${getRateWidth(item.onboardRate)}%"></span></div>
      </div>
      <div>${renderDistrictPressureBadge(item.pressure)}</div>
      <button tabindex="-1" class="district-job-button" type="button" data-region-key="${escapeHtml(item.regionKey)}" data-subarea-name="${escapeHtml(item.subareaName)}" data-district-name="${escapeHtml(item.districtName)}" data-district-key="${escapeHtml(item.key)}">代表清单 ›</button>
      ${salesLine(perf.districts[item.key],null,null,forScope("district",item.regionKey,item.subareaName,item.districtName).length,"地区经理")}
    </article>
  `;
}

function renderRepStat(label, value, tone) {
  return `<span class="rep-stat tone-${tone}"><small>${label}</small><strong>${formatNullableNumber(value)}</strong></span>`;
}

function renderManagerStatusBadge(status) {
  return `<span class="manager-status-badge tone-${status.tone}">${escapeHtml(status.label)}</span>`;
}

function renderDistrictPressureBadge(pressure) {
  return `<span class="pressure-pill tone-${pressure.tone}">${escapeHtml(pressure.label)}</span>`;
}

function bindDistrictDetailEvents(region, subareaName) {
  districtManagerHero.querySelectorAll("[data-district-detail-back]").forEach((button) => {
    button.addEventListener("click", () => {
      showDetail(region.key);
    });
  });

  districtManagerHero.querySelectorAll("[data-district-filter]").forEach((select) => {
    select.addEventListener("change", () => {
      districtDetailState[select.dataset.districtFilter] = select.value;
      showDistrictManagerPage(region.key, subareaName);
    });
  });

  districtManagerHero.querySelectorAll("[data-district-filter-reset]").forEach((button) => {
    button.addEventListener("click", () => {
      districtDetailState = createDistrictDetailState();
      showDistrictManagerPage(region.key, subareaName);
    });
  });

  districtManagerPageRoster.querySelectorAll("[data-district-key]").forEach((button) => {
    button.addEventListener("click", () => {
      activeSubareaName = button.dataset.subareaName || subareaName;
      showSpecialistPage(button.dataset.regionKey || region.key, button.dataset.districtKey);
    });
  });
}

function formatNullableNumber(value) {
  return value === null || value === undefined ? "暂无" : value;
}

function computeRate(total, value) {
  if (!total && total !== 0) {
    return null;
  }
  if (!total) {
    return null;
  }
  return computeReadiness(total, value || 0);
}

function formatNullablePercent(value) {
  return value === null || value === undefined ? "暂无" : `${value}%`;
}

function getRateWidth(value) {
  return value === null || value === undefined ? 0 : Math.max(0, Math.min(100, value));
}

function showSpecialistPage(regionKey, districtKey) {
  const previousDistrictKey = activeDistrictManagerKey;
  activeRegionKey = regionKey;
  activeDistrictManagerKey = districtKey;
  currentView = "specialist";
  document.body.classList.remove("candidate-workbench-active");
  if (dashboardGrid) {
    dashboardGrid.classList.add("overview-full");
  }
  if (sidebar) {
    sidebar.classList.add("hidden");
  }
  const region = regionData.find((item) => item.key === regionKey);
  if (!region) {
    return;
  }

  const wanted = districtEntries(region, activeSubareaName).find(e=>e.key===districtKey);
  if(!wanted) return showDistrictManagerPage(region.key,activeSubareaName);
  const {manager:districtManager,assignment:specialistEntry}=wanted;
  const subareaName = districtManager?.areaName || specialistEntry?.areaName || activeSubareaName || "";
  activeSubareaName = subareaName;
  if (previousDistrictKey !== districtKey) {
    specialistCoverageState = createSpecialistCoverageState();
  }
  const context = buildSpecialistCoverageContext(region, districtManager, specialistEntry, districtKey);
  const seats = buildRepSeatRows(context);
  const hospitals = buildHospitalCoverageRows(seats);
  const candidates = context.candidates;
  const summary = buildRepCoverageSummary(seats, hospitals, candidates);
  activeRepScope={context,seats,hospitals};

  viewKicker.textContent = "专员子页";
  viewTitle.textContent = `${context.districtName}｜${context.managerName && !context.managerVacant ? `${context.managerName}团队与医院覆盖` : "代表岗位与医院覆盖"}`;
  backButton.textContent = "返回地区经理页";
  backButton.classList.remove("hidden");
  overviewView.classList.remove("active");
  interviewDetailView.classList.remove("active");
  detailView.classList.remove("active");
  regionalManagerView.classList.remove("active");
  districtManagerView.classList.remove("active");
  specialistView.classList.add("active");

  specialistHero.className = "rep-coverage-dashboard";
  specialistHero.innerHTML = renderSpecialistCoverageOverview(context, summary, seats, hospitals);
  specialistPageTitle.textContent = "岗位清单明细";
  const headingKicker = specialistPageTitle.closest(".panel-heading")?.querySelector(".section-kicker");
  if (headingKicker) {
    headingKicker.textContent = "地区经理团队";
  }
  specialistPageList.className = "rep-coverage-shell";
  specialistPageList.innerHTML = renderSpecialistCoverageWorkspace(context, seats, hospitals, candidates);
  bindSpecialistCoverageEvents(context);
}


function buildSpecialistCoverageContext(region, districtManager, specialistEntry, districtKey) {
  const subareaName = districtManager?.areaName || specialistEntry?.areaName || activeSubareaName || "未归类大区";
  const districtName = districtManager?.title || specialistEntry?.territory || "未识别地区";
  const managerStatus=managerStatusFor(subareaName,districtName,districtManager,specialistEntry);
  const managerName=rosterLabel(districtManager || specialistEntry);
  const managerVacant=managerStatus.label!=='已到位';
  const candidates = forScope('rep',region.key,subareaName,districtName);

  return {
    region,
    regionKey: region.key,
    districtKey,
    sourceRegion: districtManager?.topRegion || specialistEntry?.topRegion || "",
    subareaName,
    districtName,
    managerName: managerVacant ? "" : managerName,
    managerDisplayName: managerVacant ? "人员空缺" : (managerName || "暂无数据"),
    managerVacant,
    specialistEntry,
    specialists: specialistEntry?.specialists || [],
    candidates
  };
}


function buildRepSeatRows(context) {
  return context.specialists.map((item, index) => normalizeRepSeat(item, index, context));
}

function normalizeRepSeat(item, index, context) {
  const status = getRepSeatStatus(item);
  const hospitals = uniqueTextArray(item.hospitals || []);
  const joinDate = status.label === "已到位" ? findRepJoinDate(item, context, hospitals) : null;
  const matchedCandidates = context.candidates.filter((candidate) => matchesCandidateToRepSeat(candidate, item, hospitals));
  const hospitalCount = hospitals.length;
  const risk = getRepSeatRisk(status, hospitalCount, matchedCandidates.length);
  const repName = status.label === "空缺" ? "暂无" : (item.name || item.rawName || "暂无数据");
  const sales = status.label==='已到位' ? perf.reps[[context.subareaName,context.districtName,item.name].join('|')] : null;
  return { sales,
    id: `${context.districtKey || context.districtName}-${index}-${item.rawName || item.name || "vacant"}`,
    index,
    seatName: `岗位 ${index + 1}`,
    repName,
    rawName: item.rawName || item.name || "",
    status,
    joinDate,
    joinDateText: joinDate ? formatDateShort(joinDate) : "暂无数据",
    tenureText: joinDate ? formatTenure(joinDate) : "暂无数据",
    tenureTag: getTenureTag(joinDate),
    hospitals,
    hospitalCount,
    pendingInterviewCount: matchedCandidates.length,
    candidates: matchedCandidates,
    risk
  };
}

function findRepJoinDate(item) {
  return parseDateValue(getSpecialistField(item, ["入职时间", "到岗时间", "入职日期", "onboardDate", "joinDate"]));
}
function getSpecialistField(item, aliases) {
  for (const alias of aliases) {
    const value = item?.[alias] ?? item?.raw?.[alias];
    if (value !== undefined && value !== null && String(value).trim()) {
      return value;
    }
  }
  return "";
}

function getRepSeatStatus(item) {
  const text = normalizeLooseText([
    item?.name,
    item?.rawName,
    item?.status,
    item?.progress,
    getSpecialistField(item, ["入职时间", "到岗时间", "入职日期", "onboardDate", "joinDate"])
  ].filter(Boolean).join(" "));
  const isVacantName = !text || item?.isVacant || /待招|待聘|人员空缺|暂无|未配置|空缺/.test(text);

  if (text.includes("待入职")) {
    return { label: "待入职", tone: "pending" };
  }
  if (text.includes("招聘中") || text.includes("在招") || text.includes("面试中") || text.includes("Offer中")) {
    return { label: "招聘中", tone: "warning" };
  }
  if (isVacantName) {
    return { label: "空缺", tone: "danger" };
  }
  return { label: "已到位", tone: "success" };
}

function getRepSeatRisk(status, hospitalCount, pendingInterviewCount) {
  if (status.label === "空缺") {
    return pendingInterviewCount > 0
      ? { label: "中风险", tone: "medium" }
      : { label: "高风险", tone: "high" };
  }
  if (status.label === "招聘中") {
    return { label: "中风险", tone: "medium" };
  }
  if (status.label === "待入职") {
    return { label: "待到岗", tone: "pending" };
  }
  return { label: "稳定", tone: "stable" };
}

function matchesCandidateToRepSeat(candidate, specialist, hospitals) {
  return !!candidate.market && hospitals.some(h=>normalizeLooseText(h)===normalizeLooseText(candidate.market));
}
function buildHospitalCoverageRows(seats) {
  const hospitalMap = new Map();
  seats.forEach((seat) => {
    seat.hospitals.forEach((hospital) => {
      const key = normalizeLooseText(hospital) || hospital;
      const current = hospitalMap.get(key);
      const next = normalizeHospitalCoverageRow(hospital, seat);
      if (!current || getHospitalCoverageRank(next.coverageStatus) > getHospitalCoverageRank(current.coverageStatus)) {
        hospitalMap.set(key, next);
      } else if (current) {
        current.relatedSeats.push(seat.seatName);
        current.pendingInterviewCount += seat.pendingInterviewCount;
      }
    });
  });
  return Array.from(hospitalMap.values()).sort((left, right) =>
    getHospitalRiskRank(right.risk.tone) - getHospitalRiskRank(left.risk.tone)
    || right.pendingInterviewCount - left.pendingInterviewCount
    || left.hospitalName.localeCompare(right.hospitalName, "zh-CN")
  );
}

function normalizeHospitalCoverageRow(hospitalName, seat) {
  const coverageStatus = seat.status.label === "已到位"
    ? { label: "已覆盖", tone: "success" }
    : (seat.status.label === "待入职" || seat.status.label === "招聘中"
      ? { label: "待覆盖", tone: "warning" }
      : { label: "未覆盖", tone: "danger" });
  const risk = coverageStatus.label === "已覆盖"
    ? { label: "稳定", tone: "stable" }
    : (seat.pendingInterviewCount > 0 ? { label: "待跟进", tone: "medium" } : { label: "高风险", tone: "high" });

  return {
    id: `${seat.id}-${hospitalName}`,
    hospitalName,
    priority: inferHospitalPriority(hospitalName),
    currentRep: coverageStatus.label === "已覆盖" ? seat.repName : "暂无正式代表",
    coverageStatus,
    relatedSeats: [seat.seatName],
    pendingInterviewCount: seat.pendingInterviewCount,
    risk
  };
}

function inferHospitalPriority(){ return '—'; }
function getHospitalCoverageRank(status) {
  const rank = { "已覆盖": 3, "待覆盖": 2, "未覆盖": 1 };
  return rank[status.label] || 0;
}

function getHospitalRiskRank(tone) {
  const rank = { high: 3, medium: 2, stable: 1 };
  return rank[tone] || 0;
}

function buildRepCoverageSummary(seats, hospitals, candidates) {
  const onboardSeats = seats.filter((seat) => seat.status.label === "已到位");
  const validTenureDays = onboardSeats
    .filter((seat) => seat.joinDate)
    .map((seat) => Math.max(0, Math.floor((snapshotClock - seat.joinDate.getTime()) / 86400000)));
  const averageTenureDays = validTenureDays.length
    ? Math.round(validTenureDays.reduce((sum, days) => sum + days, 0) / validTenureDays.length)
    : null;
  const riskCounts = seats.reduce((result, seat) => {
    result[seat.risk.tone] = (result[seat.risk.tone] || 0) + 1;
    return result;
  }, { high: 0, medium: 0, pending: 0, stable: 0 });

  return {
    seatCount: seats.length,
    onboardCount: onboardSeats.length,
    vacantCount: seats.filter((seat) => seat.status.label === "空缺" || seat.status.label === "招聘中").length,
    incomingCount: seats.filter((seat) => seat.status.label === "待入职").length,
    pendingInterviewCount: candidates.length,
    hospitalCount: hospitals.length,
    coveredHospitalCount: hospitals.filter((hospital) => hospital.coverageStatus.label === "已覆盖").length,
    uncoveredHospitalCount: hospitals.filter((hospital) => hospital.coverageStatus.label !== "已覆盖").length,
    hospitalCoverageRate: computeRate(hospitals.length, hospitals.filter((hospital) => hospital.coverageStatus.label === "已覆盖").length),
    averageTenureText: averageTenureDays === null ? "暂无数据" : formatDurationDays(averageTenureDays),
    riskCounts
  };
}

function renderSpecialistCoverageOverview(context, summary, seats, hospitals) {
  const topHospitals = hospitals
    .filter((hospital) => hospital.coverageStatus.label !== "已覆盖")
    .sort((left, right) =>
      getHospitalRiskRank(right.risk.tone) - getHospitalRiskRank(left.risk.tone)
      || right.pendingInterviewCount - left.pendingInterviewCount
      || left.hospitalName.localeCompare(right.hospitalName, "zh-CN")
    )
    .slice(0, 3);

  return `
    <section class="rep-coverage-titlebar">
      <div>
        <p class="section-kicker">区域详情 / ${escapeHtml(context.subareaName)} / ${escapeHtml(context.districtName)}</p>
        <h3>${escapeHtml(context.districtName)}｜${escapeHtml(context.managerName && !context.managerVacant ? `${context.managerName}团队与医院覆盖` : "代表岗位与医院覆盖")}</h3>
      </div>
      <button class="district-inline-back" type="button" data-specialist-back>← 返回地区经理页</button>
    </section>

    <section class="rep-coverage-kpis" aria-label="${escapeHtml(context.districtName)}代表团队指标">
      ${renderRepCoverageKpi("代表编制", summary.seatCount, "个席位", "briefcase")}
      ${renderRepCoverageKpi("已到位", summary.onboardCount, "个席位", "people", "healthy")}
      ${renderRepCoverageKpi("空缺", summary.vacantCount, "个席位", "users", "risk")}
      ${renderRepCoverageKpi("待入职", summary.incomingCount, "个席位", "clock", "pending")}
      ${renderRepCoverageKpi("待面试", summary.pendingInterviewCount, "条已匹配记录", "search", "pending")}
      ${renderRepCoverageKpi("医院总数", summary.hospitalCount, `已覆盖 ${summary.coveredHospitalCount} / 覆盖率 ${formatNullablePercent(summary.hospitalCoverageRate)}`, "briefcase")}
      ${renderRepCoverageKpi("未覆盖医院", summary.uncoveredHospitalCount, "家医院", "chart", summary.uncoveredHospitalCount ? "risk" : "healthy")}
      ${renderRepCoverageKpi("团队平均司龄", summary.averageTenureText, summary.averageTenureText === "暂无数据" ? "—" : "已到位人员", "timer")}
    </section>

    <section class="rep-coverage-insights">
      <article class="rep-insight-card">
        <div class="region-section-heading">
          <div>
            <p class="section-kicker">空缺岗位影响医院 TOP3</p>
            <h3>空缺岗位影响医院 TOP3</h3>
          </div>
        </div>
        <div class="rep-top-list">
          ${topHospitals.map((item, index) => renderRepHospitalTopItem(item, index + 1)).join("") || `<div class="empty-state">当前暂无未覆盖医院。</div>`}
        </div>
      </article>

      ${lowRepPanel(seats)}
    </section>
  `;
}

function renderRepCoverageKpi(label, value, note, icon, tone = "") {
  return `
    <article class="district-kpi-card rep-kpi-card ${tone ? `tone-${tone}` : ""}">
      <span class="region-kpi-icon" aria-hidden="true">${getDashboardIcon(icon)}</span>
      <span>${label}</span>
      <strong>${escapeHtml(value)}</strong>
      <p>${escapeHtml(note)}</p>
    </article>
  `;
}

function renderRepHospitalTopItem(item, rank) {
  const width = item.risk.tone === "high" ? 88 : item.risk.tone === "medium" ? 64 : 38;
  return `
    <div class="rep-hospital-top tone-${item.risk.tone}">
      <span class="top-rank">${rank}</span>
      <div>
        <strong>${escapeHtml(item.hospitalName)}</strong>
        <p>${escapeHtml(item.coverageStatus.label)} · 待面试 ${item.pendingInterviewCount}</p>
      </div>
      <div class="subarea-progress"><span style="width:${width}%"></span></div>
    </div>
  `;
}


function renderSpecialistCoverageWorkspace(context, seats, hospitals, candidates) {
  const filteredSeats = filterAndSortRepSeats(seats);
  const filteredHospitals = filterAndSortHospitalRows(hospitals);

  return `
    <section class="rep-workbench-toolbar">
      <div class="rep-tabs" role="group" aria-label="代表团队视图">
        ${renderRepTab("seats", "岗位视图")}
        ${renderRepTab("hospitals", "医院视图")}
        ${renderRepTab("recruitment", "招聘推进")}
      </div>
      <div class="rep-filter-row" ${specialistCoverageState.tab!=="seats"?"hidden":""}>
        ${renderSpecialistFilterSelect("status", "岗位状态", [
          ["all", "全部"],
          ["已到位", "已到位"],
          ["空缺", "空缺"],
          ["招聘中", "招聘中"],
          ["待入职", "待入职"]
        ])}
        ${renderSpecialistFilterSelect("risk", "风险等级", [
          ["all", "全部"],
          ["high", "高风险"],
          ["medium", "中风险"],
          ["pending", "待到岗"],
          ["stable", "稳定"]
        ])}
        ${renderSpecialistFilterSelect("sort", "排序", [
          ["risk", "风险等级"],
          ["c5", "C5 达成率从高到低"],
          ["h2", "H2 YTD 达成率从高到低"],
          ["hospital-count", "医院数"],
          ["pending", "待面记录数"],
          ["status", "岗位状态"]
        ])}
      </div>
    </section>
    <section class="rep-table-card">
      ${specialistCoverageState.tab === "hospitals"
        ? renderHospitalCoverageTable(filteredHospitals)
        : specialistCoverageState.tab === "recruitment"
          ? recruitmentPanel('rep',context.regionKey,context.subareaName,context.districtName)
          : renderRepSeatTable(filteredSeats)}
    </section>
    <p class="rep-coverage-tip">按地区列出待面人选，只有明确对应到席位的才分配到岗位。</p>
  `;
}

function renderRepTab(value, label) {
  return `<button class="${specialistCoverageState.tab === value ? "active" : ""}" type="button" aria-pressed="${specialistCoverageState.tab === value}" data-specialist-tab="${value}">${label}</button>`;
}

function renderSpecialistFilterSelect(key, label, options) {
  return `
    <label class="candidate-filter-select rep-filter-select">
      <span>${label}</span>
      <select data-specialist-filter="${key}">
        ${options.map(([value, text]) => `<option value="${value}" ${specialistCoverageState[key] === value ? "selected" : ""}>${text}</option>`).join("")}
      </select>
    </label>
  `;
}

function filterAndSortRepSeats(seats) {
  return seats
    .filter((seat) => {
      if (specialistCoverageState.status !== "all" && seat.status.label !== specialistCoverageState.status) {
        return false;
      }
      if (specialistCoverageState.risk !== "all" && seat.risk.tone !== specialistCoverageState.risk) {
        return false;
      }
      return true;
    })
    .sort((left, right) => {
      if (["c5","h2"].includes(specialistCoverageState.sort)) return salesOrder(left.sales,right.sales,specialistCoverageState.sort);
      if (specialistCoverageState.sort === "hospital-count") {
        return right.hospitalCount - left.hospitalCount || left.index - right.index;
      }
      if (specialistCoverageState.sort === "pending") {
        return right.pendingInterviewCount - left.pendingInterviewCount || getRepRiskRank(right.risk.tone) - getRepRiskRank(left.risk.tone);
      }
      if (specialistCoverageState.sort === "status") {
        return getRepStatusRank(right.status.label) - getRepStatusRank(left.status.label) || left.index - right.index;
      }
      return getRepRiskRank(right.risk.tone) - getRepRiskRank(left.risk.tone) || right.pendingInterviewCount - left.pendingInterviewCount || left.index - right.index;
    });
}

function filterAndSortHospitalRows(hospitals) {
  return hospitals
    .filter((hospital) => specialistCoverageState.risk === "all" || hospital.risk.tone === specialistCoverageState.risk)
    .sort((left, right) => getHospitalRiskRank(right.risk.tone) - getHospitalRiskRank(left.risk.tone) || right.pendingInterviewCount - left.pendingInterviewCount);
}

function getRepRiskRank(tone) {
  const rank = { high: 4, medium: 3, pending: 2, stable: 1 };
  return rank[tone] || 0;
}

function getRepStatusRank(label) {
  const rank = { "空缺": 4, "招聘中": 3, "待入职": 2, "已到位": 1 };
  return rank[label] || 0;
}

function renderRepSeatTable(seats) {
  if (!seats.length) {
    return `<div class="candidate-empty-state">${candidateIcon("search")}<strong>没有匹配的岗位</strong><span>请调整筛选条件后重试。</span></div>`;
  }
  return `
    <div class="rep-table-meta">共 ${seats.length} 个岗位席位</div>
    <div class="rep-seat-table">
      <div class="rep-seat-head">
        <span>岗位席位</span>
        <span>状态</span>
        <span>当前专员</span>
        <span>入职时间 / 在岗时长</span>
        <span>负责医院</span>
        <span>医院数</span>
        <span>待面试</span>
        <span>风险</span>
        <span>操作</span>
      </div>
      ${seats.map((seat) => renderRepSeatRow(seat)).join("")}
    </div>
  `;
}

function renderRepSeatRow(seat) {
  const hospitalPreview = seat.hospitals.length
    ? seat.hospitals.slice(0, 3).map((hospital) => `<span>${escapeHtml(hospital)}</span>`).join("") + (seat.hospitals.length > 3 ? `<b>+${seat.hospitals.length - 3}</b>` : "")
    : `<em>暂无负责医院</em>`;
  return `
    <article tabindex="0" role="button" data-drill class="rep-seat-row tone-${seat.risk.tone}">
      <div class="rep-seat-name"><strong>${escapeHtml(seat.seatName)}</strong><small>${esc(seat.status.label==="空缺"?seat.rawName:"")}</small></div>
      <div>${renderRepStatusBadge(seat.status)}</div>
      <div class="rep-person-name">${esc(seat.status.label==="空缺"?"—":seat.repName)}</div>
      <div class="rep-tenure-cell">
        <strong>${escapeHtml(seat.joinDateText)}</strong>
        <span>${escapeHtml(seat.tenureText)}</span>
        ${renderTenureTag(seat.tenureTag)}
      </div>
      <div class="rep-hospital-chips">${hospitalPreview}</div>
      <div class="rep-number-cell">${seat.hospitalCount}</div>
      <div class="rep-number-cell">${seat.pendingInterviewCount}</div>
      <div>${renderRepRiskBadge(seat.risk)}</div>
      <button tabindex="-1" class="district-job-button" type="button" data-seat-index="${seat.index}">查看席位 ›</button>
      ${salesLine(seat.sales,seat.sales?.kpi,seat.status.label)}
    </article>
  `;
}


function renderHospitalCoverageTable(hospitals) {
  if (!hospitals.length) {
    return `<div class="candidate-empty-state">${candidateIcon("search")}<strong>暂无医院覆盖数据</strong><span>请确认专员表中是否维护医院字段。</span></div>`;
  }
  return `
    <div class="rep-table-meta">共 ${hospitals.length} 家医院</div>
    <div class="rep-hospital-table">
      <div class="rep-hospital-head">
        <span>医院名称</span>
        <span>席位数</span>
        <span>当前负责专员</span>
        <span>覆盖状态</span>
        <span>对应岗位</span>
        <span>待面试</span>
        <span>风险</span>
        <span>操作</span>
      </div>
      ${hospitals.map((hospital) => `
        <article tabindex="0" role="button" data-drill class="rep-hospital-row tone-${hospital.risk.tone}">
          <div><strong>${escapeHtml(hospital.hospitalName)}</strong></div>
          <span>${hospital.relatedSeats.length}</span>
          <span>${escapeHtml(hospital.currentRep)}</span>
          <div>${renderRepStatusBadge(hospital.coverageStatus)}</div>
          <span>${escapeHtml(hospital.relatedSeats.join("、"))}</span>
          <span>${hospital.pendingInterviewCount}</span>
          <div>${renderRepRiskBadge(hospital.risk)}</div>
          <button tabindex="-1" class="district-job-button" type="button" data-hospital="${esc(hospital.hospitalName)}">查看岗位 ›</button>
        </article>
      `).join("")}
    </div>
  `;
}


function renderRepStatusBadge(status) {
  return `<span class="manager-status-badge tone-${status.tone}">${escapeHtml(status.label)}</span>`;
}

function renderRepRiskBadge(risk) {
  return `<span class="pressure-pill tone-${risk.tone}">${escapeHtml(risk.label)}</span>`;
}

function renderTenureTag(tag) {
  const tone = tag === "稳定" ? "stable" : tag === "观察期" ? "medium" : tag === "新人" ? "pending" : "neutral";
  return `<i class="tenure-tag tone-${tone}">${escapeHtml(tag)}</i>`;
}

function bindSpecialistCoverageEvents(context) {
  specialistHero.querySelectorAll("[data-specialist-back]").forEach((button) => {
    button.addEventListener("click", () => {
      showDistrictManagerPage(context.regionKey, context.subareaName);
    });
  });

  specialistPageList.querySelectorAll("[data-specialist-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      specialistCoverageState.tab = button.dataset.specialistTab;
      specialistCoverageState.risk = "all";
      showSpecialistPage(context.regionKey, context.districtKey);
    });
  });

  specialistPageList.querySelectorAll("[data-specialist-filter]").forEach((select) => {
    select.addEventListener("change", () => {
      specialistCoverageState[select.dataset.specialistFilter] = select.value;
      showSpecialistPage(context.regionKey, context.districtKey);
    });
  });
}

function parseDateValue(value) {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") {
    if (value > 25569 && value < 60000) {
      const excelDate = new Date(Math.round((value - 25569) * 86400 * 1000));
      return Number.isNaN(excelDate.getTime()) ? null : excelDate;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const normalized = String(value)
    .trim()
    .replace(/\//g, "-")
    .replace(/[年月]/g, "-")
    .replace(/日/g, "")
    .replace("T", " ")
    .replace(/\.\d+Z?$/, "");
  const directDate = new Date(normalized.includes(" ") ? normalized.replace(" ", "T") : normalized);
  if (!Number.isNaN(directDate.getTime())) {
    return directDate;
  }
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2}))?/);
  if (!match) {
    return null;
  }
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateShort(date) {
  if (!date) {
    return "暂无数据";
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTenure(date) {
  if (!date) {
    return "暂无数据";
  }
  const days = Math.max(0, Math.floor((snapshotClock - date.getTime()) / 86400000));
  return formatDurationDays(days);
}

function formatDurationDays(days) {
  if (days < 30) {
    return `${days || 1}天`;
  }
  const months = Math.floor(days / 30);
  if (months < 12) {
    return `${months}个月`;
  }
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  return `${years}年${remainingMonths ? `${remainingMonths}个月` : ""}`;
}

function getTenureTag(date) {
  if (!date) {
    return "未知";
  }
  const days = Math.max(0, Math.floor((snapshotClock - date.getTime()) / 86400000));
  if (days < 90) {
    return "新人";
  }
  if (days < 180) {
    return "观察期";
  }
  return "稳定";
}

function uniqueTextArray(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function renderSpecialistAssignments(items) {
  if (!items.length) {
    return `<div class="empty-state">这位地区经理名下还没有专员与医院的可展示数据。</div>`;
  }

  return items
    .map((item) => {
      const hospitals = item.hospitals.length
        ? item.hospitals.map((hospital) => `<span>${hospital}</span>`).join("")
        : `<span>待补充医院</span>`;
      return `<article class="specialist-card"><div class="specialist-head"><div class="district-name"><span>${item.name || "待招"}</span>${item.isVacant ? `<span class="badge status-pending">待招</span>` : ""}</div><div class="specialist-count">${item.hospitals.length} 家医院</div></div><div class="specialist-hospitals">${hospitals}</div></article>`;
    })
    .join("");
}

function renderRoleCards(items) {
  if (!items.length) {
    return `<div class="empty-state">该区域当前没有对应岗位明细。</div>`;
  }

  return items
    .map((item) => {
      const done = item.status === T.done;
      const metaBits = [
        item.region ? `${T.source} ${item.region}` : "",
        item.location ? `${T.location} ${item.location}` : "",
        item.owner ? `${T.owner} ${item.owner}` : "",
        item.channel ? `${T.channel} ${item.channel}` : "",
        item.onboardDate ? `${T.onboard} ${formatDate(item.onboardDate)}` : ""
      ].filter(Boolean);
      const detailBits = [
        item.name ? `${T.candidate}：${item.name}` : "",
        item.progress ? `${T.progress}：${item.progress}` : "",
        item.remark ? `${T.remark}：${item.remark}` : ""
      ].filter(Boolean);
      return `<article class="role-card"><div class="role-card-head"><div><h4>${item.title}</h4><div class="role-badges"><span class="badge ${done ? "status-done" : "status-pending"}">${item.status}</span><span class="badge">${item.level}</span></div></div><div class="role-meta">${metaBits.map((text) => `<span>${text}</span>`).join("")}</div></div><p class="role-progress">${detailBits.join("；") || T.none}</p></article>`;
    })
    .join("");
}

function createHighlightCard(label, value, note) {
  return `<div class="highlight-card"><span>${label}</span><strong>${value}</strong><span>${note}</span></div>`;
}

function createCompactKpiCard(label, value, note, icon, tone = "") {
  return `
    <article class="compact-kpi-card${tone ? ` tone-${tone}` : ""}">
      <div class="compact-kpi-icon" aria-hidden="true">${getDashboardIcon(icon)}</div>
      <div class="compact-kpi-copy">
        <span>${label}</span>
        <strong>${value}</strong>
        <p>${note}</p>
      </div>
    </article>
  `;
}

function getDashboardIcon(name) {
  const icons = {
    people: '<svg viewBox="0 0 24 24"><path d="M16 20v-1.7c0-2.2-1.8-4-4-4H6c-2.2 0-4 1.8-4 4V20"/><circle cx="9" cy="7" r="4"/><path d="M22 20v-1.7c0-1.8-1.2-3.4-3-3.9M16 3.2a4 4 0 0 1 0 7.7"/></svg>',
    users: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>',
    briefcase: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20V7"/></svg>'
  };
  return icons[name] || icons.briefcase;
}

function createMetricCard(label, value, note, action = "") {
  const actionableClass = action ? " actionable" : "";
  const dataAction = action ? ` data-action="${action}"` : "";
  return `<div class="metric-card${actionableClass}"${dataAction}><span>${label}</span><strong>${value}</strong><em>${note}</em></div>`;
}

function buildDistrictManagerKey(item) {
  return [item.topRegion, item.areaName, item.title, item.rawManagerName].join("__");
}

function createEmptyMetrics() {
  return {
    headcount: 0,
    active: 0,
    incoming: 0,
    vacant: 0,
    regionalManager: { planned: 0, active: 0, incoming: 0, vacant: 0 },
    districtManager: { planned: 0, active: 0, incoming: 0, vacant: 0 },
    representative: { planned: 0, active: 0, incoming: 0, vacant: 0 }
  };
}

function createRecruitmentProgressRow(label, metric) {
  const percent = computeReadiness(metric.planned, metric.active);
  return `<div class="recruitment-progress-row"><div class="recruitment-progress-head"><strong>${label}</strong><span>${metric.active} / ${metric.planned}</span><em>${percent}%</em></div><div class="mini-progress recruitment-progress-track"><div style="width:${percent}%"></div></div></div>`;
}

function buildAreaDistrictProgressRows(items) {
  const grouped = new Map();

  items.forEach((item) => {
    const key = item.areaName || "未归类大区";
    if (!grouped.has(key)) {
      grouped.set(key, {
        label: key,
        metric: { planned: 0, active: 0 }
      });
    }
    const group = grouped.get(key);
    group.metric.planned += 1;
    if (!item.isVacant) {
      group.metric.active += 1;
    }
  });

  return Array.from(grouped.values()).sort((left, right) => left.label.localeCompare(right.label, "zh-CN"));
}

function statusRank(status) {
  const order = {
    [T.searching]: 1,
    [T.interviewing]: 2,
    [T.offer]: 3,
    [T.incoming]: 4,
    [T.done]: 5,
    [T.paused]: 6
  };
  return order[status] || 99;
}

function formatDate(value) {
  if (!value) {
    return "";
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${year}.${month}.${day}`;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
}

function buildDataStatus(meta) {
  const sourceTime = meta?.sourceUpdatedAt ? formatDateTime(meta.sourceUpdatedAt) : "未知时间";
  return (window.__HIRING_REVIEW_DATA__ ? "验收快照：" : "上次同步：") + sourceTime;
}

function setDataStatus(message) {
  dataStatus.textContent = message;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  const { year, month, day, hour: hours, minute: minutes } = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Shanghai", year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date).map(({type,value})=>[type,value]));
  return `${year}.${month}.${day} ${hours}:${minutes}`;
}

function computeReadiness(headcount, staffedCount) {
  if (!headcount) {
    return 0;
  }
  return Math.min(100, Math.round((staffedCount / headcount) * 100));
}

const ROLE_FIELD_ALIASES = ["岗位层级", "岗位", "职位", "职务", "拟匹配职位", "role", "position", "level", "title"];
const NAME_FIELD_ALIASES = [
  "员工ID",
  "人员ID",
  "姓名",
  "人员姓名",
  "候选人姓名",
  "专员姓名",
  "代表姓名",
  "大区经理",
  "地区经理",
  "name",
  "employeeName",
  "managerName",
  "rawManagerName",
  "rawName"
];
const STATUS_FIELD_ALIASES = ["状态", "当前状态", "在岗状态", "岗位状态", "人员状态", "status"];
const PLACEHOLDER_NAME_PATTERN = /^(?:-|--|待招|空缺|人员空缺|暂无|未配置|待定|无)$/;
const INACTIVE_STATUS_PATTERN = /空缺|待招|待入职|招聘中|离职|暂无|人员空缺|未配置/i;
const ACTIVE_STATUS_PATTERN = /在岗|已到位|已配置|正常|active/i;

function getCompatibleValue(record, aliases) {
  if (!record || typeof record !== "object") {
    return "";
  }
  for (const key of aliases) {
    const value = record[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim();
    }
  }
  return "";
}

function normalizeRoleLevel(record) {
  const roleText = [
    getCompatibleValue(record, ROLE_FIELD_ALIASES),
    record?.role,
    record?.level,
    record?.title,
    record?.position,
    record?.jobTitle
  ].filter(Boolean).join(" ");

  if (/总监|销售总监|区域总监|大区总监/.test(roleText)) {
    return "director";
  }
  if (/大区经理|大区负责人/.test(roleText)) {
    return "regionalManager";
  }
  if (/地区经理|地区负责人/.test(roleText)) {
    return "districtManager";
  }
  if (/医学信息沟通专员|销售代表|核心专员|代表|专员/.test(roleText)) {
    return "representative";
  }
  return "";
}

function getPersonName(record) {
  const name = getCompatibleValue(record, NAME_FIELD_ALIASES);
  return name || String(record?.name || record?.rawName || record?.managerName || record?.rawManagerName || "").trim();
}

function isPlaceholderPersonName(value) {
  return !value || PLACEHOLDER_NAME_PATTERN.test(String(value).trim());
}

function isActiveEmployee(record) {
  const name = getPersonName(record);
  const statusText = [
    getCompatibleValue(record, STATUS_FIELD_ALIASES),
    record?.status,
    record?.currentStatus,
    record?.rawStatus,
    name
  ].filter(Boolean).join(" ");

  if (isPlaceholderPersonName(name) || INACTIVE_STATUS_PATTERN.test(statusText)) {
    return false;
  }
  if (ACTIVE_STATUS_PATTERN.test(statusText)) {
    return true;
  }
  if (record?.isVacant === false) {
    return true;
  }
  const activeFlag = getCompatibleValue(record, ["是否在岗", "是否到位"]);
  return /是|已到位|在岗|true/i.test(activeFlag);
}

function getPersonKey(record, roleLevel, fallbackIndex = 0) {
  const id = getCompatibleValue(record, ["员工ID", "人员ID", "employeeId", "staffId", "id", "recordId", "record_id"]);
  if (id && !isPlaceholderPersonName(id)) {
    return `${roleLevel}:id:${id}`;
  }

  const name = getPersonName(record);
  if (!isPlaceholderPersonName(name)) {
    return `${roleLevel}:name:${name.replace(/\s+/g, "")}`;
  }

  const seatKey = getCompatibleValue(record, ["岗位席位", "席位", "岗位", "职位", "职务", "title", "areaName", "territory", "region", "district"]);
  return `${roleLevel}:seat:${seatKey || fallbackIndex}`;
}

function collectRoleLevelRows(regions) {
  const rows = [];
  (regions || []).forEach((region) => {
    (region.positions || []).forEach((position) => rows.push(position));
    (region.rosterRegionalManagers || []).forEach((manager) => {
      rows.push({
        ...manager,
        role: "大区经理",
        name: manager.managerName || manager.rawManagerName
      });
    });
    (region.rosterDistrictManagers || []).forEach((manager) => {
      rows.push({
        ...manager,
        role: "地区经理",
        name: manager.managerName || manager.rawManagerName
      });
    });
    (region.specialistAssignments || []).forEach((assignment) => {
      (assignment.specialists || []).forEach((specialist) => {
        rows.push({
          ...specialist,
          role: "专员",
          name: specialist.name || specialist.rawName,
          areaName: assignment.areaName,
          territory: assignment.territory,
          topRegion: assignment.topRegion,
          status: specialist.isVacant ? "空缺" : "已到位"
        });
      });
    });
  });
  return rows;
}

function countActivePeopleByRole(rows, roleLevel) {
  const keys = new Set();
  (rows || []).forEach((row, index) => {
    if (normalizeRoleLevel(row) !== roleLevel || !isActiveEmployee(row)) {
      return;
    }
    keys.add(getPersonKey(row, roleLevel, index));
  });
  return keys.size;
}

function sumActiveMetric(regions, metricKey) {
  return (regions || []).reduce((sum, region) => sum + Number(region.metrics?.[metricKey]?.active || 0), 0);
}

function calculateActiveRoleCounts(regions) {
  const rows = collectRoleLevelRows(regions);
  const regionalManager = sumActiveMetric(regions, "regionalManager") || countActivePeopleByRole(rows, "regionalManager");
  const districtManager = sumActiveMetric(regions, "districtManager") || countActivePeopleByRole(rows, "districtManager");
  const representative = sumActiveMetric(regions, "representative") || countActivePeopleByRole(rows, "representative");
  const totalActive = (regions || []).reduce((sum, region) => sum + Number(region.metrics?.active || 0), 0);
  const directorResidual = totalActive - regionalManager - districtManager - representative;
  const director = directorResidual > 0 ? directorResidual : countActivePeopleByRole(rows, "director");

  return {
    director,
    regionalManager,
    districtManager,
    representative
  };
}

function renderRoleLevelOverview(counts) {
  if (!roleLevelOverview) {
    return;
  }

  const items = [
    { key: "director", label: "总监在岗", chartLabel: "总监", value: counts.director, icon: "chart", tone: "director" },
    { key: "regionalManager", label: "大区经理在岗", chartLabel: "大区经理", value: counts.regionalManager, icon: "briefcase", tone: "regional" },
    { key: "districtManager", label: "地区经理在岗", chartLabel: "地区经理", value: counts.districtManager, icon: "users", tone: "district" },
    { key: "representative", label: "代表/专员在岗", chartLabel: "代表/专员", value: counts.representative, icon: "people", tone: "representative" }
  ];
  const maxValue = Math.max(...items.map((item) => Number(item.value || 0)), 1);

  roleLevelOverview.innerHTML = `
    <div class="role-level-body">
      ${cityVacancies()}
      <div class="role-level-chart">
        <div class="role-level-chart-title">
          <span class="overview-pressure-icon" aria-hidden="true">${getDashboardIcon("chart")}</span>
          <h4>组织层级人数结构</h4>
        </div>
        <div class="role-level-bars">
          ${items.map((item) => {
            const width = Math.max(4, Math.round((Number(item.value || 0) / maxValue) * 100));
            return `
              <div class="role-level-bar-row" title="${item.chartLabel} ${item.value} 人">
                <span>${item.chartLabel}</span>
                <strong>${item.value}</strong>
                <div class="role-level-bar-track"><div style="width:${width}%"></div></div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    </div>

  `;
}

function renderOverview() {
  currentView = "overview";
  if (queuedLinked) {const next=queuedLinked;queuedLinked=null;acceptLinked(next);return;}
  activeInterviewBoardId = null;
  activeRegionKey = null;
  activeDistrictManagerKey = null;
  activeSubareaName = null;
  pendingDistrictAreaFocus = null;
  if (dashboardGrid) {
    dashboardGrid.classList.add("overview-full");
  }
  if (sidebar) {
    sidebar.classList.add("hidden");
  }
  viewKicker.textContent = "总览视图";
  viewTitle.textContent = "创新药销售招聘可视化看板";
  backButton.textContent = "返回总览";
  backButton.classList.add("hidden");
  overviewView.classList.add("active");
  interviewDetailView.classList.remove("active");
  detailView.classList.remove("active");
  regionalManagerView.classList.remove("active");
  districtManagerView.classList.remove("active");
  specialistView.classList.remove("active");

  if (!regionData.length) {
    overviewHighlights.innerHTML = `<div class="empty-state">当前还没有加载到招聘数据。</div>`;
    if (roleLevelOverview) {
      roleLevelOverview.innerHTML = "";
    }
    regionGrid.innerHTML = "";
    insightList.innerHTML = `<div class="empty-state">请稍后重试，或检查数据源是否可用。</div>`;
    interviewBoardPanel.innerHTML = areaVacancies();
    if (overviewActions) {
      overviewActions.innerHTML = "";
    }
    return;
  }

  const totalHeadcount = regionData.reduce((sum, item) => sum + item.metrics.headcount, 0);
  const totalActive = regionData.reduce((sum, item) => sum + item.metrics.active, 0);
  const totalIncoming = regionData.reduce((sum, item) => sum + item.metrics.incoming, 0);
  const totalVacant = regionData.reduce((sum, item) => sum + item.metrics.vacant, 0);
  const totalManagerVacant = regionData.reduce(
    (sum, item) => sum + item.metrics.regionalManager.vacant + item.metrics.districtManager.vacant,
    0
  );
  const totalRepresentativeVacant = regionData.reduce((sum, item) => sum + item.metrics.representative.vacant, 0);
  const openPositionCount = regionData.reduce(
    (sum, item) => sum + item.positions.filter((position) => position.status !== T.done).length,
    0
  );
  const maxVacantRegion = [...regionData].sort((a, b) => b.metrics.vacant - a.metrics.vacant)[0];
  const maxDistrictGap = [...regionData].sort((a, b) => b.metrics.districtManager.vacant - a.metrics.districtManager.vacant)[0];
  const directorsVacant=totalVacant-totalManagerVacant-totalRepresentativeVacant;
  const vacancyRate = computeReadiness(totalHeadcount, totalVacant);
  const pressureRegions = [...new Set([maxVacantRegion.key, maxDistrictGap.key])].join("与");

  overviewHighlights.innerHTML = `
    <div class="overview-pressure-title">
      <span class="overview-pressure-icon" aria-hidden="true">${getDashboardIcon("chart")}</span>
      <h3>全国编制与销售达成</h3>
    </div>
    <article class="command-kpi command-kpi-risk">
      <div class="command-kpi-topline">
        <div>
          <span class="command-kpi-label">空岗压力</span>
          <strong class="command-kpi-value">${totalVacant}</strong>
        </div>
        <span class="command-kpi-status">高优先级</span>
      </div>
      <div class="command-kpi-facts">
        <span>空岗率 <strong>${vacancyRate}%</strong></span>
        <span>管理岗缺口 <strong>${totalManagerVacant+directorsVacant}</strong></span>
        <span>代表空岗 <strong>${totalRepresentativeVacant}</strong></span>
      </div>
      <p class="command-kpi-alert">管理岗含总监 ${directorsVacant}、大区 ${vacancies.areas.length}、地区 ${totalManagerVacant-vacancies.areas.length}</p>
    </article>
    ${attainment('全国',perf.national,true)}
    <div class="compact-kpi-grid">
      ${createCompactKpiCard("总编制", totalHeadcount, "含总监及下辖岗位", "briefcase")}
      ${createCompactKpiCard("当前在岗", totalActive, `在岗率 ${computeReadiness(totalHeadcount, totalActive)}%`, "users", "healthy")}
      ${createCompactKpiCard("待入职", totalIncoming, "单列，不计入空岗", "clock", "warm")}
      ${createCompactKpiCard("管理岗流程", openPositionCount, "未完结招聘记录", "search")}
    </div>
  `;

  if (headerPressureNote) {
    headerPressureNote.textContent = `${maxVacantRegion.key}空岗最多（${maxVacantRegion.metrics.vacant} 席），${maxDistrictGap.key}地区经理缺口 ${maxDistrictGap.metrics.districtManager.vacant} 席`;
  }

  renderRoleLevelOverview(calculateActiveRoleCounts(regionData));
  interviewBoardPanel.innerHTML = areaVacancies();
  regionGrid.innerHTML = buildOverviewTable(regionData);

  regionGrid.querySelectorAll("[data-region-row]").forEach((button) => {
    button.addEventListener("click", () => showDetail(button.dataset.regionRow));
  });

  return;
}

function compareNullableNumber(left, right, descending) {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return descending ? right - left : left - right;
}


function candidateIcon(name) {
  const icons = {
    people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.4-4 2.2-6 5.5-6s5.1 2 5.5 6"/><path d="M16 5.5a3 3 0 0 1 0 5.5M16 13c2.7.3 4.2 2.2 4.5 5"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>',
    calendar: '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M8 3v5M16 3v5M4 10h16"/><path d="m9 15 2 2 4-4"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6-4.4-4.3 6.1-.9L12 3Z"/></svg>',
    timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M9 3h6M12 5v2M17.5 7.5l1.5-1.5M12 13l3-3"/></svg>',
    refresh: '<svg viewBox="0 0 24 24"><path d="M20 6v5h-5"/><path d="M4 18v-5h5"/><path d="M6.1 9a7 7 0 0 1 11.4-2.2L20 11M4 13l2.5 4.2A7 7 0 0 0 17.9 15"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg>',
    profile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3"/><path d="M5 20c.5-4.5 2.8-7 7-7s6.5 2.5 7 7"/></svg>',
    timeline: '<svg viewBox="0 0 24 24"><circle cx="7" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="7" cy="18" r="2"/><path d="M9 6h5a3 3 0 0 1 3 3v1M15 12h-5a3 3 0 0 0-3 3v1"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    action: '<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg>'
  };
  return icons[name] || icons.people;
}


function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const STAFFING_ROLE_LABELS = {
  overall: "总体",
  regionalManager: "大区经理",
  districtManager: "地区经理",
  representative: "代表"
};

function calcVacancy(plan, onboard) {
  return Math.max((Number(plan) || 0) - (Number(onboard) || 0), 0);
}

function calcRate(onboard, plan) {
  const total = Number(plan) || 0;
  if (!total) {
    return 0;
  }
  return Math.round(((Number(onboard) || 0) / total) * 100);
}

function normalizeStaffingMetric(metric) {
  const plan = Number(metric?.plan) || 0;
  const onboard = Number(metric?.onboard) || 0;
  const explicitVacancy = metric?.vacancy ?? metric?.vacant;
  return {
    plan,
    onboard,
    vacancy: explicitVacancy === undefined ? calcVacancy(plan, onboard) : Number(explicitVacancy) || 0,
    rate: calcRate(onboard, plan)
  };
}

function getStaffingRateTone(rate) {
  if (rate >= 80) {
    return "green";
  }
  if (rate >= 60) {
    return "blue";
  }
  if (rate >= 40) {
    return "orange";
  }
  return "red";
}

function getStaffingRows(regions) {
  return (regions || []).map((region) => {
    const metrics = region.metrics || createEmptyMetrics();
    return {
      region: region.key,
      overall: normalizeStaffingMetric({
        plan: metrics.headcount,
        onboard: metrics.active,
        vacancy: metrics.vacant
      }),
      regionalManager: normalizeStaffingMetric({
        plan: metrics.regionalManager?.planned,
        onboard: metrics.regionalManager?.active,
        vacancy: metrics.regionalManager?.vacant
      }),
      districtManager: normalizeStaffingMetric({
        plan: metrics.districtManager?.planned,
        onboard: metrics.districtManager?.active,
        vacancy: metrics.districtManager?.vacant
      }),
      representative: normalizeStaffingMetric({
        plan: metrics.representative?.planned,
        onboard: metrics.representative?.active,
        vacancy: metrics.representative?.vacant
      })
    };
  });
}

function buildRoleProgressCard(label, metric) {
  const tone = getStaffingRateTone(metric.rate);
  return `
    <article class="role-progress-card rate-${tone}">
      <div class="role-progress-title">${escapeHtml(label)}</div>
      <div class="role-stats">
        <span class="role-stat-item">
          <em>编制</em>
          <strong>${metric.plan}</strong>
        </span>
        <span class="role-stat-item">
          <em>在岗</em>
          <strong>${metric.onboard}</strong>
        </span>
        <span class="role-stat-item">
          <em>空岗</em>
          <strong>${metric.vacancy}</strong>
        </span>
        <span class="role-stat-item role-rate-item">
          <em>到岗率</em>
          <span class="progress-wrap">
            <span class="progress-track">
              <span class="progress-fill" style="width:${metric.rate}%"></span>
            </span>
            <b class="progress-rate">${metric.rate}%</b>
          </span>
        </span>
      </div>
    </article>
  `;
}

function buildOverviewTable(regions) {
  const rows = getStaffingRows(regions)
    .map((region) => {
      return `
        <button class="staffing-row" type="button" data-region-row="${escapeHtml(region.region)}">
          <span class="staffing-region-cell">
            <span class="region-pill">
              <span>${escapeHtml(region.region)}</span>
              <b class="region-pill-arrow" aria-hidden="true">&rsaquo;</b>
            </span>
          </span>
          <span class="staffing-cell">${buildRoleProgressCard(STAFFING_ROLE_LABELS.overall, region.overall)}</span>
          <span class="staffing-cell">${buildRoleProgressCard(STAFFING_ROLE_LABELS.regionalManager, region.regionalManager)}</span>
          <span class="staffing-cell">${buildRoleProgressCard(STAFFING_ROLE_LABELS.districtManager, region.districtManager)}</span>
          <span class="staffing-cell">${buildRoleProgressCard(STAFFING_ROLE_LABELS.representative, region.representative)}</span>
        </button>
      `;
    })
    .join("");

  return `
    <div class="staffing-table" aria-label="战区编制与空岗进度总览">
      <div class="staffing-table-header">
        <span>区域</span>
        <span>${STAFFING_ROLE_LABELS.overall}</span>
        <span>${STAFFING_ROLE_LABELS.regionalManager}</span>
        <span>${STAFFING_ROLE_LABELS.districtManager}</span>
        <span>${STAFFING_ROLE_LABELS.representative}</span>
      </div>
      <div class="staffing-table-body">${rows}</div>
    </div>
  `;
}

function buildRegionPressure(vacancyRate) {
  if (vacancyRate >= 46) {
    return { label: "压力高", tone: "danger" };
  }
  if (vacancyRate >= 40) {
    return { label: "压力较高", tone: "warning" };
  }
  return { label: "压力可控", tone: "healthy" };
}

function buildOverviewNote(region, managerGap) {
  if (region.metrics.vacant >= 100) {
    return "核心市场承压，建议优先补位";
  }
  if (managerGap >= 6) {
    return "管理层缺口较多，需同步看代理与兼管";
  }
  if (region.positions.filter((item) => item.status === T.offer || item.status === T.incoming).length >= 4) {
    return "已有储备，重点盯入职转化";
  }
  return "结构相对平稳，可持续跟进";
}

function formatOverviewNote(note) {
  return escapeHtml(note).replace(
    "建议优先补位",
    '<strong class="overview-note-keyword">建议优先补位</strong>'
  );
}

/* Linked read-only review · hierarchy, attainment, candidate scope, and seat drill. */

let {dashboard,perf,vacancies,candidates,meta}=bundle;
let queuedLinked=null;
const esc=escapeHtml;
let snapshotClock=Date.parse(dashboard.meta?.sourceUpdatedAt || '2026-12-15T09:22:00+08:00');
const periodLabels={c5:'C5',h2:'H2 YTD'};
const periodDates={c5:'9–10 月',h2:'截至 11/27'};
const roleNames={area:'大区经理',district:'地区经理',rep:'代表'};
const displayNumber=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
let activeRepScope=null;
const fmt=n=>Number.isFinite(n)?displayNumber.format(n):'—';
const ratio=r=>Number.isFinite(r)?(100*r).toFixed(1)+'%':'—';
const ratioWidth=r=>Number.isFinite(r)?Math.min(100,Math.max(0,r*100)):0;
const regionName=s=>['东一区','东二区'].includes(s)?'东区':s;
const keyFor=(a,d)=>[a,d].join('|');
function salesOrder(a,b,p) {
  const n=x=>Number.isFinite(x?.[p]?.rate)?x[p].rate:-Infinity;
  return n(b)-n(a) || 0;
}
function attainment(label,metrics,compact=false) {
  return `<section class="lk-perf ${compact?'lk-national':''}" aria-label="${esc(label)}销售达成">
    <div class="lk-perf-title"><h3>${esc(label)}销售达成</h3><small>评分（销量） / 目标</small></div>
    ${Object.keys(periodLabels).map(key=>{
     const m=metrics?.[key];
     return `<div class="lk-period lk-${key}">
      <strong>${periodLabels[key]}<small>${periodDates[key]}</small></strong>
      <b>${ratio(m?.rate)}</b>
      <span><em>${fmt(m?.actual)}</em> / ${fmt(m?.target)}</span>
      <i aria-hidden="true"><u style="width:${ratioWidth(m?.rate)}%"></u></i></div>`;
    }).join('')}
  </section>`;
}
function salesLine(metrics,kpi,status,count,role){
  const filled=!status||status==='已到位';
  const empty=filled ? (metrics?.reason || '未匹配业绩') : '不计个人业绩';
  return `<div class="lk-sales">
    ${Object.keys(periodLabels).map(key=>{
      const m=metrics?.[key];
      if(!m) return `<div class="lk-unit lk-empty"><b>${periodLabels[key]}</b><small>—　${esc(empty)}</small></div>`;
      return `<div class="lk-unit lk-${key}"><b>${periodLabels[key]}</b><strong>${ratio(m.rate)}</strong><i><u style="width:${ratioWidth(m.rate)}%"></u></i><span>评分 <em>${fmt(m.actual)}</em> / ${fmt(m.target)}</span></div>`;
    }).join('')}
    ${status?`<span class="lk-kpi ${Number.isFinite(kpi)&&kpi<70?'lk-risk':''}">${filled?'C5 KPI　'+fmt(kpi):esc(status)}</span>`:
              `<span class="lk-kpi">${role}待面　${count||'—'}</span>`}
  </div>`;
}
function areaVacancies(){
  return `<div class="lk-title"><span class="overview-pressure-icon">${getDashboardIcon('briefcase')}</span><h3>全国大区经理空岗</h3><b>${vacancies.areas.length} 席</b></div>
  <div class="lk-open-head"><span>战区 / 大区</span><span>C5 达成率</span><span>H2 YTD 达成率</span><span>待面</span><span></span></div>
  <div class="lk-open-list">${vacancies.areas.map(v=>{
    const m=perf.areas[v.area], n=forScope('area',regionName(v.region),v.area).length;
    return `<button type="button" class="lk-open" data-jump-area="${esc(v.area)}" data-zone="${esc(regionName(v.region))}">
      <span><small>${esc(regionName(v.region))}</small><strong>${esc(v.area)}</strong></span>
      ${['c5','h2'].map(p=>`<span class="lk-${p}">${ratio(m?.[p]?.rate)}<i><u style="width:${ratioWidth(m?.[p]?.rate)}%"></u></i></span>`).join('')}
      <span title="匹配本大区经理岗位的待面记录">${n||'—'}</span><span>›</span></button>`;
   }).join('')||'<p>暂无大区经理空岗。</p>'}</div>
   <div class="lk-hint">点击大区查看下辖地区。待入职不计空岗；待面仅列同岗匹配记录。</div>`;
}
function cityVacancies(){
  const cities=['北京','上海','广州'];
  return `<section class="lk-cities"><div class="lk-title"><span class="overview-pressure-icon">${getDashboardIcon('users')}</span><h3>京沪穗地区经理空岗</h3><b>${cities.reduce((n,c)=>n+(vacancies.cities[c]?.length||0),0)} 席</b></div>
    <div class="lk-city-list">${cities.map(c=>{
      const rows=vacancies.cities[c]||[], checks=(vacancies.review?.[c]||[]).filter(x=>x.status==='待核');
      return `<div class="lk-city"><div><b>${c}</b> ${rows.length} 席</div><div>
        ${rows.map(v=>`<button data-jump-district="${esc(v.district)}" data-area="${esc(v.area)}" data-zone="${esc(regionName(v.region))}" title="${esc([v.area,v.source,v.reason].filter(Boolean).join(' · '))}" type="button">${esc(v.district)}${v.source?.includes("缺行")?"*":""} <span>›</span></button>`).join('')||'<span class="lk-hint">暂无确认空岗</span>'}
        ${checks.map(r=>`<button class="lk-review" data-jump-district="${esc(r.district)}" data-area="${esc(r.area)}" data-zone="${esc(regionName(r.region))}" type="button" title="${esc(r.reason)}">${esc(r.district)} · 待核 ›</button>`).join('')}
      </div></div>`;
     }).join('')}</div><p class="lk-hint">点击岗位进入对应团队。* 标星岗位据专员表与编制汇总；待核不计入空岗。</p></section>`;
}
function rosterLabel(p){
  if(!p) return '未匹配花名册';
  if([p.status,p.rawManagerName,p.managerName].some(x=>(x||'').includes('待入职'))) return '待入职';
  return p.isVacant || isVacantPersonName(p.rawManagerName||p.managerName) ? '人员空缺' : (p.managerName||'—');
}
function managerStatusFor(area,district,m,a){
  const check=Object.values(vacancies.review||{}).flat().some(x=>x.status==='待核'&&x.area===area&&x.district===district);
  if(check) return {label:'待核',tone:'warning'};
  const name=rosterLabel(m||a);
  if(name==='待入职') return {label:'待入职',tone:'pending'};
  if(name==='人员空缺') return {label:'空缺',tone:'danger'};
  return {label:'已到位',tone:'success'};
}
function managerSummary(rows){
  const s=buildDistrictDetailSummary(rows);
  return {hasData:!!rows.length,totalSeats:rows.length,active:s.managerActive,vacant:s.managerVacant,incoming:s.managerIncoming,
    review:rows.length-s.managerActive-s.managerVacant-s.managerIncoming,onboardRate:computeReadiness(rows.length,s.managerActive)};
}
function areaStrip(rows,s){
  const dm=managerSummary(rows);
  const segment=(name,total,active,incoming,vacant,check=0)=>`<div><b>${name}</b><span>编制 <strong>${total}</strong></span><span>在岗 <strong>${active}</strong></span><span>空岗 <strong>${vacant}</strong></span><span>待入职 <strong>${incoming}</strong></span>${check?`<span>待核 <strong>${check}</strong></span>`:''}</div>`;
  return `<div class="lk-strip">${segment('地区经理',dm.totalSeats,dm.active,dm.incoming,dm.vacant,dm.review)}${segment('代表',s.repHeadcount,s.repOnboard,s.pendingOnboard,s.repVacancy)}</div>`;
}
function lowRepPanel(seats){
  const active=seats.filter(s=>s.status.label==='已到位');
  const scored=active.filter(s=>Number.isFinite(s.sales?.kpi));
  const low=scored.filter(s=>s.sales.kpi<70).sort((a,b)=>a.sales.kpi-b.sales.kpi);
  return `<article class="rep-insight-card lk-low"><div class="lk-title"><h3>低绩效代表</h3><b>C5 KPI ＜ 70 分</b></div>
    <div class="lk-people">${low.map(s=>`<button data-seat-index="${s.index}" type="button"><strong>${esc(s.repName)}</strong><span>${fmt(s.sales.kpi)} 分</span><span>${s.hospitalCount} 家医院　›</span></button>`).join('')||
     `<p>${!active.length?'暂无在岗代表':scored.length?'已匹配的代表中，无人低于 70 分。':'在岗代表暂无可核对的 C5 KPI 分数。'}</p>`}</div>
     <div class="lk-hint">在岗 ${active.length} 人，已匹配 ${scored.length} 人，未匹配 ${active.length-scored.length} 人。采用调整后分数，未匹配不作低分。</div></article>`;
}
function forScope(role,r,a='',d=''){
  return candidates.filter(c=>c.role===role&&regionName(c.region)===regionName(r)&&(!a||c.area===a)&&(!d||c.district===d));
}
function workTabs(role,r,a=''){
  return `<div class="lk-work"><div class="rep-tabs" role="group" aria-label="${roleNames[role]}工作区">
    <button class="active" type="button" data-lk-tab="list" aria-pressed="true">岗位视图</button>
    <button type="button" data-lk-tab="recruit" aria-pressed="false">招聘推进</button>
    </div><small>点击整行，查看${role==='area'?'下辖地区':'地区代表'}与销售达成</small></div>
    <div class="lk-candidates" hidden>${recruitmentPanel(role,r,a)}</div>`;
}
function recruitmentPanel(role,r,a='',d=''){
  const scope=d||a||r;
  const rows=forScope(role,r,a,d);
  const dimensions=role==='area'?'area':'district';
  const pieces=rows.filter(c=>c[dimensions]);
  const uncertain=role==='rep' ? forScope('rep',r,a).filter(c=>!c.district) : rows.filter(c=>!c[dimensions]);
  const by=new Set(pieces.map(c=>c[dimensions]));
  const canFilter=role!=='rep'&&by.size>1;
  const otherReps=role==='area'?forScope('rep',r):[];
  const nearby=role==='area'?forScope('district',r):role==='district'?forScope('rep',r,a):[];
  return `<section class="lk-progress">
    <div class="lk-progress-head"><div><h3>${esc(scope)} · ${roleNames[role]}待面</h3>
    <p class="lk-hint">${esc(meta.candidateSource)}</p></div>
    ${canFilter?`<label>筛选　<select data-pick-target><option value="">全部${dimensions==='area'?'大区':'地区'}</option>${[...by].map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></label>`:''}</div>
    <div class="lk-assigned">${candidateRows(pieces,dimensions,'暂无精确匹配的同岗位待面记录。')}</div>
    ${uncertain.length?`<details open><summary>${esc(role==='rep'?a:scope)} · 待确认具体${dimensions==='area'?'大区':'地区'}（${uncertain.length}）</summary>${candidateRows(uncertain,dimensions)}</details>`:''}
    ${otherReps.length?`<details><summary>辖区内另有代表待面（${otherReps.length} 条）</summary>${candidateRows(otherReps,'district')}</details>`:''}
    ${nearby.length?`<details ${pieces.length||uncertain.length?'':'open'}><summary>辖区内另有${role==='area'?'地区经理':'代表'}待面（${nearby.length}）</summary>${candidateRows(nearby,'district')}</details>`:''}
  </section>`;
}
function candidateRows(rows,dim,empty=''){
  if(!rows.length) return `<div class="lk-no">${esc(empty)}</div>`;
  return `<div class="lk-cand-table"><div class="lk-cand-header"><b>候选人</b><b>岗位</b><b>大区 / 地区</b><b>城市 · 市场</b><b>面试形式</b><b>推荐时间</b><b>进展</b></div>
   ${rows.map(c=>`<div class="lk-cand-row" data-mapped="${esc(c[dim])}"><strong>${esc(c.name||'—')}</strong>
   <span>${esc(c.position||roleNames[c.role])}</span>
   <span>${esc(c.area||'大区待核')}${c.role!=='area'?`<small>${esc(c.district||'地区待核')}</small>`:''}</span>
   <span>${esc(c.city||'—')}<small>${esc(c.market||'')}</small></span><span>${esc(c.form||'—')}</span>
   <span>${esc(c.recommended||'—')}</span><span>${esc(c.status||'待面')}</span></div>`).join('')}</div>`;
}

function jumpTo(zone,area,district=''){
  const region=regionData.find(r=>r.key===zone);
  if(!region) return;
  districtDetailState=createDistrictDetailState();
  regionOverviewState=createRegionOverviewState();
  showDistrictManagerPage(zone,area);
  if(district) {
    const target=normalizeDistrictDetailData(region,area).find(item=>item.districtName===district);
    if(target)showSpecialistPage(zone,target.key);
  }
  scrollTopView();
}
function selectHiringTab(button){
  const owner=button.closest('.view');
  const recruiting=button.dataset.lkTab==='recruit';
  owner.querySelectorAll('[data-lk-tab]').forEach(b=>{
    b.setAttribute('aria-pressed',b===button);
    b.classList.toggle('active',b===button);
  });
  owner.querySelector('.lk-candidates').hidden=!recruiting;
  owner.querySelectorAll('.region-subarea-panel,.district-filter-panel,.status-panel').forEach(panel=>panel.hidden=recruiting);
  owner.querySelector('.lk-work small').hidden=recruiting;
}
function drillSeat(index){
  const {context,seats,hospitals}=activeRepScope;
  const s=seats.find(s=>s.index===index);
  if(!s)return;
  const hs=hospitals.filter(h=>s.hospitals.includes(h.hospitalName));
  const prev=seats[(index-1+seats.length)%seats.length], next=seats[(index+1)%seats.length];
  const kpi=s.sales?.kpi;
  specialistHero.innerHTML=`<header class="rep-coverage-titlebar"><div>
     <p class="section-kicker">${[context.regionKey,context.subareaName,context.districtName,s.seatName].map(esc).join(' / ')}</p>
     <h3>${esc(s.status.label==='已到位'?s.repName:s.seatName)}　${renderRepStatusBadge(s.status)}</h3></div>
     <button type="button" class="district-inline-back" data-seat-back>← 返回代表清单</button></header>
     <div class="lk-strip lk-detail"><div><b>${esc(s.seatName)}</b>
     <span>入职日期 <strong>${esc(s.joinDateText)}</strong></span>
     <span>负责医院 <strong>${s.hospitalCount}</strong></span>
     <span>C5 KPI（调整后） <strong>${fmt(kpi)}</strong></span>
     </div><div>${seats.length>1?`<button type="button" data-seat-index="${prev.index}">‹ 上一席</button><span>${index+1} / ${seats.length}</span><button type="button" data-seat-index="${next.index}">下一席 ›</button>`:''}</div></div>
     ${s.status.label==='已到位'?attainment(s.repName,s.sales):''}`;
  specialistPageTitle.textContent='负责医院与候选人';
  specialistPageList.innerHTML=`<div class="lk-seat-deep"><header class="lk-progress-head"><h3>负责医院 · ${hs.length} 家</h3>
    <label>筛选医院　<input type="search" data-hosp-search placeholder="输入医院名称"></label></header>
    <div class="lk-hosp-grid">${hs.map(h=>`<div data-hosp-card="${esc(h.hospitalName)}"><strong>${esc(h.hospitalName)}</strong>${renderRepStatusBadge(h.coverageStatus)}<small>${esc(h.currentRep)}</small></div>`).join('')}</div><p class="lk-no" data-hosp-none ${hs.length?'hidden':''}>暂无匹配医院</p>
    <div class="lk-progress-head"><h3>本岗位匹配候选人 · ${s.candidates.length} 条</h3><button type="button" data-see-team>查看地区招聘推进 ›</button></div>
    ${candidateRows(s.candidates,'district','暂无明确关联到该席位的待面记录。')}</div>`;
  scrollTopView();
}
function drillHospital(name){
 const {seats}=activeRepScope;
 const valid=seats.filter(s=>s.hospitals.includes(name));
 if(valid.length===1)return drillSeat(valid[0].index);
 specialistPageList.innerHTML=`<div class="lk-seat-deep"><header class="lk-progress-head"><h3>${esc(name)} · 对应岗位</h3><button type="button" data-seat-back>← 返回医院清单</button></header>${renderRepSeatTable(valid)}</div>`;
 specialistPageList.scrollIntoView({block:'start'});
}
function scrollTopView(){
  window.scrollTo(0,0);
  const focus=document.querySelector('.view.active :is(.district-detail-titlebar,.rep-coverage-titlebar,.overview-pressure-title)');
  if(focus){focus.tabIndex=-1;focus.focus({preventScroll:true});}
}
function openMethod(){
 const dialog=document.getElementById('method');
 dialog.innerHTML=`<div class="lk-progress-head"><h3 id="methodTitle">数据口径</h3><button type="button" data-dismiss>关闭 ×</button></div>
 <dl><dt>编制与空岗</dt><dd>${esc(meta.asOf)} 北京时间。总览按编制汇总，明细按花名册和专员表，待入职不计入在岗或空岗。待核只列示，不计确认空岗。</dd>
 <dt>销售评分</dt><dd>C5 为 9–10 月。H2 YTD 按原表 H2 口径，实绩截至 ${esc(meta.salesThrough)}，分母为 7–12 月完整目标。达成率 = 评分（销量）÷ 目标。数值 0 为实绩为零，「—」表示无匹配数、无有效目标或不适用。</dd>
 <dt>C5 KPI</dt><dd>仅列在岗且分数低于 70 的代表。C5 绩效表终审列为空，采用「调整后分数」，与销售评分分开。本次在岗代表明细 ${fmt(meta.activeRepCount)} 人，匹配 KPI ${fmt(meta.kpiCount)} 人、低于 70 分 ${fmt(meta.lowKpiCount)} 人。</dd>
 <dt>招聘推进</dt><dd>${esc(meta.candidateSource)}。岗位与区域匹配后才归入明细，只有大区信息的记录不分摊到具体地区。</dd>
 ${meta.notes?.length?`<dt>对账说明</dt>${meta.notes.map(n=>`<dd>${esc(n)}</dd>`).join('')}`:''}</dl>`;
 dialog.showModal();
}
document.addEventListener('change',event=>{
 const el=event.target.closest('[data-pick-target]');
 if(el) el.closest('.lk-progress').querySelectorAll('.lk-assigned [data-mapped]').forEach(row=>row.hidden=!!el.value&&row.dataset.mapped!==el.value);
});
document.addEventListener('input',e=>{
 if(!e.target.matches('[data-hosp-search]'))return;
 const query=e.target.value.trim();
 let hit=false;
 for(const card of specialistPageList.querySelectorAll('[data-hosp-card]')){
  card.hidden=!card.dataset.hospCard.includes(query);
  hit ||= !card.hidden;
 }
 specialistPageList.querySelector('[data-hosp-none]').hidden=hit;
});
document.addEventListener('keydown',e=>{
 if(!e.target.matches('[data-drill]')||!['Enter',' '].includes(e.key))return;
 e.preventDefault();
 e.target.querySelector('button')?.click();
});
document.addEventListener('click',e=>{
 const el=e.target;
 const button=el.closest('button');
 if(!button) {
   const row=el.closest('[data-drill]');
   if(row && !window.getSelection()?.toString())row.querySelector('button')?.click();
   return;
 }
 const a=button.dataset;
 if(a.dismiss!==undefined)return document.getElementById('method').close();
 if(a.jumpArea)return jumpTo(a.zone,a.jumpArea);
 if(a.jumpDistrict)return jumpTo(a.zone,a.area,a.jumpDistrict);
 if(a.lkTab)return selectHiringTab(button);
 if(a.seatIndex!==undefined)return drillSeat(Number(a.seatIndex));
 if(a.hospital)return drillHospital(a.hospital);
 if(a.seatBack!==undefined||a.seeTeam!==undefined){
   if(a.seeTeam!==undefined) specialistCoverageState.tab='recruitment';
   showSpecialistPage(activeRegionKey,activeDistrictManagerKey);
   specialistPageList.scrollIntoView({block:'start'});return;
 }
 if(button.matches('[data-region-row],[data-subarea-detail],[data-district-key],[data-region-home],[data-district-detail-back],[data-specialist-back]')) scrollTopView();
 if(button.matches('[data-specialist-tab]')) specialistPageList.querySelector('.rep-tabs .active')?.focus({preventScroll:true});
});
refreshButton.addEventListener('click',openMethod);
applyDashboardPayload(dashboard);
dataStatus.textContent=meta.asOf;
function acceptLinked(next) {
  ({dashboard,perf,vacancies,candidates,meta}=next);
  snapshotClock=Date.parse(meta.sourceUpdatedAt);
  applyDashboardPayload(dashboard);
  dataStatus.textContent=meta.asOf;
}
if(meta.syncPending && meta.sourceUpdatedAt) {
 const first=meta.sourceUpdatedAt;
 const poll=async (remaining=7)=>{
   try {
     const url='/api/linked-dashboard?after='+encodeURIComponent(first);
     const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
     if(!response.ok)return;
     const next=await response.json();
     if(Date.parse(next.meta?.sourceUpdatedAt)>Date.parse(first)){
       if(currentView==='overview')acceptLinked(next);else queuedLinked=next;
       return;
     }
     if(remaining>0)window.setTimeout(()=>poll(remaining-1),4000);
   } catch {}
 };
 window.setTimeout(()=>poll(),2000);
}
}
// Same-origin protected server endpoint; operational data never ships in the static bundle.
async function loadLinkedDashboard() {
  const dataStatus = document.getElementById("dataStatus");
  try {
    const response = await fetch('/api/linked-dashboard', {
      credentials: 'same-origin', cache: 'no-store',
      headers: {'Accept': 'application/json'}
    });
    if (!response.ok) {
      const message = response.status === 401 || response.status === 403
        ? '请登录后查看招聘和业绩数据。'
        : '招聘与业绩数据暂未加载，请稍后刷新页面。';
      dataStatus.textContent = message;
      return;
    }
    const data = await response.json();
    if (!data?.dashboard?.summary || !data.perf || !data.vacancies || !data.meta || !Array.isArray(data.candidates))
      throw new Error('Invalid dashboard data');
    initLinkedDashboard(data);
  } catch {
    dataStatus.textContent = '招聘与业绩数据暂未加载，请稍后刷新页面。';
  }
}

void loadLinkedDashboard();
