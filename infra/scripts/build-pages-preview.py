"""Build the visual preview from an explicit allowlist of review captures."""
from html import escape
from pathlib import Path
from shutil import copyfile
import sys

ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "docs/screenshots"
VIEWS = (
    ("guara-menu", "Guara Motors · Navegação", "goal18c-navigation/guara-{width}-{theme}.png"),
    ("guara-inicio", "Guara Motors · Página inicial", "goal18c1/theme/inicio-{width}-{theme}.png"),
    ("guara-radar", "Guara Motors · Radar de Veículos", "goal18c1/theme/radar-{width}-{theme}.png"),
    ("shen-menu", "Shen Zhen Tao · Navegação", "goal18c-navigation/shen-{width}-{theme}.png"),
    ("shen-modalidades", "Shen Zhen Tao · Modalidades", "goal18c2/modalidades-{width}-{theme}.png"),
)

def build(output: Path) -> None:
    output.mkdir(parents=True, exist_ok=False)
    images = output / "capturas"
    images.mkdir()
    sections = []
    for slug, title, source in VIEWS:
        links = []
        for width, device in ((1440, "Desktop"), (390, "Celular")):
            for theme, label in (("light", "claro"), ("dark", "escuro")):
                name = f"{slug}-{width}-{theme}.png"
                copyfile(SHOTS / source.format(width=width, theme=theme), images / name)
                links.append(f'<a href="./capturas/{name}">{device} · {label}</a>')
        sections.append(f"""
          <article>
            <h2>{escape(title)}</h2>
            <a href="./capturas/{slug}-1440-light.png">
              <img src="./capturas/{slug}-1440-light.png" alt="{escape(title)} em desktop, tema claro" loading="lazy">
            </a>
            <nav aria-label="Capturas de {escape(title)}">{''.join(links)}</nav>
          </article>""")

    (output / ".nojekyll").touch()
    (output / "index.html").write_text(f"""<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Prévia visual · Guara Motors e Shen Zhen Tao</title>
  <style>
    * {{ box-sizing: border-box }}
    body {{ margin: 0; font: 1rem/1.5 system-ui, sans-serif; color: #172434; background: #f2f5f7 }}
    main {{ width: min(72rem, calc(100% - 2rem)); margin: 2rem auto }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr)); gap: 1rem }}
    article {{ padding: 1rem; border-radius: .8rem; border: 1px solid #d3dee7; background: white }}
    h1 {{ line-height: 1.15 }}
    h2 {{ margin-block: 0 .7rem; font-size: 1.15rem }}
    img {{ display: block; width: 100%; aspect-ratio: 2.25; object-fit: cover; object-position: top; border-radius: .4rem }}
    nav {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; margin-top: .7rem }}
    nav a {{ padding: .65rem; border: 1px solid #aebfce; border-radius: .4rem; color: #194564 }}
    a:focus-visible {{ outline: 3px solid #245e87; outline-offset: 3px }}
  </style>
</head>
<body>
  <main>
    <h1>Prévia visual</h1>
    <p>Guara Motors e Shen Zhen Tao. Abra as capturas para comparar desktop e celular nos temas claro e escuro.</p>
    <p>Esta galeria apresenta imagens das interfaces. Formulários, estoque e Portal não estão ativos nesta prévia.</p>
    <div class="grid">{''.join(sections)}</div>
  </main>
</body>
</html>
""", encoding="utf-8")

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Uso: python3 infra/scripts/build-pages-preview.py DIRETORIO_NOVO")
    build(Path(sys.argv[1]))
