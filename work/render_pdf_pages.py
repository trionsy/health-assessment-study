#!/usr/bin/env python3
"""Render all pages of 《健康评估学习指导与习题集(1).pdf》 to lightweight HD WebP images
and generate work/pdf_pages_meta.json for the frontend original-book lightbox.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image, features

WORK_DIR = Path(__file__).resolve().parent.parent
PDF_PATH = Path(
    r"E:\WeChatArchive_2026\xwechat_files\wxid_hm8hjjgtt2y412_94ca\msg\file\2026-12\健康评估学习指导与习题集(1).pdf"
)
RAW_CHAPTERS_DIR = WORK_DIR / "work" / "raw_chapters"
SLIDES_DIR = WORK_DIR / "slides"
META_OUTPUT_PATH = WORK_DIR / "work" / "pdf_pages_meta.json"

ZOOM = 2.0  # 144 DPI -> ~1191x1684 px for A4 pages
WEBP_QUALITY = 80
WEBP_METHOD = 4
JPEG_QUALITY = 82
PAD_LENGTH = 3


def parse_chapter_meta(raw_dir: Path) -> tuple[dict[str, dict[str, int]], dict[str, int]]:
    """Parse work/raw_chapters/ch01.txt..ch10.txt for page ranges and answerStartPage."""
    chapters: dict[str, dict[str, int]] = {}
    chapter_answer_pages: dict[str, int] = {}

    chapter_files = sorted(
        p for p in raw_dir.iterdir() if p.is_file() and re.fullmatch(r"ch\d+\.txt", p.name)
    )
    if not chapter_files:
        raise FileNotFoundError(f"No chapter text files found in {raw_dir}")

    page_re = re.compile(r"^===\s*PAGE\s+(\d+)\s*===$")
    ans_re = re.compile(r"参考答案")

    for path in chapter_files:
        ch_id = path.stem  # e.g. ch01
        text = path.read_text(encoding="utf-8")
        pages: list[int] = []
        current_page: int | None = None
        answer_start_page: int | None = None

        for line in text.splitlines():
            stripped = line.strip()
            m = page_re.match(stripped)
            if m:
                current_page = int(m.group(1))
                pages.append(current_page)
                continue
            if current_page is not None and answer_start_page is None and ans_re.search(stripped):
                answer_start_page = current_page

        if not pages:
            raise ValueError(f"No '=== PAGE N ===' markers found in {path}")
        if answer_start_page is None:
            raise ValueError(f"No '参考答案' marker found in {path}")

        chapters[ch_id] = {
            "startPage": min(pages),
            "endPage": max(pages),
            "answerStartPage": answer_start_page,
        }
        chapter_answer_pages[ch_id] = answer_start_page

    return chapters, chapter_answer_pages


def render_pdf_pages(pdf_path: Path, slides_dir: Path) -> dict:
    """Render all PDF pages to WebP (or fallback JPEG) and return render stats."""
    if not pdf_path.exists():
        raise FileNotFoundError(f"Source PDF not found: {pdf_path}")

    slides_dir.mkdir(parents=True, exist_ok=True)
    use_webp = bool(features.check("webp"))
    fmt = "webp" if use_webp else "jpg"
    ext = "webp" if use_webp else "jpg"

    doc = fitz.open(str(pdf_path))
    total_pages = len(doc)
    matrix = fitz.Matrix(ZOOM, ZOOM)

    sizes: list[int] = []
    dims: set[tuple[int, int]] = set()

    for idx in range(total_pages):
        page_num = idx + 1
        pix = doc[idx].get_pixmap(matrix=matrix, alpha=False)
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        dims.add((pix.width, pix.height))

        out_path = slides_dir / f"p{page_num:0{PAD_LENGTH}d}.{ext}"
        if use_webp:
            img.save(out_path, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
        else:
            img.save(out_path, format="JPEG", quality=JPEG_QUALITY, optimize=True)

        size = out_path.stat().st_size
        if size <= 0:
            raise RuntimeError(f"Rendered empty file: {out_path}")
        sizes.append(size)

    doc.close()
    return {
        "totalPages": total_pages,
        "format": fmt,
        "ext": ext,
        "sizes": sizes,
        "dimensions": sorted(dims),
    }


def main() -> None:
    render_info = render_pdf_pages(PDF_PATH, SLIDES_DIR)
    chapters, chapter_answer_pages = parse_chapter_meta(RAW_CHAPTERS_DIR)

    meta = {
        "totalPages": render_info["totalPages"],
        "pathTemplate": f"slides/p{{page}}.{render_info['ext']}",
        "padLength": PAD_LENGTH,
        "format": render_info["format"],
        "chapters": chapters,
        "chapterAnswerPages": chapter_answer_pages,
    }

    META_OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    META_OUTPUT_PATH.write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    total_bytes = sum(render_info["sizes"])
    avg_kb = (total_bytes / len(render_info["sizes"])) / 1024
    total_mb = total_bytes / (1024 * 1024)
    min_kb = min(render_info["sizes"]) / 1024
    max_kb = max(render_info["sizes"]) / 1024

    print(f"Rendered {render_info['totalPages']} pages -> {SLIDES_DIR}")
    print(f"Format: {render_info['format'].upper()} (zoom={ZOOM}, DPI={int(72 * ZOOM)}, quality={WEBP_QUALITY if render_info['format'] == 'webp' else JPEG_QUALITY})")
    print(f"Dimensions: {render_info['dimensions']}")
    print(f"Size: total={total_mb:.2f} MB, avg={avg_kb:.1f} KB, min={min_kb:.1f} KB, max={max_kb:.1f} KB")
    print(f"Meta written to: {META_OUTPUT_PATH}")
    print("\nChapter answerStartPage summary:")
    for ch_id, info in chapters.items():
        print(
            f"  {ch_id}: pages {info['startPage']}..{info['endPage']}, answerStartPage={info['answerStartPage']}"
        )


if __name__ == "__main__":
    main()
