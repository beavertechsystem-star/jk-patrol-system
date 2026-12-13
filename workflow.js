/* Monthly evidence review workflow. Uses the existing GAS patrol database. */
(function () {
  const REVIEWERS = OBSERVERS.filter(([, role]) => role !== "校長");
  const PRINCIPAL = OBSERVERS.find(([, role]) => role === "校長");
  const style = document.createElement("style");
  style.textContent = `
    .centerEntry{margin-top:9px}
    .centerEntry .secondary{margin-top:0;border-color:#99f6e4;background:#f0fdfa;color:#115e59}
    .reminder{border:1px solid #fbbf24;background:#fffbeb;color:#92400e;border-radius:17px;padding:12px;margin:10px 0;font-size:13px;line-height:1.5}
    .workflowCard{border:1px solid #bae6fd;background:#f0f9ff}
    .workflowHead{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .statusPill{display:inline-flex;align-items:center;border-radius:999px;padding:5px 9px;font-size:11px;font-weight:900;background:#e2e8f0;color:#334155;white-space:nowrap}
    .statusPill.submitted{background:#dbeafe;color:#1d4ed8}.statusPill.approved{background:#dcfce7;color:#166534}.statusPill.returned{background:#fee2e2;color:#b91c1c}
    .reviewList{display:grid;gap:7px;margin:10px 0}.reviewRow{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:9px 10px;font-size:12px}
    .reviewRow small{display:block;color:#64748b;margin-top:2px}.reviewMark{font-weight:900;color:#15803d}.reviewPending{font-weight:800;color:#94a3b8}
    .workflowBtns{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:9px}.workflowBtns button{border:0;border-radius:13px;padding:11px;font-weight:900}.confirmBtn{background:#0f766e;color:#fff}.submitBtn{background:#1d4ed8;color:#fff}.approveBtn{background:#15803d;color:#fff}.returnBtn{background:#fff7ed;color:#9a3412;border:1px solid #fdba74!important}
    .workflowNotice{font-size:12px;color:#475569;line-height:1.55;margin-top:8px}.courseGrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.courseTile{border:1px solid #e2e8f0;background:#fff;border-radius:15px;padding:12px;min-height:86px;color:inherit;text-decoration:none;display:block}.courseTile b{display:block;font-size:13px}.courseTile small{display:block;margin-top:7px;color:#64748b;font-size:11px;line-height:1.4}.courseTile.linked{border-color:#99f6e4;background:#f0fdfa}.courseTile.pending small{color:#94a3b8}
    .reportMetaLine{font-size:12px;color:#64748b;margin:4px 0}.reportDetails{max-height:560px;overflow:auto}.reportDetails table{font-size:10px}.reportDetails td,.reportDetails th{padding:6px 4px}
    .centerBack{margin:0 0 10px}.actorSelect{margin-top:8px}
    @media(min-width:700px){.app{max-width:1040px}.evidenceMain{max-width:1000px;margin:auto}.top{padding-left:24px;padding-right:24px}.courseGrid{grid-template-columns:repeat(4,1fr)}.reportDetails table{font-size:12px}.reportPaper{padding:26px}}
    @media(max-width:380px){.workflowBtns{grid-template-columns:1fr}.courseGrid{grid-template-columns:1fr 1fr}}
  `;
  document.head.appendChild(style);

  state.monthlyReport = null;
  state.reportActor = state.name ? `${state.name}|${state.role}` : "";
  state.reportMonth = state.reportMonth || "";

  const originalSavingOverlay = setSavingOverlay;
  setSavingOverlay = function (show, title, subtitle) {
    const overlay = document.getElementById("savingOverlay");
    if (overlay) {
      const strong = overlay.querySelector(".savingText strong");
      const small = overlay.querySelector(".savingText small");
      if (strong && title) strong.textContent = title;
      if (small && subtitle) small.textContent = subtitle;
    }
    originalSavingOverlay(show);
  };

  gasGet = function (action = "list", params = {}) {
    if (GAS_API_URL.includes("__GAS_API_URL__")) return Promise.reject(new Error("GAS 後端尚未部署"));
    return new Promise((resolve, reject) => {
      const callback = "__jkcb_" + Date.now() + "_" + Math.random().toString(36).slice(2);
      const script = document.createElement("script");
      const query = new URLSearchParams({ action, callback, ...params, t: String(Date.now()) });
      const timer = setTimeout(() => finish(new Error("連線逾時")), 12000);
      function finish(error, data) {
        clearTimeout(timer);
        delete window[callback];
        script.remove();
        error ? reject(error) : resolve(data);
      }
      window[callback] = data => data && data.ok ? finish(null, data) : finish(new Error(data?.error || "讀取失敗"));
      script.onerror = () => finish(new Error("無法連線到 GAS"));
      script.src = `${GAS_API_URL}?${query}`;
      document.head.appendChild(script);
    });
  };

  function selectedMonth() { return state.reportMonth || monthKey(); }
  function selectedActor() {
    const [name = "", role = ""] = String(state.reportActor || "").split("|");
    return { name, role };
  }
  function reportStatusLabel(status) {
    return ({ "草稿": "主任確認中", "已送校長": "待校長核准", "已核准": "校長已核准", "退回補正": "退回補正" })[status] || "主任確認中";
  }
  function statusClass(status) {
    return status === "已核准" ? "approved" : status === "已送校長" ? "submitted" : status === "退回補正" ? "returned" : "";
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }
  function reminderMarkup(report = state.monthlyReport, month = monthKey()) {
    if (report?.status === "已送校長" || report?.status === "已核准") return "";
    if (report?.status === "退回補正") return `<div class="reminder"><b>月報待補正</b><br>${escapeHtml(report.principalNote || "校長已退回，請教務主任檢視意見後修正並重新送出。")}</div>`;
    const day = new Date().getDate();
    if (month !== monthKey() || day < 25) return "";
    return `<div class="reminder"><b>月底提醒｜巡堂月報尚未送出</b><br>請教務主任整理本月資料並送校長核准。</div>`;
  }
  function courseTiles() {
    return `<div class="courseGrid">
      <div class="courseTile pending"><b>校本課程</b><small>建置中</small></div>
      <a class="courseTile linked" href="https://script.google.com/a/macros/mail.jkes.tc.edu.tw/s/AKfycbwDtN0xjhgmkPGXZ5ct5vJdTch4z_YUwwsM4yXErSsUue9m1BGvSTf2z2EB1lk_r5dhYg/exec" target="_blank" rel="noopener noreferrer"><b>建功心，社區情</b><small>開啟課程網站 ↗</small></a>
      <div class="courseTile pending"><b>閱讀生命</b><small>網站建置中</small></div>
      <div class="courseTile pending"><b>FUN眼看天下</b><small>資料待整理連結</small></div>
      <a class="courseTile linked" href="https://sites.google.com/mail.jkes.tc.edu.tw/jkes-open-class/jk-open-class" target="_blank" rel="noopener noreferrer"><b>每位老師的公開觀課</b><small>開啟公開觀課網站 ↗</small></a>
    </div>`;
  }

  renderStart = function () {
    const m = monthKey();
    return head("建功國小巡堂平台", "開始巡堂前確認人員") + `<main>
      ${reminderMarkup(state.monthlyReport, m)}
      <div class="hero"><div class="small">Campus Patrol Session</div><h1>今天由誰巡堂？</h1><div class="small">點選姓名，本次紀錄會自動帶入人員與職務。</div></div>
      <div class="card" style="margin-top:12px"><h3>點選巡堂人員</h3><div class="roleGrid">${OBSERVERS.map(([name, role]) => `<button class="role ${state.name === name && state.role === role ? "active" : ""}" onclick="choosePerson('${name}','${role}')"><span style="display:block;font-size:12px;color:#64748b">${role}</span><strong>${name}</strong></button>`).join("")}</div></div>
      <button class="primary" onclick="start()">🚶 開始巡堂</button>
      <div class="centerEntry"><button class="secondary" onclick="openEvidence()">🏫 教學正常化與校本課程資料中心</button></div>
      ${footer()}</main>`;
  };

  openEvidence = async function () {
    state.view = "evidence";
    state.reportMonth = state.reportMonth || monthKey();
    render();
    await refreshMonthlyReport(state.reportMonth, false);
  };

  renderEvidence = function () {
    const m = selectedMonth();
    const report = state.monthlyReport?.month === m ? state.monthlyReport : { month: m, status: "草稿", confirmations: [] };
    const recs = state.records.filter(r => (r.date || "").slice(0, 7) === m && r.roomType === "class").slice().sort((a, b) => `${a.date} ${a.patrolTime}`.localeCompare(`${b.date} ${b.patrolTime}`));
    const rooms = new Set(recs.map(r => r.roomId));
    const warnCount = recs.filter(r => r.warn).length;
    const coverage = Math.round(rooms.size / 45 * 100);
    const by = {};
    recs.forEach(r => {
      const key = `${r.observerName}｜${r.observerRole}`;
      if (!by[key]) by[key] = { count: 0, rooms: new Set() };
      by[key].count++;
      by[key].rooms.add(r.roomId);
    });
    const months = [...new Set([monthKey(), ...state.records.map(r => (r.date || "").slice(0, 7)).filter(x => /^\d{4}-\d{2}$/.test(x))])].sort().reverse();
    const ym = m.split("-");
    const actor = selectedActor();
    const confirmations = report.confirmations || [];
    const confirmedRoles = new Set(confirmations.map(item => item.role));
    const status = report.status || "草稿";
    const actorIsReviewer = REVIEWERS.some(([name, role]) => name === actor.name && role === actor.role);
    const actorIsPrincipal = PRINCIPAL && actor.name === PRINCIPAL[0] && actor.role === PRINCIPAL[1];
    const actorIsAcademic = actor.name === "詹季穎" && actor.role === "教務";
    const actorOptions = `<option value="">選擇本次操作身分</option>${OBSERVERS.map(([name, role]) => `<option value="${escapeHtml(`${name}|${role}`)}" ${state.reportActor === `${name}|${role}` ? "selected" : ""}>${role}｜${name}</option>`).join("")}`;
    const roleRows = REVIEWERS.map(([name, role]) => {
      const confirmation = confirmations.find(item => item.role === role);
      return `<div class="reviewRow"><span>${role}主任<small>${confirmation ? `${escapeHtml(confirmation.name)}｜${escapeHtml(confirmation.confirmedAt || "")}` : "尚未確認"}</small></span><span class="${confirmation ? "reviewMark" : "reviewPending"}">${confirmation ? "✓ 已確認" : "待確認"}</span></div>`;
    }).join("");
    const historyRows = (report.history || []).slice().reverse().map(item => `<div class="reviewRow"><span>${escapeHtml(item.action)}<small>${escapeHtml(item.role)}｜${escapeHtml(item.name)}｜${escapeHtml(item.at)}</small></span>${item.note ? `<span class="hint">${escapeHtml(item.note)}</span>` : ""}</div>`).join("");
    let workflowControls = `<div class="workflowNotice">選擇自己的姓名後，依序確認本月資料。教務主任負責送校長核准；其他主任確認後，月報狀態會同步更新。</div>`;
    if (actorIsReviewer && ["草稿", "退回補正"].includes(status)) {
      workflowControls += `<button class="confirmBtn" style="width:100%;margin-top:8px" onclick="confirmMonthlyData()">✓ 確認巡堂資料</button>`;
    }
    if (actorIsAcademic && ["草稿", "退回補正"].includes(status)) {
      workflowControls += `<button class="submitBtn" style="width:100%;margin-top:8px" onclick="submitMonthlyData()">📨 送校長核准</button>`;
      const pending = REVIEWERS.filter(([, role]) => !confirmedRoles.has(role)).map(([name, role]) => `${role}主任`).join("、");
      workflowControls += `<div class="workflowNotice">${pending ? `尚待確認：${pending}。教務主任可檢視後決定是否送出。` : "各主任已完成確認，可送校長核准。"}</div>`;
    }
    if (actorIsPrincipal && status === "已送校長") {
      workflowControls += `<textarea id="principalNote" placeholder="核准意見或退回補正說明（選填）" style="margin-top:8px"></textarea><div class="workflowBtns"><button class="returnBtn" onclick="decideMonthlyData('退回補正')">退回補正</button><button class="approveBtn" onclick="decideMonthlyData('核准')">✓ 核准月報</button></div>`;
    }
    if (status === "已送校長") workflowControls += `<div class="workflowNotice">送出者：${escapeHtml(report.submittedBy || "教務主任")}｜送出時間：${escapeHtml(report.submittedAt || "")}</div>`;
    if (status === "已核准") workflowControls += `<div class="workflowNotice">校長已於 ${escapeHtml(report.decidedAt || "")} 核准。${report.principalNote ? `意見：${escapeHtml(report.principalNote)}` : ""}</div>`;
    if (status === "退回補正") workflowControls += `<div class="workflowNotice">校長於 ${escapeHtml(report.decidedAt || "")} 退回補正。${report.principalNote ? `意見：${escapeHtml(report.principalNote)}` : "請教務主任修正後重新送出。"}</div>`;
    const detailRows = recs.length ? recs.map(r => `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.patrolTime)}</td><td>${escapeHtml(r.observerName)}<br>${escapeHtml(r.observerRole)}</td><td>${escapeHtml(r.roomId)}</td><td>${r.warn ? "需追蹤" : "正常"}</td></tr>`).join("") : `<tr><td colspan="5">本月尚無巡堂紀錄</td></tr>`;
    const issueRows = recs.filter(r => r.warn).length ? recs.filter(r => r.warn).map(r => `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.roomId)}</td><td>${escapeHtml((r.issueTypes || []).map(labelIssue).join("、"))}${r.otherIssue ? "｜" + escapeHtml(r.otherIssue) : ""}</td><td>${escapeHtml(r.issueStatus || "待處理")}</td></tr>`).join("") : `<tr><td colspan="4">本月無異常紀錄</td></tr>`;
    return head("教學正常化與校本課程資料中心", "巡堂紀錄、月報確認與線上課程佐證") + `<main class="evidenceMain">
      <button class="secondary centerBack noPrint" onclick="go(state.name ? 'map' : 'start')">← ${state.name ? "返回巡堂地圖" : "返回首頁"}</button>
      ${reminderMarkup(report, m)}
      <div class="hero"><div class="small">TEACHING NORMALIZATION & SCHOOL CURRICULUM</div><h1>教學正常化佐證中心</h1><div class="small">巡堂資料線上查閱、確認與校長核准；需要時再列印月報。</div></div>
      <div class="card noPrint" style="margin-top:11px"><h3>巡堂月報與校長簽核</h3><div class="workflowHead"><span class="hint">${ym[0]} 年 ${Number(ym[1])} 月</span><span class="statusPill ${statusClass(status)}">${reportStatusLabel(status)}</span></div>
        <select class="actorSelect" onchange="state.reportActor=this.value;render()">${actorOptions}</select>
        <div class="reviewList">${roleRows}</div>${workflowControls}
        ${historyRows ? `<h4 style="margin:12px 0 6px;font-size:13px">流程紀錄</h4><div class="reviewList">${historyRows}</div>` : ""}
      </div>
      <div class="card noPrint"><h3>月報查閱</h3><select onchange="changeReportMonth(this.value)">${months.map(value => { const [year, month] = value.split("-"); return `<option value="${value}" ${value === m ? "selected" : ""}>${year} 年 ${Number(month)} 月</option>`; }).join("")}</select><div class="printBtns"><button class="printMain" onclick="window.print()">🖨️ 列印／存成 PDF</button><button class="printAlt" onclick="downloadCSV()">⬇️ 匯出本月明細 CSV</button></div></div>
      <div class="reportPaper"><h1>臺中市北屯區建功國民小學</h1><h2>115學年度 教學正常化巡堂紀錄暨佐證資料</h2><div class="reportMeta"><div><b>統計月份：</b>${ym[0]}年${Number(ym[1])}月</div><div><b>月報狀態：</b>${reportStatusLabel(status)}</div><div><b>資料來源：</b>建功國小巡堂平台</div><div><b>產製時間：</b>${fullStamp()}</div></div>
        <div class="metricRow"><div class="metric"><b>${recs.length}</b>巡堂紀錄</div><div class="metric"><b>${rooms.size}</b>已巡班級</div><div class="metric"><b>${coverage}%</b>覆蓋率</div><div class="metric"><b>${warnCount}</b>異常件數</div></div>
        <h3 style="font-size:12px;margin-top:15px">一、巡堂人員統計</h3><table><tr><th>巡堂人員</th><th>巡堂次數</th><th>涵蓋班級</th></tr>${Object.entries(by).length ? Object.entries(by).map(([key, value]) => `<tr><td>${escapeHtml(key)}</td><td>${value.count}</td><td>${value.rooms.size}</td></tr>`).join("") : `<tr><td colspan="3">本月尚無資料</td></tr>`}</table>
        <h3 style="font-size:12px;margin-top:15px">二、全校 45 班巡堂覆蓋表</h3><div class="coverage">${allRooms().sort((a, b) => Number(a[0]) - Number(b[0])).map(room => `<div class="cell ${rooms.has(room[0]) ? "yes" : "no"}">${room[0]}<br>${rooms.has(room[0]) ? "✓" : "—"}</div>`).join("")}</div>
        <h3 style="font-size:12px;margin-top:15px">三、巡堂紀錄明細（${recs.length} 筆）</h3><div class="reportDetails"><table><tr><th>日期</th><th>時間</th><th>巡堂人員</th><th>班級</th><th>結果</th></tr>${detailRows}</table></div>
        <h3 style="font-size:12px;margin-top:15px">四、異常／待處理追蹤</h3><table><tr><th>日期</th><th>班級</th><th>事項</th><th>狀態</th></tr>${issueRows}</table>
        <div class="sign"><div>教務主任：____________</div><div>校長核准：${status === "已核准" ? escapeHtml(report.principalName) : "____________"}</div><div>核准日期：${status === "已核准" ? escapeHtml(report.decidedAt) : "____________"}</div></div>
      </div>
      <div class="card" style="margin-top:12px"><h3>校本課程線上佐證</h3><div class="hint" style="margin-bottom:9px">課程計畫、教學成果與相關文件可放在 Google Drive，再連結到各課程項目，督學可用電腦或 iPad 直接開啟。</div>${courseTiles()}</div>
      ${footer()}</main>${nav()}`;
  };

  reloadCloud = async function () {
    try {
      state.records = await cloudRecords();
      const result = await gasGet("getMonthlyReport", { month: selectedMonth() });
      state.monthlyReport = result.report;
      state.syncError = "";
      state.syncState = "online";
    } catch (error) {
      state.syncError = String(error.message || error);
      state.syncState = "offline";
    }
    render();
  };

  async function refreshMonthlyReport(month, shouldRender = true) {
    try {
      const result = await gasGet("getMonthlyReport", { month });
      state.monthlyReport = result.report;
      if (shouldRender) render();
      return result.report;
    } catch (error) {
      state.syncError = String(error.message || error);
      state.syncState = "offline";
      if (shouldRender) render();
      throw error;
    }
  }

  async function waitForMonthlyReport(month, predicate) {
    const deadline = Date.now() + 15000;
    let latest;
    while (Date.now() < deadline) {
      latest = await refreshMonthlyReport(month, false);
      if (predicate(latest)) return latest;
      await delay(700);
    }
    throw new Error("雲端尚未確認月報變更，請重新整理後核對狀態。");
  }

  async function performReportAction(payload, month, predicate, title, subtitle, errorPrefix) {
    let errorMessage = "";
    setSavingOverlay(true, title, subtitle);
    try {
      await gasPost(payload);
      state.monthlyReport = await waitForMonthlyReport(month, predicate);
      state.syncError = "";
      state.syncState = "online";
    } catch (error) {
      errorMessage = String(error.message || error);
      state.syncError = errorMessage;
      state.syncState = "offline";
    } finally {
      setSavingOverlay(false);
    }
    render();
    if (errorMessage) alert(`${errorPrefix}未確認：${errorMessage}`);
    return !errorMessage;
  }

  confirmMonthlyData = async function () {
    const month = selectedMonth();
    const { name, role } = selectedActor();
    if (!REVIEWERS.some(([allowedName, allowedRole]) => name === allowedName && role === allowedRole)) {
      alert("請先選擇主任身分。");
      return;
    }
    return performReportAction({ action: "confirmMonthlyReport", month, reviewerName: name, reviewerRole: role }, month,
      report => (report.confirmations || []).some(item => item.name === name && item.role === role),
      "正在記錄", "請稍候，正在同步巡堂資料確認", "巡堂資料確認");
  };

  submitMonthlyData = async function () {
    const month = selectedMonth();
    const { name, role } = selectedActor();
    if (name !== "詹季穎" || role !== "教務") { alert("請選擇教務主任身分送出月報。"); return; }
    if (!confirm(`確定將 ${month} 月巡堂月報送交校長核准？`)) return;
    return performReportAction({ action: "submitMonthlyReport", month, submitterName: name, submitterRole: role }, month,
      report => report.status === "已送校長", "正在送出", "請稍候，正在送交校長", "送出");
  };

  decideMonthlyData = async function (decision) {
    const month = selectedMonth();
    const { name, role } = selectedActor();
    if (!PRINCIPAL || name !== PRINCIPAL[0] || role !== PRINCIPAL[1]) { alert("請選擇校長身分。"); return; }
    const note = document.getElementById("principalNote")?.value || "";
    if (!confirm(decision === "核准" ? `確定核准 ${month} 月巡堂月報？` : `確定退回 ${month} 月巡堂月報補正？`)) return;
    return performReportAction({ action: "decideMonthlyReport", month, principalName: name, principalRole: role, decision, principalNote: note }, month,
      report => report.status === (decision === "核准" ? "已核准" : "退回補正"), decision === "核准" ? "正在記錄核准" : "正在記錄退回", "請稍候，正在同步月報簽核狀態", "校長簽核");
  };

  changeReportMonth = async function (month) {
    state.reportMonth = month;
    state.monthlyReport = null;
    render();
    await refreshMonthlyReport(month, true);
  };

  downloadCSV = function () {
    const month = selectedMonth();
    const rows = state.records.filter(r => (r.date || "").slice(0, 7) === month);
    const headers = ["日期", "時間", "巡堂人員", "職稱", "班級", "結果", "待處理", "備註"];
    const data = [headers, ...rows.map(r => [r.date, r.patrolTime, r.observerName, r.observerRole, r.roomId, r.warn ? "需追蹤" : "正常", (r.issueTypes || []).map(labelIssue).join("、"), r.note || ""])];
    const csv = data.map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = `建功國小_巡堂佐證明細_${month}.csv`;
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };

  go = function (view) {
    state.view = view === "map" && !state.name ? "start" : view;
    render();
    if (state.view === "evidence") refreshMonthlyReport(selectedMonth(), false).catch(() => {});
  };

  render();
  reloadCloud();
})();
