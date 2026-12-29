/* ==========================================================================
   《健康评估》期末大题 · 案例分析冲刺专区 交互脚本
   ========================================================================== */
(function () {
  "use strict";

  const DATA = window.CASES_DATA;
  if (!DATA) {
    document.getElementById("casesMain").innerHTML =
      '<div class="empty-search">未能加载案例数据文件 data/cases_data.js，请刷新重试。</div>';
    return;
  }

  const LS_KEY = "ha_cases_v1_state";
  const defaultState = {
    headerCollapsed: false,
    sidebarCollapsed: false,
    filterCollapsed: false,
    clozeMode: false,
    activeFilter: "all",
    drillCategory: "全部",
    checks: {},
    masteredDrills: {}
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return { ...defaultState };
      const parsed = JSON.parse(raw);
      return {
        ...defaultState,
        ...parsed,
        checks: parsed.checks || {},
        masteredDrills: parsed.masteredDrills || {}
      };
    } catch {
      return { ...defaultState };
    }
  }

  const state = loadState();
  let searchQuery = "";

  function saveState() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatRich(str) {
    const escaped = escapeHtml(str);
    return escaped.replace(/\{\{([^}]+)\}\}/g, '<mark class="cloze" tabindex="0" title="点击揭晓/遮挡">$1</mark>');
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  /* ---------- 五维诊断依据框架 SVG ---------- */
  function renderFrameworkSvg() {
    return `
      <div class="framework-svg-wrap" aria-label="老师当堂板书：初步诊断到诊断依据五维框架示意图">
        <svg viewBox="0 0 900 270" xmlns="http://www.w3.org/2000/svg" role="img">
          <defs>
            <linearGradient id="gTeal" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#0f766e"/>
              <stop offset="100%" stop-color="#149187"/>
            </linearGradient>
            <marker id="arrowTeal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e"/>
            </marker>
          </defs>
          <rect x="12" y="34" width="136" height="202" rx="14" fill="#effaf8" stroke="#0f766e" stroke-width="2"/>
          <text x="80" y="72" text-anchor="middle" font-size="16" font-weight="700" fill="#0b5d56">初步诊断</text>
          <line x1="36" y1="88" x2="124" y2="88" stroke="#a7d4cb" stroke-width="1.5"/>
          <text x="80" y="128" text-anchor="middle" font-size="15" font-weight="700" fill="#163634">如：急性心肌梗死</text>
          <text x="80" y="156" text-anchor="middle" font-size="12.5" fill="#607b77">肺癌 / 2型糖尿病</text>
          <text x="80" y="178" text-anchor="middle" font-size="12.5" fill="#607b77">肝硬化失代偿期</text>

          <line x1="152" y1="135" x2="196" y2="135" stroke="#0f766e" stroke-width="3" marker-end="url(#arrowTeal)"/>

          <rect x="204" y="92" width="96" height="86" rx="14" fill="url(#gTeal)"/>
          <text x="252" y="130" text-anchor="middle" font-size="16" font-weight="700" fill="#ffffff">诊断</text>
          <text x="252" y="154" text-anchor="middle" font-size="16" font-weight="700" fill="#ffffff">依据</text>

          <path d="M 300 135 L 330 135 M 330 34 L 330 236 M 330 34 L 352 34 M 330 84 L 352 84 M 330 135 L 352 135 M 330 186 L 352 186 M 330 236 L 352 236"
                fill="none" stroke="#0f766e" stroke-width="2" stroke-linecap="round"/>

          ${[
            { y: 16, label: "① 患者特点", desc: "年龄 / 性别 / 高危人群（例：老年人；55岁重度吸烟男性）", bg: "#e4f3f0", bd: "#0f766e" },
            { y: 66, label: "② 症状", desc: "主诉核心症状、演变、药物反应（例：心前区剧痛2h，硝酸甘油无效）", bg: "#fef5e3", bd: "#d97706" },
            { y: 117, label: "③ 体征", desc: "关键阳性查体发现（例：右锁骨上质硬淋巴结；肝掌/蜘蛛痣/蛙腹）", bg: "#eff6ff", bd: "#2563eb" },
            { y: 168, label: "④ 既往史等", desc: "慢性病史、家族史、个人危险因素（例：既往心绞痛；乙肝20年）", bg: "#f5f3ff", bd: "#7c3aed" },
            { y: 218, label: "⑤ 辅助检查", desc: "ECG、影像、实验室关键异常（例：ST弓背抬高+cTn↑；右肺门团块影）", bg: "#fef2f2", bd: "#dc2626" }
          ].map((row) => `
            <rect x="356" y="${row.y}" width="114" height="36" rx="8" fill="${row.bg}" stroke="${row.bd}" stroke-width="1.5"/>
            <text x="413" y="${row.y + 23}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#163634">${row.label}</text>
            <line x1="470" y1="${row.y + 18}" x2="492" y2="${row.y + 18}" stroke="${row.bd}" stroke-width="1.5" stroke-dasharray="3 2"/>
            <rect x="494" y="${row.y}" width="394" height="36" rx="8" fill="#ffffff" stroke="#dbe7e3" stroke-width="1.2"/>
            <text x="506" y="${row.y + 22}" font-size="11.8" fill="#3f5d59">${row.desc}</text>
          `).join("")}
        </svg>
      </div>
    `;
  }

  /* ---------- TOC 构建 ---------- */
  function buildToc() {
    const nav = document.getElementById("tocNav");
    if (!nav) return;
    const links = [
      { id: "sec-formulas", label: "01 考场 8 大万能公式", sub: false },
      ...DATA.formulas.map((f) => ({ id: f.id, label: `${f.num} · ${f.title.slice(0, 12)}`, sub: true })),
      { id: "sec-cases", label: "02 四大课堂真题全拆解", sub: false },
      ...DATA.cases.map((c) => ({ id: c.id, label: `${c.num} · ${c.title.split("（")[0]}`, sub: true })),
      { id: "sec-tables", label: "03 高频知识点速查总表 (6)", sub: false },
      { id: "sec-tips", label: "04 考场拿分技巧与避坑", sub: false },
      { id: "sec-drills", label: "05 易错对比快问快答 (14)", sub: false },
      { id: "sec-checklist", label: "06 考前终极自检清单 (18)", sub: false }
    ];
    nav.innerHTML = links
      .map(
        (item) =>
          `<a class="toc-link ${item.sub ? "is-sub" : ""}" href="#${item.id}" data-toc="${item.id}">${escapeHtml(item.label)}</a>`
      )
      .join("");
  }

  /* ---------- 搜索匹配 ---------- */
  function matchesQuery(text) {
    if (!searchQuery) return true;
    return String(text || "").toLowerCase().includes(searchQuery.toLowerCase());
  }

  /* ---------- 渲染主内容 ---------- */
  function renderMain() {
    const $main = document.getElementById("casesMain");
    const f = state.activeFilter;
    const show = (key) => f === "all" || f === key;

    const parts = [];

    // Hero + 声明（仅全部或未搜索时突出展示）
    if (f === "all" && !searchQuery) {
      parts.push(`
        <section class="cases-hero">
          <div>
            <div class="hero-badges">
              <span class="hero-badge">✚ 期末大题冲刺</span>
              <span class="hero-badge">老师当堂板书 100% 还原</span>
              <span class="hero-badge">与打印版 PDF 完全同步</span>
            </div>
            <h1>${escapeHtml(DATA.meta.title)}</h1>
            <p>${escapeHtml(DATA.meta.subtitle)}</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <a class="btn btn-lg btn-hero-main" href="#sec-formulas">📐 先背 8 大万能公式</a>
              <a class="btn btn-lg btn-hero-ghost" href="#sec-cases">🩺 直奔 4 大真题拆解</a>
              <a class="btn btn-lg btn-hero-ghost" href="${escapeHtml(DATA.meta.pdfPath)}" download="健康评估_期末大题案例分析冲刺手册.pdf">📄 下载打印版 PDF</a>
            </div>
          </div>
          <div class="hero-metrics">
            <div class="hero-metric"><strong>8 套</strong><span>考场万能解题公式</span></div>
            <div class="hero-metric"><strong>4 大</strong><span>课堂真题深度全拆解</span></div>
            <div class="hero-metric"><strong>6 张</strong><span>跨章节临床速查总表</span></div>
            <div class="hero-metric"><strong>14 + 18</strong><span>易错快答 + 自检清单</span></div>
          </div>
        </section>

        <div class="notice-strip">
          <div><strong>⚕ 医学检验参考值说明：</strong>${escapeHtml(DATA.meta.labNote)}</div>
          <div style="margin-top:6px;"><strong>📷 资料完整性说明：</strong>${escapeHtml(DATA.meta.missingPhotoNote)}</div>
        </div>
      `);
    }

    // 1. 万能公式
    if (show("formulas")) {
      const matched = DATA.formulas.filter((item) =>
        matchesQuery(item.title + item.formula + item.summary + item.rules.join(" ") + JSON.stringify(item.comparisons))
      );
      if (matched.length > 0) {
        parts.push(`
          <section class="sec-block" id="sec-formulas">
            <div class="sec-head">
              <span class="sec-num">模块 01</span>
              <h2>考场 8 大万能公式 & 解题模板</h2>
              <span class="sec-desc">先背框架再做题，考场直接按模板分层拿满分</span>
            </div>
            <div class="formula-grid">
              ${matched.map((item) => {
                const isWide = item.id === "f5" || item.comparisons.length >= 2;
                return `
                  <article class="formula-card ${isWide ? "is-wide" : ""}" id="${item.id}">
                    <div class="formula-top">
                      <span class="sem-badge sem-formula">${escapeHtml(item.num)}</span>
                      <span class="sem-badge ${item.id === "f5" ? "sem-purple" : item.id === "f7" ? "sem-red" : "sem-amber"}">${escapeHtml(item.tag)}</span>
                    </div>
                    <h3>${escapeHtml(item.title)}</h3>
                    <div class="formula-box">${formatRich(item.formula)}</div>
                    <p class="formula-summary">${formatRich(item.summary)}</p>
                    ${item.id === "f5" ? renderFrameworkSvg() : ""}
                    <ul class="formula-rules">
                      ${item.rules.map((r) => `<li>${formatRich(r)}</li>`).join("")}
                    </ul>
                    ${
                      item.comparisons && item.comparisons.length > 0
                        ? `<div class="compare-list">
                            ${item.comparisons
                              .map(
                                (c) => `
                                <div class="compare-row">
                                  <div class="compare-bad"><strong>✗ 常见扣分错例：</strong>${escapeHtml(c.bad)}<small>${escapeHtml(c.why)}</small></div>
                                  <div class="compare-good"><strong>✓ 满分标准写法：</strong>${formatRich(c.good)}</div>
                                </div>`
                              )
                              .join("")}
                          </div>`
                        : ""
                    }
                  </article>
                `;
              }).join("")}
            </div>
          </section>
        `);
      }
    }

    // 2. 四大课堂真题
    if (show("cases")) {
      const matched = DATA.cases.filter((c) => matchesQuery(JSON.stringify(c)));
      if (matched.length > 0) {
        parts.push(`
          <section class="sec-block" id="sec-cases">
            <div class="sec-head">
              <span class="sec-num">模块 02</span>
              <h2>四大课堂真题全拆解（原题 + 思维 + 满分答案 + 勘误）</h2>
              <span class="sec-desc">长答案置于独立滑动框，点击原图可高清放大核对</span>
            </div>
            ${matched.map((c) => {
              const featuredImg = (c.images || []).find((i) => i.featured);
              const otherImgs = (c.images || []).filter((i) => !i.featured);
              return `
                <article class="case-card" id="${c.id}">
                  <div class="case-banner" style="border-top:4px solid ${escapeHtml(c.accentColor)};">
                    <div>
                      <span class="sem-badge sem-blue">${escapeHtml(c.num)} · ${escapeHtml(c.badge)}</span>
                      <h3>${escapeHtml(c.title)}</h3>
                      <p class="case-subtitle">${escapeHtml(c.subtitle)}</p>
                    </div>
                  </div>
                  <div class="case-body">
                    <div class="case-stem-grid ${featuredImg ? "has-featured-img" : ""}">
                      <div class="stem-box">
                        ${c.stem
                          .map(
                            (s) => `
                            <div class="stem-item">
                              <div class="stem-label">📋 ${escapeHtml(s.label)}</div>
                              <p class="stem-text">${escapeHtml(s.text)}</p>
                            </div>`
                          )
                          .join("")}
                      </div>
                      ${
                        featuredImg
                          ? `<figure class="featured-figure" data-lightbox-src="${escapeHtml(featuredImg.src)}" data-lightbox-caption="${escapeHtml(featuredImg.caption)}">
                              <img src="${escapeHtml(featuredImg.src)}" alt="${escapeHtml(featuredImg.caption)}" loading="lazy">
                              <figcaption>🔍 点击放大 · ${escapeHtml(featuredImg.caption)}</figcaption>
                            </figure>`
                          : ""
                      }
                    </div>

                    ${
                      otherImgs.length > 0
                        ? `<div class="thumb-strip">
                            ${otherImgs
                              .map(
                                (img) =>
                                  `<button class="thumb-btn" type="button" data-lightbox-src="${escapeHtml(img.src)}" data-lightbox-caption="${escapeHtml(img.caption)}">🖼 查看原图：${escapeHtml(img.caption.split("·")[1] || img.caption)}</button>`
                              )
                              .join("")}
                          </div>`
                        : ""
                    }

                    <div class="thinking-box">
                      <h4>🧠 破题思路与理解方法</h4>
                      <ul>${c.thinking.map((t) => `<li>${formatRich(t)}</li>`).join("")}</ul>
                    </div>

                    ${c.questions
                      .map(
                        (q, idx) => `
                        <div class="qa-block">
                          <div class="qa-head">
                            <div class="qa-head-left">
                              <span class="sem-badge sem-formula">${escapeHtml(q.qnum)}</span>
                              <div class="qa-qtext">${escapeHtml(q.qtext)}</div>
                            </div>
                            <div class="qa-controls">
                              <button class="btn btn-xs btn-ghost" type="button" data-toggle-expand="qa-${c.id}-${idx}">展开全文</button>
                              <button class="btn btn-xs btn-ghost" type="button" data-toggle-hide="qa-${c.id}-${idx}">收起答案</button>
                            </div>
                          </div>
                          <div class="qa-answer-scroll" id="qa-${c.id}-${idx}">
                            <div class="qa-answer-text">${formatRich(q.answer)}</div>
                            <div class="qa-points">
                              <strong>✓ 阅卷采分点</strong>
                              <ul>${q.points.map((p) => `<li>${formatRich(p)}</li>`).join("")}</ul>
                            </div>
                            <div class="qa-pitfall"><strong>⚠ 易错避坑红线：</strong>${escapeHtml(q.pitfall)}</div>
                          </div>
                        </div>`
                      )
                      .join("")}

                    ${
                      c.amiMethodsTable
                        ? `<div class="table-card" style="box-shadow:none;background:#fbfefd;">
                            <div class="table-card-head">
                              <h3>📊 心肌梗死 8 大评估手段与方法优缺点对比总表（问题 5 满分答案）</h3>
                              <span class="sem-badge sem-red">必背压轴表</span>
                            </div>
                            <div class="table-wrap">
                              <table class="med-table">
                                <thead><tr>${c.amiMethodsTable.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
                                <tbody>
                                  ${c.amiMethodsTable.rows
                                    .map((row) => `<tr>${row.map((cell, i) => `<td>${i === 0 ? `<strong>${escapeHtml(cell)}</strong>` : formatRich(cell)}</td>`).join("")}</tr>`)
                                    .join("")}
                                </tbody>
                              </table>
                            </div>
                          </div>`
                        : ""
                    }

                    ${
                      c.errata && c.errata.length > 0
                        ? `<div class="errata-box">
                            <h4>🔍 原 PPT 隐藏错误 / 矛盾与核验勘误</h4>
                            <ul>${c.errata.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>
                          </div>`
                        : ""
                    }
                  </div>
                </article>
              `;
            }).join("")}
          </section>
        `);
      }
    }

    // 3. 高频知识点速查总表
    if (show("tables")) {
      const matched = DATA.knowledgeTables.filter((t) => matchesQuery(JSON.stringify(t)));
      if (matched.length > 0) {
        parts.push(`
          <section class="sec-block" id="sec-tables">
            <div class="sec-head">
              <span class="sec-num">模块 03</span>
              <h2>跨章节大题高频知识点速查总表</h2>
              <span class="sec-desc">6 张考场救命硬核对照表，考前 15 分钟速览</span>
            </div>
            ${matched
              .map(
                (t) => `
                <article class="table-card" id="${t.id}">
                  <div class="table-card-head">
                    <h3>${escapeHtml(t.title)}</h3>
                    <span class="sem-badge sem-amber">${escapeHtml(t.tag)}</span>
                  </div>
                  <div class="table-wrap">
                    <table class="med-table">
                      <thead><tr>${t.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
                      <tbody>
                        ${t.rows
                          .map((row) => `<tr>${row.map((cell, i) => `<td>${i === 0 ? `<strong>${escapeHtml(cell)}</strong>` : formatRich(cell)}</td>`).join("")}</tr>`)
                          .join("")}
                      </tbody>
                    </table>
                  </div>
                </article>`
              )
              .join("")}
            <p style="font-size:12.8px;color:var(--muted);margin:0;">* ${escapeHtml(DATA.meta.labNote)}</p>
          </section>
        `);
      }
    }

    // 4. 考场拿分技巧
    if (show("tips")) {
      const matched = DATA.examTips.filter((t) => matchesQuery(t.title + t.items.join(" ")));
      if (matched.length > 0) {
        parts.push(`
          <section class="sec-block" id="sec-tips">
            <div class="sec-head">
              <span class="sec-num">模块 04</span>
              <h2>期末考场拿分技巧 & 避坑红线宝典</h2>
              <span class="sec-desc">阅卷视角 + 保底抢分 + 高频错别字清零</span>
            </div>
            <div class="tips-grid">
              ${matched
                .map(
                  (t) => `
                  <article class="tip-card">
                    <h3><span>${t.icon}</span><span>${escapeHtml(t.title)}</span></h3>
                    <ul>${t.items.map((item) => `<li>${formatRich(item)}</li>`).join("")}</ul>
                  </article>`
                )
                .join("")}
            </div>
          </section>
        `);
      }
    }

    // 5. 易错对比快问快答
    if (show("drills")) {
      const categories = ["全部", ...Array.from(new Set(DATA.drills.map((d) => d.category)))];
      const matched = DATA.drills.filter((d) => {
        const catOk = state.drillCategory === "全部" || d.category === state.drillCategory;
        return catOk && matchesQuery(d.category + d.prompt + d.question + d.answer);
      });
      parts.push(`
        <section class="sec-block" id="sec-drills">
          <div class="sec-head">
            <span class="sec-num">模块 05</span>
            <h2>考前易错对比快问快答（${DATA.drills.length} 组高频改错与速判）</h2>
            <span class="sec-desc">先自己口答再点揭晓，专治主诉/一般资料/护理诊断丢分</span>
          </div>
          <div class="drill-filter-row">
            <div class="filter-pills">
              ${categories
                .map(
                  (cat) =>
                    `<button class="pill ${state.drillCategory === cat ? "active" : ""}" type="button" data-drill-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
                )
                .join("")}
            </div>
            <button class="btn btn-xs btn-outline-teal" type="button" id="toggleAllDrillsBtn">全部展开/收起解析</button>
          </div>
          <div class="drill-grid">
            ${
              matched.length > 0
                ? matched
                    .map((d) => {
                      const mastered = Boolean(state.masteredDrills[d.id]);
                      return `
                        <article class="drill-card ${mastered ? "is-mastered" : ""}" data-drill-card="${d.id}">
                          <div class="drill-top">
                            <span class="sem-badge sem-blue">${escapeHtml(d.category)}</span>
                            <span class="sem-badge ${mastered ? "sem-score" : "sem-amber"}">${mastered ? "✓ 已掌握" : "待自测"}</span>
                          </div>
                          <div class="drill-prompt">${escapeHtml(d.prompt)}</div>
                          <div class="drill-q">❓ ${escapeHtml(d.question)}</div>
                          <div class="drill-ans" id="drill-ans-${d.id}" hidden>${formatRich(d.answer)}</div>
                          <div class="drill-actions">
                            <button class="btn btn-xs btn-primary" type="button" data-reveal-drill="${d.id}">查看满分答案</button>
                            <button class="btn btn-xs btn-ghost" type="button" data-master-drill="${d.id}">${mastered ? "取消已掌握" : "✓ 标记已掌握"}</button>
                          </div>
                        </article>`;
                    })
                    .join("")
                : '<div class="empty-search">当前筛选下没有匹配的快问快答题目。</div>'
            }
          </div>
        </section>
      `);
    }

    // 6. 考前终极自检清单
    if (show("checklist")) {
      const matched = DATA.checklist.filter((c) => matchesQuery(c.group + c.text));
      if (matched.length > 0) {
        parts.push(`
          <section class="sec-block" id="sec-checklist">
            <div class="sec-head">
              <span class="sec-num">模块 06</span>
              <h2>考前终极自检清单（本地自动保存进度）</h2>
              <span class="sec-desc">逐项打钩过关，考场稳拿高分</span>
            </div>
            <div class="checklist-card">
              <div class="checklist-head">
                <strong id="checklistSummaryText">已完成 0 / ${DATA.checklist.length} 项</strong>
                <button class="btn btn-xs btn-ghost" type="button" id="resetChecklistBtn">重置勾选进度</button>
              </div>
              <div class="checklist-grid">
                ${matched
                  .map((c) => {
                    const checked = Boolean(state.checks[c.id]);
                    return `
                      <label class="check-item ${checked ? "is-checked" : ""}">
                        <input type="checkbox" data-check-id="${c.id}" ${checked ? "checked" : ""}>
                        <span><span class="check-group">${escapeHtml(c.group)}</span><span class="check-text">${escapeHtml(c.text)}</span></span>
                      </label>`;
                  })
                  .join("")}
              </div>
            </div>
          </section>
        `);
      }
    }

    if (parts.length === 0) {
      $main.innerHTML = `<div class="empty-search">未找到包含「<strong>${escapeHtml(searchQuery)}</strong>」的内容，请尝试更简短的关键词。</div>`;
    } else {
      $main.innerHTML = parts.join("");
    }

    updateChecklistUI();
  }

  /* ---------- UI 状态同步 ---------- */
  function syncChromeState() {
    const header = document.getElementById("siteHeader");
    const collapsedBar = document.getElementById("headerCollapsedBar");
    header.classList.toggle("is-collapsed", state.headerCollapsed);
    collapsedBar.setAttribute("aria-hidden", String(!state.headerCollapsed));
    document.getElementById("headerCollapseBtn").setAttribute("aria-expanded", String(!state.headerCollapsed));

    const layout = document.getElementById("casesLayout");
    layout.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
    const sideBtn = document.getElementById("sidebarToggleBtn");
    sideBtn.textContent = state.sidebarCollapsed ? "☰ 展开左侧目录" : "☰ 收起左侧目录";
    sideBtn.setAttribute("aria-expanded", String(!state.sidebarCollapsed));

    const filterBar = document.getElementById("casesFilterBar");
    filterBar.classList.toggle("is-collapsed", state.filterCollapsed);
    const fBtn = document.getElementById("filterToggleBtn");
    fBtn.textContent = state.filterCollapsed ? "🔍 展开搜索筛选" : "🔍 收起搜索筛选";
    fBtn.setAttribute("aria-expanded", String(!state.filterCollapsed));

    document.body.classList.toggle("cloze-mode", state.clozeMode);
    const cBtn = document.getElementById("clozeToggleBtn");
    const cMini = document.getElementById("clozeToggleMiniBtn");
    cBtn.classList.toggle("is-on", state.clozeMode);
    cBtn.setAttribute("aria-pressed", String(state.clozeMode));
    cBtn.textContent = state.clozeMode ? "👁 背诵挖空：开" : "👁 背诵挖空：关";
    cMini.classList.toggle("is-on", state.clozeMode);
    cMini.textContent = state.clozeMode ? "👁 挖空：开" : "👁 挖空：关";

    document.getElementById("revealAllClozeBtn").hidden = !state.clozeMode;
    document.getElementById("maskAllClozeBtn").hidden = !state.clozeMode;

    document.querySelectorAll("#sectionFilterPills .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.filter === state.activeFilter);
    });
  }

  function updateChecklistUI() {
    const total = DATA.checklist.length;
    const done = DATA.checklist.filter((c) => state.checks[c.id]).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    const badge = document.getElementById("checklistStatBadge");
    if (badge) badge.textContent = `自检进度：${done} / ${total} (${pct}%)`;
    const sp = document.getElementById("sidebarPct");
    if (sp) sp.textContent = `${pct}%`;
    const bar = document.getElementById("sidebarProgressBar");
    if (bar) bar.style.width = `${pct}%`;
    const sum = document.getElementById("checklistSummaryText");
    if (sum) sum.textContent = `已完成 ${done} / ${total} 项（${pct}%）`;
  }

  /* ---------- 灯箱 ---------- */
  const $lightbox = document.getElementById("caseLightbox");
  const $lbImg = document.getElementById("lightboxImg");
  const $lbCap = document.getElementById("lightboxCaption");

  function openLightbox(src, caption) {
    $lbImg.src = src;
    $lbCap.textContent = caption || "课堂原图预览";
    $lightbox.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    $lightbox.hidden = true;
    document.body.style.overflow = "";
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    document.getElementById("headerCollapseBtn").addEventListener("click", () => {
      state.headerCollapsed = !state.headerCollapsed;
      saveState();
      syncChromeState();
    });
    document.getElementById("headerExpandBtn").addEventListener("click", () => {
      state.headerCollapsed = false;
      saveState();
      syncChromeState();
    });

    const toggleSidebar = () => {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      saveState();
      syncChromeState();
    };
    document.getElementById("sidebarToggleBtn").addEventListener("click", toggleSidebar);
    document.getElementById("sidebarCloseInnerBtn").addEventListener("click", toggleSidebar);

    document.getElementById("filterToggleBtn").addEventListener("click", () => {
      state.filterCollapsed = !state.filterCollapsed;
      saveState();
      syncChromeState();
    });

    const toggleCloze = () => {
      state.clozeMode = !state.clozeMode;
      saveState();
      syncChromeState();
      showToast(state.clozeMode ? "已开启背诵挖空模式：点击绿色遮挡条逐条揭晓" : "已关闭背诵挖空模式");
    };
    document.getElementById("clozeToggleBtn").addEventListener("click", toggleCloze);
    document.getElementById("clozeToggleMiniBtn").addEventListener("click", toggleCloze);

    document.getElementById("revealAllClozeBtn").addEventListener("click", () => {
      document.querySelectorAll("mark.cloze").forEach((m) => m.classList.add("revealed"));
      showToast("已全部揭晓采分关键词");
    });
    document.getElementById("maskAllClozeBtn").addEventListener("click", () => {
      document.querySelectorAll("mark.cloze").forEach((m) => m.classList.remove("revealed"));
      showToast("已重新遮挡所有采分关键词");
    });

    document.getElementById("printBtn").addEventListener("click", () => window.print());

    const searchInput = document.getElementById("casesSearchInput");
    const clearBtn = document.getElementById("searchClearBtn");
    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value.trim();
      clearBtn.hidden = !searchQuery;
      renderMain();
    });
    clearBtn.addEventListener("click", () => {
      searchInput.value = "";
      searchQuery = "";
      clearBtn.hidden = true;
      renderMain();
      searchInput.focus();
    });

    document.getElementById("sectionFilterPills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter]");
      if (!btn) return;
      state.activeFilter = btn.dataset.filter;
      saveState();
      syncChromeState();
      renderMain();
    });

    // 主内容区事件委托
    document.getElementById("casesMain").addEventListener("click", (e) => {
      // 挖空点击揭晓
      const cloze = e.target.closest("mark.cloze");
      if (cloze && state.clozeMode) {
        cloze.classList.toggle("revealed");
        return;
      }

      // 原图灯箱
      const lbTrigger = e.target.closest("[data-lightbox-src]");
      if (lbTrigger) {
        openLightbox(lbTrigger.dataset.lightboxSrc, lbTrigger.dataset.lightboxCaption);
        return;
      }

      // 展开全文 / 滑动模式
      const expBtn = e.target.closest("[data-toggle-expand]");
      if (expBtn) {
        const box = document.getElementById(expBtn.dataset.toggleExpand);
        if (box) {
          box.classList.remove("is-hidden");
          const expanded = box.classList.toggle("is-expanded");
          expBtn.textContent = expanded ? "恢复滑动框" : "展开全文";
        }
        return;
      }

      // 收起/展开答案
      const hideBtn = e.target.closest("[data-toggle-hide]");
      if (hideBtn) {
        const box = document.getElementById(hideBtn.dataset.toggleHide);
        if (box) {
          const hidden = box.classList.toggle("is-hidden");
          hideBtn.textContent = hidden ? "展开答案" : "收起答案";
        }
        return;
      }

      // 快问快答分类
      const catBtn = e.target.closest("[data-drill-cat]");
      if (catBtn) {
        state.drillCategory = catBtn.dataset.drillCat;
        saveState();
        renderMain();
        return;
      }

      // 快问快答单题揭晓
      const revDrill = e.target.closest("[data-reveal-drill]");
      if (revDrill) {
        const ans = document.getElementById("drill-ans-" + revDrill.dataset.revealDrill);
        if (ans) {
          ans.hidden = !ans.hidden;
          revDrill.textContent = ans.hidden ? "查看满分答案" : "隐藏答案";
        }
        return;
      }

      // 快问快答全部展开/收起
      if (e.target.id === "toggleAllDrillsBtn") {
        const boxes = Array.from(document.querySelectorAll(".drill-ans"));
        const anyHidden = boxes.some((b) => b.hidden);
        boxes.forEach((b) => { b.hidden = !anyHidden; });
        document.querySelectorAll("[data-reveal-drill]").forEach((b) => {
          b.textContent = anyHidden ? "隐藏答案" : "查看满分答案";
        });
        return;
      }

      // 快问快答标记已掌握
      const masterBtn = e.target.closest("[data-master-drill]");
      if (masterBtn) {
        const id = masterBtn.dataset.masterDrill;
        state.masteredDrills[id] = !state.masteredDrills[id];
        saveState();
        renderMain();
        return;
      }

      // 重置清单
      if (e.target.id === "resetChecklistBtn") {
        state.checks = {};
        saveState();
        renderMain();
        showToast("已重置自检清单");
      }
    });

    // 清单勾选变化
    document.getElementById("casesMain").addEventListener("change", (e) => {
      const cb = e.target.closest("[data-check-id]");
      if (!cb) return;
      state.checks[cb.dataset.checkId] = cb.checked;
      const label = cb.closest(".check-item");
      if (label) label.classList.toggle("is-checked", cb.checked);
      saveState();
      updateChecklistUI();
    });

    // 灯箱关闭
    $lightbox.addEventListener("click", (e) => {
      if (e.target.closest("[data-close-lightbox]")) closeLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$lightbox.hidden) closeLightbox();
    });

    // TOC 点击若当前筛选隐藏了对应模块，自动切回全部
    document.getElementById("tocNav").addEventListener("click", (e) => {
      const a = e.target.closest("a.toc-link");
      if (!a) return;
      if (state.activeFilter !== "all") {
        state.activeFilter = "all";
        saveState();
        syncChromeState();
        renderMain();
      }
    });
  }

  /* ---------- 初始化 ---------- */
  buildToc();
  syncChromeState();
  renderMain();
  bindEvents();
})();
