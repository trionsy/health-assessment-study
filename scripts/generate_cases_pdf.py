# -*- coding: utf-8 -*-
"""Generate publication-grade A4 printable PDF handbook from data/cases_data.json via Playwright."""
import base64
import html
import json
import re
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r"E:\01 课程学习与作业\健康评估复习站")
DATA_PATH = ROOT / "data" / "cases_data.json"
OUT_PDF = ROOT / "outputs" / "健康评估_期末大题案例分析冲刺手册.pdf"
WEB_PDF = ROOT / "assets" / "downloads" / "健康评估_期末大题案例分析冲刺手册.pdf"
OUT_PDF.parent.mkdir(parents=True, exist_ok=True)
WEB_PDF.parent.mkdir(parents=True, exist_ok=True)


def esc(s: str) -> str:
    return html.escape(str(s or ""))


def fmt_rich(s: str) -> str:
    e = esc(s)
    return re.sub(r"\{\{([^}]+)\}\}", r'<span class="kw">\1</span>', e)


def img_to_data_uri(rel_path: str) -> str:
    p = ROOT / rel_path
    mime = "image/jpeg" if p.suffix.lower() in (".jpg", ".jpeg") else "image/webp"
    b64 = base64.b64encode(p.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def framework_svg() -> str:
    rows = [
        (16, "① 患者特点", "（教学补充）年龄/性别/风险（例：老年人；重度吸烟男性）", "#e4f3f0", "#0f766e"),
        (64, "② 症状", "（板书原话）心前区剧痛持续2h，含服硝酸甘油无效等", "#fef5e3", "#d97706"),
        (112, "③ 体征", "（教学补充）右锁骨上质硬淋巴结；肝掌/蜘蛛痣/蛙腹等", "#eff6ff", "#2563eb"),
        (160, "④ 既往史等", "（教学补充）慢性病史、家族史、个人危险因素", "#f5f3ff", "#7c3aed"),
        (208, "⑤ 辅助检查", "（教学补充）12导联ECG、hs-cTn动态、影像与化验异常", "#fef2f2", "#dc2626"),
    ]
    rows_svg = "".join(
        f'<rect x="336" y="{y}" width="108" height="34" rx="7" fill="{bg}" stroke="{bd}" stroke-width="1.4"/>'
        f'<text x="390" y="{y+22}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#163634">{lbl}</text>'
        f'<line x1="444" y1="{y+17}" x2="462" y2="{y+17}" stroke="{bd}" stroke-width="1.4" stroke-dasharray="3 2"/>'
        f'<rect x="464" y="{y}" width="404" height="34" rx="7" fill="#ffffff" stroke="#dbe7e3" stroke-width="1.1"/>'
        f'<text x="474" y="{y+21}" font-size="11" fill="#334e4a">{desc}</text>'
        for y, lbl, desc, bg, bd in rows
    )
    return f"""
    <div class="svg-box">
      <svg viewBox="0 0 880 256" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e"/>
          </marker>
        </defs>
        <rect x="10" y="28" width="128" height="198" rx="12" fill="#effaf8" stroke="#0f766e" stroke-width="1.8"/>
        <text x="74" y="64" text-anchor="middle" font-size="15" font-weight="700" fill="#0b5d56">初步诊断</text>
        <line x1="30" y1="78" x2="118" y2="78" stroke="#a7d4cb" stroke-width="1.2"/>
        <text x="74" y="116" text-anchor="middle" font-size="14" font-weight="700" fill="#163634">急性心肌梗死</text>
        <text x="74" y="144" text-anchor="middle" font-size="11.5" fill="#526e6a">肺癌 / 2型糖尿病</text>
        <text x="74" y="164" text-anchor="middle" font-size="11.5" fill="#526e6a">肝硬化失代偿期</text>
        <line x1="142" y1="127" x2="180" y2="127" stroke="#0f766e" stroke-width="2.6" marker-end="url(#arr)"/>
        <rect x="188" y="86" width="90" height="82" rx="12" fill="#0f766e"/>
        <text x="233" y="122" text-anchor="middle" font-size="15" font-weight="700" fill="#ffffff">诊断</text>
        <text x="233" y="144" text-anchor="middle" font-size="15" font-weight="700" fill="#ffffff">依据</text>
        <path d="M 278 127 L 310 127 M 310 33 L 310 225 M 310 33 L 332 33 M 310 81 L 332 81 M 310 129 L 332 129 M 310 177 L 332 177 M 310 225 L 332 225"
              fill="none" stroke="#0f766e" stroke-width="1.8" stroke-linecap="round"/>
        {rows_svg}
      </svg>
    </div>
    """


def build_html(data: dict) -> str:
    meta = data["meta"]

    # Section 1: Formulas
    formulas_html = []
    for f in data["formulas"]:
        rules_li = "".join(f"<li>{fmt_rich(r)}</li>" for r in f["rules"])
        comp_html = ""
        if f.get("comparisons"):
            rows = "".join(
                f'<tr><td class="bad-cell"><b>✗</b> {esc(c["bad"])}<div class="why">{esc(c["why"])}</div></td>'
                f'<td class="good-cell"><b>✓</b> {fmt_rich(c["good"])}</td></tr>'
                for c in f["comparisons"]
            )
            comp_html = f'<table class="mini-table"><thead><tr><th style="width:52%">常见扣分错例与原因</th><th>满分标准写法</th></tr></thead><tbody>{rows}</tbody></table>'

        svg_block = framework_svg() if f["id"] == "f5" else ""
        formulas_html.append(
            f"""
            <div class="formula-card">
              <div class="card-head">
                <span class="tag tag-teal">{esc(f["num"])}</span>
                <h3>{esc(f["title"])}</h3>
                <span class="tag tag-amber">{esc(f["tag"])}</span>
              </div>
              <div class="formula-bar">{fmt_rich(f["formula"])}</div>
              <p class="card-summary">{fmt_rich(f["summary"])}</p>
              {svg_block}
              <ul class="tight-list">{rules_li}</ul>
              {comp_html}
            </div>
            """
        )

    # Section 2: Cases
    cases_html = []
    for c in data["cases"]:
        stems = "".join(
            f'<div class="stem-row"><span class="stem-lbl">{esc(s["label"])}：</span>{esc(s["text"])}</div>'
            for s in c["stem"]
        )
        feat_img_html = ""
        for img in c.get("images", []):
            if img.get("featured"):
                uri = img_to_data_uri(img.get("pdfSrc") or img["src"])
                feat_img_html = (
                    f'<figure class="case-fig"><img src="{uri}" alt="{esc(img["caption"])}">'
                    f'<figcaption>{esc(img["caption"])}</figcaption></figure>'
                )
                break

        thinking_li = "".join(f"<li>{fmt_rich(t)}</li>" for t in c["thinking"])
        qa_blocks = []
        for q in c["questions"]:
            pts = "".join(f"<li>{fmt_rich(p)}</li>" for p in q["points"])
            extra_cls = " case-q6" if c["id"] == "case-dm" and q["qnum"] == "问题 6" else ""
            qa_blocks.append(
                f"""
                <div class="qa-item{extra_cls}">
                  <div class="qa-title"><span class="tag tag-teal">{esc(q["qnum"])}</span> {esc(q["qtext"])}</div>
                  <div class="qa-ans">{fmt_rich(q["answer"])}</div>
                  <div class="qa-meta-grid">
                    <div class="qa-pts"><b>✓ 采分点：</b><ul>{pts}</ul></div>
                    <div class="qa-pit"><b>⚠ 易错避坑：</b>{esc(q["pitfall"])}</div>
                  </div>
                </div>
                """
            )

        ami_tbl = ""
        if c.get("amiMethodsTable"):
            mt = c["amiMethodsTable"]
            ths = "".join(f"<th>{esc(h)}</th>" for h in mt["headers"])
            trs = "".join(
                "<tr>" + "".join(
                    f"<td>{'<b>'+esc(cell)+'</b>' if i == 0 else fmt_rich(cell)}</td>"
                    for i, cell in enumerate(row)
                ) + "</tr>"
                for row in mt["rows"]
            )
            ami_tbl = (
                f'<div class="sub-table-wrap"><h4>心肌梗死 9 大评估手段与方法优缺点对比总表（问题 5）</h4>'
                f'<table class="data-table"><thead><tr>{ths}</tr></thead><tbody>{trs}</tbody></table></div>'
            )

        errata_html = ""
        if c.get("errata"):
            eli = "".join(f"<li>{esc(e)}</li>" for e in c["errata"])
            errata_html = f'<div class="errata-card"><h4>🔍 原 PPT 隐藏错误 / 矛盾与核验勘误</h4><ul class="tight-list">{eli}</ul></div>'

        cases_html.append(
            f"""
            <section class="case-section">
              <div class="case-header" style="border-left-color:{esc(c['accentColor'])}">
                <div class="case-kicker">{esc(c["num"])} · {esc(c["badge"])}</div>
                <h2>{esc(c["title"])}</h2>
                <div class="case-sub">{esc(c["subtitle"])}</div>
              </div>
              <div class="stem-card {'with-fig' if feat_img_html else ''}">
                <div class="stem-col">{stems}</div>
                {feat_img_html}
              </div>
              <div class="think-card">
                <h4>🧠 破题思路与理解方法</h4>
                <ul class="tight-list">{thinking_li}</ul>
              </div>
              {''.join(qa_blocks)}
              {ami_tbl}
              {errata_html}
            </section>
            """
        )

    # Section 3: Knowledge tables
    tables_html = []
    for t in data["knowledgeTables"]:
        ths = "".join(f"<th>{esc(h)}</th>" for h in t["headers"])
        trs = "".join(
            "<tr>" + "".join(
                f"<td>{'<b>'+esc(cell)+'</b>' if i == 0 else fmt_rich(cell)}</td>"
                for i, cell in enumerate(row)
            ) + "</tr>"
            for row in t["rows"]
        )
        tables_html.append(
            f"""
            <div class="tbl-block">
              <div class="tbl-head"><h3>{esc(t["title"])}</h3><span class="tag tag-amber">{esc(t["tag"])}</span></div>
              <table class="data-table"><thead><tr>{ths}</tr></thead><tbody>{trs}</tbody></table>
            </div>
            """
        )

    # Section 4: Exam tips
    tips_html = "".join(
        f"""
        <div class="tip-card">
          <h3>{t["icon"]} {esc(t["title"])}</h3>
          <ul class="tight-list">{''.join(f'<li>{fmt_rich(i)}</li>' for i in t['items'])}</ul>
        </div>
        """
        for t in data["examTips"]
    )

    # Section 5: Drills & Checklist
    drills_html = "".join(
        f"""
        <div class="drill-card">
          <div class="drill-cat">{esc(d["category"])}</div>
          <div class="drill-p">{esc(d["prompt"])}</div>
          <div class="drill-q">问：{esc(d["question"])}</div>
          <div class="drill-a"><b>答：</b>{fmt_rich(d["answer"])}</div>
        </div>
        """
        for d in data["drills"]
    )

    checklist_html = "".join(
        f'<div class="ck-row"><span class="ck-box">□</span><span class="ck-grp">{esc(ck["group"])}</span><span>{esc(ck["text"])}</span></div>'
        for ck in data["checklist"]
    )

    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>《健康评估》期末大题 · 案例分析冲刺手册</title>
<style>
  @page {{
    size: A4 portrait;
    margin: 15mm 13mm 16mm 13mm;
  }}
  @page :first {{
    margin: 12mm 13mm 12mm 13mm;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif;
    font-size: 9.4pt;
    line-height: 1.56;
    color: #163634;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}
  h1, h2, h3, h4 {{ margin: 0; line-height: 1.32; color: #102d2b; break-after: avoid; }}
  p {{ margin: 0 0 6px; }}
  .kw {{
    font-weight: 700;
    color: #0b5d56;
    background: #e6f6f3;
    padding: 0 3px;
    border-radius: 3px;
  }}
  .tag {{
    display: inline-block;
    font-size: 7.8pt;
    font-weight: 700;
    padding: 1.5px 7px;
    border-radius: 999px;
    white-space: nowrap;
  }}
  .tag-teal {{ background: #d9f2ec; color: #0b5d56; border: 0.6pt solid #99d5c9; }}
  .tag-amber {{ background: #fef3c7; color: #92400e; border: 0.6pt solid #fcd34d; }}

  /* Cover page */
  .cover-page {{
    page-break-after: always;
    min-height: 266mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    border: 1.5pt solid #cfe4df;
    border-radius: 12px;
    padding: 18mm 14mm 12mm;
    background: linear-gradient(180deg, #f2fbf9 0%, #ffffff 34%, #ffffff 100%);
    position: relative;
  }}
  .cover-top-bar {{
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 7mm;
    background: linear-gradient(90deg, #0b5d56, #0f766e, #158f84);
    border-radius: 10px 10px 0 0;
  }}
  .cover-kicker {{
    font-size: 10pt;
    font-weight: 700;
    color: #0f766e;
    letter-spacing: 1px;
    margin-bottom: 6mm;
  }}
  .cover-title {{
    font-size: 26pt;
    font-weight: 800;
    color: #0b3c38;
    line-height: 1.24;
    margin-bottom: 4mm;
  }}
  .cover-sub {{
    font-size: 11.5pt;
    color: #3f5d59;
    margin-bottom: 8mm;
  }}
  .cover-stats {{
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-bottom: 8mm;
  }}
  .cover-stat {{
    background: #effaf8;
    border: 0.8pt solid #a7d4cb;
    border-radius: 8px;
    padding: 9px 10px;
    text-align: center;
  }}
  .cover-stat b {{ display: block; font-size: 15pt; color: #0f766e; }}
  .cover-stat span {{ font-size: 8.4pt; color: #476662; }}
  .cover-toc {{
    border: 0.8pt solid #dbe7e3;
    border-radius: 8px;
    padding: 11px 14px;
    background: #fbfefd;
    margin-bottom: 7mm;
  }}
  .cover-toc h3 {{ font-size: 11pt; color: #0b5d56; margin-bottom: 7px; border-bottom: 1pt solid #d9f2ec; padding-bottom: 4px; }}
  .toc-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 5px 16px; font-size: 9.2pt; }}
  .toc-row {{ display: flex; gap: 6px; }}
  .toc-row b {{ color: #0f766e; flex-shrink: 0; }}
  .cover-notice {{
    background: #fffdf5;
    border: 0.8pt solid #f2d399;
    border-left: 3.5pt solid #d97706;
    border-radius: 6px;
    padding: 9px 11px;
    font-size: 8.3pt;
    color: #5c3d0e;
    line-height: 1.55;
  }}
  .cover-footer {{
    margin-top: 6mm;
    padding-top: 4mm;
    border-top: 0.8pt solid #dbe7e3;
    display: flex;
    justify-content: space-between;
    font-size: 8.5pt;
    color: #607b77;
  }}

  /* Section Banners */
  .sec-banner {{
    background: linear-gradient(90deg, #0f766e, #158f84);
    color: #ffffff;
    padding: 8px 13px;
    border-radius: 8px;
    margin: 0 0 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    break-after: avoid;
  }}
  .sec-banner h2 {{ color: #ffffff; font-size: 13pt; }}
  .sec-banner span {{ font-size: 8.5pt; opacity: 0.92; }}
  .page-break {{ page-break-before: always; }}

  /* Formula cards */
  .formula-card {{
    border: 0.8pt solid #cfe0dc;
    border-radius: 8px;
    padding: 9px 11px;
    margin-bottom: 9px;
    background: #ffffff;
    break-inside: avoid;
  }}
  .card-head {{
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 5px;
  }}
  .card-head h3 {{ font-size: 10.6pt; flex: 1; }}
  .formula-bar {{
    background: #effaf8;
    border: 0.7pt solid #a7d4cb;
    border-left: 3pt solid #0f766e;
    border-radius: 5px;
    padding: 5px 9px;
    font-weight: 700;
    color: #0b5d56;
    font-size: 9.2pt;
    margin-bottom: 5px;
  }}
  .card-summary {{ font-size: 8.8pt; color: #3f5d59; margin-bottom: 5px; }}
  .tight-list {{ margin: 0; padding-left: 16px; font-size: 8.9pt; }}
  .tight-list li {{ margin-bottom: 3px; white-space: pre-line; }}
  .svg-box {{
    border: 0.7pt solid #a7d4cb;
    border-radius: 6px;
    padding: 6px;
    margin: 5px 0 6px;
    background: #fbfefd;
  }}
  .svg-box svg {{ width: 100%; height: auto; display: block; }}

  .mini-table, .data-table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 8.3pt;
    margin-top: 6px;
  }}
  .mini-table th, .data-table th {{
    background: #e4f3f0;
    color: #0b5d56;
    font-weight: 700;
    text-align: left;
    padding: 5px 7px;
    border: 0.6pt solid #a7d4cb;
  }}
  .mini-table td, .data-table td {{
    padding: 5px 7px;
    border: 0.6pt solid #d4e3df;
    vertical-align: top;
  }}
  .data-table thead, .mini-table thead {{ display: table-header-group; }}
  .data-table tr, .mini-table tr {{ break-inside: avoid; page-break-inside: avoid; }}
  .sub-table-wrap h4 {{ break-after: avoid; page-break-after: avoid; }}
  .qa-item {{ break-inside: auto; }}
  .qa-item.case-q6 {{ break-before: page; page-break-before: always; }}
  .data-table tbody tr:nth-child(even) {{ background: #f8fcfb; }}
  .bad-cell {{ background: #fff7f7; }}
  .bad-cell b {{ color: #dc2626; }}
  .bad-cell .why {{ font-size: 7.8pt; color: #6b7280; margin-top: 2px; }}
  .good-cell {{ background: #f4fdf7; }}
  .good-cell b {{ color: #15803d; }}

  /* Case sections */
  .case-section {{ page-break-before: always; }}
  .case-header {{
    background: #f4faf8;
    border: 0.8pt solid #cfe0dc;
    border-left: 4.5pt solid #0f766e;
    border-radius: 8px;
    padding: 8px 12px;
    margin-bottom: 9px;
    break-after: avoid;
  }}
  .case-kicker {{ font-size: 8.2pt; font-weight: 700; color: #0f766e; margin-bottom: 2px; }}
  .case-header h2 {{ font-size: 13pt; margin-bottom: 2px; }}
  .case-sub {{ font-size: 8.6pt; color: #476662; }}

  .stem-card {{
    background: #f7faf9;
    border: 0.8pt solid #d4e3df;
    border-radius: 7px;
    padding: 8px 10px;
    margin-bottom: 8px;
    font-size: 8.6pt;
  }}
  .stem-card.with-fig {{
    display: grid;
    grid-template-columns: 1.45fr 0.85fr;
    gap: 10px;
    align-items: start;
  }}
  .stem-row {{ margin-bottom: 5px; white-space: pre-line; }}
  .stem-row:last-child {{ margin-bottom: 0; }}
  .stem-lbl {{ font-weight: 700; color: #0b5d56; }}
  .case-fig {{
    margin: 0;
    background: #ffffff;
    border: 0.7pt solid #c2d6cf;
    border-radius: 6px;
    padding: 5px;
    text-align: center;
  }}
  .case-fig img {{ width: 100%; max-height: 58mm; object-fit: contain; border-radius: 4px; }}
  .case-fig figcaption {{ font-size: 7.4pt; color: #526e6a; margin-top: 4px; text-align: left; line-height: 1.38; }}

  .think-card {{
    background: #f0f9ff;
    border: 0.8pt solid #bae6fd;
    border-left: 3.5pt solid #0284c7;
    border-radius: 7px;
    padding: 7px 10px;
    margin-bottom: 8px;
    break-inside: avoid;
  }}
  .think-card h4 {{ font-size: 9.4pt; color: #0369a1; margin-bottom: 4px; }}

  .qa-item {{
    border: 0.8pt solid #c8dbd6;
    border-radius: 7px;
    padding: 8px 10px;
    margin-bottom: 8px;
    background: #ffffff;
  }}
  .qa-title {{
    font-weight: 700;
    font-size: 9.5pt;
    color: #102d2b;
    padding-bottom: 5px;
    margin-bottom: 5px;
    border-bottom: 0.6pt dashed #cfe0dc;
    white-space: pre-line;
    break-after: avoid;
  }}
  .qa-ans {{
    font-size: 8.8pt;
    line-height: 1.58;
    white-space: pre-line;
    margin-bottom: 6px;
  }}
  .qa-meta-grid {{
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
    gap: 8px;
    break-inside: avoid;
  }}
  .qa-pts {{
    background: #eefaf1;
    border: 0.6pt solid #bbf7d0;
    border-radius: 5px;
    padding: 5px 8px;
    font-size: 8.1pt;
  }}
  .qa-pts b {{ color: #15803d; }}
  .qa-pts ul {{ margin: 2px 0 0; padding-left: 14px; }}
  .qa-pit {{
    background: #fef2f2;
    border: 0.6pt solid #fecaca;
    border-radius: 5px;
    padding: 5px 8px;
    font-size: 8.1pt;
    color: #991b1b;
  }}

  .sub-table-wrap {{ margin: 8px 0; }}
  .sub-table-wrap h4 {{ font-size: 9.8pt; color: #0b5d56; margin-bottom: 4px; }}

  .errata-card {{
    background: #fff8f1;
    border: 0.8pt solid #fed7aa;
    border-left: 3.5pt solid #ea580c;
    border-radius: 7px;
    padding: 7px 10px;
    margin-top: 6px;
    break-inside: avoid;
  }}
  .errata-card h4 {{ font-size: 9.2pt; color: #c2410c; margin-bottom: 4px; }}
  .errata-card li {{ color: #7c2d12; font-size: 8.4pt; }}

  /* Tables & Tips */
  .tbl-block {{ margin-bottom: 10px; break-inside: avoid; }}
  .tbl-head {{ display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; break-after: avoid; }}
  .tbl-head h3 {{ font-size: 10pt; color: #0b5d56; }}
  .lab-footnote {{ font-size: 8pt; color: #607b77; margin-top: 6px; }}

  .tips-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }}
  .tip-card {{
    border: 0.8pt solid #cfe0dc;
    border-radius: 8px;
    padding: 9px 11px;
    background: #fbfefd;
    break-inside: avoid;
  }}
  .tip-card h3 {{ font-size: 9.8pt; color: #0b5d56; margin-bottom: 5px; }}

  /* Drills & Checklist */
  .drills-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }}
  .drill-card {{
    border: 0.8pt solid #cfe0dc;
    border-radius: 7px;
    padding: 7px 9px;
    background: #ffffff;
    font-size: 8.4pt;
    break-inside: avoid;
  }}
  .drill-cat {{ font-size: 7.6pt; font-weight: 700; color: #2563eb; margin-bottom: 3px; }}
  .drill-p {{ background: #f6f9f8; padding: 4px 6px; border-left: 2.5pt solid #d97706; border-radius: 4px; font-weight: 600; margin-bottom: 3px; }}
  .drill-q {{ color: #0b5d56; font-weight: 600; margin-bottom: 3px; }}
  .drill-a {{ background: #eefaf1; padding: 4px 6px; border-radius: 4px; white-space: pre-line; }}

  .ck-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 5px 12px; margin-top: 6px; }}
  .ck-row {{
    display: flex;
    align-items: flex-start;
    gap: 5px;
    font-size: 8.4pt;
    padding: 4px 6px;
    border: 0.6pt solid #dbe7e3;
    border-radius: 5px;
    background: #fafdfc;
    break-inside: avoid;
  }}
  .ck-box {{ font-size: 10pt; line-height: 1.2; color: #0f766e; font-weight: 700; }}
  .ck-grp {{ font-size: 7.4pt; font-weight: 700; color: #0b5d56; background: #d9f2ec; padding: 1px 5px; border-radius: 999px; white-space: nowrap; flex-shrink: 0; }}
</style>
</head>
<body>
  <!-- 封面页 -->
  <section class="cover-page">
    <div class="cover-top-bar"></div>
    <div>
      <div class="cover-kicker">✚ 《健康评估》期末冲刺 · 出版级可打印复习手册</div>
      <h1 class="cover-title">期末大题 · 案例分析<br>万能公式与真题全拆解手册</h1>
      <div class="cover-sub">{esc(meta["subtitle"])}</div>

      <div class="cover-stats">
        <div class="cover-stat"><b>8 套</b><span>考场万能解题公式</span></div>
        <div class="cover-stat"><b>4 大</b><span>课堂真题深度全拆解</span></div>
        <div class="cover-stat"><b>9 大</b><span>AMI 评估手段全对比</span></div>
        <div class="cover-stat"><b>14 + 18</b><span>易错快答 + 考前自检</span></div>
      </div>

      <div class="cover-toc">
        <h3>📑 手册结构导航（核心文字与在线站 cases.html 同步；PDF 印制精选原图，网页含更多原图灯箱）</h3>
        <div class="toc-grid">
          <div class="toc-row"><b>模块 01</b><span>考场 8 大万能公式（含板书五维框架图）</span></div>
          <div class="toc-row"><b>模块 02-1</b><span>案例一：原发性支气管肺癌（含胸片原图）</span></div>
          <div class="toc-row"><b>模块 02-2</b><span>案例二：2型糖尿病（含补录主诉体检原图）</span></div>
          <div class="toc-row"><b>模块 02-3</b><span>案例三：乙肝后肝硬化失代偿期（8问大满贯）</span></div>
          <div class="toc-row"><b>模块 02-4</b><span>案例四：急性心肌梗死（含板书原图 + 9大评估表）</span></div>
          <div class="toc-row"><b>模块 03</b><span>跨章节 6 张高频知识点与检验参考速查表</span></div>
          <div class="toc-row"><b>模块 04</b><span>期末考场拿分技巧、保底策略与错别字禁区</span></div>
          <div class="toc-row"><b>模块 05</b><span>14 组易错对比快问快答 + 18 条考前自检清单</span></div>
        </div>
      </div>

      <div class="cover-notice">
        <div><b>⚕ 医学检验参考值审慎声明：</b>{esc(meta["labNote"])}</div>
        <div style="margin-top:4px;"><b>📷 原始课堂资料核验说明：</b>{esc(meta["missingPhotoNote"])}</div>
      </div>
    </div>

    <div class="cover-footer">
      <span>在线互动刷题与背诵挖空版：https://trionsy.github.io/health-assessment-study/cases.html</span>
      <span>{esc(meta["version"])} · 适用 A4 双面打印 / 平板批注</span>
    </div>
  </section>

  <!-- 模块 01：万能公式 -->
  <section>
    <div class="sec-banner">
      <h2>模块 01 · 考场 8 大万能公式 & 解题模板总表</h2>
      <span>先背骨架再套病例，阅卷踩点稳拿满分</span>
    </div>
    {''.join(formulas_html)}
  </section>

  <!-- 模块 02：四大课堂真题 -->
  {''.join(cases_html)}

  <!-- 模块 03：速查总表 -->
  <section class="page-break">
    <div class="sec-banner">
      <h2>模块 03 · 跨章节大题高频知识点速查总表（6 张）</h2>
      <span>考前 15 分钟速览 · 检验与体征得分词全覆盖</span>
    </div>
    {''.join(tables_html)}
    <div class="lab-footnote">* {esc(meta["labNote"])}</div>
  </section>

  <!-- 模块 04：考场拿分技巧 -->
  <section class="page-break">
    <div class="sec-banner">
      <h2>模块 04 · 期末考场拿分技巧 & 避坑红线宝典</h2>
      <span>阅卷视角 + 保底抢分 + 高频错别字清零</span>
    </div>
    <div class="tips-grid">{tips_html}</div>
  </section>

  <!-- 模块 05：14组易错快问快答 + 自检清单 -->
  <section class="page-break">
    <div class="sec-banner">
      <h2>模块 05 · 考前易错对比快问快答（14 组高频改错与速判）</h2>
      <span>主诉改错 · 一般资料找错 · 护理诊断纠偏 · 检验体征速判</span>
    </div>
    <div class="drills-grid">{drills_html}</div>

    <div class="sec-banner" style="margin-top:14px;">
      <h2>模块 06 · 考前终极自检打钩清单（18 项）</h2>
      <span>考前逐项过关，打满 18 个勾稳过案例大题</span>
    </div>
    <div class="ck-grid">{checklist_html}</div>
  </section>
</body>
</html>
"""


def main():
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    html_str = build_html(data)
    tmp_html = ROOT / "scripts" / "_tmp_cases_print.html"
    tmp_html.write_text(html_str, encoding="utf-8")

    header_tpl = (
        '<div style="width:100%;font-family:Microsoft YaHei,sans-serif;font-size:7.5pt;'
        'color:#607b77;padding:0 13mm;display:flex;justify-content:space-between;'
        'border-bottom:0.5pt solid #dbe7e3;padding-bottom:3px;">'
        '<span>✚ 《健康评估》期末大题 · 案例分析冲刺手册</span>'
        '<span>万能公式 · 真题拆解 · 速查总表</span>'
        '</div>'
    )
    footer_tpl = (
        '<div style="width:100%;font-family:Microsoft YaHei,sans-serif;font-size:7.5pt;'
        'color:#607b77;padding:0 13mm;display:flex;justify-content:space-between;'
        'border-top:0.5pt solid #dbe7e3;padding-top:3px;">'
        '<span>在线互动版：trionsy.github.io/health-assessment-study/cases.html</span>'
        '<span>第 <span class="pageNumber"></span> / <span class="totalPages"></span> 页</span>'
        '</div>'
    )

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto(tmp_html.as_uri(), wait_until="networkidle")
        page.pdf(
            path=str(OUT_PDF),
            format="A4",
            print_background=True,
            display_header_footer=True,
            header_template=header_tpl,
            footer_template=footer_tpl,
            margin={"top": "16mm", "bottom": "16mm", "left": "13mm", "right": "13mm"},
        )
        browser.close()

    tmp_html.unlink(missing_ok=True)
    shutil.copy2(OUT_PDF, WEB_PDF)
    print(f"PDF generated: {OUT_PDF} ({OUT_PDF.stat().st_size / 1024:.1f} KB)")
    print(f"PDF copied to: {WEB_PDF}")


if __name__ == "__main__":
    main()
