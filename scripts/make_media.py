#!/usr/bin/env python3
"""Web copies of the pitch photos (resized, metadata stripped) and their credits.
Run: uv run --python 3.12 --with pillow scripts/make_media.py"""
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps
import tempfile

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "media"
OUT.mkdir(parents=True, exist_ok=True)
CC = {p["file"].split("/")[-1]: p for p in json.load(open(ROOT / "attempts/landmarks/out/photos.json"))}

# web name -> Wikimedia Commons photo (open licence, credit shown with the picture)
COMMONS = {
    "beach": "201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_17.jpg",
    "beach-deck": "201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_10.jpg",
    "beach-view": "201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_12.jpg",
    "garden": "forest_city_santhiran91.jpg",
    "hotel-garden": "201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_15.jpg",
    "hotel-front": "forest_city_phoenix_international_marina_hotel.jpg",
    "pool": "forest_city_water_park.jpg",
    "towers": "forest_city_street_view.jpg",
    "skyline": "forest_city_johor_1.jpg",
    "island": "forest_city_day_view.jpg",
    "shops": "forest_city_commercial_street.jpg",
    "shops-inside": "201906_commercial_street_of_forest_city_johor_02.jpg",
    "second-link": "malaysia_singapore_second_link_linkedua.jpg",
    "checkpoint": "sultan_abu_bakar_check_point_tanjung_kupang.jpg",
}
# The team's own photos (no credit line). Crops and blurs leave out old signs, logos, addresses and plates.
# name: (file, crop or None, [boxes to blur])
U = "attempts/pitch/user/"
OWN = {
    "clinic-consult": ("attempts/pitch/clinic/photo-007.jpg", (356, 150, 1024, 768), []),
    "clinic-monitor": ("attempts/pitch/clinic/photo-002.jpg", (40, 682, 600, 1024), []),
    "community-dinner": ("attempts/pitch/clinic/photo-005.jpg", None, []),
    "red-light": (U + "u00.jpg", (0, 350, 1125, 1750), []),
    "skyline-now": (U + "u02.jpg", (0, 300, 2000, 984), []),
    "cgm-box": (U + "u03.jpg", (440, 180, 1385, 880), []),
    "cgm-arm": (U + "u04.jpg", (200, 640, 640, 1420), []),                 # arm and sensor only
    "climb-group": (U + "u05.jpg", (0, 0, 1500, 1900), []),
    "meals-fridge": (U + "u06.jpg", (85, 880, 1060, 1640), []),            # below the door signs
    "ultrasound": (U + "u07.jpg", None, [(1040, 745, 1100, 800)]),
    "ct-scanner": (U + "u08.jpg", (0, 0, 1125, 1700), []),                 # above the pillow with a hospital name
    "glucose-app": (U + "u09.jpg", (0, 560, 1125, 1800), [(688, 694, 905, 768)]),
    "gym-rack": (U + "u10.jpg", (0, 100, 1500, 1900), []),
    "bus": (U + "u11.jpg", (0, 330, 1125, 1260), []),                      # above the number plates
    "cowork-desks": (U + "cowork-desks.webp", (0, 230, 1616, 1308), []),
    "cowork-floor": (U + "cowork-floor.webp", (0, 100, 1828, 1462), []),
    "cowork-pods": (U + "cowork-pods.webp", (0, 100, 1740, 1306), []),
    "cowork-meeting": (U + "cowork-meeting.webp", (0, 0, 1536, 1490), []),     # above the web buttons
    "cowork-standing": (U + "cowork-standing.webp", (0, 100, 1470, 1150), []), # without the power strip
    "cowork-chairs": (U + "cowork-chairs.webp", None, []),
    "maker": (U + "maker.jpg", (0, 130, 1080, 1700), []),
    "ice-baths": (U + "ice1.jpg", (0, 260, 1500, 1920), []),
    "ice-night": (U + "ice2.jpg", None, []),
}
# short silent loops: name: (file, start s, length s). Chosen so that no old sign is in view.
CLIPS = {
    "view-loop": (U + "video/view.mov", 0.0, 4.2),
    "meal-loop": (U + "video/view.mov", 4.7, 2.3),
    "gym-loop": (U + "video/gym-b.mp4", 11.0, 5.0),
    "gym-machines": (U + "video/gym-a.mp4", 2.2, 3.0),
    "redlight-loop": (U + "video/redlight.mp4", 0.0, 4.8),
}


FACES = json.load(open(ROOT / "scripts" / "face_blur.json"))


def hide_faces(im, areas):
    """Pixelate and blur each area inside a soft oval that is a bit larger than the area itself."""
    for x0, y0, x1, y1 in areas:
        w, h = (x1 - x0) * im.width, (y1 - y0) * im.height
        full = (x0 * im.width - 0.2 * w, y0 * im.height - 0.2 * h, x1 * im.width + 0.2 * w, y1 * im.height + 0.2 * h)
        box = (max(0, int(full[0])), max(0, int(full[1])), min(im.width, int(full[2]) + 1), min(im.height, int(full[3]) + 1))
        part = im.crop(box)
        small = part.resize((7, max(1, round(7 * part.height / part.width))), Image.BILINEAR)
        soft = small.resize(part.size, Image.BILINEAR).filter(ImageFilter.GaussianBlur(max(2, part.width / 16)))
        mask = Image.new("L", part.size, 0)
        ImageDraw.Draw(mask).ellipse((full[0] - box[0], full[1] - box[1], full[2] - box[0], full[3] - box[1]), fill=255)
        im.paste(soft, box, mask.filter(ImageFilter.GaussianBlur(max(1, part.width / 40))))
    return im


def save(src: Path, name: str, crop=None, blur=()):
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    for box in blur:
        im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(9)), box)
    if crop:
        im = im.crop(crop)
    im.thumbnail((1400, 1400))
    hide_faces(im, FACES["stills"].get(name, []))
    im.save(OUT / f"{name}.jpg", quality=80, optimize=True, progressive=True)   # no EXIF / GPS written
    return {"w": im.width, "h": im.height}


def clip(name, file, start, length):
    """name.mp4 (no sound, no metadata) and name.jpg as its still picture."""
    mp4 = OUT / f"{name}.mp4"
    run = ["ffmpeg", "-v", "error", "-y", "-nostdin"]
    subprocess.run(run + ["-ss", str(start), "-t", str(length), "-i", str(ROOT / file), "-an", "-map_metadata", "-1",
                          "-vf", "scale=720:720:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30",
                          "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p",
                          "-movflags", "+faststart", str(mp4)], check=True)
    if name in FACES["videos"]:      # blur frame by frame, then encode again with the same settings
        areas = FACES["videos"][name]
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(run + ["-i", str(mp4), f"{tmp}/%04d.png"], check=True)
            frames = sorted(Path(tmp).glob("*.png"))
            for i, f in enumerate(frames):
                hide_faces(Image.open(f).convert("RGB"), [areas[min(i, len(areas) - 1)]]).save(f)
            subprocess.run(run + ["-framerate", "30", "-i", f"{tmp}/%04d.png", "-an", "-map_metadata", "-1", "-c:v", "libx264",
                                  "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(mp4)], check=True)
    still = OUT / f"{name}.jpg"
    subprocess.run(run + ["-i", str(mp4), "-frames:v", "1", "-q:v", "4", str(still)], check=True)
    w, h = Image.open(still).size
    return {"w": w, "h": h, "video": True}


credits = {}
for name, file in COMMONS.items():
    meta = CC[file]
    size = save(ROOT / "attempts/landmarks/out" / meta["file"], name)
    credits[name] = {**size, "by": meta["attribution"], "url": meta["source_url"]}
for name, (file, crop, blur) in OWN.items():
    credits[name] = save(ROOT / file, name, crop, blur)    # no "by": nothing is shown
for name, spec in CLIPS.items():
    credits[name] = clip(name, *spec)
for old in list(OUT.glob("*.jpg")) + list(OUT.glob("*.mp4")):
    if old.stem not in credits:
        old.unlink()
json.dump(credits, open(ROOT / "src" / "media-credits.json", "w"), indent=1)
print(len(credits), "pictures and loops,", sum(f.stat().st_size for f in OUT.glob("*.*")) // 1024, "KB")
