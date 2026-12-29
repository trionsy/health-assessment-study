/* ==========================================================================
   《健康评估》期末 3 天冲刺复习站 · 核心交互脚本 (v2)
   纯原生 ES6 | 零外部依赖 | LocalStorage 持久化 | 桌面 & 平板优化
   ========================================================================== */
(function () {
  "use strict";

  const PROGRESS_KEY = "ha_sprint_progress_v1";
  const UI_KEY = "ha_sprint_ui_v2";
  const LEGACY_UI_KEY = "ha_sprint_ui_v1";

  const TYPE_ORDER = ["A1", "A2", "A3", "A4", "B", "X", "TERM", "BLANK", "SHORT", "CASE"];
  const TYPE_SHORT_LABELS = {
    A1: "A1 单选",
    A2: "A2 病例单选",
    A3: "A3 病例组",
    A4: "A4 病例串",
    "A3-A4": "A3/A4 共用题干",
    B: "B 配伍单选",
    X: "X 多选",
    TERM: "名词解释",
    BLANK: "填空题",
    SHORT: "简答题",
    CASE: "病例分析"
  };

  const ALL_TYPE_FILTERS = [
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
  const CLOZE_TYPES = new Set(["TERM", "SHORT", "CASE"]);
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

  /* -------------------- 载入数据与索引构建（向后兼容 v1/v2 字段） -------------------- */
  const rawData = window.SITE_DATA || {};
  const chapters = Array.isArray(rawData.chapters) ? rawData.chapters : [];
  const allQuestions = [];
  const questionMap = new Map();
  const chapterMap = new Map();

  // 先建立 errataList 索引（如存在）
  const rawErrataList = Array.isArray(rawData.errataList) ? rawData.errataList : [];
  const errataByQid = new Map();
  rawErrataList.forEach((item) => {
    if (item && item.questionId) {
      errataByQid.set(item.questionId, {
        bookAnswer: item.bookAnswer || "",
        note: item.note || ""
      });
    }
  });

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
      const qErrata =
        q.errata && typeof q.errata === "object"
          ? { bookAnswer: q.errata.bookAnswer || "", note: q.errata.note || "" }
          : errataByQid.get(qId) || null;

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
        sourcePage: q.sourcePage ?? "",
        errata: qErrata,
        bGroupIndex: 0,
        bGroupTotal: 0
      };
      normalizedCh.questions.push(normQ);
      allQuestions.push(normQ);
      questionMap.set(qId, normQ);
    });

    // 标注 B 型题配伍同组序号（如 配伍同组 · 第 2/5 题）
    let i = 0;
    while (i < normalizedCh.questions.length) {
      const curr = normalizedCh.questions[i];
      if (curr.type !== "B") {
        i += 1;
        continue;
      }
      const sig =
        (curr.groupStem || "") +
        "||" +
        (curr.options || []).map((o) => `${o.key}:${o.text}`).join("|");
      let j = i + 1;
      while (j < normalizedCh.questions.length && normalizedCh.questions[j].type === "B") {
        const next = normalizedCh.questions[j];
        const nextSig =
          (next.groupStem || "") +
          "||" +
          (next.options || []).map((o) => `${o.key}:${o.text}`).join("|");
        if (nextSig !== sig) break;
        j += 1;
      }
      const groupLen = j - i;
      for (let k = i; k < j; k++) {
        normalizedCh.questions[k].bGroupIndex = k - i + 1;
        normalizedCh.questions[k].bGroupTotal = groupLen;
      }
      i = j;
    }

    chapterMap.set(chId, normalizedCh);
  });

  const normalizedChapters = Array.from(chapterMap.values());
  const meta = {
    title: (rawData.meta && rawData.meta.title) || "《健康评估》期末 3 天冲刺复习站",
    source: (rawData.meta && (rawData.meta.source || rawData.meta.sourceBook)) || "《健康评估》复习题库",
    examCountdownDays: (rawData.meta && rawData.meta.examCountdownDays) || 3,
    generatedAt: (rawData.meta && (rawData.meta.generatedAt || rawData.meta.builtAt)) || "",
    totalPages: (rawData.meta && rawData.meta.totalPages) || 112,
    totalChapters: normalizedChapters.length,
    totalQuestions: allQuestions.length
  };

  // 汇总勘误列表（优先使用 rawData.errataList，若缺失则从 question.errata 自动汇总）
  const errataList =
    rawErrataList.length > 0
      ? rawErrataList
      : allQuestions
          .filter((q) => q.errata)
          .map((q) => ({
            questionId: q.id,
            chapterId: q.chapterId,
            chapterTitle: q.chapterTitle,
            number: q.number,
            typeLabel: q.typeLabel,
            stemPreview: q.stem.slice(0, 60),
            bookAnswer: q.errata.bookAnswer || "",
            correctedAnswer: q.answer,
            note: q.errata.note || "",
            sourcePage: q.sourcePage
          }));

  // 考前救命总表数据（优雅降级）
  const cramSheet =
    rawData.cramSheet && Array.isArray(rawData.cramSheet.categories)
      ? rawData.cramSheet
      : null;

  // PDF 原书页配置（优雅降级）
  const rawPdf = rawData.pdfPages && typeof rawData.pdfPages === "object" ? rawData.pdfPages : {};
  const pdfPages = {
    totalPages: Number(rawPdf.totalPages) || meta.totalPages || 112,
    pathTemplate: rawPdf.pathTemplate || "slides/p{page}.webp",
    padLength: Number(rawPdf.padLength) || 3,
    chapterAnswerPages:
      rawPdf.chapterAnswerPages && typeof rawPdf.chapterAnswerPages === "object"
        ? rawPdf.chapterAnswerPages
        : {}
  };

  function getPdfPageUrl(pageNum) {
    const padded = String(pageNum).padStart(pdfPages.padLength || 3, "0");
    return pdfPages.pathTemplate.replace("{page}", padded);
  }

  function getAvailableTypeFilters(viewKey) {
    const pool = viewKey === "key" ? allQuestions.filter((q) => q.isKey) : allQuestions;
    const present = new Set(pool.map((q) => q.type));
    return ALL_TYPE_FILTERS.filter((tf) => {
      if (tf.value === "ALL") return true;
      if (tf.value === "A3-A4") return present.has("A3") || present.has("A4");
      return present.has(tf.value);
    });
  }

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
      cramTab: "numbers", // "numbers" | "tables" | "ecg"
      cramCategory: "ALL",
      cramTablesScope: "all", // "all" | "tables" | "mnemonics"
      cramTablesChapter: "ALL",
      mode: "practice", // "practice" | "recite"
      listMode: "list", // "list" | "grid"
      splitMode: "balanced", // "balanced" | "expand-answer" | "expand-stem"
      clozeMode: false,
      autoClearWrong: true,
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

  const savedUi = safeJsonParse(localStorage.getItem(UI_KEY) || localStorage.getItem(LEGACY_UI_KEY), {});
  let ui = Object.assign(defaultUiState(), savedUi);
  ui.filters = {
    key: Object.assign({ chapter: "ALL", type: "ALL", status: "ALL", search: "" }, savedUi.filters && savedUi.filters.key),
    bank: Object.assign({ chapter: "ALL", type: "ALL", status: "ALL", search: "" }, savedUi.filters && savedUi.filters.bank)
  };
  ui.activeQuestionId = Object.assign({ key: "", bank: "" }, savedUi.activeQuestionId);
  if (!chapterMap.has(ui.studyChapterId) && normalizedChapters[0]) {
    ui.studyChapterId = normalizedChapters[0].id;
  }
  if (!["dashboard", "study", "cram", "key", "bank"].includes(ui.view)) {
    ui.view = "dashboard";
  }

  // 运行期临时状态（不写入 localStorage）
  const runtime = {
    multiDraft: {},
    revealedIds: new Set(),
    revealedClozes: new Map(), // qId -> Set<number>
    revealedBlanks: new Map(), // qId -> Set<number>
    collapsedTypeGroups: new Set(),
    mobileListOpen: false,
    cramSearch: "",
    cramTablesSearch: "",
    wrongSessionStart: 0,
    autoAdvanceTimer: null,
    flippedFlashcards: new Set(),
    exam: null,
    pdf: {
      open: false,
      page: 1,
      originPage: 1,
      chapterId: "",
      zoom: "fit"
    }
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

  function cancelAutoAdvance() {
    if (runtime.autoAdvanceTimer) {
      clearTimeout(runtime.autoAdvanceTimer);
      runtime.autoAdvanceTimer = null;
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

  function removeFromWrongBook(qId, silent = false) {
    const idx = progress.wrongIds.indexOf(qId);
    if (idx >= 0) {
      progress.wrongIds.splice(idx, 1);
      saveProgress();
      if (!silent) showToast("已移出错题本");
      return true;
    }
    return false;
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
    runtime.revealedClozes.delete(qId);
    runtime.revealedBlanks.delete(qId);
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

  /* -------------------- DOM 引用与 Toast / Dialog / Lightbox -------------------- */
  const $header = document.getElementById("siteHeader");
  const $main = document.getElementById("main");
  const $dialog = document.getElementById("appDialog");
  const $dialogContent = document.getElementById("dialogContent");
  const $pdfLightbox = document.getElementById("pdfLightbox");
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

  /* -------------------- 动态测量刷题工作区顶部偏移，彻底根治 P0-2 -------------------- */
  function syncWorkspaceHeight() {
    const shell = $main.querySelector(".practice-shell");
    if (!shell) return;
    const isNarrow = window.innerWidth <= 900;
    const targetEl = isNarrow ? shell.querySelector(".q-workspace") || shell : shell;
    const rect = targetEl.getBoundingClientRect();
    const topOffset = Math.max(44, Math.ceil(rect.top + window.scrollY));
    shell.style.setProperty("--workspace-top-offset", `${topOffset}px`);
  }

  function scheduleWorkspaceSync() {
    requestAnimationFrame(() => {
      syncWorkspaceHeight();
    });
  }

  window.addEventListener("resize", () => {
    if (ui.view === "key" || ui.view === "bank") {
      scheduleWorkspaceSync();
    }
  });

  /* -------------------- 顶部导航状态同步 -------------------- */
  function syncHeaderUI() {
    document.getElementById("siteTitle").textContent = "健康评估";
    document.getElementById("examCountdownPill").textContent = `倒计时 ${meta.examCountdownDays} 天 · 共 ${meta.totalQuestions} 题`;
    document.getElementById("footerMeta").textContent = `${meta.source}${meta.generatedAt ? " · 更新于 " + meta.generatedAt : ""}`;

    $header.classList.toggle("is-collapsed", Boolean(ui.headerCollapsed));
    document.body.classList.toggle("is-practice-view", ui.view === "key" || ui.view === "bank");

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
    cancelAutoAdvance();
    if (runtime.exam && viewName !== "bank") {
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
    if (viewName === "bank" && ui.filters.bank.status === "wrong") {
      runtime.wrongSessionStart = progress.wrongIds.filter((id) => questionMap.has(id)).length;
    }
    saveUi();
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* -------------------- 主观题挖空背诵 & 填空题交互算法 -------------------- */
  function buildClozeHtml(rawText, qId) {
    const text = String(rawText || "");
    if (!text.trim()) return { html: "", total: 0 };

    // 匹配候选关键词（按优先级，互不重叠）
    const patterns = [
      // 1. 医学数值、阈值与单位
      /[<>≤≥＞＜~～\-]?\d+(?:\.\d+)?(?:\s*[~～\-—]\s*\d+(?:\.\d+)?)?\s*(?:℃|mmHg|kPa|次\/分|mL|ml|L|g\/L|mg\/L|mmol\/L|μmol\/L|U\/L|%|mm|cm|s|秒|分钟|分|小时|h|天|d|周|月|岁|mV|×10\^?\d+\/L|级|度|类|型|期|种|项|个|倍)/g,
      // 2. 括号内重点补充词
      /(?<=（)[^（）\n]{2,14}(?=）)|(?<=\()[^()\n]{2,14}(?=\))/g,
      // 3. 分点编号后的核心小标题（①…：或 1. …：）
      /(?<=(?:[①②③④⑤⑥⑦⑧⑨⑩]|\b\d+[.、．])\s*)[^：:，,。\n]{2,12}(?=[：:])/g,
      // 4. 引号内专有名词
      /(?<=“)[^”\n]{2,12}(?=”)|(?<=「)[^」\n]{2,12}(?=」)/g
    ];

    const ranges = [];
    const overlaps = (s, e) => ranges.some((r) => !(e <= r.start || s >= r.end));

    patterns.forEach((re) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        const s = m.index;
        const e = s + m[0].length;
        if (m[0].trim().length >= 2 && !overlaps(s, e)) {
          ranges.push({ start: s, end: e });
        }
      }
    });

    // 若命中过少（如简短名词解释无数字/分点），提取核心谓词后的短语
    if (ranges.length < 2) {
      const fallbackRe = /(?:是指|又称|称为|表现为|主要为|包括|分为|引起|导致|特征为|常见于)([^，,。；;\n]{3,14})/g;
      let m;
      while ((m = fallbackRe.exec(text)) !== null) {
        const phrase = m[1];
        const s = m.index + m[0].length - phrase.length;
        const e = s + phrase.length;
        if (!overlaps(s, e)) {
          ranges.push({ start: s, end: e });
        }
      }
    }

    // 仍不足时按逗号/顿号取关键短句
    if (ranges.length === 0) {
      const segRe = /[^，,。；;、\n]{4,12}/g;
      let m;
      let idx = 0;
      while ((m = segRe.exec(text)) !== null) {
        idx += 1;
        if (idx % 2 === 0 && ranges.length < 4) {
          ranges.push({ start: m.index, end: m.index + m[0].length });
        }
      }
    }

    ranges.sort((a, b) => a.start - b.start);
    const revealedSet = runtime.revealedClozes.get(qId) || new Set();

    let out = "";
    let cursor = 0;
    ranges.forEach((r, idx) => {
      if (r.start > cursor) {
        out += escapeHtml(text.slice(cursor, r.start));
      }
      const token = text.slice(r.start, r.end);
      const isRev = revealedSet.has(idx);
      out += `<button type="button" class="cloze-pill ${isRev ? "is-revealed" : ""}" data-action="reveal-cloze" data-qid="${escapeHtml(qId)}" data-cidx="${idx}" title="${isRev ? "点击重新遮盖" : "点击揭晓关键词"}">${escapeHtml(token)}</button>`;
      cursor = r.end;
    });
    if (cursor < text.length) {
      out += escapeHtml(text.slice(cursor));
    }

    const html = out
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
      .join("");

    return { html, total: ranges.length, revealedCount: revealedSet.size };
  }

  function parseBlankAnswers(answerText) {
    const raw = String(answerText || "").trim();
    if (!raw) return [];
    let parts = raw
      .split(/[；;\n]+/)
      .map((s) => s.replace(/^\s*(?:\d+[.、．)]|\(\d+\)|（\d+）|[①②③④⑤⑥⑦⑧⑨⑩])\s*/, "").trim())
      .filter(Boolean);
    if (parts.length === 1 && raw.includes("、")) {
      const sub = raw.split("、").map((s) => s.trim()).filter(Boolean);
      if (sub.length > 1) parts = sub;
    }
    return parts;
  }

  function renderBlankStem(q, forceReveal) {
    const stem = String(q.stem || "");
    const answers = parseBlankAnswers(q.answer);
    const blankRe = /_{2,}|（\s*）|\(\s*\)/g;
    const revealedSet = runtime.revealedBlanks.get(q.id) || new Set();

    let out = "";
    let cursor = 0;
    let bIdx = 0;
    let m;
    while ((m = blankRe.exec(stem)) !== null) {
      if (m.index > cursor) {
        out += formatInlineBr(stem.slice(cursor, m.index));
      }
      const isRev = forceReveal || revealedSet.has(bIdx);
      const ansText = answers[bIdx] || (answers.length === 1 && bIdx === 0 ? answers[0] : q.answer);
      const label = isRev ? ansText : `第 ${bIdx + 1} 空 · 点击核对`;
      out += `<button type="button" class="blank-slot ${isRev ? "is-revealed" : ""}" data-action="reveal-blank" data-qid="${escapeHtml(q.id)}" data-bidx="${bIdx}">${escapeHtml(label)}</button>`;
      cursor = m.index + m[0].length;
      bIdx += 1;
    }
    if (cursor < stem.length) {
      out += formatInlineBr(stem.slice(cursor));
    }
    return { html: out, blankCount: bIdx };
  }

  /* -------------------- 第 8 章心电图核心波形可视化 SVG 图解 -------------------- */
  function renderEcgVisualsHtml() {
    return `
      <section class="card ecg-section-card">
        <div class="study-section-head">
          <span class="study-section-icon">📈</span>
          <h2>心电图核心波形可视化图解（零基础一眼看懂）</h2>
          <div class="section-right">4 组高频必考图谱 · 纯矢量高清示意</div>
        </div>

        <div class="ecg-grid">
          <!-- 图 1：正常心电图 P-QRS-T 与间期标尺 -->
          <article class="ecg-card">
            <div class="ecg-card-head">
              <h3>1. 正常 P-QRS-T 波形与间期标尺</h3>
              <span class="badge badge-high">必背数值</span>
            </div>
            <div class="ecg-svg-wrap">
              <svg viewBox="0 0 560 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="正常心电图P-QRS-T波形与间期标尺图">
                <defs>
                  <pattern id="ecgSmall1" width="12" height="12" patternUnits="userSpaceOnUse">
                    <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#f7ded9" stroke-width="0.6"/>
                  </pattern>
                  <pattern id="ecgLarge1" width="60" height="60" patternUnits="userSpaceOnUse">
                    <rect width="60" height="60" fill="url(#ecgSmall1)"/>
                    <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#eabbb2" stroke-width="1.1"/>
                  </pattern>
                </defs>
                <rect width="560" height="220" fill="url(#ecgLarge1)"/>
                <!-- 等电位基线 -->
                <line x1="16" y1="132" x2="544" y2="132" stroke="#94a3b8" stroke-dasharray="4 4" stroke-width="1"/>
                <!-- 正常波形 -->
                <path d="M 20 132 L 72 132 Q 92 106 112 132 L 160 132 L 172 146 L 194 34 L 214 162 L 228 132 L 296 132 Q 336 88 378 132 L 540 132"
                      fill="none" stroke="#0f766e" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>
                <!-- 波形文字标注 -->
                <text x="92" y="102" text-anchor="middle" font-size="14" font-weight="700" fill="#0f766e">P波</text>
                <text x="166" y="164" text-anchor="middle" font-size="13" font-weight="700" fill="#0f766e">Q</text>
                <text x="194" y="25" text-anchor="middle" font-size="14" font-weight="700" fill="#0f766e">R</text>
                <text x="218" y="177" text-anchor="middle" font-size="13" font-weight="700" fill="#0f766e">S</text>
                <text x="338" y="84" text-anchor="middle" font-size="14" font-weight="700" fill="#0f766e">T波</text>
                <!-- ST段标注 -->
                <line x1="230" y1="124" x2="294" y2="124" stroke="#d97706" stroke-width="2.2"/>
                <text x="262" y="116" text-anchor="middle" font-size="11.5" font-weight="700" fill="#b45309">ST段(等电位)</text>
                <!-- PR间期标尺 -->
                <line x1="72" y1="184" x2="172" y2="184" stroke="#2563eb" stroke-width="1.8"/>
                <line x1="72" y1="178" x2="72" y2="190" stroke="#2563eb" stroke-width="1.8"/>
                <line x1="172" y1="178" x2="172" y2="190" stroke="#2563eb" stroke-width="1.8"/>
                <text x="122" y="201" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1d4ed8">PR 0.12–0.20s</text>
                <!-- QRS标尺 -->
                <line x1="172" y1="184" x2="228" y2="184" stroke="#dc2626" stroke-width="1.8"/>
                <line x1="228" y1="178" x2="228" y2="190" stroke="#dc2626" stroke-width="1.8"/>
                <text x="202" y="201" text-anchor="middle" font-size="11.5" font-weight="700" fill="#b91c1c">QRS 0.06–0.10s</text>
                <!-- QT间期标尺 -->
                <line x1="172" y1="208" x2="378" y2="208" stroke="#0f766e" stroke-width="1.6"/>
                <line x1="172" y1="203" x2="172" y2="213" stroke="#0f766e" stroke-width="1.6"/>
                <line x1="378" y1="203" x2="378" y2="213" stroke="#0f766e" stroke-width="1.6"/>
                <text x="275" y="218" text-anchor="middle" font-size="11" font-weight="700" fill="#0b5d56">QT间期 0.32–0.44s</text>
                <!-- 网格比例尺 -->
                <rect x="404" y="14" width="144" height="52" rx="6" fill="rgba(255,255,255,0.92)" stroke="#eabbb2"/>
                <text x="414" y="34" font-size="11.5" font-weight="700" fill="#163634">走纸 25mm/s：</text>
                <text x="414" y="49" font-size="11" fill="#3f5d59">1小格 = 0.04s / 0.1mV</text>
                <text x="414" y="62" font-size="11" fill="#3f5d59">1大格 = 0.20s / 0.5mV</text>
              </svg>
            </div>
            <ul class="ecg-points">
              <li><strong>P波</strong>：心房除极（宽&lt;0.12s，高&lt;0.25mV）；<strong>PR间期</strong>：0.12–0.20s（3–5小格）。</li>
              <li><strong>QRS波群</strong>：心室除极（0.06–0.10s，最宽≤0.11s）；<strong>ST段</strong>：正常在等电位线上。</li>
            </ul>
          </article>

          <!-- 图 2：急性心肌梗死特征波形演变 -->
          <article class="ecg-card">
            <div class="ecg-card-head">
              <h3>2. 急性心肌梗死（AMI）三大特征波</h3>
              <span class="badge badge-danger">高频考题</span>
            </div>
            <div class="ecg-svg-wrap">
              <svg viewBox="0 0 560 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="急性心肌梗死缺血损伤坏死波形演变图">
                <defs>
                  <pattern id="ecgSmall2" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M 12 0 L 0 0 0 12" fill="none" stroke="#f7ded9" stroke-width="0.6"/></pattern>
                  <pattern id="ecgLarge2" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="url(#ecgSmall2)"/><path d="M 60 0 L 0 0 0 60" fill="none" stroke="#eabbb2" stroke-width="1.1"/></pattern>
                </defs>
                <rect width="560" height="220" fill="url(#ecgLarge2)"/>
                <!-- 分区分隔 -->
                <line x1="186" y1="12" x2="186" y2="208" stroke="#e2e8f0" stroke-dasharray="4 4"/>
                <line x1="373" y1="12" x2="373" y2="208" stroke="#e2e8f0" stroke-dasharray="4 4"/>

                <!-- 1. 缺血型：T波倒置 -->
                <text x="93" y="28" text-anchor="middle" font-size="13" font-weight="700" fill="#2563eb">① 缺血型：T波倒置</text>
                <line x1="16" y1="120" x2="170" y2="120" stroke="#94a3b8" stroke-dasharray="3 3"/>
                <path d="M 18 120 L 38 120 Q 48 106 58 120 L 72 120 L 78 128 L 88 58 L 98 134 L 106 120 L 122 120 Q 138 178 154 120 L 170 120"
                      fill="none" stroke="#2563eb" stroke-width="3" stroke-linejoin="round"/>
                <text x="138" y="182" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1d4ed8">对称尖深倒置T波</text>

                <!-- 2. 损伤型：ST段弓背抬高 -->
                <text x="280" y="28" text-anchor="middle" font-size="13" font-weight="700" fill="#dc2626">② 损伤型：ST弓背抬高</text>
                <line x1="200" y1="120" x2="360" y2="120" stroke="#94a3b8" stroke-dasharray="3 3"/>
                <path d="M 202 120 L 222 120 Q 232 106 242 120 L 256 120 L 266 56 L 274 72 Q 304 54 334 120 L 358 120"
                      fill="none" stroke="#dc2626" stroke-width="3.2" stroke-linejoin="round"/>
                <path d="M 274 72 Q 304 54 334 120 L 274 120 Z" fill="rgba(220,38,38,0.12)"/>
                <text x="298" y="152" text-anchor="middle" font-size="11.5" font-weight="700" fill="#b91c1c">红旗飘飘 / 单向曲线</text>
                <text x="298" y="170" text-anchor="middle" font-size="11" fill="#7f1d1d">(急性损伤最核心标志)</text>

                <!-- 3. 坏死型：病理性Q波 -->
                <text x="466" y="28" text-anchor="middle" font-size="13" font-weight="700" fill="#0f766e">③ 坏死型：病理性Q波</text>
                <line x1="386" y1="120" x2="546" y2="120" stroke="#94a3b8" stroke-dasharray="3 3"/>
                <path d="M 388 120 L 408 120 Q 418 106 428 120 L 442 120 L 452 178 L 466 64 L 478 120 L 502 120 Q 518 156 534 120 L 546 120"
                      fill="none" stroke="#0f766e" stroke-width="3" stroke-linejoin="round"/>
                <circle cx="452" cy="176" r="14" fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="3 2"/>
                <text x="466" y="203" text-anchor="middle" font-size="11.5" font-weight="700" fill="#b45309">Q波宽≥0.04s 且 深≥1/4 R</text>
              </svg>
            </div>
            <ul class="ecg-points">
              <li>口诀：<strong>缺血 T 倒置、损伤 ST 弓背抬、坏死深宽病理 Q</strong>（原书 P92 曾把损伤误印为 Q 波，考场务必选 ST 抬高！）。</li>
              <li>定位口诀：<strong>下壁 II/III/aVF，前间壁 V1–V3，广泛前壁 V1–V5</strong>。</li>
            </ul>
          </article>

          <!-- 图 3：房颤 vs 室早 vs 房早 -->
          <article class="ecg-card">
            <div class="ecg-card-head">
              <h3>3. 房颤 vs 室早 vs 房早 对比</h3>
              <span class="badge badge-medium">易混对比</span>
            </div>
            <div class="ecg-svg-wrap">
              <svg viewBox="0 0 560 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="房颤、室早与房早波形对比示意">
                <defs>
                  <pattern id="ecgSmall3" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M 12 0 L 0 0 0 12" fill="none" stroke="#f7ded9" stroke-width="0.6"/></pattern>
                  <pattern id="ecgLarge3" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="url(#ecgSmall3)"/><path d="M 60 0 L 0 0 0 60" fill="none" stroke="#eabbb2" stroke-width="1.1"/></pattern>
                </defs>
                <rect width="560" height="220" fill="url(#ecgLarge3)"/>
                <!-- 1. 房颤 -->
                <text x="12" y="20" font-size="12" font-weight="700" fill="#dc2626">房颤 (AF)：P波消失代以 f 波，RR间期绝对不齐</text>
                <path d="M 14 54 q 5 -5 10 0 t 10 0 t 10 0 l 6 -30 l 6 38 l 5 -8 q 5 -4 10 0 t 10 0 t 10 0 t 10 0 t 10 0 t 10 0 l 6 -30 l 6 38 l 5 -8 q 5 -4 10 0 t 10 0 t 10 0 l 6 -30 l 6 38 l 5 -8 q 5 -4 10 0 t 10 0 t 10 0 t 10 0 t 10 0 t 10 0 t 10 0 t 10 0 l 6 -30 l 6 38 l 5 -8 q 5 -4 10 0 t 10 0 t 10 0 l 6 -30 l 6 38 l 5 -8 q 5 -4 10 0 t 10 0 t 10 0 t 10 0 t 10 0"
                      fill="none" stroke="#dc2626" stroke-width="2.2" stroke-linejoin="round"/>
                <text x="90" y="69" font-size="10.5" fill="#991b1b">f波(350–600次/分)</text>
                <text x="275" y="69" font-size="10.5" fill="#991b1b">← RR绝对不等 →</text>

                <!-- 2. 室早 -->
                <line x1="10" y1="80" x2="550" y2="80" stroke="#e2e8f0"/>
                <text x="12" y="97" font-size="12" font-weight="700" fill="#0f766e">室早 (PVC)：提前宽大畸形QRS(≥0.12s)，前无P波，T波反向</text>
                <path d="M 16 130 L 36 130 Q 44 120 52 130 L 66 130 L 72 102 L 78 136 L 84 130 L 98 130 Q 108 118 118 130 L 154 130 Q 162 120 170 130 L 184 130 L 190 102 L 196 136 L 202 130 L 216 130 Q 226 118 236 130 L 254 130 L 270 88 L 288 158 L 304 130 Q 320 156 336 130 L 420 130 Q 428 120 436 130 L 450 130 L 456 102 L 462 136 L 468 130 L 482 130 Q 492 118 502 130 L 542 130"
                      fill="none" stroke="#0f766e" stroke-width="2.3" stroke-linejoin="round"/>
                <rect x="252" y="84" width="88" height="78" rx="5" fill="rgba(217,119,6,0.12)" stroke="#d97706" stroke-dasharray="3 2"/>
                <text x="296" y="174" text-anchor="middle" font-size="10.5" font-weight="700" fill="#b45309">宽大畸形QRS + 反向T</text>
                <text x="380" y="122" text-anchor="middle" font-size="10" fill="#0f766e">完全代偿间歇</text>

                <!-- 3. 房早 -->
                <line x1="10" y1="180" x2="550" y2="180" stroke="#e2e8f0"/>
                <text x="12" y="195" font-size="12" font-weight="700" fill="#2563eb">房早 (PAC)：提前异形P'波 + 正常QRS + 不完全代偿间歇</text>
                <path d="M 16 212 L 42 212 Q 50 202 58 212 L 72 212 L 78 190 L 84 216 L 90 212 L 106 212 Q 116 203 126 212 L 160 212 Q 168 202 176 212 L 190 212 L 196 190 L 202 216 L 208 212 L 222 212 Q 232 203 242 212 L 256 212 L 263 200 L 270 212 L 282 212 L 288 190 L 294 216 L 300 212 L 314 212 Q 324 203 334 212 L 392 212 Q 400 202 408 212 L 422 212 L 428 190 L 434 216 L 440 212 L 542 212"
                      fill="none" stroke="#2563eb" stroke-width="2.2" stroke-linejoin="round"/>
                <text x="263" y="196" text-anchor="middle" font-size="10.5" font-weight="700" fill="#d97706">P'</text>
              </svg>
            </div>
            <ul class="ecg-points">
              <li><strong>房颤三大特征</strong>：P波消失、f波替代、RR绝对不齐（心室率极不规则）。</li>
              <li><strong>室早 vs 房早</strong>：室早 QRS 宽大畸形（≥0.12s）且完全代偿；房早 QRS 正常且不完全代偿。</li>
            </ul>
          </article>

          <!-- 图 4：房室传导阻滞 I / II-I / II-II / III -->
          <article class="ecg-card">
            <div class="ecg-card-head">
              <h3>4. 房室传导阻滞（I / II-I / II-II / III度）</h3>
              <span class="badge badge-high">必考规律</span>
            </div>
            <div class="ecg-svg-wrap">
              <svg viewBox="0 0 560 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="I度、II度I型、II度II型、III度房室传导阻滞规律图解">
                <defs>
                  <pattern id="ecgSmall4" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M 12 0 L 0 0 0 12" fill="none" stroke="#f7ded9" stroke-width="0.6"/></pattern>
                  <pattern id="ecgLarge4" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="url(#ecgSmall4)"/><path d="M 60 0 L 0 0 0 60" fill="none" stroke="#eabbb2" stroke-width="1.1"/></pattern>
                </defs>
                <rect width="560" height="220" fill="url(#ecgLarge4)"/>
                <!-- I度 -->
                <text x="12" y="18" font-size="11.5" font-weight="700" fill="#0f766e">I度 AVB：PR恒定延长(&gt;0.20s)，无QRS脱漏</text>
                <path d="M 16 44 L 34 44 Q 42 35 50 44 L 88 44 L 94 24 L 100 48 L 106 44 L 170 44 Q 178 35 186 44 L 224 44 L 230 24 L 236 48 L 242 44 L 306 44 Q 314 35 322 44 L 360 44 L 366 24 L 372 48 L 378 44 L 540 44"
                      fill="none" stroke="#0f766e" stroke-width="2.1"/>
                <text x="68" y="40" font-size="10" fill="#2563eb">PR长</text>
                <text x="204" y="40" font-size="10" fill="#2563eb">PR等长</text>

                <!-- II度I型 文氏 -->
                <line x1="10" y1="58" x2="550" y2="58" stroke="#e2e8f0"/>
                <text x="12" y="74" font-size="11.5" font-weight="700" fill="#d97706">II度I型(文氏)：PR逐次延长 → 直到P后QRS脱漏</text>
                <path d="M 16 100 L 32 100 Q 40 91 48 100 L 62 100 L 68 80 L 74 104 L 80 100 L 142 100 Q 150 91 158 100 L 184 100 L 190 80 L 196 104 L 202 100 L 266 100 Q 274 91 282 100 L 322 100 L 328 80 L 334 104 L 340 100 L 404 100 Q 412 91 420 100 L 478 100 L 540 100"
                      fill="none" stroke="#d97706" stroke-width="2.1"/>
                <text x="55" y="112" font-size="9.5" fill="#92400e">PR短</text>
                <text x="171" y="112" font-size="9.5" fill="#92400e">PR变长</text>
                <text x="302" y="112" font-size="9.5" fill="#92400e">PR更长</text>
                <text x="444" y="96" font-size="10.5" font-weight="700" fill="#dc2626">✗ 脱漏!</text>

                <!-- II度II型 莫氏 -->
                <line x1="10" y1="118" x2="550" y2="118" stroke="#e2e8f0"/>
                <text x="12" y="134" font-size="11.5" font-weight="700" fill="#2563eb">II度II型(莫氏)：PR恒定不变 → 突然P后QRS脱漏</text>
                <path d="M 16 158 L 36 158 Q 44 149 52 158 L 72 158 L 78 138 L 84 162 L 90 158 L 160 158 Q 168 149 176 158 L 196 158 L 202 138 L 208 162 L 214 158 L 284 158 Q 292 149 300 158 L 360 158 L 408 158 Q 416 149 424 158 L 444 158 L 450 138 L 456 162 L 462 158 L 540 158"
                      fill="none" stroke="#2563eb" stroke-width="2.1"/>
                <text x="330" y="153" font-size="10.5" font-weight="700" fill="#dc2626">✗ 突然脱漏</text>

                <!-- III度 完全性 -->
                <line x1="10" y1="170" x2="550" y2="170" stroke="#e2e8f0"/>
                <text x="12" y="185" font-size="11.5" font-weight="700" fill="#dc2626">III度 AVB(完全性)：P与QRS各自独立（房室分离），心室率慢而齐</text>
                <path d="M 16 208 L 34 208 Q 42 199 50 208 L 112 208 Q 120 199 128 208 L 148 208 L 156 184 L 166 216 L 174 208 L 190 208 Q 198 199 206 208 L 268 208 Q 276 199 284 208 L 346 208 Q 354 199 362 208 L 372 208 L 380 184 L 390 216 L 398 208 L 424 208 Q 432 199 440 208 L 502 208 Q 510 199 518 208 L 540 208"
                      fill="none" stroke="#dc2626" stroke-width="2.1"/>
                <text x="42" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
                <text x="120" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
                <text x="198" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
                <text x="276" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
                <text x="354" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
                <text x="432" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
                <text x="510" y="196" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">P</text>
              </svg>
            </div>
            <ul class="ecg-points">
              <li>口诀：<strong>一度只长不脱，文氏渐长后脱，莫氏恒定突脱，三度大分离</strong>（P-P 齐、R-R 齐，但两者毫无关系）。</li>
            </ul>
          </article>
        </div>
      </section>
    `;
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
          <p class="hero-desc">按「速查知识点 → 考前救命总表 → 精刷重点母题 → 全题库扫盲与错题清零」推进，把厚教材浓缩成考场直接拿分的得分点。</p>
          <div class="hero-cta-row">
            <button class="btn btn-lg btn-hero-main" data-action="continue-last" type="button">
              ${hasLast ? `▶ 继续上次刷题（${escapeHtml(lastQ.chapterShort)} 第${escapeHtml(lastQ.number)}题）` : "▶ 开始刷第一题"}
            </button>
            <button class="btn btn-lg btn-hero-ghost" data-action="switch-view" data-view="cram" type="button">🩺 考前救命总表</button>
            <button class="btn btn-lg btn-hero-ghost" data-action="goto-wrong-book" type="button">🔥 错题专项清零 (${stats.wrongCount})</button>
            <button class="btn btn-lg btn-hero-ghost" data-action="open-exam-modal" type="button">📝 开启模拟自测</button>
            <a class="btn btn-lg btn-hero-cases" href="cases.html">📋 期末大题·案例冲刺 →</a>
          </div>
        </div>
        <div class="hero-progress-box">
          <div class="hero-progress-top">
            <strong>${stats.pct}%</strong>
            <span>已刷 ${stats.done} / ${stats.total} 题</span>
          </div>
          <div class="hero-bar"><i style="width:${stats.pct}%"></i></div>
          <p class="hero-progress-sub">已掌握 ${stats.mastered} 题 · 客观题正确率 ${stats.objDone > 0 ? stats.accuracy + "%" : "暂无记录"}</p>
          ${
            errataList.length > 0
              ? `<button class="btn btn-xs" style="align-self:flex-start;background:rgba(255,255,255,0.18);color:#fff;border-color:rgba(255,255,255,0.35);" data-action="open-errata-modal" type="button">⚠ 原书勘误避坑清单（${errataList.length} 处）</button>`
              : ""
          }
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
        <button class="stat-card is-clickable" data-action="goto-wrong-book" type="button" title="点击进入错题专项清零">
          <div class="stat-icon red">!</div>
          <div><strong>${stats.wrongCount}</strong><small>错题专项清零（点击直达 →）</small></div>
        </button>
        <button class="stat-card is-clickable" data-action="goto-favorites" type="button" title="点击进入收藏夹">
          <div class="stat-icon amber">★</div>
          <div><strong>${stats.favCount}</strong><small>收藏夹（点击直达 →）</small></div>
        </button>
      </section>

      <section class="cases-promo-banner" aria-label="期末大题与案例分析冲刺专区">
        <div class="cases-promo-body">
          <div class="cases-promo-badges">
            <span class="badge badge-high">NEW · 课堂真题同步</span>
            <span class="badge badge-type">8大万能公式</span>
            <span class="badge badge-medium">4大真题全拆解</span>
            <span class="badge badge-type">含可打印PDF手册</span>
          </div>
          <h3>📋 期末大题 · 案例分析冲刺专区（肺癌 / 糖尿病 / 乙肝肝硬化 / 急性心梗）</h3>
          <p>完整收录老师当堂板书「初步诊断→诊断依据五维框架」、8大考场万能公式、原PPT勘误纠偏、6张高频速查表、14组易错快问快答，支持背诵挖空自测与出版级 A4 PDF 下载。</p>
        </div>
        <div class="cases-promo-actions">
          <a class="btn btn-primary" href="cases.html">🚀 进入案例大题专区 →</a>
          <a class="btn btn-ghost" href="assets/downloads/健康评估_期末大题案例分析冲刺手册.pdf" download="健康评估_期末大题案例分析冲刺手册.pdf">⬇ 下载打印版 PDF</a>
        </div>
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
          ${errataList.length > 0 ? `<button class="btn btn-accent" data-action="open-errata-modal" type="button">⚠ 原书勘误清单 (${errataList.length})</button>` : ""}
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
    const isEcgChapter = ch.id === "ch08" || ch.number === 8;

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

          ${isEcgChapter ? renderEcgVisualsHtml() : ""}
          ${summaryHtml}
          ${kdHtml}
          ${tablesHtml}
          ${flashcardsHtml}
        </div>
      </div>
    `;
  }

  /* -------------------- 视图 3：考前救命总表（Cram Sheet） -------------------- */
  function renderCramView() {
    const allTables = [];
    const allMnemonics = [];
    normalizedChapters.forEach((ch) => {
      ch.quickTables.forEach((tbl) => {
        allTables.push({ chapterId: ch.id, chapterTitle: ch.title, chapterShort: ch.shortTitle, table: tbl });
      });
      ch.keyDifficulties.forEach((kd) => {
        if (kd.mnemonic && kd.mnemonic.trim()) {
          allMnemonics.push({ chapterId: ch.id, chapterTitle: ch.title, chapterShort: ch.shortTitle, kd });
        }
      });
    });

    const totalRedlines = cramSheet
      ? cramSheet.categories.reduce((acc, c) => acc + (Array.isArray(c.items) ? c.items.length : 0), 0)
      : 0;

    let bodyHtml = "";

    if (ui.cramTab === "numbers") {
      if (!cramSheet || cramSheet.categories.length === 0) {
        bodyHtml = `
          <div class="empty-state">
            <div class="empty-icon">📋</div>
            <h2>全书数字红线正在同步中</h2>
            <p>可先切换到「速查表与口诀聚合」或「心电图核心波形图解」进行考前速记。</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              <button class="btn btn-primary" data-action="set-cram-tab" data-tab="tables" type="button">📊 看全书速查表与口诀</button>
              <button class="btn" data-action="set-cram-tab" data-tab="ecg" type="button">📈 看心电图矢量图解</button>
            </div>
          </div>
        `;
      } else {
        const kw = (runtime.cramSearch || "").trim().toLowerCase();
        const catPillsHtml = [
          `<button class="status-pill ${ui.cramCategory === "ALL" ? "active" : ""}" data-action="set-cram-cat" data-cat="ALL" type="button">全部分类 (${totalRedlines})</button>`,
          ...cramSheet.categories.map((cat) => {
            const cnt = Array.isArray(cat.items) ? cat.items.length : 0;
            return `<button class="status-pill ${ui.cramCategory === cat.id ? "active" : ""}" data-action="set-cram-cat" data-cat="${escapeHtml(cat.id)}" type="button">${escapeHtml(cat.title)} (${cnt})</button>`;
          })
        ].join("");

        const sectionsHtml = cramSheet.categories
          .filter((cat) => ui.cramCategory === "ALL" || cat.id === ui.cramCategory)
          .map((cat) => {
            const items = (cat.items || []).filter((it) => {
              if (!kw) return true;
              const hay = [it.metric, it.value, it.meaning, it.tip, cat.title].join(" ").toLowerCase();
              return hay.includes(kw);
            });
            if (items.length === 0) return "";
            return `
              <section class="card cram-cat-section">
                <div class="cram-cat-head">
                  <h2>${escapeHtml(cat.title)}</h2>
                  ${cat.badge ? `<span class="badge badge-high">${escapeHtml(cat.badge)}</span>` : ""}
                  <span class="badge">${items.length} 条</span>
                </div>
                <div class="cram-items-grid">
                  ${items
                    .map((it) => {
                      const ch = it.chapterId ? chapterMap.get(it.chapterId) : null;
                      return `
                        <article class="cram-item-card">
                          <div class="cram-item-top">
                            <span class="cram-metric">${escapeHtml(it.metric)}</span>
                            ${
                              ch
                                ? `<button class="btn btn-xs btn-ghost" data-action="goto-study" data-chapter="${escapeHtml(ch.id)}" type="button" title="跳转到本章知识点">${escapeHtml(ch.shortTitle)} →</button>`
                                : ""
                            }
                          </div>
                          <span class="cram-value">${escapeHtml(it.value)}</span>
                          ${it.meaning ? `<p class="cram-meaning">${formatInlineBr(it.meaning)}</p>` : ""}
                          ${it.tip ? `<div class="cram-tip">💡 ${formatInlineBr(it.tip)}</div>` : ""}
                        </article>
                      `;
                    })
                    .join("")}
                </div>
              </section>
            `;
          })
          .filter(Boolean)
          .join("");

        bodyHtml = `
          <section class="card cram-search-bar">
            <input type="search" id="cramSearchInput" data-action="cram-search" value="${escapeHtml(runtime.cramSearch)}" placeholder="瞬时检索数字红线，如：少尿、血钾、PR间期、发热、出血点、血红蛋白...">
            <div class="cram-cat-pills">${catPillsHtml}</div>
          </section>
          ${sectionsHtml || `<div class="empty-state"><div class="empty-icon">🔍</div><h2>未找到匹配的数字红线</h2><p>换个关键词或点击「全部分类」试试。</p></div>`}
        `;
      }
    } else if (ui.cramTab === "tables") {
      const kw = (runtime.cramTablesSearch || "").trim().toLowerCase();
      const chFilter = ui.cramTablesChapter || "ALL";
      const scope = ui.cramTablesScope || "all";

      const filteredTables =
        scope === "mnemonics"
          ? []
          : allTables.filter((entry) => {
              if (chFilter !== "ALL" && entry.chapterId !== chFilter) return false;
              if (!kw) return true;
              const hay = [
                entry.chapterTitle,
                entry.table.title,
                ...(entry.table.headers || []),
                ...(entry.table.rows || []).flat()
              ]
                .join(" ")
                .toLowerCase();
              return hay.includes(kw);
            });

      const filteredMnemonics =
        scope === "tables"
          ? []
          : allMnemonics.filter((entry) => {
              if (chFilter !== "ALL" && entry.chapterId !== chFilter) return false;
              if (!kw) return true;
              const hay = [entry.chapterTitle, entry.kd.title, entry.kd.content, entry.kd.mnemonic]
                .join(" ")
                .toLowerCase();
              return hay.includes(kw);
            });

      const tablesSection =
        filteredTables.length > 0
          ? `
            <section class="card study-section-card" style="margin-bottom:16px;">
              <div class="study-section-head">
                <span class="study-section-icon">📊</span>
                <h2>全书速查对比表（命中 ${filteredTables.length} / ${allTables.length} 张）</h2>
              </div>
              ${filteredTables
                .map(
                  (entry) => `
                  <div class="quick-table-block">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                      <h3 class="quick-table-title" style="margin:0;">${escapeHtml(entry.table.title)}</h3>
                      <button class="btn btn-xs btn-ghost" data-action="goto-study" data-chapter="${escapeHtml(entry.chapterId)}" type="button">${escapeHtml(entry.chapterTitle)} →</button>
                    </div>
                    <div class="table-wrap">
                      <table class="quick-table">
                        <thead><tr>${(entry.table.headers || []).map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
                        <tbody>${(entry.table.rows || []).map((r) => `<tr>${r.map((c) => `<td>${formatInlineBr(c)}</td>`).join("")}</tr>`).join("")}</tbody>
                      </table>
                    </div>
                  </div>
                `
                )
                .join("")}
            </section>
          `
          : "";

      const mnemonicsSection =
        filteredMnemonics.length > 0
          ? `
            <section class="card study-section-card">
              <div class="study-section-head">
                <span class="study-section-icon">💡</span>
                <h2>全书重难点速记口诀（命中 ${filteredMnemonics.length} / ${allMnemonics.length} 条）</h2>
              </div>
              <div class="kd-grid">
                ${filteredMnemonics
                  .map(
                    (entry) => `
                    <article class="kd-card">
                      <div class="kd-card-head">
                        <span class="badge kd-badge-${escapeHtml(entry.kd.type || "重点")}">${escapeHtml(entry.kd.type || "重点")}</span>
                        <h3>${escapeHtml(entry.kd.title)}</h3>
                        <button class="btn btn-xs btn-ghost" style="margin-left:auto;" data-action="goto-study" data-chapter="${escapeHtml(entry.chapterId)}" type="button">${escapeHtml(entry.chapterShort)} →</button>
                      </div>
                      <div class="mnemonic-box"><strong>💡 速记口诀</strong>${formatInlineBr(entry.kd.mnemonic)}</div>
                      <div class="kd-content" style="font-size:13.5px;">${formatMultiline(entry.kd.content)}</div>
                    </article>
                  `
                  )
                  .join("")}
              </div>
            </section>
          `
          : "";

      bodyHtml = `
        <section class="card cram-search-bar">
          <input type="search" id="cramTablesSearchInput" data-action="cram-tables-search" value="${escapeHtml(runtime.cramTablesSearch)}" placeholder="跨章检索全部 ${allTables.length} 张速查对比表与 ${allMnemonics.length} 条口诀，如：杂音、啰音、黄疸、心梗、脑膜刺激征...">
          <select id="cramTablesChapterSel" data-action="cram-tables-chapter" style="min-height:38px;padding:6px 10px;border:1px solid var(--line-strong);border-radius:8px;background:#fff;">
            <option value="ALL">全部章节</option>
            ${normalizedChapters.map((c) => `<option value="${escapeHtml(c.id)}" ${chFilter === c.id ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}
          </select>
          <div class="cram-cat-pills">
            <button class="status-pill ${scope === "all" ? "active" : ""}" data-action="set-cram-tables-scope" data-scope="all" type="button">全部显示</button>
            <button class="status-pill ${scope === "tables" ? "active" : ""}" data-action="set-cram-tables-scope" data-scope="tables" type="button">仅看速查表 (${allTables.length})</button>
            <button class="status-pill ${scope === "mnemonics" ? "active" : ""}" data-action="set-cram-tables-scope" data-scope="mnemonics" type="button">仅看口诀 (${allMnemonics.length})</button>
          </div>
        </section>
        ${tablesSection}
        ${mnemonicsSection}
        ${!tablesSection && !mnemonicsSection ? `<div class="empty-state"><div class="empty-icon">🔍</div><h2>未找到匹配的速查表或口诀</h2><p>试试清空搜索词或切换为「全部章节」。</p></div>` : ""}
      `;
    } else {
      bodyHtml = renderEcgVisualsHtml();
    }

    $main.innerHTML = `
      <section class="card cram-banner">
        <div>
          <h1>🩺 ${(cramSheet && escapeHtml(cramSheet.title)) || "考前救命一页速查总表"}</h1>
          <p>${(cramSheet && escapeHtml(cramSheet.subtitle)) || "全书必背数字红线、跨章速查对比表、记忆口诀与第8章心电图波形一屏聚合，考前最后一晚直接看这里。"}</p>
        </div>
        <button class="btn btn-print" data-action="print-cram" type="button">🖨️ 打印 / 导出 A4 速查单</button>
      </section>

      <div class="cram-tabs-bar">
        <div class="cram-subtabs" role="tablist" aria-label="救命总表分类">
          <button class="cram-subtab ${ui.cramTab === "numbers" ? "active" : ""}" data-action="set-cram-tab" data-tab="numbers" type="button">🔴 全书必背数字红线 ${totalRedlines > 0 ? `(${totalRedlines})` : ""}</button>
          <button class="cram-subtab ${ui.cramTab === "tables" ? "active" : ""}" data-action="set-cram-tab" data-tab="tables" type="button">📊 ${allTables.length}张速查表 + ${allMnemonics.length}条口诀检索</button>
          <button class="cram-subtab ${ui.cramTab === "ecg" ? "active" : ""}" data-action="set-cram-tab" data-tab="ecg" type="button">📈 第8章心电图波形图解</button>
        </div>
      </div>

      ${bodyHtml}
    `;
  }

  /* -------------------- 视图 4 & 5：题库筛选 + 双栏刷题工作区 -------------------- */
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
    const typeFilters = getAvailableTypeFilters(viewKey);
    if (!typeFilters.some((t) => t.value === f.type)) {
      f.type = "ALL";
    }

    const activeSummaryParts = [];
    if (f.chapter !== "ALL") {
      const ch = chapterMap.get(f.chapter);
      if (ch) activeSummaryParts.push(ch.shortTitle);
    }
    if (f.type !== "ALL") {
      const tf = typeFilters.find((t) => t.value === f.type);
      activeSummaryParts.push(tf ? tf.label : f.type);
    }
    if (f.status !== "ALL") {
      const sf = STATUS_FILTERS.find((s) => s.value === f.status);
      activeSummaryParts.push(sf ? sf.label : f.status);
    }
    if (f.search.trim()) activeSummaryParts.push(`“${f.search.trim()}”`);

    const summaryText = activeSummaryParts.length > 0 ? activeSummaryParts.join(" · ") : isKeyView ? "全书高频重点题" : "全书全部题目";
    const wrongCount = progress.wrongIds.filter((id) => questionMap.has(id)).length;
    const favCount = progress.favoriteIds.filter((id) => questionMap.has(id)).length;

    return `
      <section class="card filter-bar-card ${ui.filterCollapsed ? "is-collapsed" : ""}" id="filterBarCard">
        <div class="filter-bar-head">
          <span class="filter-bar-title">
            ${isKeyView ? "⭐ 典型重点题" : "📚 全部综合题库"}
          </span>
          <span class="filter-summary-pill">${escapeHtml(summaryText)} · 共 ${listCount} 题</span>

          <div class="filter-head-right">
            <div class="segmented" role="group" aria-label="刷题或背题模式">
              <button class="${ui.mode === "practice" ? "active" : ""}" data-action="set-mode" data-mode="practice" type="button">✏️ 刷题</button>
              <button class="${ui.mode === "recite" ? "active" : ""}" data-action="set-mode" data-mode="recite" type="button">👁 背题</button>
            </div>
            ${!isKeyView && errataList.length > 0 ? `<button class="btn btn-sm btn-accent" data-action="open-errata-modal" type="button">⚠ 勘误 (${errataList.length})</button>` : ""}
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
              ${typeFilters.map((t) => `<option value="${t.value}" ${f.type === t.value ? "selected" : ""}>${t.label}</option>`).join("")}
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
            <input type="search" data-filter="search" data-view-key="${viewKey}" value="${escapeHtml(f.search)}" placeholder="输入关键词，如：主诉、叩诊、过清音、心梗...">
          </label>

          <button class="btn btn-sm" data-action="reset-filters" data-view-key="${viewKey}" type="button">重置筛选</button>

          <div class="status-pills-row" style="width:100%;">
            <span style="font-size:12px;color:var(--muted);font-weight:600;">快捷筛选：</span>
            <button class="status-pill ${f.status === "ALL" ? "active" : ""}" data-action="quick-status" data-view-key="${viewKey}" data-status="ALL" type="button">全部</button>
            <button class="status-pill ${f.status === "unanswered" ? "active" : ""}" data-action="quick-status" data-view-key="${viewKey}" data-status="unanswered" type="button">未做</button>
            <button class="status-pill is-wrong-pill ${f.status === "wrong" ? "active" : ""}" data-action="quick-status" data-view-key="${viewKey}" data-status="wrong" type="button">错题本 (${wrongCount})</button>
            <button class="status-pill is-fav-pill ${f.status === "fav" ? "active" : ""}" data-action="quick-status" data-view-key="${viewKey}" data-status="fav" type="button">已收藏 (${favCount})</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderWrongClearBar(viewKey, list) {
    if (ui.filters[viewKey].status !== "wrong") return "";
    const remaining = list.length;
    if (runtime.wrongSessionStart < remaining) {
      runtime.wrongSessionStart = remaining;
    }
    const startTotal = Math.max(runtime.wrongSessionStart, remaining, 1);
    const cleared = Math.max(0, startTotal - remaining);
    const pct = Math.min(100, Math.round((cleared / startTotal) * 100));

    return `
      <section class="card wrong-clear-bar" aria-label="错题专项清零进度">
        <div class="wrong-clear-left">
          <span class="wrong-clear-title">🔥 错题专项清零 · 当前错题剩余 ${remaining} 题</span>
          <div class="wrong-clear-track"><i style="width:${pct}%"></i></div>
          <span style="font-size:12px;color:var(--muted)">本轮已清 ${cleared} 题</span>
        </div>
        <div class="wrong-clear-right">
          <label class="wrong-auto-toggle">
            <input type="checkbox" data-action="toggle-auto-clear-wrong" ${ui.autoClearWrong ? "checked" : ""}>
            <span>答对后自动移出错题本并跳下一题</span>
          </label>
          ${remaining > 0 ? `<button class="btn btn-xs btn-danger" data-action="ask-clear-filtered-wrong" data-view-key="${viewKey}" type="button">清空当前错题 (${remaining})</button>` : ""}
        </div>
      </section>
    `;
  }

  function renderGroupedNav(viewKey, list, activeQid) {
    // 按题型分组（保持规范顺序）
    const groupMap = new Map();
    list.forEach((item, globalIdx) => {
      const t = item.type || "A1";
      if (!groupMap.has(t)) groupMap.set(t, []);
      groupMap.get(t).push({ item, globalIdx });
    });

    const orderedTypes = Array.from(groupMap.keys()).sort((a, b) => {
      const ia = TYPE_ORDER.indexOf(a);
      const ib = TYPE_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    const isGrid = ui.listMode === "grid";

    return orderedTypes
      .map((typeKey) => {
        const entries = groupMap.get(typeKey);
        const doneCount = entries.filter((e) => Boolean(progress.records[e.item.id])).length;
        const gKey = `${viewKey}:${typeKey}`;
        const collapsed = runtime.collapsedTypeGroups.has(gKey);
        const label = TYPE_SHORT_LABELS[typeKey] || typeKey;

        const bodyHtml = isGrid
          ? `<div class="q-grid-wrap">${entries
              .map(({ item, globalIdx }) => {
                const r = progress.records[item.id];
                const stCls = r ? r.status : isInWrongBook(item.id) ? "wrong" : "";
                const favCls = isFavorite(item.id) ? "is-fav" : "";
                const actCls = item.id === activeQid ? "active" : "";
                return `<button class="q-grid-cell ${stCls} ${favCls} ${actCls}" data-action="select-question" data-view-key="${viewKey}" data-qid="${escapeHtml(item.id)}" type="button" title="第${globalIdx + 1}题：${escapeHtml(item.stem.slice(0, 28))}">${globalIdx + 1}</button>`;
              })
              .join("")}</div>`
          : entries
              .map(({ item, globalIdx }) => {
                const r = progress.records[item.id];
                const dotCls = r ? r.status : "";
                const favMark = isFavorite(item.id) ? "★" : "";
                const wrongMark = isInWrongBook(item.id) ? "错" : "";
                const errataMark = item.errata ? "勘" : "";
                return `
                  <button class="q-nav-item ${item.id === activeQid ? "active" : ""}" data-action="select-question" data-view-key="${viewKey}" data-qid="${escapeHtml(item.id)}" type="button">
                    <span class="q-status-dot ${dotCls}" title="${r ? r.status : "未做"}"></span>
                    <span class="q-nav-num">${globalIdx + 1}</span>
                    <div class="q-nav-body">
                      <div class="q-nav-stem">${escapeHtml(item.stem)}</div>
                      <div class="q-nav-tags">
                        <span>${escapeHtml(item.type)}</span>
                        ${item.isKey ? `<span style="color:var(--accent)">重点</span>` : ""}
                        ${favMark ? `<span style="color:var(--accent)">${favMark}</span>` : ""}
                        ${wrongMark ? `<span style="color:var(--danger)">${wrongMark}</span>` : ""}
                        ${errataMark ? `<span style="color:#b45309">⚠勘误</span>` : ""}
                      </div>
                    </div>
                  </button>
                `;
              })
              .join("");

        return `
          <div class="q-group-block ${collapsed ? "is-collapsed" : ""}">
            <button class="q-group-header" data-action="toggle-type-group" data-gkey="${escapeHtml(gKey)}" type="button" aria-expanded="${!collapsed}">
              <span class="q-group-title"><span class="q-group-chevron">▼</span>${escapeHtml(label)}</span>
              <span class="q-group-count">${doneCount}/${entries.length}</span>
            </button>
            <div class="q-group-body">${bodyHtml}</div>
          </div>
        `;
      })
      .join("");
  }

  function renderPracticeView(viewKey) {
    if (viewKey === "bank" && runtime.exam) {
      renderExamView();
      return;
    }

    const list = getFilteredQuestions(viewKey);
    const filterHtml = renderFilterBar(viewKey, list.length);
    const wrongBarHtml = renderWrongClearBar(viewKey, list);

    if (list.length === 0) {
      const isWrongEmpty = ui.filters[viewKey].status === "wrong";
      $main.innerHTML = `
        ${filterHtml}
        ${wrongBarHtml}
        <div class="empty-state">
          <div class="empty-icon">${isWrongEmpty ? "🎉" : "🔍"}</div>
          <h2>${isWrongEmpty ? "太棒了！当前错题已全部清零！" : "当前筛选条件下没有题目"}</h2>
          <p>${isWrongEmpty ? "可以切换回「全部状态」继续刷题，或开启一次模拟自测检验成果。" : "可以尝试清空搜索词、切换章节，或点击下方按钮重置筛选条件。"}</p>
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
    const isBlank = q.type === "BLANK";
    const supportsCloze = CLOZE_TYPES.has(q.type);

    const navHtml = renderGroupedNav(viewKey, list, q.id);

    // 题干渲染（填空题支持逐空交互点击核对）
    let stemHtml = formatInlineBr(q.stem);
    let blankCount = 0;
    if (isBlank) {
      const br = renderBlankStem(q, inRecite);
      stemHtml = br.html;
      blankCount = br.blankCount;
    }

    // 选项 / 主观题操作区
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
      const blankControls =
        isBlank && blankCount > 0 && !inRecite
          ? `
            <button class="btn btn-xs" data-action="reveal-next-blank" data-qid="${escapeHtml(q.id)}" data-total="${blankCount}" type="button">逐空揭晓</button>
            <button class="btn btn-xs" data-action="reveal-all-blanks" data-qid="${escapeHtml(q.id)}" data-total="${blankCount}" type="button">显示全部填空</button>
            <button class="btn btn-xs btn-ghost" data-action="reset-blanks" data-qid="${escapeHtml(q.id)}" type="button">重置填空</button>
          `
          : "";

      interactionHtml = `
        <div class="subjective-hint-box">
          <span>${isBlank && blankCount > 0 ? "💡 填空题：可直接点击题干中的空白位逐空核对，或展开下方完整解析。" : "💡 主观题：先在脑中列出核心得分点，再展开核对并按 1/2/3 快速自评。"}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${blankControls}
            ${
              !inRecite
                ? `<button class="btn btn-sm ${showAnswerPanel ? "" : "btn-primary"}" data-action="toggle-reveal" data-qid="${escapeHtml(q.id)}" type="button">
                     ${showAnswerPanel ? "隐藏参考答案" : "👁 显示参考答案与解析（Space）"}
                   </button>`
                : `<span class="badge badge-medium">背题模式已自动展开</span>`
            }
          </div>
        </div>
      `;
    }

    // 右侧下半部：独立滚动解析区
    let answerScrollHtml = "";
    if (!showAnswerPanel) {
      answerScrollHtml = `
        <div class="answer-empty-placeholder">
          <span>${subjective ? "📝 点击上方「显示参考答案与解析」或按 Space 键查看" : "👆 请在上方选择答案（快捷键 A–E / 1–5），提交后此处独立滚动展示解析与口诀"}</span>
        </div>
      `;
    } else {
      const errataCalloutHtml = q.errata
        ? `
          <div class="errata-callout">
            <div class="errata-callout-head">⚠ 原书印刷/答案勘误提醒（已按临床医学标准校准）</div>
            <div class="errata-compare-row">
              <span>原书印错：<span class="errata-old">${escapeHtml(q.errata.bookAnswer || "见说明")}</span></span>
              <span>医学正解：<span class="errata-new">${escapeHtml(q.answer)}</span></span>
            </div>
            ${q.errata.note ? `<div>${formatInlineBr(q.errata.note)}</div>` : ""}
          </div>
        `
        : "";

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

      // 标准答案区（名词解释/简答/病例分析支持挖空背诵模式）
      let stdAnswerBodyHtml = formatMultiline(q.answer);
      let clozeToolbarHtml = "";
      if (supportsCloze) {
        if (ui.clozeMode) {
          const cloze = buildClozeHtml(q.answer, q.id);
          stdAnswerBodyHtml = cloze.html;
          clozeToolbarHtml = `
            <div class="cloze-toolbar">
              <button class="btn btn-xs btn-primary" data-action="toggle-cloze-mode" type="button">🧩 挖空背诵：开</button>
              <span class="cloze-counter">已揭晓 ${cloze.revealedCount}/${cloze.total}</span>
              <button class="btn btn-xs" data-action="cloze-next" data-qid="${escapeHtml(q.id)}" data-total="${cloze.total}" type="button">逐个揭晓</button>
              <button class="btn btn-xs" data-action="cloze-all" data-qid="${escapeHtml(q.id)}" data-total="${cloze.total}" type="button">全部显示</button>
              <button class="btn btn-xs btn-ghost" data-action="cloze-reset" data-qid="${escapeHtml(q.id)}" type="button">重新挖空</button>
            </div>
          `;
        } else {
          clozeToolbarHtml = `
            <div class="cloze-toolbar">
              <button class="btn btn-xs" data-action="toggle-cloze-mode" type="button">🧩 开启挖空背诵</button>
            </div>
          `;
        }
      }

      const selfRateHtml = subjective
        ? `
          <div class="self-rate-box">
            <p>对照参考答案给自己打掌握度标签（快捷键 1 已掌握 / 2 有点模糊 / 3 不会进错题本）：</p>
            <div class="self-rate-btns">
              <button class="btn btn-success ${rec && rec.status === "correct" ? "is-active-rate" : ""}" data-action="rate-subjective" data-qid="${escapeHtml(q.id)}" data-rate="correct" type="button">✓ [1] 已掌握</button>
              <button class="btn btn-accent ${rec && rec.status === "fuzzy" ? "is-active-rate" : ""}" data-action="rate-subjective" data-qid="${escapeHtml(q.id)}" data-rate="fuzzy" type="button">⚠ [2] 有点模糊</button>
              <button class="btn btn-danger ${rec && rec.status === "wrong" ? "is-active-rate" : ""}" data-action="rate-subjective" data-qid="${escapeHtml(q.id)}" data-rate="wrong" type="button">✗ [3] 不会（进错题本）</button>
            </div>
          </div>
        `
        : "";

      answerScrollHtml = `
        ${errataCalloutHtml}
        ${stripHtml}
        <div class="ans-section">
          <div class="ans-head-row">
            <h4>标准答案</h4>
            ${clozeToolbarHtml}
          </div>
          <div class="ans-body">${stdAnswerBodyHtml}</div>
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

    const splitBarHtml = showAnswerPanel
      ? `
        <div class="split-control-bar">
          <span class="split-control-label">📖 答案与解析区</span>
          <div class="split-ratio-btns" role="group" aria-label="调整上下分屏比例">
            <button class="${ui.splitMode === "balanced" ? "active" : ""}" data-action="set-split-mode" data-split="balanced" type="button">均衡分屏</button>
            <button class="${ui.splitMode === "expand-answer" ? "active" : ""}" data-action="set-split-mode" data-split="expand-answer" type="button">放大解析</button>
            <button class="${ui.splitMode === "expand-stem" ? "active" : ""}" data-action="set-split-mode" data-split="expand-stem" type="button">放大题干</button>
          </div>
        </div>
      `
      : "";

    const workspaceStateCls = showAnswerPanel ? `ans-open split-${ui.splitMode}` : "ans-collapsed";
    const bGroupTag =
      q.type === "B" && q.bGroupTotal > 0
        ? ` <span class="badge badge-info" style="margin-left:6px;">配伍同组 · 第 ${q.bGroupIndex}/${q.bGroupTotal} 题</span>`
        : "";

    $main.innerHTML = `
      ${filterHtml}
      ${wrongBarHtml}
      <div class="practice-shell ${ui.filterCollapsed ? "filters-collapsed" : ""}">
        <aside class="card q-list-panel ${runtime.mobileListOpen ? "is-drawer-open" : ""}" aria-label="题目导航列表">
          <div class="mobile-list-toggle-bar">
            <span style="font-size:13.5px;font-weight:700;">📑 题目导航（第 ${currentIdx + 1} / ${list.length} 题）</span>
            <button class="btn btn-xs btn-primary" data-action="toggle-mobile-drawer" type="button">
              ${runtime.mobileListOpen ? "▲ 收起题号抽屉" : "▼ 展开题号抽屉"}
            </button>
          </div>
          <div class="q-list-head">
            <h3>题目列表 <span>${currentIdx + 1}/${list.length}</span></h3>
            <div class="q-list-head-right">
              <div class="list-mode-toggle" role="group" aria-label="列表或题号格视图">
                <button class="${ui.listMode === "list" ? "active" : ""}" data-action="set-list-mode" data-list-mode="list" type="button">列表</button>
                <button class="${ui.listMode === "grid" ? "active" : ""}" data-action="set-list-mode" data-list-mode="grid" type="button">题号格</button>
              </div>
            </div>
          </div>
          <div class="q-list-scroll" id="qListScroll">${navHtml}</div>
          <div class="q-list-legend">
            <span><i style="background:var(--success)"></i>掌握</span>
            <span><i style="background:var(--danger)"></i>错题</span>
            <span><i style="background:var(--accent)"></i>模糊</span>
            <span><i style="background:#cbd8d4"></i>未做</span>
          </div>
        </aside>

        <section class="card q-workspace ${workspaceStateCls}" aria-label="做题工作区">
          <div class="q-stem-fixed" id="qStemFixed">
            <div class="q-topline">
              <span class="badge badge-type">${escapeHtml(q.typeLabel)}</span>
              <span class="badge">${escapeHtml(q.chapterShort)} · 第${escapeHtml(q.number)}题</span>
              ${q.isKey ? `<span class="badge badge-key">⭐ 重点母题</span>` : ""}
              ${q.errata ? `<span class="badge badge-errata" title="原书印刷存在勘误，详见解析区">⚠ 原书勘误</span>` : ""}
              ${
                q.sourcePage
                  ? `<button class="page-ref-btn" data-action="open-pdf-page" data-page="${escapeHtml(q.sourcePage)}" data-chapter="${escapeHtml(q.chapterId)}" type="button" title="点击查看原书第 ${escapeHtml(q.sourcePage)} 页高清图">📄 查看原书 P${escapeHtml(q.sourcePage)}</button>`
                  : ""
              }

              <div class="q-topline-tools">
                <button class="tool-btn ${isFavorite(q.id) ? "is-fav" : ""}" data-action="toggle-fav" data-qid="${escapeHtml(q.id)}" type="button" title="快捷键 S">
                  ${isFavorite(q.id) ? "★ 已收藏" : "☆ 收藏"}
                </button>
                <button class="tool-btn ${isInWrongBook(q.id) ? "is-wrong" : ""}" data-action="toggle-wrong" data-qid="${escapeHtml(q.id)}" type="button">
                  ${isInWrongBook(q.id) ? "✕ 移出错题本" : "+ 加入错题本"}
                </button>
              </div>
            </div>

            ${q.groupStem ? `<div class="group-stem-box"><strong>共用题干 / 共用备选答案${bGroupTag}</strong>${formatInlineBr(q.groupStem)}</div>` : ""}
            <div class="q-stem-text">${stemHtml}</div>
            ${interactionHtml}
          </div>

          ${splitBarHtml}

          <div class="q-answer-scroll" id="qAnswerScroll">
            ${answerScrollHtml}
          </div>

          <div class="q-footer-nav">
            <button class="btn" data-action="step-question" data-view-key="${viewKey}" data-delta="-1" type="button" ${currentIdx <= 0 ? "disabled" : ""}>← 上一题</button>
            <div class="kbd-hints">
              <span><kbd>←</kbd><kbd>→</kbd>切题</span>
              <span><kbd>A-E</kbd>选选项</span>
              <span><kbd>Enter</kbd>下一题</span>
              <span><kbd>Space</kbd>显隐/揭晓</span>
              <span><kbd>1-3</kbd>主观自评</span>
              <span><kbd>S</kbd>收藏</span>
            </div>
            <button class="btn btn-primary" data-action="step-question" data-view-key="${viewKey}" data-delta="1" type="button" ${currentIdx >= list.length - 1 ? "disabled" : ""}>下一题 →</button>
          </div>
        </section>
      </div>
    `;

    // 精确测量顶部偏移并写入 CSS 变量，保证底部控制栏永不掉出首屏
    scheduleWorkspaceSync();

    // 确保左侧当前题号滚入可视区
    const activeNav = $main.querySelector(".q-nav-item.active, .q-grid-cell.active");
    if (activeNav && typeof activeNav.scrollIntoView === "function") {
      activeNav.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  /* -------------------- 原书勘误避坑总览弹窗 -------------------- */
  function openErrataModal() {
    const itemsHtml =
      errataList.length > 0
        ? `<div class="errata-modal-list">${errataList
            .map(
              (item, idx) => `
              <article class="errata-item-card">
                <div class="errata-item-head">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span class="badge badge-errata">#${idx + 1}</span>
                    <span class="badge badge-type">${escapeHtml(item.chapterTitle || "")} · 第${escapeHtml(item.number || "")}题</span>
                    ${item.typeLabel ? `<span class="badge">${escapeHtml(item.typeLabel)}</span>` : ""}
                  </div>
                  <div style="display:flex;gap:6px;">
                    ${item.sourcePage ? `<button class="btn btn-xs" data-action="errata-open-pdf" data-page="${escapeHtml(item.sourcePage)}" data-chapter="${escapeHtml(item.chapterId || "")}" type="button">📄 原书 P${escapeHtml(item.sourcePage)}</button>` : ""}
                    ${item.questionId && questionMap.has(item.questionId) ? `<button class="btn btn-xs btn-primary" data-action="errata-goto-q" data-qid="${escapeHtml(item.questionId)}" type="button">直达本题 →</button>` : ""}
                  </div>
                </div>
                ${item.stemPreview ? `<div class="errata-item-stem">${escapeHtml(item.stemPreview)}</div>` : ""}
                <div class="errata-compare-row">
                  <span>原书印错：<span class="errata-old">${escapeHtml(item.bookAnswer || "—")}</span></span>
                  <span>医学正解：<span class="errata-new">${escapeHtml(item.correctedAnswer || "—")}</span></span>
                </div>
                ${item.note ? `<p class="errata-item-note">${formatInlineBr(item.note)}</p>` : ""}
              </article>
            `
            )
            .join("")}</div>`
        : `<p>当前题库暂无原书勘误记录。</p>`;

    openDialog(`
      <div class="dialog-head">
        <h2 id="dialogTitle">⚠ 全书原书印刷勘误避坑清单（共 ${errataList.length} 处）</h2>
        <button class="btn btn-ghost btn-xs" data-action="close-dialog" type="button">✕</button>
      </div>
      <div class="dialog-body">
        <p style="font-size:13px;color:var(--muted);margin-bottom:12px;">以下条目经逐题核对教材与临床指南确认原书存在印刷错漏，站内已统一按医学标准答案判分，点击可直达题目或核对原书页。</p>
        ${itemsHtml}
      </div>
      <div class="dialog-foot">
        <button class="btn btn-primary" data-action="close-dialog" type="button">我知道了</button>
      </div>
    `);
  }

  /* -------------------- PDF 原书原页高清灯箱 -------------------- */
  function openPdfLightbox(pageNum, chapterId = "") {
    const p = Math.max(1, Math.min(pdfPages.totalPages, Number(pageNum) || 1));
    runtime.pdf = {
      open: true,
      page: p,
      originPage: p,
      chapterId: chapterId || "",
      zoom: runtime.pdf.zoom || "fit"
    };
    renderPdfLightbox();
  }

  function closePdfLightbox() {
    runtime.pdf.open = false;
    if ($pdfLightbox) {
      $pdfLightbox.hidden = true;
      $pdfLightbox.innerHTML = "";
    }
  }

  function renderPdfLightbox() {
    if (!$pdfLightbox || !runtime.pdf.open) return;
    const { page, originPage, chapterId, zoom } = runtime.pdf;
    const total = pdfPages.totalPages;
    const ansPage = chapterId && pdfPages.chapterAnswerPages[chapterId] ? Number(pdfPages.chapterAnswerPages[chapterId]) : 0;
    const onAnswerPage = Boolean(ansPage && page === ansPage && originPage !== ansPage);
    const imgUrl = getPdfPageUrl(page);

    $pdfLightbox.hidden = false;
    $pdfLightbox.innerHTML = `
      <div class="pdf-lb-bar">
        <div class="pdf-lb-info">
          <span>📄 原书第 ${page} / ${total} 页</span>
          <span class="badge" style="background:rgba(255,255,255,0.16);color:#fff;">${onAnswerPage ? "本章参考答案页" : "原题所在页"}</span>
        </div>
        <div class="pdf-lb-controls">
          <button class="btn btn-xs" data-pdf-action="prev" type="button" ${page <= 1 ? "disabled" : ""}>← 上一页</button>
          <button class="btn btn-xs" data-pdf-action="next" type="button" ${page >= total ? "disabled" : ""}>下一页 →</button>
          ${
            ansPage
              ? onAnswerPage
                ? `<button class="btn btn-xs is-active" data-pdf-action="jump-origin" type="button">↩ 返回原题页 (P${originPage})</button>`
                : `<button class="btn btn-xs" data-pdf-action="jump-answer" data-page="${ansPage}" type="button">📖 本章参考答案页 (P${ansPage})</button>`
              : ""
          }
          <button class="btn btn-xs ${zoom === "fit" ? "is-active" : ""}" data-pdf-action="zoom" data-zoom="fit" type="button">适配宽度</button>
          <button class="btn btn-xs ${zoom === "100" ? "is-active" : ""}" data-pdf-action="zoom" data-zoom="100" type="button">100%</button>
          <button class="btn btn-xs ${zoom === "150" ? "is-active" : ""}" data-pdf-action="zoom" data-zoom="150" type="button">150%</button>
          <button class="btn btn-xs" data-pdf-action="close" type="button" title="按 Esc 关闭">✕ 关闭</button>
        </div>
      </div>
      <div class="pdf-lb-stage" id="pdfLbStage">
        <img class="pdf-lb-img zoom-${escapeHtml(zoom)}" id="pdfLbImg" src="${escapeHtml(imgUrl)}" alt="原书第 ${page} 页" loading="eager">
      </div>
    `;

    const imgEl = document.getElementById("pdfLbImg");
    if (imgEl) {
      imgEl.addEventListener("error", () => {
        const stage = document.getElementById("pdfLbStage");
        if (stage) {
          stage.innerHTML = `
            <div class="pdf-lb-fallback">
              <div style="font-size:32px;margin-bottom:8px;">📄</div>
              <h3 style="color:#fff;margin-bottom:6px;">原书第 P${page} 页图片暂未就绪</h3>
              <p style="font-size:13px;margin:0;opacity:0.85;">未找到页面文件（${escapeHtml(imgUrl)}）。你可以稍后刷新重试，或直接查看站内完整题干与解析。</p>
            </div>
          `;
        }
      });
    }
  }

  /* -------------------- 模拟自测模式（抽卷 / 倒计时 / 交卷 / 可折叠复盘） -------------------- */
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
      answers: {},
      submitted: false,
      onlyWrongReview: false,
      summaryCollapsed: false,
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

    let summaryCardHtml = "";
    if (exam.submitted) {
      if (exam.summaryCollapsed) {
        summaryCardHtml = `
          <section class="card exam-summary-card is-collapsed">
            <div class="exam-summary-compact">
              <span class="badge badge-medium">成绩 ${evalRes.objTotal > 0 ? evalRes.score + "分" : "主观自测"}</span>
              <span>客观 <strong>${evalRes.objCorrect}/${evalRes.objTotal}</strong></span>
              <span>主观 <strong>${evalRes.subjTotal}</strong> 题</span>
              <span>用时 <strong>${formatClock(evalRes.elapsedSec)}</strong></span>
            </div>
            <div class="sync-actions">
              ${
                evalRes.wrongObjIds.length > 0
                  ? `<button class="btn btn-xs ${exam.onlyWrongReview ? "btn-primary" : ""}" data-action="exam-toggle-wrong-only" type="button">${exam.onlyWrongReview ? "显示全部" : `仅看错题 (${evalRes.wrongObjIds.length})`}</button>`
                  : ""
              }
              <button class="btn btn-xs btn-ghost" data-action="exam-toggle-summary" type="button">▼ 展开成绩单</button>
            </div>
          </section>
        `;
      } else {
        summaryCardHtml = `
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
                  ? `<button class="btn btn-sm btn-danger" data-action="exam-batch-wrong" type="button">+ 错题收入错题本 (${evalRes.wrongObjIds.length})</button>
                     <button class="btn btn-sm ${exam.onlyWrongReview ? "btn-primary" : ""}" data-action="exam-toggle-wrong-only" type="button">${exam.onlyWrongReview ? "显示全部试题" : "仅看错题"}</button>`
                  : `<span class="badge badge-success" style="font-size:13px;padding:6px 12px;">🎉 客观题全对！</span>`
              }
              <button class="btn btn-sm" data-action="open-exam-modal" type="button">再抽一套</button>
              <button class="btn btn-sm btn-ghost" data-action="exam-toggle-summary" type="button">▲ 收起成绩条</button>
            </div>
          </section>
        `;
      }
    }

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

    const wsCls = exam.submitted ? `ans-open split-${ui.splitMode}` : "ans-collapsed";

    $main.innerHTML = `
      ${topbarHtml}
      ${summaryCardHtml}
      <div class="practice-shell">
        <aside class="card q-list-panel ${runtime.mobileListOpen ? "is-drawer-open" : ""}">
          <div class="mobile-list-toggle-bar">
            <span style="font-size:13.5px;font-weight:700;">📑 答题卡（第 ${exam.currentIndex + 1} / ${displayList.length} 题）</span>
            <button class="btn btn-xs btn-primary" data-action="toggle-mobile-drawer" type="button">
              ${runtime.mobileListOpen ? "▲ 收起答题卡" : "▼ 展开答题卡"}
            </button>
          </div>
          <div class="q-list-head">
            <h3>答题卡</h3>
            <span>${exam.currentIndex + 1} / ${displayList.length}</span>
          </div>
          <div class="q-list-scroll">${navHtml}</div>
        </aside>

        <section class="card q-workspace ${wsCls}">
          <div class="q-stem-fixed">
            <div class="q-topline">
              <span class="badge badge-type">${escapeHtml(q.typeLabel)}</span>
              <span class="badge">${escapeHtml(q.chapterShort)} · 第${escapeHtml(q.number)}题</span>
              ${multi && !exam.submitted ? `<span class="badge badge-info">多选题：可勾选多项</span>` : ""}
              ${q.sourcePage ? `<button class="page-ref-btn" data-action="open-pdf-page" data-page="${escapeHtml(q.sourcePage)}" data-chapter="${escapeHtml(q.chapterId)}" type="button">📄 P${escapeHtml(q.sourcePage)}</button>` : ""}
            </div>
            ${q.groupStem ? `<div class="group-stem-box"><strong>共用题干 / 备选答案</strong>${formatInlineBr(q.groupStem)}</div>` : ""}
            <div class="q-stem-text">${formatInlineBr(q.stem)}</div>
            ${stemInteractionHtml}
          </div>

          ${
            exam.submitted
              ? `<div class="split-control-bar">
                   <span class="split-control-label">📖 交卷复盘解析</span>
                   <div class="split-ratio-btns">
                     <button class="${ui.splitMode === "balanced" ? "active" : ""}" data-action="set-split-mode" data-split="balanced" type="button">均衡分屏</button>
                     <button class="${ui.splitMode === "expand-answer" ? "active" : ""}" data-action="set-split-mode" data-split="expand-answer" type="button">放大解析</button>
                     <button class="${ui.splitMode === "expand-stem" ? "active" : ""}" data-action="set-split-mode" data-split="expand-stem" type="button">放大题干</button>
                   </div>
                 </div>`
              : ""
          }

          <div class="q-answer-scroll">${answerAreaHtml}</div>

          <div class="q-footer-nav">
            <button class="btn" data-action="exam-step" data-delta="-1" type="button" ${exam.currentIndex <= 0 ? "disabled" : ""}>← 上一题</button>
            <span style="font-size:13px;color:var(--muted)">第 ${exam.currentIndex + 1} / ${displayList.length} 题</span>
            <button class="btn btn-primary" data-action="exam-step" data-delta="1" type="button" ${exam.currentIndex >= displayList.length - 1 ? "disabled" : ""}>下一题 →</button>
          </div>
        </section>
      </div>
    `;

    scheduleWorkspaceSync();
  }

  /* -------------------- 导出 / 导入 / 重置进度 -------------------- */
  function exportProgressJson() {
    const payload = {
      app: "health-assessment-sprint",
      version: 2,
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
    } else if (ui.view === "cram") {
      renderCramView();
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
    scheduleWorkspaceSync();
  });

  document.getElementById("headerExpandBtn").addEventListener("click", () => {
    ui.headerCollapsed = false;
    saveUi();
    syncHeaderUI();
    scheduleWorkspaceSync();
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

  // PDF 灯箱交互
  if ($pdfLightbox) {
    $pdfLightbox.addEventListener("click", (e) => {
      if (e.target === $pdfLightbox || e.target.id === "pdfLbStage") {
        closePdfLightbox();
        return;
      }
      const btn = e.target.closest("[data-pdf-action]");
      if (!btn) return;
      const act = btn.dataset.pdfAction;
      if (act === "close") {
        closePdfLightbox();
      } else if (act === "prev" && runtime.pdf.page > 1) {
        runtime.pdf.page -= 1;
        renderPdfLightbox();
      } else if (act === "next" && runtime.pdf.page < pdfPages.totalPages) {
        runtime.pdf.page += 1;
        renderPdfLightbox();
      } else if (act === "jump-answer") {
        runtime.pdf.page = Number(btn.dataset.page) || runtime.pdf.page;
        renderPdfLightbox();
      } else if (act === "jump-origin") {
        runtime.pdf.page = runtime.pdf.originPage;
        renderPdfLightbox();
      } else if (act === "zoom") {
        runtime.pdf.zoom = btn.dataset.zoom || "fit";
        renderPdfLightbox();
      }
    });
  }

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
      runtime.revealedClozes.clear();
      runtime.revealedBlanks.clear();
      saveProgress();
      closeDialog();
      showToast("已重置全部学习进度");
      render();
    } else if (action === "confirm-leave-exam") {
      stopExamTimer();
      runtime.exam = null;
      closeDialog();
      setView(btn.dataset.targetView || "dashboard");
    } else if (action === "confirm-clear-filtered-wrong") {
      const vk = btn.dataset.viewKey || "bank";
      const toRemove = new Set(getFilteredQuestions(vk).map((q) => q.id));
      progress.wrongIds = progress.wrongIds.filter((id) => !toRemove.has(id));
      saveProgress();
      closeDialog();
      showToast(`已清空 ${toRemove.size} 道错题`);
      render();
    } else if (action === "errata-goto-q") {
      const qId = btn.dataset.qid;
      closeDialog();
      ui.filters.bank = { chapter: "ALL", type: "ALL", status: "ALL", search: "" };
      setView("bank", { questionId: qId });
    } else if (action === "errata-open-pdf") {
      const p = btn.dataset.page;
      const ch = btn.dataset.chapter;
      closeDialog();
      openPdfLightbox(p, ch);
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
        runtime.wrongSessionStart = progress.wrongIds.filter((id) => questionMap.has(id)).length;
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

      case "set-cram-tab":
        ui.cramTab = el.dataset.tab || "numbers";
        saveUi();
        renderCramView();
        break;

      case "set-cram-cat":
        ui.cramCategory = el.dataset.cat || "ALL";
        saveUi();
        renderCramView();
        break;

      case "set-cram-tables-scope":
        ui.cramTablesScope = el.dataset.scope || "all";
        saveUi();
        renderCramView();
        break;

      case "print-cram":
        window.print();
        break;

      case "open-errata-modal":
        openErrataModal();
        break;

      case "open-pdf-page":
        openPdfLightbox(el.dataset.page, el.dataset.chapter);
        break;

      case "toggle-flashcard": {
        if (e.target.closest("button")) return;
        const qId = el.dataset.qid;
        if (runtime.flippedFlashcards.has(qId)) runtime.flippedFlashcards.delete(qId);
        else runtime.flippedFlashcards.add(qId);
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

      case "set-list-mode":
        ui.listMode = el.dataset.listMode === "grid" ? "grid" : "list";
        saveUi();
        render();
        break;

      case "set-split-mode":
        ui.splitMode = el.dataset.split || "balanced";
        saveUi();
        render();
        break;

      case "toggle-mobile-drawer":
        runtime.mobileListOpen = !runtime.mobileListOpen;
        render();
        break;

      case "toggle-type-group": {
        const gk = el.dataset.gkey;
        if (runtime.collapsedTypeGroups.has(gk)) runtime.collapsedTypeGroups.delete(gk);
        else runtime.collapsedTypeGroups.add(gk);
        render();
        break;
      }

      case "quick-status": {
        const vk = el.dataset.viewKey;
        ui.filters[vk].status = el.dataset.status || "ALL";
        ui.activeQuestionId[vk] = "";
        if (ui.filters[vk].status === "wrong") {
          runtime.wrongSessionStart = progress.wrongIds.filter((id) => questionMap.has(id)).length;
        }
        saveUi();
        renderPracticeView(vk);
        break;
      }

      case "reset-filters": {
        const vk = el.dataset.viewKey;
        ui.filters[vk] = { chapter: "ALL", type: "ALL", status: "ALL", search: "" };
        ui.activeQuestionId[vk] = "";
        saveUi();
        render();
        break;
      }

      case "select-question": {
        cancelAutoAdvance();
        const vk = el.dataset.viewKey;
        ui.activeQuestionId[vk] = el.dataset.qid;
        if (window.innerWidth <= 900) runtime.mobileListOpen = false;
        saveUi();
        renderPracticeView(vk);
        break;
      }

      case "step-question": {
        cancelAutoAdvance();
        const vk = el.dataset.viewKey;
        stepCurrentQuestion(vk, Number(el.dataset.delta));
        break;
      }

      case "pick-option":
        handlePickOption(el.dataset.qid, el.dataset.key);
        break;

      case "submit-multi":
        handleSubmitMulti(el.dataset.qid);
        break;

      case "toggle-reveal": {
        const qId = el.dataset.qid;
        if (runtime.revealedIds.has(qId)) runtime.revealedIds.delete(qId);
        else runtime.revealedIds.add(qId);
        render();
        break;
      }

      case "toggle-cloze-mode":
        ui.clozeMode = !ui.clozeMode;
        saveUi();
        render();
        break;

      case "reveal-cloze": {
        const qId = el.dataset.qid;
        const cIdx = Number(el.dataset.cidx);
        if (!runtime.revealedClozes.has(qId)) runtime.revealedClozes.set(qId, new Set());
        const s = runtime.revealedClozes.get(qId);
        if (s.has(cIdx)) s.delete(cIdx);
        else s.add(cIdx);
        render();
        break;
      }

      case "cloze-next": {
        const qId = el.dataset.qid;
        const total = Number(el.dataset.total) || 0;
        if (!runtime.revealedClozes.has(qId)) runtime.revealedClozes.set(qId, new Set());
        const s = runtime.revealedClozes.get(qId);
        for (let k = 0; k < total; k++) {
          if (!s.has(k)) {
            s.add(k);
            break;
          }
        }
        render();
        break;
      }

      case "cloze-all": {
        const qId = el.dataset.qid;
        const total = Number(el.dataset.total) || 0;
        const s = new Set();
        for (let k = 0; k < total; k++) s.add(k);
        runtime.revealedClozes.set(qId, s);
        render();
        break;
      }

      case "cloze-reset":
        runtime.revealedClozes.delete(el.dataset.qid);
        render();
        break;

      case "reveal-blank": {
        const qId = el.dataset.qid;
        const bIdx = Number(el.dataset.bidx);
        if (!runtime.revealedBlanks.has(qId)) runtime.revealedBlanks.set(qId, new Set());
        const s = runtime.revealedBlanks.get(qId);
        if (s.has(bIdx)) s.delete(bIdx);
        else s.add(bIdx);
        render();
        break;
      }

      case "reveal-next-blank": {
        const qId = el.dataset.qid;
        const total = Number(el.dataset.total) || 0;
        if (!runtime.revealedBlanks.has(qId)) runtime.revealedBlanks.set(qId, new Set());
        const s = runtime.revealedBlanks.get(qId);
        for (let k = 0; k < total; k++) {
          if (!s.has(k)) {
            s.add(k);
            break;
          }
        }
        render();
        break;
      }

      case "reveal-all-blanks": {
        const qId = el.dataset.qid;
        const total = Number(el.dataset.total) || 0;
        const s = new Set();
        for (let k = 0; k < total; k++) s.add(k);
        runtime.revealedBlanks.set(qId, s);
        render();
        break;
      }

      case "reset-blanks":
        runtime.revealedBlanks.delete(el.dataset.qid);
        render();
        break;

      case "rate-subjective": {
        handleSubjectiveRate(el.dataset.qid, el.dataset.rate);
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

      case "ask-clear-filtered-wrong": {
        const vk = el.dataset.viewKey || "bank";
        const cnt = getFilteredQuestions(vk).length;
        openDialog(`
          <div class="dialog-head">
            <h2 id="dialogTitle">确认清空当前筛选的错题？</h2>
            <button class="btn btn-ghost btn-xs" data-action="close-dialog" type="button">✕</button>
          </div>
          <div class="dialog-body">
            <p>将从错题本中移出当前筛选出的 <strong>${cnt}</strong> 道题（不影响已刷题记录）。确定继续吗？</p>
          </div>
          <div class="dialog-foot">
            <button class="btn" data-action="close-dialog" type="button">取消</button>
            <button class="btn btn-danger" data-action="confirm-clear-filtered-wrong" data-view-key="${escapeHtml(vk)}" type="button">确认清空</button>
          </div>
        `);
        break;
      }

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
          if (window.innerWidth <= 900) runtime.mobileListOpen = false;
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

      case "exam-toggle-summary":
        if (runtime.exam) {
          runtime.exam.summaryCollapsed = !runtime.exam.summaryCollapsed;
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

  // 筛选器与开关 change 事件
  $main.addEventListener("change", (e) => {
    const autoClear = e.target.closest('input[data-action="toggle-auto-clear-wrong"]');
    if (autoClear) {
      ui.autoClearWrong = Boolean(autoClear.checked);
      saveUi();
      showToast(ui.autoClearWrong ? "已开启：答对自动移出错题本并跳下一题" : "已关闭自动移出错题本");
      return;
    }

    const cramCh = e.target.closest('select[data-action="cram-tables-chapter"]');
    if (cramCh) {
      ui.cramTablesChapter = cramCh.value;
      saveUi();
      renderCramView();
      return;
    }

    const sel = e.target.closest("[data-filter]");
    if (!sel) return;
    const vk = sel.dataset.viewKey;
    const field = sel.dataset.filter;
    ui.filters[vk][field] = sel.value;
    ui.activeQuestionId[vk] = "";
    if (field === "status" && sel.value === "wrong") {
      runtime.wrongSessionStart = progress.wrongIds.filter((id) => questionMap.has(id)).length;
    }
    saveUi();
    renderPracticeView(vk);
  });

  // 搜索输入与考试主观题草稿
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
        const newInp = $main.querySelector(`input[data-filter="search"][data-view-key="${vk}"]`);
        if (newInp) {
          newInp.focus();
          newInp.setSelectionRange(val.length, val.length);
        }
      }, 180);
      return;
    }

    const cramSearch = e.target.closest('input[data-action="cram-search"]');
    if (cramSearch) {
      const val = cramSearch.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        runtime.cramSearch = val;
        renderCramView();
        const el = document.getElementById("cramSearchInput");
        if (el) {
          el.focus();
          el.setSelectionRange(val.length, val.length);
        }
      }, 140);
      return;
    }

    const cramTablesSearch = e.target.closest('input[data-action="cram-tables-search"]');
    if (cramTablesSearch) {
      const val = cramTablesSearch.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        runtime.cramTablesSearch = val;
        renderCramView();
        const el = document.getElementById("cramTablesSearchInput");
        if (el) {
          el.focus();
          el.setSelectionRange(val.length, val.length);
        }
      }, 140);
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

  function handleWrongAutoClear(qId) {
    if ((ui.view !== "bank" && ui.view !== "key") || ui.filters[ui.view].status !== "wrong") return false;
    if (!ui.autoClearWrong || !isInWrongBook(qId)) return false;

    const vk = ui.view;
    const beforeList = getFilteredQuestions(vk);
    const curIdx = beforeList.findIndex((item) => item.id === qId);
    const nextCandidate = beforeList[curIdx + 1] || beforeList[curIdx - 1] || null;

    showToast("✓ 答对！即将自动移出错题本并进入下一题");
    cancelAutoAdvance();
    runtime.autoAdvanceTimer = setTimeout(() => {
      runtime.autoAdvanceTimer = null;
      removeFromWrongBook(qId, true);
      if (nextCandidate) {
        ui.activeQuestionId[vk] = nextCandidate.id;
      } else {
        ui.activeQuestionId[vk] = "";
      }
      saveUi();
      if (ui.view === vk) renderPracticeView(vk);
    }, 650);
    return true;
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
      if (isOk) handleWrongAutoClear(qId);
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
    if (isOk) handleWrongAutoClear(qId);
  }

  function handleSubjectiveRate(qId, rate) {
    runtime.revealedIds.add(qId);
    recordAnswer(qId, rate, rate);
    render();
    if (rate === "correct") {
      if (!handleWrongAutoClear(qId)) {
        showToast("已标记为「已掌握」");
      }
    } else {
      showToast(rate === "fuzzy" ? "已标记为「有点模糊」" : "已加入错题本");
    }
  }

  /* -------------------- 键盘快捷键（电脑端刷题 & PDF 灯箱） -------------------- */
  document.addEventListener("keydown", (e) => {
    // 1. PDF 灯箱打开时优先响应 Esc / 左右翻页
    if (runtime.pdf.open) {
      if (e.key === "Escape") {
        e.preventDefault();
        closePdfLightbox();
      } else if (e.key === "ArrowLeft" && runtime.pdf.page > 1) {
        e.preventDefault();
        runtime.pdf.page -= 1;
        renderPdfLightbox();
      } else if (e.key === "ArrowRight" && runtime.pdf.page < pdfPages.totalPages) {
        e.preventDefault();
        runtime.pdf.page += 1;
        renderPdfLightbox();
      }
      return;
    }

    if ($dialog.open) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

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

    const subjective = isSubjective(q);
    const isAnswered = Boolean(progress.records[q.id]);
    const showAnswerPanel = ui.mode === "recite" || isAnswered || runtime.revealedIds.has(q.id);

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      cancelAutoAdvance();
      stepCurrentQuestion(viewKey, -1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      cancelAutoAdvance();
      stepCurrentQuestion(viewKey, 1);
    } else if (e.key === " " || e.code === "Space") {
      e.preventDefault();
      if (subjective && showAnswerPanel && ui.clozeMode && CLOZE_TYPES.has(q.type)) {
        const cloze = buildClozeHtml(q.answer, q.id);
        if (cloze.revealedCount < cloze.total) {
          if (!runtime.revealedClozes.has(q.id)) runtime.revealedClozes.set(q.id, new Set());
          const s = runtime.revealedClozes.get(q.id);
          for (let k = 0; k < cloze.total; k++) {
            if (!s.has(k)) {
              s.add(k);
              break;
            }
          }
          renderPracticeView(viewKey);
          return;
        }
      }
      if (subjective || (!isAnswered && ui.mode === "practice")) {
        if (runtime.revealedIds.has(q.id)) runtime.revealedIds.delete(q.id);
        else runtime.revealedIds.add(q.id);
        renderPracticeView(viewKey);
      }
    } else if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      toggleFavorite(q.id);
      renderPracticeView(viewKey);
    } else if (e.key === "Enter") {
      if (isMultipleChoice(q) && !isAnswered && runtime.multiDraft[q.id] && runtime.multiDraft[q.id].size > 0) {
        e.preventDefault();
        handleSubmitMulti(q.id);
      } else if (isAnswered || ui.mode === "recite") {
        e.preventDefault();
        cancelAutoAdvance();
        stepCurrentQuestion(viewKey, 1);
      }
    } else if (subjective && showAnswerPanel && ["1", "2", "3"].includes(e.key)) {
      e.preventDefault();
      const rateMap = { "1": "correct", "2": "fuzzy", "3": "wrong" };
      handleSubjectiveRate(q.id, rateMap[e.key]);
    } else {
      const numMap = { "1": "A", "2": "B", "3": "C", "4": "D", "5": "E" };
      const upper = e.key.toUpperCase();
      const targetKey = numMap[e.key] || (/^[A-E]$/.test(upper) ? upper : "");
      if (targetKey && !subjective && q.options.some((o) => String(o.key).toUpperCase() === targetKey)) {
        e.preventDefault();
        handlePickOption(q.id, targetKey);
      }
    }
  });

  /* -------------------- 初始化启动 -------------------- */
  render();
})();
