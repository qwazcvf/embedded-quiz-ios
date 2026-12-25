from __future__ import annotations

import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSET = ROOT / "App" / "Assets.xcassets" / "AppIcon.appiconset"
SOURCE_ICON = Path(__file__).resolve().with_name("science-type-sigma.ico")
ASSET.mkdir(parents=True, exist_ok=True)


def make_master() -> Image.Image:
    """Use the same red-sigma icon as the Science Type desktop shortcut."""
    source = Image.open(SOURCE_ICON).convert("RGBA")
    white = Image.new("RGBA", source.size, (255, 255, 255, 255))
    icon = Image.alpha_composite(white, source).convert("RGB")
    icon = icon.resize((1024, 1024), Image.Resampling.LANCZOS)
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
