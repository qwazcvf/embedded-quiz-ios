from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSET = ROOT / "App" / "Assets.xcassets" / "AppIcon.appiconset"
ASSET.mkdir(parents=True, exist_ok=True)


def load_font(size: int) -> ImageFont.FreeTypeFont:
    candidates = [
        Path(r"C:\Windows\Fonts\msyhbd.ttc"),
        Path(r"C:\Windows\Fonts\simhei.ttf"),
        Path("/System/Library/Fonts/PingFang.ttc"),
        Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size, index=0)
    raise SystemExit("No CJK font found for icon generation")


def make_master() -> Image.Image:
    size = 1024
    img = Image.new("RGB", (size, size), "#0b70e8")
    px = img.load()
    start, end = (22, 119, 255), (8, 151, 132)
    for y in range(size):
        t = y / (size - 1)
        for x in range(size):
            u = x / (size - 1)
            k = min(1.0, max(0.0, 0.72 * t + 0.28 * u))
            px[x, y] = tuple(round(start[i] * (1 - k) + end[i] * k) for i in range(3))

    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.ellipse((590, -170, 1210, 450), fill=(255, 255, 255, 28))
    draw.ellipse((-280, 600, 380, 1260), fill=(255, 255, 255, 22))
    draw.rounded_rectangle((128, 128, 896, 896), radius=188, outline=(255, 255, 255, 70), width=12)

    huge = load_font(480)
    draw.text((512, 430), "嵌", font=huge, fill=(255, 255, 255, 255), anchor="mm")
    pill_font = load_font(92)
    draw.rounded_rectangle((322, 738, 702, 866), radius=64, fill=(255, 255, 255, 45))
    draw.text((512, 799), "238 题", font=pill_font, fill=(255, 255, 255, 245), anchor="mm")

    icon = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    icon.save(ASSET / "Icon-1024.png", optimize=True)
    return icon


def main() -> None:
    master = make_master()
    entries: list[dict[str, str]] = []

    def add(idiom: str, size: str, scale: str, pixels: int, filename: str | None = None) -> None:
        filename = filename or f"Icon-{size}@{scale}.png"
        master.resize((pixels, pixels), Image.Resampling.LANCZOS).save(ASSET / filename, optimize=True)
        entries.append({"filename": filename, "idiom": idiom, "scale": scale, "size": size})

    for points, scale, pixels in [(20, "2x", 40), (20, "3x", 60), (29, "2x", 58), (29, "3x", 87),
                                  (40, "2x", 80), (40, "3x", 120), (60, "2x", 120), (60, "3x", 180)]:
        add("iphone", f"{points}x{points}", scale, pixels)
    for points, scale, pixels in [(20, "1x", 20), (20, "2x", 40), (29, "1x", 29), (29, "2x", 58),
                                  (40, "1x", 40), (40, "2x", 80), (76, "1x", 76), (76, "2x", 152),
                                  (83.5, "2x", 167)]:
        add("ipad", f"{points}x{points}", scale, pixels)
    add("ios-marketing", "1024x1024", "1x", 1024, "Icon-1024.png")

    contents = {"images": entries, "info": {"author": "xcode", "version": 1}}
    (ASSET / "Contents.json").write_text(json.dumps(contents, indent=2) + "\n", encoding="utf-8")

    colors_dir = ROOT / "App" / "Assets.xcassets" / "AccentColor.colorset"
    colors_dir.mkdir(parents=True, exist_ok=True)
    accent = {
        "colors": [{"idiom": "universal", "color": {"color-space": "srgb", "components": {
            "red": "0.086", "green": "0.467", "blue": "1.000", "alpha": "1.000"}}}],
        "info": {"author": "xcode", "version": 1},
    }
    (colors_dir / "Contents.json").write_text(json.dumps(accent, indent=2) + "\n", encoding="utf-8")
    launch_dir = ROOT / "App" / "Assets.xcassets" / "LaunchBackground.colorset"
    launch_dir.mkdir(parents=True, exist_ok=True)
    launch = {
        "colors": [{"idiom": "universal", "color": {"color-space": "srgb", "components": {
            "red": "0.957", "green": "0.965", "blue": "0.973", "alpha": "1.000"}}}],
        "info": {"author": "xcode", "version": 1},
    }
    (launch_dir / "Contents.json").write_text(json.dumps(launch, indent=2) + "\n", encoding="utf-8")
    (ROOT / "App" / "Assets.xcassets" / "Contents.json").write_text(
        json.dumps({"info": {"author": "xcode", "version": 1}}, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
