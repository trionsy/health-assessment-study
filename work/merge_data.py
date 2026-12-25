#!/usr/bin/env python3
"""
Merge per-chapter structured JSON files (work/chapters_json/ch*.json) into:
  - data/site_data.js   (window.SITE_DATA = { ... };)
  - work/build_report.json

Validates schema completeness, option/answer consistency, and duplicate question IDs,
and generates or merges a 3-day sprintPlan.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CHAPTERS_DIR = ROOT_DIR / "work" / "chapters_json"
DEFAULT_SPRINT_PLAN = ROOT_DIR / "work" / "sprint_plan.json"
DEFAULT_CRAM_SHEET = ROOT_DIR / "work" / "cram_sheet.json"
DEFAULT_PDF_PAGES_META = ROOT_DIR / "work" / "pdf_pages_meta.json"
DEFAULT_OUT_JS = ROOT_DIR / "data" / "site_data.js"
DEFAULT_OUT_REPORT = ROOT_DIR / "work" / "build_report.json"

VALID_WEIGHTS = {"high", "medium", "low"}
VALID_SPRINT_DAYS = {1, 2, 3}
CHOICE_TYPES = {"A1", "A2", "A3", "A4", "B", "X"}
NON_CHOICE_TYPES = {"TERM", "BLANK", "SHORT", "CASE"}
VALID_TYPES = CHOICE_TYPES | NON_CHOICE_TYPES

TYPE_LABELS = {
    "A1": "A1型单句最佳选择题",
    "A2": "A2型病例摘要选择题",
    "A3": "A3型病例组最佳选择题",
    "A4": "A4型病例串最佳选择题",
    "B": "B型配伍选择题",
    "X": "X型多项选择题",
    "TERM": "名词解释",
    "BLANK": "填空题",
    "SHORT": "简答题",
    "CASE": "论述/病例分析题",
}

REQUIRED_CHAPTER_FIELDS = [
    "id",
    "number",
    "title",
    "shortTitle",
    "pages",
    "weight",
    "sprintDay",
    "summary",
    "keyDifficulties",
    "quickTables",
    "questions",
]

REQUIRED_QUESTION_FIELDS = [
    "id",
    "chapterId",
    "type",
    "typeLabel",
    "number",
    "isKey",
    "groupStem",
    "stem",
    "options",
    "answer",
    "explanation",
    "memoryTip",
    "sourcePage",
]


def extract_choice_letters(answer: str, q_type: str) -> list[str]:
    """Extract normalized option key letters from an answer string."""
    cleaned = answer.strip().upper()
    if q_type == "X":
        # Multi-choice: e.g. "ABC", "A,B,C", "A、B、C"
        letters = re.findall(r"[A-Z]", cleaned)
        return letters
    # Single-choice: expect a single letter like "A"
    m = re.fullmatch(r"([A-Z])", cleaned)
    if m:
        return [m.group(1)]
    # Fallback: extract uppercase letters for diagnostics
    return re.findall(r"[A-Z]", cleaned)


def validate_chapter(
    ch: dict[str, Any],
    source_file: str,
    seen_qids: set[str],
) -> tuple[list[str], list[str], dict[str, Any]]:
    """Validate one chapter dict. Returns (errors, warnings, stats)."""
    errors: list[str] = []
    warnings: list[str] = []

    prefix = f"[{source_file}]"
    for field in REQUIRED_CHAPTER_FIELDS:
        if field not in ch:
            errors.append(f"{prefix} Missing required chapter field: '{field}'")

    ch_id = ch.get("id", source_file)
    if not isinstance(ch.get("id"), str) or not ch["id"].strip():
        errors.append(f"{prefix} 'id' must be a non-empty string")
    if not isinstance(ch.get("number"), int):
        errors.append(f"{prefix} 'number' must be an integer")
    if ch.get("weight") not in VALID_WEIGHTS:
        warnings.append(f"{prefix} 'weight' should be one of {sorted(VALID_WEIGHTS)}, got {ch.get('weight')!r}")
    if ch.get("sprintDay") not in VALID_SPRINT_DAYS:
        warnings.append(f"{prefix} 'sprintDay' should be 1, 2, or 3, got {ch.get('sprintDay')!r}")

    for list_field in ("summary", "keyDifficulties", "quickTables", "questions"):
        if list_field in ch and not isinstance(ch[list_field], list):
            errors.append(f"{prefix} '{list_field}' must be a list")

    # Validate summary & keyDifficulties lightly
    if isinstance(ch.get("summary"), list) and len(ch["summary"]) == 0:
        warnings.append(f"{prefix} 'summary' is empty")
    if isinstance(ch.get("keyDifficulties"), list) and len(ch["keyDifficulties"]) == 0:
        warnings.append(f"{prefix} 'keyDifficulties' is empty")

    questions = ch.get("questions") if isinstance(ch.get("questions"), list) else []
    type_counts: dict[str, int] = {}
    key_count = 0

    for idx, q in enumerate(questions):
        q_prefix = f"{prefix} question[{idx}]"
        if not isinstance(q, dict):
            errors.append(f"{q_prefix} is not an object")
            continue

        qid = q.get("id")
        q_label = f"{prefix} q={qid!r}" if qid else q_prefix

        for field in REQUIRED_QUESTION_FIELDS:
            if field not in q:
                errors.append(f"{q_label} missing required field '{field}'")

        if not isinstance(qid, str) or not qid.strip():
            errors.append(f"{q_label} 'id' must be a non-empty string")
        elif qid in seen_qids:
            errors.append(f"{q_label} duplicate question id '{qid}'")
        else:
            seen_qids.add(qid)

        if q.get("chapterId") != ch_id:
            errors.append(
                f"{q_label} 'chapterId' ({q.get('chapterId')!r}) does not match chapter.id ({ch_id!r})"
            )

        q_type = q.get("type")
        if q_type not in VALID_TYPES:
            errors.append(f"{q_label} invalid type {q_type!r}; expected one of {sorted(VALID_TYPES)}")
        else:
            type_counts[q_type] = type_counts.get(q_type, 0) + 1

        if not isinstance(q.get("isKey"), bool):
            warnings.append(f"{q_label} 'isKey' should be boolean, got {type(q.get('isKey')).__name__}")
        elif q["isKey"]:
            key_count += 1

        stem = q.get("stem")
        if not isinstance(stem, str) or not stem.strip():
            errors.append(f"{q_label} 'stem' must be a non-empty string")

        ans = q.get("answer")
        if not isinstance(ans, str) or not ans.strip():
            errors.append(f"{q_label} 'answer' must be a non-empty string")

        expl = q.get("explanation")
        if not isinstance(expl, str) or not expl.strip():
            warnings.append(f"{q_label} 'explanation' is empty")

        options = q.get("options")
        if q_type in CHOICE_TYPES:
            if not isinstance(options, list) or len(options) < 2:
                errors.append(f"{q_label} choice question must have at least 2 options")
            else:
                opt_keys: list[str] = []
                for o_idx, opt in enumerate(options):
                    if not isinstance(opt, dict):
                        errors.append(f"{q_label} option[{o_idx}] is not an object")
                        continue
                    ok = opt.get("key")
                    ot = opt.get("text")
                    if not isinstance(ok, str) or not ok.strip():
                        errors.append(f"{q_label} option[{o_idx}].key must be non-empty string")
                    else:
                        opt_keys.append(ok.strip().upper())
                    if not isinstance(ot, str) or not ot.strip():
                        errors.append(f"{q_label} option[{o_idx}].text must be non-empty string")

                if len(set(opt_keys)) != len(opt_keys):
                    errors.append(f"{q_label} duplicate option keys: {opt_keys}")

                if isinstance(ans, str) and ans.strip():
                    ans_letters = extract_choice_letters(ans, q_type)
                    if not ans_letters:
                        errors.append(f"{q_label} could not parse choice answer letter from {ans!r}")
                    else:
                        if q_type != "X" and len(ans_letters) != 1:
                            warnings.append(
                                f"{q_label} single-choice type {q_type} has multi-letter answer {ans!r}"
                            )
                        missing_keys = [k for k in ans_letters if k not in opt_keys]
                        if missing_keys:
                            errors.append(
                                f"{q_label} answer letter(s) {missing_keys} not found in options {opt_keys}"
                            )
        else:
            if options is not None and not isinstance(options, list):
                errors.append(f"{q_label} 'options' must be a list (empty [] for non-choice)")

        sp = q.get("sourcePage")
        if sp is not None and (not isinstance(sp, int) or sp < 1):
            warnings.append(f"{q_label} 'sourcePage' should be a positive integer, got {sp!r}")

        if "errata" in q and q["errata"] is not None:
            err_obj = q["errata"]
            if not isinstance(err_obj, dict):
                errors.append(f"{q_label} 'errata' must be an object when present")
            else:
                ba = err_obj.get("bookAnswer")
                nt = err_obj.get("note")
                if not isinstance(ba, str) or not ba.strip():
                    errors.append(f"{q_label} 'errata.bookAnswer' must be a non-empty string")
                if not isinstance(nt, str) or not nt.strip():
                    errors.append(f"{q_label} 'errata.note' must be a non-empty string")

    stats = {
        "id": ch_id,
        "number": ch.get("number"),
        "title": ch.get("title", ""),
        "shortTitle": ch.get("shortTitle", ""),
        "sprintDay": ch.get("sprintDay"),
        "questionCount": len(questions),
        "keyQuestionCount": key_count,
        "typeCounts": type_counts,
        "summaryCount": len(ch.get("summary", [])) if isinstance(ch.get("summary"), list) else 0,
        "keyDifficultyCount": (
            len(ch.get("keyDifficulties", [])) if isinstance(ch.get("keyDifficulties"), list) else 0
        ),
        "quickTableCount": (
            len(ch.get("quickTables", [])) if isinstance(ch.get("quickTables"), list) else 0
        ),
    }
    return errors, warnings, stats


def build_sprint_plan(
    chapters: list[dict[str, Any]],
    sprint_plan_path: Path,
) -> list[dict[str, Any]]:
    """Load work/sprint_plan.json if present; otherwise auto-balance chapters across Day 1/2/3."""
    if sprint_plan_path.exists():
        loaded = json.loads(sprint_plan_path.read_text(encoding="utf-8"))
        if isinstance(loaded, list):
            return loaded
        if isinstance(loaded, dict) and isinstance(loaded.get("days"), list):
            return loaded["days"]

    # Auto-balance sequentially into 3 days by question count
    total_q = sum(len(ch.get("questions", [])) for ch in chapters)
    target = max(1, total_q / 3.0)

    day_buckets: dict[int, list[dict[str, Any]]] = {1: [], 2: [], 3: []}
    current_day = 1
    acc = 0

    for idx, ch in enumerate(chapters):
        q_cnt = len(ch.get("questions", []))
        remaining_chapters = len(chapters) - idx
        remaining_days = 3 - current_day

        # Ensure later days are not left empty when there are >= 3 chapters
        if (
            current_day < 3
            and len(day_buckets[current_day]) > 0
            and (acc + q_cnt * 0.5 > target or remaining_chapters <= remaining_days)
        ):
            current_day += 1
            acc = 0

        day_buckets[current_day].append(ch)
        ch["sprintDay"] = current_day
        acc += q_cnt

    day_meta = {
        1: ("Day 1 · 基础框架与核心症状", "打牢评估基础、护理诊断思维与常见症状高频考点"),
        2: ("Day 2 · 身体评估攻坚日", "集中突破全书分值最高、题量最大的身体评估与心理社会评估"),
        3: ("Day 3 · 辅助检查与考前冲刺", "攻克实验室检查、心电图、影像诊断、健康评估记录与错题复盘"),
    }

    sprint_plan: list[dict[str, Any]] = []
    for day_num in (1, 2, 3):
        chs = day_buckets[day_num]
        title, focus = day_meta[day_num]
        q_sum = sum(len(c.get("questions", [])) for c in chs)
        key_sum = sum(
            1 for c in chs for q in c.get("questions", []) if isinstance(q, dict) and q.get("isKey")
        )
        sprint_plan.append(
            {
                "day": day_num,
                "title": title,
                "focus": focus,
                "chapterIds": [c["id"] for c in chs if "id" in c],
                "chapterTitles": [
                    f"第{c.get('number', '?')}章 {c.get('title', '')}" for c in chs
                ],
                "questionCount": q_sum,
                "keyQuestionCount": key_sum,
                "estimatedHours": round(max(1.5, q_sum / 55.0), 1),
            }
        )
    return sprint_plan


def collect_errata_list(chapters: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate all questions carrying an 'errata' object across all chapters."""
    errata_list: list[dict[str, Any]] = []
    for ch in chapters:
        ch_id = ch.get("id", "")
        ch_title = f"第{ch.get('number', '?')}章 {ch.get('title', '')}"
        for q in ch.get("questions", []):
            if not isinstance(q, dict):
                continue
            err_obj = q.get("errata")
            if not isinstance(err_obj, dict):
                continue
            stem = str(q.get("stem", "")).strip().replace("\n", " ")
            stem_preview = stem if len(stem) <= 60 else stem[:57] + "..."
            errata_list.append(
                {
                    "questionId": q.get("id", ""),
                    "chapterId": ch_id,
                    "chapterTitle": ch_title,
                    "number": q.get("number"),
                    "typeLabel": q.get("typeLabel", ""),
                    "stemPreview": stem_preview,
                    "bookAnswer": err_obj.get("bookAnswer", ""),
                    "correctedAnswer": q.get("answer", ""),
                    "note": err_obj.get("note", ""),
                    "sourcePage": q.get("sourcePage"),
                }
            )
    return errata_list


def load_optional_json(
    path: Path,
    label: str,
    errors: list[str],
    default: dict[str, Any],
) -> dict[str, Any]:
    """Load an optional JSON object file if it exists, otherwise return default."""
    if not path.exists():
        return default
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        errors.append(f"[{path.name}] JSON parse error ({label}): {exc}")
        return default
    if not isinstance(loaded, dict):
        errors.append(f"[{path.name}] Root JSON value for {label} must be an object")
        return default
    return loaded


def main() -> int:
    parser = argparse.ArgumentParser(description="Merge and validate 健康评估 chapter JSON files.")
    parser.add_argument("--chapters-dir", type=Path, default=DEFAULT_CHAPTERS_DIR)
    parser.add_argument("--sprint-plan", type=Path, default=DEFAULT_SPRINT_PLAN)
    parser.add_argument("--cram-sheet", type=Path, default=DEFAULT_CRAM_SHEET)
    parser.add_argument("--pdf-pages-meta", type=Path, default=DEFAULT_PDF_PAGES_META)
    parser.add_argument("--out-js", type=Path, default=DEFAULT_OUT_JS)
    parser.add_argument("--out-report", type=Path, default=DEFAULT_OUT_REPORT)
    parser.add_argument("--strict", action="store_true", help="Exit with code 1 if validation errors occur.")
    args = parser.parse_args()

    chapters_dir: Path = args.chapters_dir
    if not chapters_dir.exists():
        print(f"ERROR: chapters directory does not exist: {chapters_dir}", file=sys.stderr)
        return 1

    chapter_files = sorted(chapters_dir.glob("ch*.json"))
    chapters: list[dict[str, Any]] = []
    all_errors: list[str] = []
    all_warnings: list[str] = []
    per_chapter_stats: list[dict[str, Any]] = []
    seen_qids: set[str] = set()

    for path in chapter_files:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            all_errors.append(f"[{path.name}] JSON parse error: {exc}")
            continue

        if not isinstance(data, dict):
            all_errors.append(f"[{path.name}] Root JSON value must be an object")
            continue

        errs, warns, stats = validate_chapter(data, path.name, seen_qids)
        all_errors.extend(errs)
        all_warnings.extend(warns)
        per_chapter_stats.append(stats)
        chapters.append(data)

    chapters.sort(key=lambda c: (c.get("number", 999), c.get("id", "")))
    per_chapter_stats.sort(key=lambda s: (s.get("number") or 999, s.get("id", "")))

    sprint_plan = build_sprint_plan(chapters, args.sprint_plan)
    errata_list = collect_errata_list(chapters)
    cram_sheet = load_optional_json(args.cram_sheet, "cramSheet", all_errors, {})
    pdf_pages = load_optional_json(args.pdf_pages_meta, "pdfPages", all_errors, {})

    cram_item_count = 0
    if cram_sheet:
        cats = cram_sheet.get("categories")
        if not isinstance(cats, list):
            all_errors.append(f"[{args.cram_sheet.name}] 'categories' must be a list")
        else:
            for c_idx, cat in enumerate(cats):
                if not isinstance(cat, dict) or not isinstance(cat.get("items"), list):
                    all_errors.append(f"[{args.cram_sheet.name}] categories[{c_idx}] must be an object with 'items' list")
                    continue
                cram_item_count += len(cat["items"])

    # Aggregate global counts
    global_type_counts: dict[str, int] = {}
    total_questions = 0
    total_key_questions = 0
    for st in per_chapter_stats:
        total_questions += st["questionCount"]
        total_key_questions += st["keyQuestionCount"]
        for t, cnt in st["typeCounts"].items():
            global_type_counts[t] = global_type_counts.get(t, 0) + cnt

    built_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    site_data = {
        "meta": {
            "title": "健康评估 · 3天期末冲刺复习站",
            "sourceBook": "《健康评估学习指导与习题集》",
            "totalPages": 112,
            "chapterCount": len(chapters),
            "questionCount": total_questions,
            "keyQuestionCount": total_key_questions,
            "errataCount": len(errata_list),
            "cramSheetItemCount": cram_item_count,
            "typeCounts": global_type_counts,
            "typeLabels": TYPE_LABELS,
            "builtAt": built_at,
        },
        "sprintPlan": sprint_plan,
        "errataList": errata_list,
        "cramSheet": cram_sheet,
        "pdfPages": pdf_pages,
        "chapters": chapters,
    }

    args.out_js.parent.mkdir(parents=True, exist_ok=True)
    js_payload = (
        "// Auto-generated by work/merge_data.py — do not edit manually.\n"
        f"// Built at: {built_at}\n"
        "window.SITE_DATA = "
        + json.dumps(site_data, ensure_ascii=False, indent=2)
        + ";\n"
    )
    args.out_js.write_text(js_payload, encoding="utf-8")

    report = {
        "builtAt": built_at,
        "chaptersDir": str(chapters_dir),
        "outJs": str(args.out_js),
        "chapterCount": len(chapters),
        "totalQuestions": total_questions,
        "totalKeyQuestions": total_key_questions,
        "errataCount": len(errata_list),
        "cramSheetItemCount": cram_item_count,
        "hasPdfPagesMeta": bool(pdf_pages),
        "typeCounts": global_type_counts,
        "chapters": per_chapter_stats,
        "sprintPlanSummary": [
            {
                "day": d["day"],
                "chapterIds": d.get("chapterIds", []),
                "questionCount": d.get("questionCount", 0),
                "keyQuestionCount": d.get("keyQuestionCount", 0),
            }
            for d in sprint_plan
        ],
        "errorCount": len(all_errors),
        "warningCount": len(all_warnings),
        "errors": all_errors,
        "warnings": all_warnings,
    }
    args.out_report.parent.mkdir(parents=True, exist_ok=True)
    args.out_report.write_text(
        json.dumps(report, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(
        f"Merged {len(chapters)} chapters, {total_questions} questions "
        f"({total_key_questions} key, {len(errata_list)} errata, {cram_item_count} cram items) -> {args.out_js}"
    )
    print(f"Validation: {len(all_errors)} error(s), {len(all_warnings)} warning(s).")
    for err in all_errors[:20]:
        print(f"  ERROR: {err}", file=sys.stderr)
    for warn in all_warnings[:20]:
        print(f"  WARN:  {warn}")

    if args.strict and all_errors:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
