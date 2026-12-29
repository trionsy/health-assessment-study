"""Crop and optimize key classroom photos into WebP (web) and JPEG (PDF) assets."""
from pathlib import Path
from PIL import Image, ImageOps

SRC_DIR = Path(
    r"C:\Users\庞子昂\AppData\Roaming\orca\agy-sessions\5523e75579b48bc2f0e6665fc483af5b"
    r"\brain\524c5df4-2e42-467f-8355-288db2e3da68\scratch\case_photos"
)
OUT_DIR = Path(r"E:\01 课程学习与作业\健康评估复习站\assets\cases")
OUT_DIR.mkdir(parents=True, exist_ok=True)

# (source_file, output_stem, crop_box_frac (l, t, r, b), max_width)
TARGETS = [
    ("04_lung_xray.jpg", "lung_xray", (0.15, 0.08, 0.80, 0.66), 1100),
    ("23_ami_diagnosis_framework.jpg", "ami_board", (0.18, 0.21, 0.98, 0.88), 1200),
    ("02_lung_case_stem.jpg", "lung_stem", (0.0, 0.0, 1.0, 1.0), 1200),
    ("03_lung_pe.jpg", "lung_pe", (0.12, 0.25, 0.84, 0.78), 1200),
    ("05_dm_general.jpg", "dm_general", (0.0, 0.24, 0.96, 0.95), 1200),
    ("06_dm_hpi.jpg", "dm_hpi", (0.03, 0.17, 0.94, 0.84), 1200),
    ("08_dm_labs.jpg", "dm_labs", (0.17, 0.36, 0.85, 0.94), 1200),
    ("09_dm_nursing_problems.jpg", "dm_problems", (0.22, 0.25, 0.87, 0.74), 1200),
    ("10_dm_q5_q6_REAL.jpg", "dm_q5_q6", (0.14, 0.28, 0.69, 0.85), 1100),
    ("11_dm_cc_pe_REAL.jpg", "dm_cc_pe", (0.0, 0.27, 0.58, 0.84), 1200),
    ("13_liver_general_short.jpg", "liver_short", (0.50, 0.64, 0.84, 0.98), 1100),
    ("14_liver_general_full_hpi1.jpg", "liver_full", (0.20, 0.22, 0.95, 0.87), 1200),
    ("15_liver_hpi2.jpg", "liver_hpi2", (0.24, 0.24, 0.85, 0.80), 1200),
    ("17_liver_daily_psych.jpg", "liver_daily", (0.23, 0.21, 0.80, 0.79), 1200),
    ("21_liver_pe3_labs.jpg", "liver_pe3_labs", (0.16, 0.29, 0.95, 0.82), 1200),
]

for src_name, stem, box_frac, max_w in TARGETS:
    src_path = SRC_DIR / src_name
    with Image.open(src_path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        w, h = im.size
        l, t, r, b = box_frac
        cropped = im.crop((int(w * l), int(h * t), int(w * r), int(h * b)))
        if cropped.width > max_w:
            nh = int(cropped.height * max_w / cropped.width)
            cropped = cropped.resize((max_w, nh), Image.Resampling.LANCZOS)

        webp_path = OUT_DIR / f"{stem}.webp"
        cropped.save(webp_path, "WEBP", quality=82, method=6)

        # Save JPEG only for the key embedded PDF images
        if stem in ("lung_xray", "ami_board"):
            jpg_path = OUT_DIR / f"{stem}.jpg"
            cropped.save(jpg_path, "JPEG", quality=84, optimize=True)

        print(f"OK {stem}: {cropped.size} webp={webp_path.stat().st_size // 1024}KB")
