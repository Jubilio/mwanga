"""Gera os ícones de Natal (gorro do Pai Natal) a partir dos ícones normais.

Uso: python3 scripts/generate-christmas-icons.py
O gorro vem de assets/christmas-hat-overlay.png (1024x1024, transparente),
desenhado em assets/christmas-hat.svg. O app troca para estes ícones
sozinho de 1 de dezembro a 1 de janeiro (ver SeasonalIcon.java e
src/utils/seasonalIcon.js).
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
HAT = Image.open(ROOT / "assets/christmas-hat-overlay.png").convert("RGBA")


def with_hat(base: Image.Image, size: int, offset: int) -> Image.Image:
    """Cola o gorro sobre `base`, com o logo de 1024 px desenhado a `size` px em `offset`."""
    out = base.convert("RGBA")
    hat = HAT.resize((size, size), Image.LANCZOS)
    layer = Image.new("RGBA", out.size, (0, 0, 0, 0))
    layer.alpha_composite(hat, (offset, offset))
    out.alpha_composite(layer)
    return out


def save(img: Image.Image, path: Path, like: Image.Image) -> None:
    img = img.convert("RGB") if like.mode == "RGB" else img
    if like.mode == "P":
        img = img.convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    img.save(path, optimize=True)


# Logo mestre
master = Image.open(ROOT / "assets/icon.png")
with_hat(master, 1024, 0).convert("RGB").save(ROOT / "assets/icon-christmas.png", quality=95)

for folder in sorted(RES.glob("mipmap-*dpi")):
    # Primeiro plano do ícone adaptativo: o logo ocupa a imagem toda.
    fg = Image.open(folder / "ic_launcher_foreground.png")
    save(with_hat(fg, fg.width, 0), folder / "ic_launcher_foreground_xmas.png", fg)
    # Ícones antigos (Android 7): o logo ocupa 176/192 com margem de 8/192.
    for name in ("ic_launcher", "ic_launcher_round"):
        im = Image.open(folder / f"{name}.png")
        n = im.width
        save(with_hat(im, round(n * 176 / 192), round(n * 8 / 192)), folder / f"{name}_xmas.png", im)

# Web (favicon e ícone do ecrã inicial no iPhone)
PUB = ROOT / "public"
for src, dst in (("favicon-48.png", "favicon-48-xmas.png"), ("apple-touch-icon.png", "apple-touch-icon-xmas.png"), ("icon-192.png", "icon-192-xmas.png"), ("icon-512.png", "icon-512-xmas.png")):
    im = Image.open(PUB / src)
    save(with_hat(im, im.width, 0), PUB / dst, im)

print("Ícones de Natal gerados.")
