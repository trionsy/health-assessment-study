#!/usr/bin/env python3
"""
Extract full text from 《健康评估学习指导与习题集(1).pdf》 using PyMuPDF (fitz),
split into per-chapter raw text files, and generate work/chapters_meta.json.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import fitz

PDF_PATH = Path(
    r"E:\WeChatArchive_2026\xwechat_files\wxid_hm8hjjgtt2y412_94ca\msg\file\2026-12\健康评估学习指导与习题集(1).pdf"
)
ROOT_DIR = Path(__file__).resolve().parent.parent
WORK_DIR = ROOT_DIR / "work"
RAW_CHAPTERS_DIR = WORK_DIR / "raw_chapters"

SHORT_TITLES = {
    1: "绪论",
    2: "评估方法",
    3: "护理诊断",
    4: "常见症状",
    5: "身体评估",
    6: "心理与社会",
    7: "实验室检查",
    8: "心电图",
    9: "影像诊断",
    10: "评估记录",
}

CN_NUM_MAP = {
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
    "十": 10,
}


def cn_to_int(cn: str) -> int:
    if cn.isdigit():
        return int(cn)
    if cn in CN_NUM_MAP:
        return CN_NUM_MAP[cn]
    if cn.startswith("十") and len(cn) == 2:
        return 10 + CN_NUM_MAP[cn[1]]
    raise ValueError(f"Unsupported Chinese numeral: {cn}")


def clean_page_text(raw: str) -> str:
    """Clean excessive blank lines and trailing spaces while preserving all text."""
    lines = [line.rstrip() for line in raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    cleaned: list[str] = []
    blank_run = 0
    for line in lines:
        if not line.strip():
            blank_run += 1
            if blank_run <= 1:
                cleaned.append("")
        else:
            blank_run = 0
            # Collapse only leading indentation on non-empty lines while keeping internal spacing
            cleaned.append(line.strip())
    while cleaned and not cleaned[0]:
        cleaned.pop(0)
    while cleaned and not cleaned[-1]:
        cleaned.pop()
    return "\n".join(cleaned)


def count_items_in_block(block_text: str, section_type: str) -> int:
    """Count numbered items (or unnumbered single item) in an exercise sub-section."""
    lines = [ln.strip() for ln in block_text.splitlines() if ln.strip()]
    # Remove standalone page numbers and page markers
    filtered = [
        ln
        for ln in lines
        if not re.match(r"^=== PAGE \d+ ===$", ln) and not re.match(r"^\d{1,3}$", ln)
    ]
    if not filtered:
        return 0

    if section_type in ("A1", "A2", "A3", "A4", "X"):
        nums = set()
        for ln in filtered:
            m = re.match(r"^(\d+)[．.、]\s*", ln)
            if m:
                nums.add(int(m.group(1)))
        return len(nums)

    if section_type == "B":
        # B-type questions have shared options A-E followed by numbered stems (e.g., 41．..., 42．...)
        nums = set()
        for ln in filtered:
            m = re.match(r"^(\d+)[．.、]\s*", ln)
            if m:
                nums.add(int(m.group(1)))
        return len(nums)

    if section_type == "TERM":
        joined = "\n".join(filtered)
        nums = {int(m.group(1)) for m in re.finditer(r"(?:^|\s)(\d+)[．.、]", joined)}
        if nums:
            return len(nums)
        # Unnumbered single item (e.g., ch10 TERM "首次评估单")
        return 1

    if section_type in ("BLANK", "SHORT"):
        nums = set()
        for ln in filtered:
            m = re.match(r"^(\d+)[．.、]\s*", ln)
            if m:
                nums.add(int(m.group(1)))
        if nums:
            return len(nums)
        return 1

    if section_type == "CASE":
        # Check if there are multiple numbered cases/essays, or a single case paragraph with sub-questions
        # If first content line starts with "1．", count top-level numbered items; otherwise it's 1 case/essay
        if re.match(r"^1[．.、]", filtered[0]):
            nums = set()
            for ln in filtered:
                m = re.match(r"^(\d+)[．.、]\s*", ln)
                if m:
                    nums.add(int(m.group(1)))
            return len(nums)
        return 1

    return 0


def analyze_chapter_sections(chapter_text: str) -> dict[str, Any]:
    """Analyze section presence and rough question counts within a chapter."""
    has_summary = bool(re.search(r"(?m)^一、内容提要", chapter_text))
    has_key_diff = bool(re.search(r"(?m)^二、重难点解析", chapter_text))
    has_exercises = bool(re.search(r"(?m)^三、习题", chapter_text))

    # Split exercise area and answer key area
    ans_match = re.search(r"(?m)^(?:【\s*参考答案\s*】|参考答案|四、参考答案)\s*$", chapter_text)
    has_answer_key = ans_match is not None

    ex_match = re.search(r"(?m)^三、习题\s*$", chapter_text)
    if ex_match:
        ex_start = ex_match.end()
        ex_end = ans_match.start() if ans_match else len(chapter_text)
        ex_text = chapter_text[ex_start:ex_end]
    else:
        ex_text = ""

    # Locate sub-section headers inside exercise area
    header_patterns = [
        ("A1", r"(?m)^（[一二三四五六]）\s*A1\s*型题\s*$"),
        ("A2", r"(?m)^（[一二三四五六]）\s*A2\s*型题\s*$"),
        ("A3", r"(?m)^（[一二三四五六]）\s*A3\s*型题\s*$"),
        ("A4", r"(?m)^（[一二三四五六]）\s*A4\s*型题\s*$"),
        ("B", r"(?m)^（[一二三四五六]）\s*B\s*型题\s*$"),
        ("X", r"(?m)^（[一二三四五六]）\s*X\s*型题\s*$"),
        ("TERM", r"(?m)^[一二三四五六]、\s*名词解释\s*$"),
        ("BLANK", r"(?m)^[一二三四五六]、\s*填空题\s*$"),
        ("SHORT", r"(?m)^[一二三四五六]、\s*简答题\s*$"),
        ("CASE", r"(?m)^[一二三四五六]、\s*(?:病例分析|论述题)\s*$"),
    ]

    found_headers: list[tuple[int, int, str, str]] = []
    for code, pat in header_patterns:
        for m in re.finditer(pat, ex_text):
            found_headers.append((m.start(), m.end(), code, m.group(0).strip()))
    found_headers.sort(key=lambda x: x[0])

    question_counts: dict[str, int] = {}
    formats: list[str] = []
    raw_section_titles: dict[str, str] = {}

    for idx, (start, end, code, raw_title) in enumerate(found_headers):
        next_start = found_headers[idx + 1][0] if idx + 1 < len(found_headers) else len(ex_text)
        block = ex_text[end:next_start]
        cnt = count_items_in_block(block, code)
        if code not in formats:
            formats.append(code)
        question_counts[code] = question_counts.get(code, 0) + cnt
        raw_section_titles[code] = raw_title

    estimated_total = sum(question_counts.values())

    return {
        "contentSummary": has_summary,
        "keyDifficulties": has_key_diff,
        "exercises": has_exercises,
        "answerKey": has_answer_key,
        "formats": formats,
        "rawSectionTitles": raw_section_titles,
        "questionCounts": question_counts,
        "estimatedTotal": estimated_total,
    }


def main() -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    RAW_CHAPTERS_DIR.mkdir(parents=True, exist_ok=True)
    (WORK_DIR / "chapters_json").mkdir(parents=True, exist_ok=True)

    doc = fitz.open(str(PDF_PATH))
    total_pages = len(doc)

    pages_data: list[dict[str, Any]] = []
    full_text_parts: list[str] = []
    empty_pages: list[int] = []
    low_text_pages: list[dict[str, int]] = []
    garbled_pages: list[int] = []
    image_pages: list[int] = []

    for page_num in range(1, total_pages + 1):
        page = doc[page_num - 1]
        raw_text = page.get_text("text", sort=True)
        cleaned = clean_page_text(raw_text)

        pages_data.append({"page": page_num, "text": cleaned})
        full_text_parts.append(f"=== PAGE {page_num} ===\n{cleaned}\n")

        if len(cleaned.strip()) == 0:
            empty_pages.append(page_num)
        elif len(cleaned.strip()) < 100:
            low_text_pages.append({"page": page_num, "charCount": len(cleaned.strip())})

        if re.search(r"[\ufffd\ue000-\uf8ff]", cleaned):
            garbled_pages.append(page_num)
        if page.get_images():
            image_pages.append(page_num)

    # Save pages.json and full_text.txt
    (WORK_DIR / "pages.json").write_text(
        json.dumps(pages_data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    (WORK_DIR / "full_text.txt").write_text(
        "\n".join(full_text_parts),
        encoding="utf-8",
    )

    # Detect chapter starts
    chapter_starts: list[dict[str, Any]] = []
    for p in pages_data:
        first_lines = [ln.strip() for ln in p["text"].splitlines() if ln.strip()][:3]
        if not first_lines:
            continue
        m = re.match(r"^第([一二三四五六七八九十0-9]+)章\s*(.*)$", first_lines[0])
        if m:
            num = cn_to_int(m.group(1))
            title = m.group(2).strip()
            if not title and len(first_lines) > 1:
                title = first_lines[1].strip()
            chapter_starts.append(
                {
                    "number": num,
                    "title": title,
                    "startPage": p["page"],
                }
            )

    # Build chapters and write raw_chapters/chXX.txt
    chapters_meta: list[dict[str, Any]] = []
    covered_pages: set[int] = set()

    for idx, ch in enumerate(chapter_starts):
        start_p = ch["startPage"]
        end_p = (
            chapter_starts[idx + 1]["startPage"] - 1
            if idx + 1 < len(chapter_starts)
            else total_pages
        )
        ch_id = f"ch{ch['number']:02d}"
        ch_parts = []
        for pno in range(start_p, end_p + 1):
            covered_pages.add(pno)
            ch_parts.append(f"=== PAGE {pno} ===\n{pages_data[pno - 1]['text']}\n")
        ch_text = "\n".join(ch_parts)

        raw_file = RAW_CHAPTERS_DIR / f"{ch_id}.txt"
        raw_file.write_text(ch_text, encoding="utf-8")

        sections = analyze_chapter_sections(ch_text)
        chapters_meta.append(
            {
                "id": ch_id,
                "number": ch["number"],
                "title": ch["title"],
                "shortTitle": SHORT_TITLES.get(ch["number"], ch["title"][:6]),
                "startPage": start_p,
                "endPage": end_p,
                "pageCount": end_p - start_p + 1,
                "charCount": len(ch_text),
                "rawFile": f"work/raw_chapters/{ch_id}.txt",
                "sections": sections,
            }
        )

    assert len(covered_pages) == total_pages, (
        f"Page coverage mismatch: covered {len(covered_pages)} vs total {total_pages}"
    )

    meta = {
        "sourcePdf": str(PDF_PATH),
        "totalPages": total_pages,
        "extractor": f"PyMuPDF {fitz.version[0]}; page.get_text('text', sort=True)",
        "encoding": "UTF-8",
        "pageMarker": "=== PAGE N ===",
        "emptyTextPages": empty_pages,
        "lowTextPages": low_text_pages,
        "garbledPages": garbled_pages,
        "imagePages": image_pages,
        "chapterCount": len(chapters_meta),
        "estimatedTotalQuestions": sum(c["sections"]["estimatedTotal"] for c in chapters_meta),
        "chapters": chapters_meta,
    }

    (WORK_DIR / "chapters_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(
        f"Extracted {total_pages} pages, {len(chapters_meta)} chapters, "
        f"estimated {meta['estimatedTotalQuestions']} questions."
    )
    for c in chapters_meta:
        s = c["sections"]
        print(
            f"  {c['id']} 第{c['number']}章 {c['title']} | "
            f"P{c['startPage']}-{c['endPage']} ({c['pageCount']}p) | "
            f"{c['charCount']} chars | est={s['estimatedTotal']} | "
            f"ans={s['answerKey']} | {s['questionCounts']}"
        )


if __name__ == "__main__":
    main()
