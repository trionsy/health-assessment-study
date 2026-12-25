/* ==========================================================================
   《健康评估》期末 3 天冲刺复习站 · 核心交互脚本
   纯原生 ES6 | 零外部依赖 | LocalStorage 持久化 | 桌面 & 平板优化
   ========================================================================== */
(function () {
  "use strict";

  const PROGRESS_KEY = "ha_sprint_progress_v1";
  const UI_KEY = "ha_sprint_ui_v1";

  const TYPE_FILTERS = [
    { value: "ALL", label: "全部题型" },
    { value: "A1", label: "A1 单选" },
    { value: "A2", label: "A2 病例单选" },
    { value: "A3-A4", label: "A3/A4 共用题干" },
    { value: "B", label: "B 配伍单选" },
    { value: "X", label: "X 多选" },
    { value: "TERM", label: "名词解释" },
    { value: "BLANK", label: "填空题" },
    { value: "SHORT", label: "简答题" },
    { value: "CASE", label: "病例分析" }
  ];

  const STATUS_FILTERS = [
    { value: "ALL", label: "全部状态" },
    { value: "unanswered", label: "未做" },
    { value: "wrong", label: "错题本" },
    { value: "fav", label: "已收藏" },
    { value: "fuzzy", label: "有点模糊" },
    { value: "mastered", label: "已掌握/答对" }
  ];

  const SUBJECTIVE_TYPES = new Set(["TERM", "BLANK", "SHORT", "CASE"]);
  const WEIGHT_META = {
    high: { label: "高频必考", cls: "badge-high" },
    medium: { label: "重点章节", cls: "badge-medium" },
    low: { label: "常规了解", cls: "badge-low" }
  };

  /* -------------------- 数据归一化与安全工具 -------------------- */
  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMultiline(str) {
    const safe = escapeHtml(str || "").trim();
    if (!safe) return "";
    return safe
      .split(/\n{2,}/)
      .map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`)
      .join("");
  }

  function formatInlineBr(str) {
    return escapeHtml(str || "").replace(/\n/g, "<br>");
  }

  function normalizeAnswerKey(ans) {
    return String(ans || "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .split("")
      .sort()
      .join("");
  }

  function isSubjective(q) {
    if (!q) return false;
    return SUBJECTIVE_TYPES.has(q.type) || !Array.isArray(q.options) || q.options.length === 0;
  }

  function isMultipleChoice(q) {
    return q && q.type === "X";
  }

  function matchesTypeFilter(q, filterVal) {
    if (!filterVal || filterVal === "ALL") return true;
    if (filterVal === "A3-A4") return q.type === "A3" || q.type === "A4";
    return q.type === filterVal;
  }

  function safeJsonParse(raw, fallback) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  /* -------------------- 载入数据与索引构建 -------------------- */
  const rawData = window.SITE_DATA || {};
  const chapters = Array.isArray(rawData.chapters) ? rawData.chapters : [];
  const allQuestions = [];
  const questionMap = new Map();
  const chapterMap = new Map();

  chapters.forEach((ch, chIdx) => {
    const chId = ch.id || `ch${String(chIdx + 1).padStart(2, "0")}`;
    const chNum = ch.number ?? chIdx + 1;
    const rawTitle = ch.title || `第${chNum}章`;
    const displayTitle = /^第\s*[0-9一二三四五六七八九十百]+\s*章/.test(rawTitle)
      ? rawTitle
      : `第${chNum}章 ${rawTitle}`;
    const normalizedCh = {
      id: chId,
      number: chNum,
      title: displayTitle,
      shortTitle: ch.shortTitle || rawTitle,
      pages: ch.pages || "",
      weight: ch.weight || "medium",
      sprintDay: ch.sprintDay || 1,
      summary: Array.isArray(ch.summary) ? ch.summary : [],
      keyDifficulties: Array.isArray(ch.keyDifficulties) ? ch.keyDifficulties : [],
      quickTables: Array.isArray(ch.quickTables) ? ch.quickTables : [],
      questions: []
    };

    const qs = Array.isArray(ch.questions) ? ch.questions : [];
    qs.forEach((q, qIdx) => {
      const qId = q.id || `${chId}-q-${qIdx + 1}`;
      const normQ = {
        id: qId,
        chapterId: q.chapterId || chId,
        chapterTitle: normalizedCh.title,
        chapterShort: normalizedCh.shortTitle,
        type: String(q.type || "A1").toUpperCase(),
        typeLabel: q.typeLabel || String(q.type || "单选题"),
        number: q.number !== undefined && q.number !== null ? String(q.number) : String(qIdx + 1),
        isKey: Boolean(q.isKey),
        groupStem: q.groupStem || "",
        stem: q.stem || "",
        options: Array.isArray(q.options) ? q.options : [],
        answer: q.answer !== undefined && q.answer !== null ? String(q.answer) : "",
        explanation: q.explanation || "",
        memoryTip: q.memoryTip || "",
        sourcePage: q.sourcePage ?? ""
      };
      normalizedCh.questions.push(normQ);
      allQuestions.push(normQ);
      questionMap.set(qId, normQ);
    });

    chapterMap.set(chId, normalizedCh);
  });

  const normalizedChapters = Array.from(chapterMap.values());
  const meta = {
    title: (rawData.meta && rawData.meta.title) || "《健康评估》期末 3 天冲刺复习站",
    source: (rawData.meta && (rawData.meta.source || rawData.meta.sourceBook)) || "《健康评估》复习题库",
    examCountdownDays: (rawData.meta && rawData.meta.examCountdownDays) || 3,
    generatedAt: (rawData.meta && (rawData.meta.generatedAt || rawData.meta.builtAt)) || "",
    totalChapters: normalizedChapters.length,
    totalQuestions: allQuestions.length
  };

  function buildSprintPlan() {
    if (Array.isArray(rawData.sprintPlan) && rawData.sprintPlan.length > 0) {
      return rawData.sprintPlan;
    }
    return [1, 2, 3].map((day) => ({
      day,
      title: `Day ${day} 冲刺任务`,
      goal: `完成第 ${day} 天对应章节的知识点速查与刷题巩固。`,
      chapterIds: normalizedChapters.filter((c) => c.sprintDay === day).map((c) => c.id),
      tips: ["先看知识点速查，再刷重点题与错题。"]
    }));
  }
  const sprintPlan = buildSprintPlan();

  /* -------------------- 状态管理与持久化 -------------------- */
  function defaultProgress() {
    return {
      // records[qId] = { status: 'correct'|'wrong'|'fuzzy', userAnswer: string, updatedAt: number }
      records: {},
      wrongIds: [],
      favoriteIds: [],
      lastQuestionId: "",
      lastView: "bank"
    };
  }

  function defaultUiState() {
    return {
      view: "dashboard",
      headerCollapsed: false,
      filterCollapsed: false,
      studyChapterId: normalizedChapters[0] ? normalizedChapters[0].id : "",
      mode: "practice", // "practice" | "recite"
      filters: {
        key: { chapter: "ALL", type: "ALL", status: "ALL", search: "" },
        bank: { chapter: "ALL", type: "ALL", status: "ALL", search: "" }
      },
      activeQuestionId: {
        key: "",
        bank: ""
      }
    };
  }

  let progress = Object.assign(defaultProgress(), safeJsonParse(localStorage.getItem(PROGRESS_KEY), {}));
  if (!progress.records || typeof progress.records !== "object") progress.records = {};
  if (!Array.isArray(progress.wrongIds)) progress.wrongIds = [];
  if (!Array.isArray(progress.favoriteIds)) progress.favoriteIds = [];

  const savedUi = safeJsonParse(localStorage.getItem(UI_KEY), {});
  let ui = Object.assign(defaultUiState(), savedUi);
  ui.filters = {
    key: Object.assign({ chapter: "ALL", type: "ALL", status: "ALL", search: "" }, savedUi.filters && savedUi.filters.key),
    bank: Object.assign({ chapter: "ALL", type: "ALL", status: "ALL", search: "" }, savedUi.filters && savedUi.filters.bank)
  };
  ui.activeQuestionId = Object.assign({ key: "", bank: "" }, savedUi.activeQuestionId);
  if (!chapterMap.has(ui.studyChapterId) && normalizedChapters[0]) {
    ui.studyChapterId = normalizedChapters[0].id;
  }

  // 运行期临时状态（不写入 localStorage）
  const runtime = {
    multiDraft: {},     // qId -> Set of keys
    revealedIds: new Set(), // 主观题手动展开参考答案
    flippedFlashcards: new Set(), // 知识点页名词解释抽认卡翻面状态
    exam: null          // 模拟自测会话状态
  };

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      showToast("本地存储空间不足，建议导出 JSON 备份进度");
    }
  }

  function saveUi() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch {
      // ignore storage errors
    }
  }

  /* -------------------- 进度辅助操作 -------------------- */
  function isFavorite(qId) {
    return progress.favoriteIds.includes(qId);
  }

  function isInWrongBook(qId) {
    return progress.wrongIds.includes(qId);
  }

  function toggleFavorite(qId) {
    const idx = progress.favoriteIds.indexOf(qId);
    if (idx >= 0) {
      progress.favoriteIds.splice(idx, 1);
      showToast("已取消收藏");
    } else {
      progress.favoriteIds.push(qId);
      showToast("已加入收藏夹");
    }
    saveProgress();
  }

  function addToWrongBook(qId) {
    if (!progress.wrongIds.includes(qId)) {
      progress.wrongIds.push(qId);
    }
  }

  function removeFromWrongBook(qId) {
    const idx = progress.wrongIds.indexOf(qId);
    if (idx >= 0) {
      progress.wrongIds.splice(idx, 1);
      saveProgress();
      showToast("已移出错题本");
    }
  }

  function toggleWrongBook(qId) {
    if (isInWrongBook(qId)) {
      removeFromWrongBook(qId);
    } else {
      addToWrongBook(qId);
      saveProgress();
      showToast("已手动加入错题本");
    }
  }

  function recordAnswer(qId, status, userAnswer) {
    progress.records[qId] = {
      status,
      userAnswer: userAnswer || "",
      updatedAt: Date.now()
    };
    progress.lastQuestionId = qId;
    if (ui.view === "key" || ui.view === "bank") {
      progress.lastView = ui.view;
    }
    if (status === "wrong") {
      addToWrongBook(qId);
    }
    saveProgress();
  }

  function resetQuestionAttempt(qId) {
    delete progress.records[qId];
    delete runtime.multiDraft[qId];
    runtime.revealedIds.delete(qId);
    saveProgress();
  }

  function getOverallStats() {
    const total = allQuestions.length;
    let done = 0;
    let objDone = 0;
    let objCorrect = 0;
    let mastered = 0;

    allQuestions.forEach((q) => {
      const rec = progress.records[q.id];
      if (rec) {
        done += 1;
        if (rec.status === "correct") mastered += 1;
        if (!isSubjective(q)) {
          objDone += 1;
          if (rec.status === "correct") objCorrect += 1;
        }
      }
    });

    const accuracy = objDone > 0 ? Math.round((objCorrect / objDone) * 100) : 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return {
      total,
      done,
      mastered,
      pct,
      objDone,
      objCorrect,
      accuracy,
      wrongCount: progress.wrongIds.filter((id) => questionMap.has(id)).length,
      favCount: progress.favoriteIds.filter((id) => questionMap.has(id)).length
    };
  }

  function getChapterStats(chId) {
    const ch = chapterMap.get(chId);
    if (!ch) return { total: 0, done: 0, mastered: 0, pct: 0, keyCount: 0 };
    const total = ch.questions.length;
    let done = 0;
    let mastered = 0;
    let keyCount = 0;
    ch.questions.forEach((q) => {
      if (q.isKey) keyCount += 1;
      const rec = progress.records[q.id];
      if (rec) {
        done += 1;
        if (rec.status === "correct") mastered += 1;
      }
    });
    return {
      total,
      done,
      mastered,
      keyCount,
      pct: total > 0 ? Math.round((mastered / total) * 100) : 0
    };
  }

  /* -------------------- DOM 引用与 Toast / Dialog -------------------- */
  const $header = document.getElementById("siteHeader");
  const $main = document.getElementById("main");
  const $dialog = document.getElementById("appDialog");
  const $dialogContent = document.getElementById("dialogContent");
  const $toast = document.getElementById("toast");
  const $importInput = document.getElementById("importFileInput");

  let toastTimer = null;
  function showToast(msg) {
    $toast.textContent = msg;
    $toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove("show"), 2200);
  }

  function openDialog(html) {
    $dialogContent.innerHTML = html;
    if (typeof $dialog.showModal === "function") {
      if (!$dialog.open) $dialog.showModal();
    } else {
      $dialog.setAttribute("open", "");
    }
  }

  function closeDialog() {
    if (typeof $dialog.close === "function" && $dialog.open) {
      $dialog.close();
    } else {
      $dialog.removeAttribute("open");
    }
  }

  /* -------------------- 顶部导航状态同步 -------------------- */
  function syncHeaderUI() {
    document.getElementById("siteTitle").textContent = "健康评估";
    document.getElementById("examCountdownPill").textContent = `倒计时 ${meta.examCountdownDays} 天 · 共 ${meta.totalQuestions} 题`;
    document.getElementById("footerMeta").textContent = `${meta.source}${meta.generatedAt ? " · 更新于 " + meta.generatedAt : ""}`;

    $header.classList.toggle("is-collapsed", Boolean(ui.headerCollapsed));
    const collapseBtn = document.getElementById("headerCollapseBtn");
    if (collapseBtn) {
      collapseBtn.setAttribute("aria-expanded", String(!ui.headerCollapsed));
    }
    const collapsedBar = document.getElementById("headerCollapsedBar");
    if (collapsedBar) {
      collapsedBar.setAttribute("aria-hidden", String(!ui.headerCollapsed));
    }

    document.querySelectorAll(".nav-tab, .mini-tab").forEach((btn) => {
      const isActive = btn.dataset.view === ui.view;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-current", isActive ? "page" : "false");
    });
  }

  function setView(viewName, options = {}) {
    if (runtime.exam && viewName !== "bank") {
      // 离开模拟自测前提醒
      openDialog(`
        <div class="dialog-head">
          <h2 id="dialogTitle">离开当前模拟自测？</h2>
          <button class="btn btn-ghost btn-xs" data-action="close-dialog" type="button">✕</button>
        </div>
        <div class="dialog-body">
          <p>当前模拟自测仍在进行中，切换页面会结束本次未交卷的自测。确定要切换吗？</p>
        </div>
        <div class="dialog-foot">
          <button class="btn" data-action="close-dialog" type="button">继续自测</button>
          <button class="btn btn-danger" data-action="confirm-leave-exam" data-target-view="${escapeHtml(viewName)}" type="button">退出自测并切换</button>
        </div>
      `);
      return;
    }

    ui.view = viewName;
    if (options.chapterId && chapterMap.has(options.chapterId)) {
      if (viewName === "study") {
        ui.studyChapterId = options.chapterId;
      } else if (viewName === "key" || viewName === "bank") {
        ui.filters[viewName].chapter = options.chapterId;
      }
    }
    if (options.status && (viewName === "key" || viewName === "bank")) {
      ui.filters[viewName].status = options.status;
    }
    if (options.questionId && (viewName === "key" || viewName === "bank")) {
      ui.activeQuestionId[viewName] = options.questionId;
    }
    saveUi();
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* -------------------- 视图 1：3 天冲刺总览 -------------------- */
  function renderDashboard() {
    const stats = getOverallStats();
    const hasLast = Boolean(progress.lastQuestionId && questionMap.has(progress.lastQuestionId));
    const lastQ = hasLast ? questionMap.get(progress.lastQuestionId) : null;

    const sprintCardsHtml = sprintPlan
      .map((plan) => {
        const chIds = (plan.chapterIds || []).filter((id) => chapterMap.has(id));
        let dayTotal = 0;
        let dayMastered = 0;
        const chaptersHtml = chIds
          .map((chId) => {
            const ch = chapterMap.get(chId);
            const cs = getChapterStats(chId);
            dayTotal += cs.total;
            dayMastered += cs.mastered;
            const wMeta = WEIGHT_META[ch.weight] || WEIGHT_META.medium;
            return `
              <div class="sprint-chapter-row">
                <div class="sprint-chapter-head">
                  <span class="sprint-chapter-title">${escapeHtml(ch.title)}</span>
                  <span class="badge ${wMeta.cls}">${wMeta.label}</span>
                </div>
                <div class="sprint-chapter-meta">
                  <div class="mini-progress-track"><i style="width:${cs.pct}%"></i></div>
                  <span>掌握 ${cs.mastered}/${cs.total} (${cs.pct}%)</span>
                </div>
                <div class="sprint-chapter-actions">
                  <button class="btn btn-xs" data-action="goto-study" data-chapter="${escapeHtml(ch.id)}" type="button">📖 看知识点</button>
                  <button class="btn btn-xs btn-primary" data-action="goto-bank-chapter" data-chapter="${escapeHtml(ch.id)}" type="button">✏️ 刷本章题</button>
                  ${cs.keyCount > 0 ? `<button class="btn btn-xs btn-accent" data-action="goto-key-chapter" data-chapter="${escapeHtml(ch.id)}" type="button">⭐ 重点题(${cs.keyCount})</button>` : ""}
                </div>
              </div>
            `;
          })
          .join("");

        const dayPct = dayTotal > 0 ? Math.round((dayMastered / dayTotal) * 100) : 0;
        const planGoal = plan.goal || plan.focus || "";
        const hoursBadge = plan.estimatedHours ? `<span class="badge badge-type">预计 ${escapeHtml(plan.estimatedHours)}h</span>` : "";
        const tipsHtml =
          Array.isArray(plan.tips) && plan.tips.length > 0
            ? `<div class="sprint-tips"><strong>💡 冲刺建议</strong><ul>${plan.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul></div>`
            : "";

        return `
          <article class="sprint-card day-${escapeHtml(plan.day)}">
            <div class="sprint-top">
              <span class="sprint-day-tag">DAY ${escapeHtml(plan.day)}</span>
              <div style="display:flex;gap:6px;align-items:center;">${hoursBadge}<span class="badge badge-medium">进度 ${dayPct}%</span></div>
            </div>
            <h3>${escapeHtml(plan.title)}</h3>
            <p class="sprint-goal">${escapeHtml(planGoal)}</p>
            <div class="sprint-chapter-list">${chaptersHtml || '<p class="muted">本天安排章节待导入</p>'}</div>
            ${tipsHtml}
          </article>
        `;
      })
      .join("");

    $main.innerHTML = `
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">✚ 期末冲刺模式 · 剩余 ${escapeHtml(meta.examCountdownDays)} 天</div>
          <h1>${escapeHtml(meta.title)}</h1>
          <p class="hero-desc">按「速查知识点 → 精刷重点母题 → 全题库扫盲与模拟自测」三步推进，把厚教材浓缩成考场直接能拿分的得分点。</p>
          <div class="hero-cta-row">
            <button class="btn btn-lg btn-hero-main" data-action="continue-last" type="button">
              ${hasLast ? `▶ 继续上次刷题（${escapeHtml(lastQ.chapterShort)} 第${escapeHtml(lastQ.number)}题）` : "▶ 开始刷第一题"}
            </button>
            <button class="btn btn-lg btn-hero-ghost" data-action="switch-view" data-view="key" type="button">⭐ 精刷典型重点题</button>
            <button class="btn btn-lg btn-hero-ghost" data-action="open-exam-modal" type="button">📝 开启模拟自测</button>
          </div>
        </div>
        <div class="hero-progress-box">
          <div class="hero-progress-top">
            <strong>${stats.pct}%</strong>
            <span>已刷 ${stats.done} / ${stats.total} 题</span>
          </div>
          <div class="hero-bar"><i style="width:${stats.pct}%"></i></div>
          <p class="hero-progress-sub">已掌握 ${stats.mastered} 题 · 客观题正确率 ${stats.objDone > 0 ? stats.accuracy + "%" : "暂无记录"}</p>
        </div>
      </section>

      <section class="stats-grid" aria-label="学习统计">
        <div class="stat-card">
          <div class="stat-icon">📚</div>
          <div><strong>${stats.total}</strong><small>全书总题数（${meta.totalChapters}章）</small></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">✓</div>
          <div><strong>${stats.done}</strong><small>已刷题数（掌握 ${stats.mastered}）</small></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon">🎯</div>
          <div><strong>${stats.objDone > 0 ? stats.accuracy + "%" : "—"}</strong><small>客观题正确率</small></div>
        </div>
        <button class="stat-card is-clickable" data-action="goto-wrong-book" type="button" title="点击进入错题本刷题">
          <div class="stat-icon red">!</div>
          <div><strong>${stats.wrongCount}</strong><small>错题本（点击直达 →）</small></div>
        </button>
        <button class="stat-card is-clickable" data-action="goto-favorites" type="button" title="点击进入收藏夹">
          <div class="stat-icon amber">★</div>
          <div><strong>${stats.favCount}</strong><small>收藏夹（点击直达 →）</small></div>
        </button>
      </section>

      <div class="section-header">
        <h2>3 天冲刺节奏表</h2>
        <span class="section-sub">按天拆分章节目标，支持一键直达速查与刷题</span>
        <span class="section-line"></span>
      </div>

      <section class="sprint-grid">${sprintCardsHtml}</section>

      <section class="card sync-bar">
        <div class="sync-info">
          <h3>电脑 / 平板学习进度同步与管理</h3>
          <p>刷题记录、错题本、收藏夹均自动保存在本地浏览器；可导出 JSON 文件在平板和电脑间互导。</p>
        </div>
        <div class="sync-actions">
          <button class="btn" data-action="export-progress" type="button">⬇ 导出进度 JSON</button>
          <button class="btn" data-action="import-progress" type="button">⬆ 导入进度 JSON</button>
          <button class="btn btn-danger" data-action="ask-reset-progress" type="button">↺ 重置全部进度</button>
        </div>
      </section>
    `;
  }

  /* -------------------- 视图 2：知识点与重难点速查区 -------------------- */
  function renderStudyView() {
    if (normalizedChapters.length === 0) {
      $main.innerHTML = `<div class="empty-state"><div class="empty-icon">📖</div><h2>暂无章节数据</h2><p>请确认 data/site_data.js 已加载。</p></div>`;
      return;
    }

    const ch = chapterMap.get(ui.studyChapterId) || normalizedChapters[0];
    const chStats = getChapterStats(ch.id);
    const wMeta = WEIGHT_META[ch.weight] || WEIGHT_META.medium;
    const termQuestions = ch.questions.filter((q) => q.type === "TERM");

    const sidebarHtml = normalizedChapters
      .map((item) => {
        const st = getChapterStats(item.id);
        const wm = WEIGHT_META[item.weight] || WEIGHT_META.medium;
        return `
          <button class="chapter-nav-btn ${item.id === ch.id ? "active" : ""}" data-action="select-study-chapter" data-chapter="${escapeHtml(item.id)}" type="button">
            <div class="chapter-nav-top">
              <span>${escapeHtml(item.shortTitle)}</span>
              <span class="badge ${wm.cls}">${wm.label}</span>
            </div>
            <div class="chapter-nav-sub">
              <span>Day ${escapeHtml(item.sprintDay)} · P${escapeHtml(item.pages || "—")}</span>
              <span>${st.mastered}/${st.total} 掌握</span>
            </div>
          </button>
        `;
      })
      .join("");

    // 1. 内容提要
    const summaryHtml =
      ch.summary.length > 0
        ? `
          <section class="card study-section-card">
            <div class="study-section-head">
              <span class="study-section-icon">📌</span>
              <h2>内容提要（小白先看这里搭骨架）</h2>
              <div class="section-right">共 ${ch.summary.length} 个核心模块</div>
            </div>
            <div class="summary-grid">
              ${ch.summary
                .map(
                  (blk) => `
                  <div class="summary-box">
                    <h3>${escapeHtml(blk.heading)}</h3>
                    <ul>${(blk.points || []).map((pt) => `<li>${formatInlineBr(pt)}</li>`).join("")}</ul>
                  </div>
                `
                )
                .join("")}
            </div>
          </section>
        `
        : "";

    // 2. 重难点与口诀
    const kdHtml =
      ch.keyDifficulties.length > 0
        ? `
          <section class="card study-section-card">
            <div class="study-section-head">
              <span class="study-section-icon">🔥</span>
              <h2>重难点解析与记忆口诀</h2>
              <div class="section-right">按重点 / 难点 / 易混对比 / 口诀速记分类</div>
            </div>
            <div class="kd-grid">
              ${ch.keyDifficulties
                .map((kd) => {
                  const typeName = kd.type || "重点";
                  return `
                    <article class="kd-card">
                      <div class="kd-card-head">
                        <span class="badge kd-badge-${escapeHtml(typeName)}">${escapeHtml(typeName)}</span>
                        <h3>${escapeHtml(kd.title)}</h3>
                      </div>
                      <div class="kd-content">${formatMultiline(kd.content)}</div>
                      ${kd.mnemonic ? `<div class="mnemonic-box"><strong>💡 速记口诀</strong>${formatInlineBr(kd.mnemonic)}</div>` : ""}
                    </article>
                  `;
                })
                .join("")}
            </div>
          </section>
        `
        : "";

    // 3. 速查对比表
    const tablesHtml =
      ch.quickTables.length > 0
        ? `
          <section class="card study-section-card">
            <div class="study-section-head">
              <span class="study-section-icon">📊</span>
              <h2>高频速查对比表</h2>
              <div class="section-right">考前 1 分钟扫一眼防混淆</div>
            </div>
            ${ch.quickTables
              .map(
                (tbl) => `
                <div class="quick-table-block">
                  <h3 class="quick-table-title">${escapeHtml(tbl.title)}</h3>
                  <div class="table-wrap">
                    <table class="quick-table">
                      <thead>
                        <tr>${(tbl.headers || []).map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>
                      </thead>
                      <tbody>
                        ${(tbl.rows || [])
                          .map((row) => `<tr>${row.map((cell) => `<td>${formatInlineBr(cell)}</td>`).join("")}</tr>`)
                          .join("")}
                      </tbody>
                    </table>
                  </div>
                </div>
              `
              )
              .join("")}
          </section>
        `
        : "";

    // 4. 本章名词解释速背卡（Flashcard）
    const flashcardsHtml =
      termQuestions.length > 0
        ? `
          <section class="card study-section-card">
            <div class="study-section-head">
              <span class="study-section-icon">🃏</span>
              <h2>本章名词解释速背卡（点击翻面背诵）</h2>
              <div class="section-right">
                <button class="btn btn-xs" data-action="flash-all-open" data-chapter="${escapeHtml(ch.id)}" type="button">全部翻开</button>
                <button class="btn btn-xs" data-action="flash-all-close" data-chapter="${escapeHtml(ch.id)}" type="button">全部合上</button>
              </div>
            </div>
            <div class="flashcard-grid">
              ${termQuestions
                .map((q) => {
                  const flipped = runtime.flippedFlashcards.has(q.id);
                  const rec = progress.records[q.id];
                  const statusBadge =
                    rec && rec.status === "correct"
                      ? `<span class="badge badge-success">✓ 已记住</span>`
                      : rec && rec.status === "wrong"
                      ? `<span class="badge badge-danger">待重背</span>`
                      : `<span class="badge">未背</span>`;
                  return `
                    <div class="flashcard ${flipped ? "is-flipped" : ""}" data-action="toggle-flashcard" data-qid="${escapeHtml(q.id)}" tabindex="0" role="button" aria-expanded="${flipped}">
                      <div>
                        <div class="flashcard-actions">
                          <span class="badge badge-type">名词解释 · 第${escapeHtml(q.number)}题</span>
                          ${statusBadge}
                        </div>
                        <div class="flashcard-front-term">${escapeHtml(q.stem)}</div>
                        ${!flipped ? `<div class="flashcard-tap-hint">👆 先自己口头复述一遍，再点击卡片查看标准定义与得分点</div>` : ""}
                      </div>
                      ${
                        flipped
                          ? `
                            <div class="flashcard-back">
                              <div><strong>标准答案：</strong>${formatMultiline(q.answer)}</div>
                              ${q.explanation ? `<div class="fc-explain">${formatMultiline(q.explanation)}</div>` : ""}
                              ${q.memoryTip ? `<div class="mnemonic-box" style="margin-top:8px;"><strong>💡 口诀</strong>${formatInlineBr(q.memoryTip)}</div>` : ""}
                            </div>
                            <div class="flashcard-actions">
                              <button class="btn btn-xs btn-success" data-action="flash-rate" data-qid="${escapeHtml(q.id)}" data-rate="correct" type="button">✓ 已记住</button>
                              <button class="btn btn-xs btn-danger" data-action="flash-rate" data-qid="${escapeHtml(q.id)}" data-rate="wrong" type="button">✗ 记不住（进错题本）</button>
                            </div>
                          `
                          : ""
                      }
                    </div>
                  `;
                })
                .join("")}
            </div>
          </section>
        `
        : "";

    $main.innerHTML = `
      <div class="study-layout">
        <aside class="chapter-sidebar" aria-label="章节目录">
          <div class="sidebar-label">
            <span>章节目录</span>
            <span>${normalizedChapters.length} 章</span>
          </div>
          <div class="chapter-nav-list">${sidebarHtml}</div>
        </aside>

        <div class="study-main">
          <section class="card chapter-banner">
            <div>
              <div class="chapter-banner-meta">
                <span class="badge ${wMeta.cls}">${wMeta.label}</span>
                <span class="badge badge-type">Day ${escapeHtml(ch.sprintDay)} 冲刺</span>
                ${ch.pages ? `<span>教材/习题册第 ${escapeHtml(ch.pages)} 页</span>` : ""}
                <span>本章共 ${chStats.total} 题 · 已掌握 ${chStats.mastered} 题</span>
              </div>
              <h1>${escapeHtml(ch.title)}</h1>
            </div>
            <div class="chapter-banner-actions">
              ${chStats.keyCount > 0 ? `<button class="btn btn-accent" data-action="goto-key-chapter" data-chapter="${escapeHtml(ch.id)}" type="button">⭐ 刷本章重点题 (${chStats.keyCount})</button>` : ""}
              <button class="btn btn-primary" data-action="goto-bank-chapter" data-chapter="${escapeHtml(ch.id)}" type="button">✏️ 刷本章全部题</button>
              <button class="btn" data-action="quick-chapter-exam" data-chapter="${escapeHtml(ch.id)}" type="button">📝 本章全真小测</button>
            </div>
          </section>

          ${summaryHtml}
          ${kdHtml}
          ${tablesHtml}
          ${flashcardsHtml}
        </div>
      </div>
    `;
  }

  /* -------------------- 视图 3 & 4：题库筛选 + 双栏刷题工作区 -------------------- */
  function getFilteredQuestions(viewKey) {
    const f = ui.filters[viewKey];
    const kw = (f.search || "").trim().toLowerCase();

    return allQuestions.filter((q) => {
      if (viewKey === "key" && !q.isKey) return false;
      if (f.chapter !== "ALL" && q.chapterId !== f.chapter) return false;
      if (!matchesTypeFilter(q, f.type)) return false;

      if (f.status !== "ALL") {
        const rec = progress.records[q.id];
        if (f.status === "unanswered" && rec) return false;
        if (f.status === "wrong" && !isInWrongBook(q.id)) return false;
        if (f.status === "fav" && !isFavorite(q.id)) return false;
        if (f.status === "fuzzy" && (!rec || rec.status !== "fuzzy")) return false;
        if (f.status === "mastered" && (!rec || rec.status !== "correct")) return false;
      }

      if (kw) {
        const haystack = [
          q.stem,
          q.groupStem,
          q.answer,
          q.explanation,
          q.memoryTip,
          q.chapterTitle,
          q.typeLabel,
          ...(q.options || []).map((o) => o.text)
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }

  function renderFilterBar(viewKey, listCount) {
    const f = ui.filters[viewKey];
    const isKeyView = viewKey === "key";
    const activeSummaryParts = [];
    if (f.chapter !== "ALL") {
      const ch = chapterMap.get(f.chapter);
      if (ch) activeSummaryParts.push(ch.shortTitle);
    }
    if (f.type !== "ALL") {
      const tf = TYPE_FILTERS.find((t) => t.value === f.type);
      activeSummaryParts.push(tf ? tf.label : f.type);
    }
    if (f.status !== "ALL") {
      const sf = STATUS_FILTERS.find((s) => s.value === f.status);
      activeSummaryParts.push(sf ? sf.label : f.status);
    }
    if (f.search.trim()) activeSummaryParts.push(`“${f.search.trim()}”`);

    const summaryText = activeSummaryParts.length > 0 ? activeSummaryParts.join(" · ") : isKeyView ? "全书高频重点题" : "全书全部题目";

    return `
      <section class="card filter-bar-card ${ui.filterCollapsed ? "is-collapsed" : ""}" id="filterBarCard">
        <div class="filter-bar-head">
          <span class="filter-bar-title">
            ${isKeyView ? "⭐ 典型重点题（母题精刷）" : "📚 全部综合题库"}
          </span>
          <span class="filter-summary-pill">${escapeHtml(summaryText)} · 共 ${listCount} 题</span>

          <div class="filter-head-right">
            <div class="segmented" role="group" aria-label="刷题或背题模式">
              <button class="${ui.mode === "practice" ? "active" : ""}" data-action="set-mode" data-mode="practice" type="button">✏️ 刷题模式</button>
              <button class="${ui.mode === "recite" ? "active" : ""}" data-action="set-mode" data-mode="recite" type="button">👁 背题模式</button>
            </div>
            ${!isKeyView ? `<button class="btn btn-sm btn-primary" data-action="open-exam-modal" type="button">📝 模拟自测</button>` : ""}
            <button class="btn btn-ghost btn-sm" data-action="toggle-filter-collapse" type="button" aria-expanded="${!ui.filterCollapsed}">
              ${ui.filterCollapsed ? "▼ 展开筛选" : "▲ 收起筛选"}
            </button>
          </div>
        </div>

        <div class="filter-bar-body">
          <label class="filter-field">
            <span>按章节</span>
            <select data-filter="chapter" data-view-key="${viewKey}">
              <option value="ALL">全部章节 (${normalizedChapters.length})</option>
              ${normalizedChapters
                .map((ch) => `<option value="${escapeHtml(ch.id)}" ${f.chapter === ch.id ? "selected" : ""}>${escapeHtml(ch.title)}</option>`)
                .join("")}
            </select>
          </label>

          <label class="filter-field">
            <span>按题型</span>
            <select data-filter="type" data-view-key="${viewKey}">
              ${TYPE_FILTERS.map((t) => `<option value="${t.value}" ${f.type === t.value ? "selected" : ""}>${t.label}</option>`).join("")}
            </select>
          </label>

          <label class="filter-field">
            <span>按学习状态</span>
            <select data-filter="status" data-view-key="${viewKey}">
              ${STATUS_FILTERS.map((s) => `<option value="${s.value}" ${f.status === s.value ? "selected" : ""}>${s.label}</option>`).join("")}
            </select>
          </label>

          <label class="filter-field search-field">
            <span>关键词搜索（题干 / 选项 / 解析）</span>
            <input type="search" data-filter="search" data-view-key="${viewKey}" value="${escapeHtml(f.search)}" placeholder="输入关键词，如：主诉、叩诊、过清音、主观资料...">
          </label>

          <button class="btn btn-sm" data-action="reset-filters" data-view-key="${viewKey}" type="button">重置筛选</button>
        </div>
      </section>
    `;
  }

  function renderPracticeView(viewKey) {
    if (viewKey === "bank" && runtime.exam) {
      renderExamView();
      return;
    }

    const list = getFilteredQuestions(viewKey);
    const filterHtml = renderFilterBar(viewKey, list.length);

    if (list.length === 0) {
      $main.innerHTML = `
        ${filterHtml}
        <div class="empty-state">
          <div class="empty-icon">🔍</div>
          <h2>当前筛选条件下没有题目</h2>
          <p>可以尝试清空搜索词、切换章节，或点击下方按钮重置筛选条件。</p>
          <button class="btn btn-primary" data-action="reset-filters" data-view-key="${viewKey}" type="button">重置全部筛选</button>
        </div>
      `;
      return;
    }

    let currentIdx = list.findIndex((q) => q.id === ui.activeQuestionId[viewKey]);
    if (currentIdx < 0) {
      currentIdx = 0;
      ui.activeQuestionId[viewKey] = list[0].id;
    }
    const q = list[currentIdx];
    const rec = progress.records[q.id] || null;
    const subjective = isSubjective(q);
    const multi = isMultipleChoice(q);
    const inRecite = ui.mode === "recite";
    const isAnswered = Boolean(rec);
    const showAnswerPanel = inRecite || isAnswered || runtime.revealedIds.has(q.id);

    // 左侧题号导航列表
    const navItemsHtml = list
      .map((item, idx) => {
        const r = progress.records[item.id];
        const dotCls = r ? r.status : "";
        const favMark = isFavorite(item.id) ? "★" : "";
        const wrongMark = isInWrongBook(item.id) ? "错" : "";
        return `
          <button class="q-nav-item ${item.id === q.id ? "active" : ""}" data-action="select-question" data-view-key="${viewKey}" data-qid="${escapeHtml(item.id)}" type="button">
            <span class="q-status-dot ${dotCls}" title="${r ? r.status : "未做"}"></span>
            <span class="q-nav-num">${idx + 1}</span>
            <div class="q-nav-body">
              <div class="q-nav-stem">${escapeHtml(item.stem)}</div>
              <div class="q-nav-tags">
                <span>${escapeHtml(item.type)}</span>
                ${item.isKey ? `<span style="color:var(--accent)">重点</span>` : ""}
                ${favMark ? `<span style="color:var(--accent)">${favMark}</span>` : ""}
                ${wrongMark ? `<span style="color:var(--danger)">${wrongMark}</span>` : ""}
              </div>
            </div>
          </button>
        `;
      })
      .join("");

    // 右侧固定上半部：题干 + 选项/主观题按钮
    const correctKeys = normalizeAnswerKey(q.answer);
    const userKeys = rec ? normalizeAnswerKey(rec.userAnswer) : "";
    const draftSet = runtime.multiDraft[q.id] || new Set();

    let interactionHtml = "";
    if (!subjective) {
      const locked = isAnswered || inRecite;
      const optionsHtml = q.options
        .map((opt) => {
          const k = String(opt.key || "").toUpperCase();
          let cls = "option-btn";
          let mark = "";

          if (locked) {
            cls += " is-locked";
            const isRightOpt = correctKeys.includes(k);
            const isPicked = userKeys.includes(k);
            if (isRightOpt && (isPicked || inRecite)) {
              cls += " is-correct";
              mark = "✓ 正确";
            } else if (isRightOpt && !isPicked) {
              cls += multi ? " is-missed" : " is-correct";
              mark = multi ? "漏选" : "✓ 正解";
            } else if (!isRightOpt && isPicked) {
              cls += " is-wrong";
              mark = "✗ 误选";
            }
          } else if (multi && draftSet.has(k)) {
            cls += " is-selected";
            mark = "已选";
          }

          return `
            <button class="${cls}" data-action="pick-option" data-qid="${escapeHtml(q.id)}" data-key="${escapeHtml(k)}" type="button" ${locked ? "disabled" : ""}>
              <span class="option-key">${escapeHtml(k)}</span>
              <span class="option-text">${formatInlineBr(opt.text)}</span>
              ${mark ? `<span class="option-mark">${mark}</span>` : ""}
            </button>
          `;
        })
        .join("");

      const multiSubmitHtml =
        multi && !locked
          ? `<div class="stem-action-row">
               <button class="btn btn-primary" data-action="submit-multi" data-qid="${escapeHtml(q.id)}" type="button" ${draftSet.size === 0 ? "disabled" : ""}>提交多选答案（已选 ${draftSet.size} 项）</button>
               <span style="font-size:12.5px;color:var(--muted)">可勾选多项后点击提交，或按 Enter 提交</span>
             </div>`
          : "";

      interactionHtml = `<div class="options-list">${optionsHtml}</div>${multiSubmitHtml}`;
    } else {
      interactionHtml = `
        <div class="subjective-hint-box">
          <span>💡 主观题：先在脑中或纸上列出核心得分点，再点击展开核对参考答案并自评掌握度。</span>
          ${
            !inRecite
              ? `<button class="btn btn-sm ${showAnswerPanel ? "" : "btn-primary"}" data-action="toggle-reveal" data-qid="${escapeHtml(q.id)}" type="button">
                   ${showAnswerPanel ? "隐藏参考答案" : "👁 显示参考答案与解析（Space）"}
                 </button>`
              : `<span class="badge badge-medium">背题模式已自动展开</span>`
          }
        </div>
      `;
    }

    // 右侧下半部：独立可滚动的长答案与解析区
    let answerScrollHtml = "";
    if (!showAnswerPanel) {
      answerScrollHtml = `
        <div class="answer-empty-placeholder">
          <span>${subjective ? "📝 点击上方「显示参考答案与解析」或按 Space 键查看" : "👆 请在上方选择答案，提交后此处将独立滚动展示标准答案、大白话解析与口诀"}</span>
        </div>
      `;
    } else {
      let stripHtml = "";
      if (inRecite && !isAnswered) {
        stripHtml = `<div class="result-strip neutral"><span>👁 背题模式</span><span>参考答案：${subjective ? "见下方" : escapeHtml(q.answer)}</span></div>`;
      } else if (!subjective && rec) {
        const isOk = rec.status === "correct";
        stripHtml = `
          <div class="result-strip ${isOk ? "correct" : "wrong"}">
            <span>${isOk ? "✓ 回答正确！" : `✗ 回答有误（你选了 ${escapeHtml(rec.userAnswer || "—")}）`}</span>
            <span>标准答案：<strong>${escapeHtml(q.answer)}</strong></span>
            <div class="strip-right">
              ${isOk && isInWrongBook(q.id) ? `<button class="btn btn-xs btn-success" data-action="remove-wrong" data-qid="${escapeHtml(q.id)}" type="button">✓ 移出错题本</button>` : ""}
              <button class="btn btn-xs" data-action="redo-question" data-qid="${escapeHtml(q.id)}" type="button">↺ 重做本题</button>
            </div>
          </div>
        `;
      } else if (subjective && rec) {
        const mapLabel = { correct: "✓ 已自评：已掌握", fuzzy: "⚠ 已自评：有点模糊", wrong: "✗ 已自评：不会（已进错题本）" };
        const stripCls = rec.status === "correct" ? "correct" : rec.status === "wrong" ? "wrong" : "neutral";
        stripHtml = `
          <div class="result-strip ${stripCls}">
            <span>${mapLabel[rec.status] || "已记录"}</span>
            <div class="strip-right">
              ${rec.status === "correct" && isInWrongBook(q.id) ? `<button class="btn btn-xs btn-success" data-action="remove-wrong" data-qid="${escapeHtml(q.id)}" type="button">✓ 移出错题本</button>` : ""}
            </div>
          </div>
        `;
      }

      const selfRateHtml = subjective
        ? `
          <div class="self-rate-box">
            <p>对照上方参考答案，给自己打个掌握度标签（自动计入学习进度与错题本）：</p>
            <div class="self-rate-btns">
              <button class="btn btn-success ${rec && rec.status === "correct" ? "is-active-rate" : ""}" data-action="rate-subjective" data-qid="${escapeHtml(q.id)}" data-rate="correct" type="button">✓ 已掌握</button>
              <button class="btn btn-accent ${rec && rec.status === "fuzzy" ? "is-active-rate" : ""}" data-action="rate-subjective" data-qid="${escapeHtml(q.id)}" data-rate="fuzzy" type="button">⚠ 有点模糊</button>
              <button class="btn btn-danger ${rec && rec.status === "wrong" ? "is-active-rate" : ""}" data-action="rate-subjective" data-qid="${escapeHtml(q.id)}" data-rate="wrong" type="button">✗ 不会（进错题本）</button>
            </div>
          </div>
        `
        : "";

      answerScrollHtml = `
        ${stripHtml}
        <div class="ans-section">
          <h4>标准答案</h4>
          <div class="ans-body">${formatMultiline(q.answer)}</div>
        </div>
        ${
          q.explanation
            ? `<div class="ans-section"><h4>大白话逐项解析</h4><div class="ans-body">${formatMultiline(q.explanation)}</div></div>`
            : ""
        }
        ${
          q.memoryTip
            ? `<div class="ans-section"><div class="mnemonic-box"><strong>💡 速记口诀</strong>${formatInlineBr(q.memoryTip)}</div></div>`
            : ""
        }
        ${selfRateHtml}
      `;
    }

    $main.innerHTML = `
      ${filterHtml}
      <div class="practice-shell ${ui.filterCollapsed ? "filters-collapsed" : ""}">
        <aside class="card q-list-panel" aria-label="题目导航列表">
          <div class="q-list-head">
            <h3>题目列表</h3>
            <span>第 ${currentIdx + 1} / ${list.length} 题</span>
          </div>
          <div class="q-list-scroll" id="qListScroll">${navItemsHtml}</div>
          <div class="q-list-legend">
            <span><i style="background:var(--success)"></i>掌握</span>
            <span><i style="background:var(--danger)"></i>错题</span>
            <span><i style="background:var(--accent)"></i>模糊</span>
            <span><i style="background:#cbd8d4"></i>未做</span>
          </div>
        </aside>

        <section class="card q-workspace" aria-label="做题工作区">
          <div class="q-stem-fixed" id="qStemFixed">
            <div class="q-topline">
              <span class="badge badge-type">${escapeHtml(q.typeLabel)}</span>
              <span class="badge">${escapeHtml(q.chapterShort)} · 第${escapeHtml(q.number)}题</span>
              ${q.isKey ? `<span class="badge badge-key">⭐ 重点母题</span>` : ""}
              ${q.sourcePage ? `<span style="font-size:12px;color:var(--muted)">P${escapeHtml(q.sourcePage)}</span>` : ""}

              <div class="q-topline-tools">
                <button class="tool-btn ${isFavorite(q.id) ? "is-fav" : ""}" data-action="toggle-fav" data-qid="${escapeHtml(q.id)}" type="button" title="快捷键 S">
                  ${isFavorite(q.id) ? "★ 已收藏" : "☆ 收藏"}
                </button>
                <button class="tool-btn ${isInWrongBook(q.id) ? "is-wrong" : ""}" data-action="toggle-wrong" data-qid="${escapeHtml(q.id)}" type="button">
                  ${isInWrongBook(q.id) ? "✕ 移出错题本" : "+ 加入错题本"}
                </button>
              </div>
            </div>

            ${q.groupStem ? `<div class="group-stem-box"><strong>共用题干 / 共用备选答案</strong>${formatInlineBr(q.groupStem)}</div>` : ""}
            <div class="q-stem-text">${formatInlineBr(q.stem)}</div>
            ${interactionHtml}
          </div>

          <div class="q-answer-scroll" id="qAnswerScroll">
            ${answerScrollHtml}
          </div>

          <div class="q-footer-nav">
            <button class="btn" data-action="step-question" data-view-key="${viewKey}" data-delta="-1" type="button" ${currentIdx <= 0 ? "disabled" : ""}>← 上一题</button>
            <div class="kbd-hints">
              <span><kbd>←</kbd><kbd>→</kbd>切题</span>
              <span><kbd>A-E</kbd>/<kbd>1-5</kbd>选选项</span>
              <span><kbd>Space</kbd>显隐答案</span>
              <span><kbd>S</kbd>收藏</span>
            </div>
            <button class="btn btn-primary" data-action="step-question" data-view-key="${viewKey}" data-delta="1" type="button" ${currentIdx >= list.length - 1 ? "disabled" : ""}>下一题 →</button>
          </div>
        </section>
      </div>
    `;

    // 确保左侧当前题号滚入可视区
    const activeNav = $main.querySelector(".q-nav-item.active");
    if (activeNav && typeof activeNav.scrollIntoView === "function") {
      activeNav.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  /* -------------------- 模拟自测模式（抽卷 / 倒计时 / 交卷 / 复盘） -------------------- */
  function openExamSetupDialog(presetChapterId = "") {
    const chOptions = normalizedChapters
      .map((ch) => `<option value="${escapeHtml(ch.id)}" ${ch.id === presetChapterId ? "selected" : ""}>${escapeHtml(ch.title)}（共 ${ch.questions.length} 题）</option>`)
      .join("");

    openDialog(`
      <div class="dialog-head">
        <h2 id="dialogTitle">📝 模拟自测抽卷设置</h2>
        <button class="btn btn-ghost btn-xs" data-action="close-dialog" type="button">✕</button>
      </div>
      <div class="dialog-body">
        <div class="exam-option-card">
          <h3>方式一：全书随机抽卷</h3>
          <p>从全书题库中随机抽取题目，模拟期末考场限时作答，统一交卷评分。</p>
          <div class="form-row">
            <label class="filter-field">
              <span>抽题数量</span>
              <select id="examRandCount">
                <option value="15">15 题（快速小测）</option>
                <option value="30" selected>30 题（标准冲刺）</option>
                <option value="50">50 题（全真模拟）</option>
              </select>
            </label>
            <label class="filter-field">
              <span>题型范围</span>
              <select id="examRandScope">
                <option value="all">全部题型（含主观题）</option>
                <option value="obj">仅客观题（自动判分）</option>
              </select>
            </label>
            <label class="filter-field">
              <span>限时（分钟）</span>
              <select id="examRandMinutes">
                <option value="15">15 分钟</option>
                <option value="30" selected>30 分钟</option>
                <option value="45">45 分钟</option>
              </select>
            </label>
            <button class="btn btn-primary" data-action="start-exam" data-exam-type="random" type="button">开始全书抽卷</button>
          </div>
        </div>

        <div class="exam-option-card">
          <h3>方式二：指定章节全真小测</h3>
          <p>针对薄弱章节集中验收，测试本章所有题目或客观题掌握情况。</p>
          <div class="form-row">
            <label class="filter-field" style="flex:1;min-width:200px;">
              <span>选择章节</span>
              <select id="examChapterSelect">${chOptions}</select>
            </label>
            <label class="filter-field">
              <span>题型范围</span>
              <select id="examChapterScope">
                <option value="all">本章全部题型</option>
                <option value="obj">仅本章客观题</option>
              </select>
            </label>
            <button class="btn btn-primary" data-action="start-exam" data-exam-type="chapter" type="button">开始章节小测</button>
          </div>
        </div>
      </div>
      <div class="dialog-foot">
        <button class="btn" data-action="close-dialog" type="button">取消</button>
      </div>
    `);
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function startExam({ title, questions, minutes }) {
    if (!questions || questions.length === 0) {
      showToast("该条件下没有可用于抽卷的题目");
      return;
    }
    stopExamTimer();
    runtime.exam = {
      title,
      questions,
      currentIndex: 0,
      answers: {}, // qId -> string (for obj: "A"/"ABC", for subj: user text)
      submitted: false,
      onlyWrongReview: false,
      totalSeconds: minutes * 60,
      remainingSeconds: minutes * 60,
      startedAt: Date.now(),
      finishedAt: null,
      timerId: null
    };
    runtime.exam.timerId = setInterval(() => {
      if (!runtime.exam || runtime.exam.submitted) {
        stopExamTimer();
        return;
      }
      runtime.exam.remainingSeconds -= 1;
      const el = document.getElementById("examTimerDisplay");
      if (el) {
        el.textContent = formatClock(runtime.exam.remainingSeconds);
        el.classList.toggle("is-urgent", runtime.exam.remainingSeconds <= 180);
      }
      if (runtime.exam.remainingSeconds <= 0) {
        submitExam(true);
      }
    }, 1000);

    closeDialog();
    ui.view = "bank";
    saveUi();
    render();
  }

  function stopExamTimer() {
    if (runtime.exam && runtime.exam.timerId) {
      clearInterval(runtime.exam.timerId);
      runtime.exam.timerId = null;
    }
  }

  function formatClock(totalSec) {
    const s = Math.max(0, totalSec);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }

  function evaluateExam(exam) {
    let objTotal = 0;
    let objCorrect = 0;
    let subjTotal = 0;
    const wrongObjIds = [];

    exam.questions.forEach((q) => {
      if (isSubjective(q)) {
        subjTotal += 1;
      } else {
        objTotal += 1;
        const userAns = normalizeAnswerKey(exam.answers[q.id] || "");
        const stdAns = normalizeAnswerKey(q.answer);
        if (userAns && userAns === stdAns) {
          objCorrect += 1;
        } else {
          wrongObjIds.push(q.id);
        }
      }
    });

    const score = objTotal > 0 ? Math.round((objCorrect / objTotal) * 100) : 100;
    const elapsedSec = exam.finishedAt ? Math.max(1, Math.round((exam.finishedAt - exam.startedAt) / 1000)) : 0;
    return { objTotal, objCorrect, subjTotal, wrongObjIds, score, elapsedSec };
  }

  function submitExam(autoByTimeout = false) {
    if (!runtime.exam || runtime.exam.submitted) return;
    stopExamTimer();
    runtime.exam.submitted = true;
    runtime.exam.finishedAt = Date.now();
    runtime.exam.currentIndex = 0;

    // 同步客观题作答记录到学习进度（错题自动入错题本）
    runtime.exam.questions.forEach((q) => {
      if (!isSubjective(q)) {
        const u = normalizeAnswerKey(runtime.exam.answers[q.id] || "");
        if (u) {
          const ok = u === normalizeAnswerKey(q.answer);
          recordAnswer(q.id, ok ? "correct" : "wrong", u);
        }
      }
    });

    showToast(autoByTimeout ? "时间到，已自动交卷！" : "已交卷，请查看成绩与解析");
    render();
  }

  function renderExamView() {
    const exam = runtime.exam;
    if (!exam) return;

    const answeredCount = exam.questions.filter((q) => Boolean((exam.answers[q.id] || "").trim())).length;
    const evalRes = exam.submitted ? evaluateExam(exam) : null;

    const displayList =
      exam.submitted && exam.onlyWrongReview
        ? exam.questions.filter((q) => !isSubjective(q) && evalRes.wrongObjIds.includes(q.id))
        : exam.questions;

    if (exam.currentIndex >= displayList.length) exam.currentIndex = 0;
    const q = displayList[exam.currentIndex] || exam.questions[0];

    const topbarHtml = `
      <div class="exam-topbar">
        <h2>📝 ${escapeHtml(exam.title)}</h2>
        <span class="exam-progress-text">已答 ${answeredCount} / ${exam.questions.length} 题</span>
        ${
          !exam.submitted
            ? `<span class="exam-timer ${exam.remainingSeconds <= 180 ? "is-urgent" : ""}" id="examTimerDisplay">${formatClock(exam.remainingSeconds)}</span>
               <button class="btn btn-sm btn-submit-exam" data-action="exam-submit" type="button">交卷评分</button>`
            : `<span class="exam-timer">已交卷</span>`
        }
        <button class="btn btn-sm" data-action="exam-exit" type="button">返回题库</button>
      </div>
    `;

    const summaryCardHtml = exam.submitted
      ? `
        <section class="card exam-summary-card">
          <div class="exam-score-circle">
            <strong>${evalRes.objTotal > 0 ? evalRes.score : "完"}</strong>
            <span>${evalRes.objTotal > 0 ? "客观题得分" : "主观题自测"}</span>
          </div>
          <div>
            <h2 style="margin-bottom:4px;">本次模拟自测完成！</h2>
            <div class="exam-metrics">
              <span>客观题：<strong>${evalRes.objCorrect} / ${evalRes.objTotal}</strong> 正确</span>
              <span>主观题：<strong>${evalRes.subjTotal}</strong> 题（请下方对照自评）</span>
              <span>用时：<strong>${formatClock(evalRes.elapsedSec)}</strong></span>
            </div>
          </div>
          <div class="sync-actions">
            ${
              evalRes.wrongObjIds.length > 0
                ? `<button class="btn btn-danger" data-action="exam-batch-wrong" type="button">+ 错题全部收入错题本 (${evalRes.wrongObjIds.length})</button>
                   <button class="btn ${exam.onlyWrongReview ? "btn-primary" : ""}" data-action="exam-toggle-wrong-only" type="button">${exam.onlyWrongReview ? "显示全部试题" : "仅看错题"}</button>`
                : `<span class="badge badge-success" style="font-size:13px;padding:6px 12px;">🎉 客观题全对！</span>`
            }
            <button class="btn" data-action="open-exam-modal" type="button">再抽一套</button>
          </div>
        </section>
      `
      : "";

    if (!q) {
      $main.innerHTML = `${topbarHtml}${summaryCardHtml}<div class="empty-state"><h2>没有需要复盘的错题</h2><button class="btn btn-primary" data-action="exam-toggle-wrong-only" type="button">查看全部试题</button></div>`;
      return;
    }

    const navHtml = displayList
      .map((item, idx) => {
        const uAns = (exam.answers[item.id] || "").trim();
        let dotCls = "";
        if (!exam.submitted) {
          dotCls = uAns ? "answered" : "";
        } else if (!isSubjective(item)) {
          dotCls = normalizeAnswerKey(uAns) === normalizeAnswerKey(item.answer) ? "correct" : "wrong";
        } else {
          dotCls = uAns ? "answered" : "";
        }
        return `
          <button class="q-nav-item ${idx === exam.currentIndex ? "active" : ""}" data-action="exam-select" data-idx="${idx}" type="button">
            <span class="q-status-dot ${dotCls}"></span>
            <span class="q-nav-num">${idx + 1}</span>
            <div class="q-nav-body">
              <div class="q-nav-stem">${escapeHtml(item.stem)}</div>
              <div class="q-nav-tags"><span>${escapeHtml(item.type)}</span></div>
            </div>
          </button>
        `;
      })
      .join("");

    const subjective = isSubjective(q);
    const multi = isMultipleChoice(q);
    const userAnsRaw = exam.answers[q.id] || "";
    const userKeys = normalizeAnswerKey(userAnsRaw);
    const stdKeys = normalizeAnswerKey(q.answer);

    let stemInteractionHtml = "";
    if (!subjective) {
      stemInteractionHtml = `<div class="options-list">${q.options
        .map((opt) => {
          const k = String(opt.key || "").toUpperCase();
          let cls = "option-btn";
          let mark = "";
          if (!exam.submitted) {
            if (userKeys.includes(k)) {
              cls += " is-selected";
              mark = "已选";
            }
          } else {
            cls += " is-locked";
            if (stdKeys.includes(k) && userKeys.includes(k)) {
              cls += " is-correct";
              mark = "✓ 正确";
            } else if (stdKeys.includes(k)) {
              cls += multi ? " is-missed" : " is-correct";
              mark = "✓ 正解";
            } else if (userKeys.includes(k)) {
              cls += " is-wrong";
              mark = "✗ 误选";
            }
          }
          return `
            <button class="${cls}" data-action="exam-pick" data-qid="${escapeHtml(q.id)}" data-key="${escapeHtml(k)}" type="button" ${exam.submitted ? "disabled" : ""}>
              <span class="option-key">${escapeHtml(k)}</span>
              <span class="option-text">${formatInlineBr(opt.text)}</span>
              ${mark ? `<span class="option-mark">${mark}</span>` : ""}
            </button>
          `;
        })
        .join("")}</div>`;
    } else {
      stemInteractionHtml = `
        <div>
          <label style="font-size:12.5px;color:var(--muted);display:block;margin-bottom:4px;">主观题草稿/作答要点（交卷后可对照参考答案自评）：</label>
          <textarea class="exam-subjective-note" data-action="exam-note" data-qid="${escapeHtml(q.id)}" ${exam.submitted ? "readonly" : ""} placeholder="在此输入关键词或答题思路...">${escapeHtml(userAnsRaw)}</textarea>
        </div>
      `;
    }

    const answerAreaHtml = !exam.submitted
      ? `<div class="answer-empty-placeholder"><span>⏱ 模拟自测进行中，统一交卷后可查看完整答案与大白话解析</span></div>`
      : `
        ${
          !subjective
            ? `<div class="result-strip ${userKeys === stdKeys ? "correct" : "wrong"}">
                 <span>${userKeys === stdKeys ? "✓ 本题答对" : `✗ 本题答错（你选：${escapeHtml(userKeys || "未作答")}）`}</span>
                 <span>标准答案：<strong>${escapeHtml(q.answer)}</strong></span>
               </div>`
            : `<div class="result-strip neutral"><span>📝 主观题复盘：请对照下方参考答案评估得分点</span></div>`
        }
        <div class="ans-section"><h4>标准答案</h4><div class="ans-body">${formatMultiline(q.answer)}</div></div>
        ${q.explanation ? `<div class="ans-section"><h4>大白话解析</h4><div class="ans-body">${formatMultiline(q.explanation)}</div></div>` : ""}
        ${q.memoryTip ? `<div class="ans-section"><div class="mnemonic-box"><strong>💡 速记口诀</strong>${formatInlineBr(q.memoryTip)}</div></div>` : ""}
      `;

    $main.innerHTML = `
      ${topbarHtml}
      ${summaryCardHtml}
      <div class="practice-shell">
        <aside class="card q-list-panel">
          <div class="q-list-head">
            <h3>答题卡</h3>
            <span>${exam.currentIndex + 1} / ${displayList.length}</span>
          </div>
          <div class="q-list-scroll">${navHtml}</div>
        </aside>

        <section class="card q-workspace">
          <div class="q-stem-fixed">
            <div class="q-topline">
              <span class="badge badge-type">${escapeHtml(q.typeLabel)}</span>
              <span class="badge">${escapeHtml(q.chapterShort)} · 第${escapeHtml(q.number)}题</span>
              ${multi && !exam.submitted ? `<span class="badge badge-info">多选题：可勾选多项</span>` : ""}
            </div>
            ${q.groupStem ? `<div class="group-stem-box"><strong>共用题干 / 备选答案</strong>${formatInlineBr(q.groupStem)}</div>` : ""}
            <div class="q-stem-text">${formatInlineBr(q.stem)}</div>
            ${stemInteractionHtml}
          </div>

          <div class="q-answer-scroll">${answerAreaHtml}</div>

          <div class="q-footer-nav">
            <button class="btn" data-action="exam-step" data-delta="-1" type="button" ${exam.currentIndex <= 0 ? "disabled" : ""}>← 上一题</button>
            <span style="font-size:13px;color:var(--muted)">第 ${exam.currentIndex + 1} / ${displayList.length} 题</span>
            <button class="btn btn-primary" data-action="exam-step" data-delta="1" type="button" ${exam.currentIndex >= displayList.length - 1 ? "disabled" : ""}>下一题 →</button>
          </div>
        </section>
      </div>
    `;
  }

  /* -------------------- 导出 / 导入 / 重置进度 -------------------- */
  function exportProgressJson() {
    const payload = {
      app: "health-assessment-sprint",
      version: 1,
      exportedAt: new Date().toISOString(),
      progress
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `健康评估复习进度_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("已导出学习进度 JSON 文件");
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = safeJsonParse(String(reader.result || ""), null);
      const imported = parsed && parsed.progress ? parsed.progress : parsed;
      if (!imported || typeof imported.records !== "object") {
        showToast("导入失败：JSON 格式不正确");
        return;
      }
      progress = Object.assign(defaultProgress(), {
        records: imported.records || {},
        wrongIds: Array.isArray(imported.wrongIds) ? imported.wrongIds : [],
        favoriteIds: Array.isArray(imported.favoriteIds) ? imported.favoriteIds : [],
        lastQuestionId: imported.lastQuestionId || "",
        lastView: imported.lastView || "bank"
      });
      saveProgress();
      showToast("学习进度导入成功！");
      render();
    };
    reader.readAsText(file, "utf-8");
  }

  /* -------------------- 主渲染入口 -------------------- */
  function render() {
    syncHeaderUI();
    if (ui.view === "dashboard") {
      renderDashboard();
    } else if (ui.view === "study") {
      renderStudyView();
    } else if (ui.view === "key") {
      renderPracticeView("key");
    } else {
      renderPracticeView("bank");
    }
  }

  /* -------------------- 全局事件委托 -------------------- */
  document.getElementById("brandHome").addEventListener("click", (e) => {
    e.preventDefault();
    setView("dashboard");
  });

  document.getElementById("headerCollapseBtn").addEventListener("click", () => {
    ui.headerCollapsed = true;
    saveUi();
    syncHeaderUI();
  });

  document.getElementById("headerExpandBtn").addEventListener("click", () => {
    ui.headerCollapsed = false;
    saveUi();
    syncHeaderUI();
  });

  document.querySelectorAll(".nav-tab, .mini-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      setView(btn.dataset.view);
    });
  });

  $importInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleImportFile(file);
    e.target.value = "";
  });

  // 弹窗内部点击
  $dialog.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === "close-dialog") {
      closeDialog();
    } else if (action === "confirm-reset-progress") {
      progress = defaultProgress();
      runtime.multiDraft = {};
      runtime.revealedIds.clear();
      saveProgress();
      closeDialog();
      showToast("已重置全部学习进度");
      render();
    } else if (action === "confirm-leave-exam") {
      stopExamTimer();
      runtime.exam = null;
      closeDialog();
      setView(btn.dataset.targetView || "dashboard");
    } else if (action === "start-exam") {
      const mode = btn.dataset.examType;
      if (mode === "random") {
        const count = Number(document.getElementById("examRandCount").value) || 30;
        const scope = document.getElementById("examRandScope").value;
        const minutes = Number(document.getElementById("examRandMinutes").value) || 30;
        let pool = scope === "obj" ? allQuestions.filter((q) => !isSubjective(q)) : allQuestions;
        pool = shuffleArray(pool).slice(0, count);
        startExam({ title: `全书随机模拟自测（${pool.length}题）`, questions: pool, minutes });
      } else if (mode === "chapter") {
        const chId = document.getElementById("examChapterSelect").value;
        const scope = document.getElementById("examChapterScope").value;
        const ch = chapterMap.get(chId);
        if (!ch) return;
        const pool = scope === "obj" ? ch.questions.filter((q) => !isSubjective(q)) : ch.questions.slice();
        const minutes = Math.max(10, Math.min(45, Math.ceil(pool.length * 1.2)));
        startExam({ title: `${ch.title} · 全真小测（${pool.length}题）`, questions: pool, minutes });
      }
    }
  });

  // 主区域点击委托
  $main.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const action = el.dataset.action;

    switch (action) {
      case "switch-view":
        setView(el.dataset.view);
        break;

      case "continue-last": {
        if (progress.lastQuestionId && questionMap.has(progress.lastQuestionId)) {
          const targetView = progress.lastView === "key" && questionMap.get(progress.lastQuestionId).isKey ? "key" : "bank";
          ui.filters[targetView] = { chapter: "ALL", type: "ALL", status: "ALL", search: "" };
          setView(targetView, { questionId: progress.lastQuestionId });
        } else {
          ui.filters.bank = { chapter: "ALL", type: "ALL", status: "ALL", search: "" };
          setView("bank");
        }
        break;
      }

      case "goto-study":
        setView("study", { chapterId: el.dataset.chapter });
        break;

      case "goto-bank-chapter":
        ui.filters.bank = { chapter: el.dataset.chapter, type: "ALL", status: "ALL", search: "" };
        ui.activeQuestionId.bank = "";
        setView("bank");
        break;

      case "goto-key-chapter":
        ui.filters.key = { chapter: el.dataset.chapter, type: "ALL", status: "ALL", search: "" };
        ui.activeQuestionId.key = "";
        setView("key");
        break;

      case "goto-wrong-book":
        ui.filters.bank = { chapter: "ALL", type: "ALL", status: "wrong", search: "" };
        ui.activeQuestionId.bank = "";
        setView("bank");
        break;

      case "goto-favorites":
        ui.filters.bank = { chapter: "ALL", type: "ALL", status: "fav", search: "" };
        ui.activeQuestionId.bank = "";
        setView("bank");
        break;

      case "select-study-chapter":
        ui.studyChapterId = el.dataset.chapter;
        saveUi();
        renderStudyView();
        break;

      case "toggle-flashcard": {
        // 如果点击的是卡片内的按钮，则不触发翻面
        if (e.target.closest("button")) return;
        const qId = el.dataset.qid;
        if (runtime.flippedFlashcards.has(qId)) {
          runtime.flippedFlashcards.delete(qId);
        } else {
          runtime.flippedFlashcards.add(qId);
        }
        renderStudyView();
        break;
      }

      case "flash-rate": {
        e.stopPropagation();
        const qId = el.dataset.qid;
        const rate = el.dataset.rate;
        recordAnswer(qId, rate, rate === "correct" ? "已记住" : "未记住");
        if (rate === "correct" && isInWrongBook(qId)) {
          removeFromWrongBook(qId);
        } else {
          showToast(rate === "correct" ? "已标记为记住 ✓" : "已加入错题本，考前重点再背！");
        }
        renderStudyView();
        break;
      }

      case "flash-all-open": {
        const ch = chapterMap.get(el.dataset.chapter);
        if (ch) {
          ch.questions.filter((q) => q.type === "TERM").forEach((q) => runtime.flippedFlashcards.add(q.id));
          renderStudyView();
        }
        break;
      }

      case "flash-all-close": {
        const ch = chapterMap.get(el.dataset.chapter);
        if (ch) {
          ch.questions.filter((q) => q.type === "TERM").forEach((q) => runtime.flippedFlashcards.delete(q.id));
          renderStudyView();
        }
        break;
      }

      case "toggle-filter-collapse":
        ui.filterCollapsed = !ui.filterCollapsed;
        saveUi();
        render();
        break;

      case "set-mode":
        ui.mode = el.dataset.mode;
        saveUi();
        render();
        break;

      case "reset-filters": {
        const vk = el.dataset.viewKey;
        ui.filters[vk] = { chapter: "ALL", type: "ALL", status: "ALL", search: "" };
        ui.activeQuestionId[vk] = "";
        saveUi();
        render();
        break;
      }

      case "select-question": {
        const vk = el.dataset.viewKey;
        ui.activeQuestionId[vk] = el.dataset.qid;
        saveUi();
        renderPracticeView(vk);
        break;
      }

      case "step-question": {
        const vk = el.dataset.viewKey;
        const delta = Number(el.dataset.delta);
        stepCurrentQuestion(vk, delta);
        break;
      }

      case "pick-option": {
        handlePickOption(el.dataset.qid, el.dataset.key);
        break;
      }

      case "submit-multi": {
        handleSubmitMulti(el.dataset.qid);
        break;
      }

      case "toggle-reveal": {
        const qId = el.dataset.qid;
        if (runtime.revealedIds.has(qId)) {
          runtime.revealedIds.delete(qId);
        } else {
          runtime.revealedIds.add(qId);
        }
        render();
        break;
      }

      case "rate-subjective": {
        const qId = el.dataset.qid;
        const rate = el.dataset.rate;
        runtime.revealedIds.add(qId);
        recordAnswer(qId, rate, rate);
        showToast(rate === "correct" ? "已标记为「已掌握」" : rate === "fuzzy" ? "已标记为「有点模糊」" : "已加入错题本");
        render();
        break;
      }

      case "redo-question":
        resetQuestionAttempt(el.dataset.qid);
        render();
        break;

      case "toggle-fav":
        toggleFavorite(el.dataset.qid);
        render();
        break;

      case "toggle-wrong":
        toggleWrongBook(el.dataset.qid);
        render();
        break;

      case "remove-wrong":
        removeFromWrongBook(el.dataset.qid);
        render();
        break;

      case "export-progress":
        exportProgressJson();
        break;

      case "import-progress":
        $importInput.click();
        break;

      case "ask-reset-progress":
        openDialog(`
          <div class="dialog-head">
            <h2 id="dialogTitle">确认重置全部学习进度？</h2>
            <button class="btn btn-ghost btn-xs" data-action="close-dialog" type="button">✕</button>
          </div>
          <div class="dialog-body">
            <p>此操作将清空所有已刷记录、错题本和收藏夹，且无法撤销。建议先导出 JSON 备份。</p>
          </div>
          <div class="dialog-foot">
            <button class="btn" data-action="close-dialog" type="button">取消</button>
            <button class="btn btn-danger" data-action="confirm-reset-progress" type="button">确认清空进度</button>
          </div>
        `);
        break;

      case "open-exam-modal":
        openExamSetupDialog();
        break;

      case "quick-chapter-exam":
        openExamSetupDialog(el.dataset.chapter);
        break;

      case "exam-select":
        if (runtime.exam) {
          runtime.exam.currentIndex = Number(el.dataset.idx) || 0;
          renderExamView();
        }
        break;

      case "exam-step":
        if (runtime.exam) {
          runtime.exam.currentIndex += Number(el.dataset.delta);
          renderExamView();
        }
        break;

      case "exam-pick": {
        if (!runtime.exam || runtime.exam.submitted) return;
        const qId = el.dataset.qid;
        const key = el.dataset.key;
        const qObj = questionMap.get(qId);
        if (!qObj) return;
        if (isMultipleChoice(qObj)) {
          const cur = new Set(normalizeAnswerKey(runtime.exam.answers[qId] || "").split("").filter(Boolean));
          if (cur.has(key)) cur.delete(key);
          else cur.add(key);
          runtime.exam.answers[qId] = Array.from(cur).sort().join("");
        } else {
          runtime.exam.answers[qId] = key;
        }
        renderExamView();
        break;
      }

      case "exam-submit":
        submitExam(false);
        break;

      case "exam-exit":
        stopExamTimer();
        runtime.exam = null;
        render();
        break;

      case "exam-toggle-wrong-only":
        if (runtime.exam) {
          runtime.exam.onlyWrongReview = !runtime.exam.onlyWrongReview;
          runtime.exam.currentIndex = 0;
          renderExamView();
        }
        break;

      case "exam-batch-wrong": {
        if (runtime.exam && runtime.exam.submitted) {
          const res = evaluateExam(runtime.exam);
          res.wrongObjIds.forEach((id) => addToWrongBook(id));
          saveProgress();
          showToast(`已将 ${res.wrongObjIds.length} 道错题批量收入错题本`);
        }
        break;
      }

      default:
        break;
    }
  });

  // 筛选器 change / input 事件
  $main.addEventListener("change", (e) => {
    const sel = e.target.closest("[data-filter]");
    if (!sel) return;
    const vk = sel.dataset.viewKey;
    const field = sel.dataset.filter;
    ui.filters[vk][field] = sel.value;
    ui.activeQuestionId[vk] = "";
    saveUi();
    renderPracticeView(vk);
  });

  let searchTimer = null;
  $main.addEventListener("input", (e) => {
    const inp = e.target.closest('input[data-filter="search"]');
    if (inp) {
      const vk = inp.dataset.viewKey;
      const val = inp.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ui.filters[vk].search = val;
        ui.activeQuestionId[vk] = "";
        saveUi();
        renderPracticeView(vk);
        // 恢复输入框焦点与光标位置
        const newInp = $main.querySelector(`input[data-filter="search"][data-view-key="${vk}"]`);
        if (newInp) {
          newInp.focus();
          newInp.setSelectionRange(val.length, val.length);
        }
      }, 180);
      return;
    }

    const noteArea = e.target.closest('textarea[data-action="exam-note"]');
    if (noteArea && runtime.exam && !runtime.exam.submitted) {
      runtime.exam.answers[noteArea.dataset.qid] = noteArea.value;
    }
  });

  /* -------------------- 刷题动作辅助函数 -------------------- */
  function stepCurrentQuestion(viewKey, delta) {
    const list = getFilteredQuestions(viewKey);
    if (list.length === 0) return;
    let idx = list.findIndex((q) => q.id === ui.activeQuestionId[viewKey]);
    if (idx < 0) idx = 0;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < list.length) {
      ui.activeQuestionId[viewKey] = list[nextIdx].id;
      saveUi();
      renderPracticeView(viewKey);
    }
  }

  function handlePickOption(qId, key) {
    const q = questionMap.get(qId);
    if (!q || isSubjective(q)) return;
    if (ui.mode === "recite" || progress.records[qId]) return;

    if (isMultipleChoice(q)) {
      if (!runtime.multiDraft[qId]) runtime.multiDraft[qId] = new Set();
      if (runtime.multiDraft[qId].has(key)) runtime.multiDraft[qId].delete(key);
      else runtime.multiDraft[qId].add(key);
      render();
    } else {
      const isOk = normalizeAnswerKey(key) === normalizeAnswerKey(q.answer);
      recordAnswer(qId, isOk ? "correct" : "wrong", key);
      render();
    }
  }

  function handleSubmitMulti(qId) {
    const q = questionMap.get(qId);
    if (!q || !isMultipleChoice(q)) return;
    const draft = runtime.multiDraft[qId];
    if (!draft || draft.size === 0) return;
    const userAns = Array.from(draft).sort().join("");
    const isOk = userAns === normalizeAnswerKey(q.answer);
    delete runtime.multiDraft[qId];
    recordAnswer(qId, isOk ? "correct" : "wrong", userAns);
    render();
  }

  /* -------------------- 键盘快捷键（电脑端刷题） -------------------- */
  document.addEventListener("keydown", (e) => {
    if ($dialog.open) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // 仅在重点题或全题库非自测模式下启用刷题快捷键
    if (ui.view !== "key" && ui.view !== "bank") return;
    if (runtime.exam) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (runtime.exam.currentIndex > 0) {
          runtime.exam.currentIndex -= 1;
          renderExamView();
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        runtime.exam.currentIndex += 1;
        renderExamView();
      }
      return;
    }

    const viewKey = ui.view;
    const list = getFilteredQuestions(viewKey);
    if (list.length === 0) return;
    const activeId = ui.activeQuestionId[viewKey] || list[0].id;
    const q = questionMap.get(activeId);
    if (!q) return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepCurrentQuestion(viewKey, -1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepCurrentQuestion(viewKey, 1);
    } else if (e.key === " " || e.code === "Space") {
      e.preventDefault();
      if (isSubjective(q)) {
        if (runtime.revealedIds.has(q.id)) runtime.revealedIds.delete(q.id);
        else runtime.revealedIds.add(q.id);
        renderPracticeView(viewKey);
      } else if (!progress.records[q.id] && ui.mode === "practice") {
        // 客观题按空格也可快速切换背题/查看解析
        if (runtime.revealedIds.has(q.id)) runtime.revealedIds.delete(q.id);
        else runtime.revealedIds.add(q.id);
        renderPracticeView(viewKey);
      }
    } else if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      toggleFavorite(q.id);
      renderPracticeView(viewKey);
    } else if (e.key === "Enter" && isMultipleChoice(q) && runtime.multiDraft[q.id] && runtime.multiDraft[q.id].size > 0) {
      e.preventDefault();
      handleSubmitMulti(q.id);
    } else {
      // 1-5 或 A-E 选择选项
      const numMap = { "1": "A", "2": "B", "3": "C", "4": "D", "5": "E" };
      const upper = e.key.toUpperCase();
      const targetKey = numMap[e.key] || (/^[A-E]$/.test(upper) ? upper : "");
      if (targetKey && !isSubjective(q) && q.options.some((o) => String(o.key).toUpperCase() === targetKey)) {
        e.preventDefault();
        handlePickOption(q.id, targetKey);
      }
    }
  });

  /* -------------------- 初始化启动 -------------------- */
  render();
})();
