#!/usr/bin/env python3
"""Gera o PDF da fase 2 com a identidade da Metricz: python3 gerar.py (usa o Google Chrome para imprimir)."""
import base64
import pathlib
import subprocess
import tempfile

AQUI = pathlib.Path(__file__).parent
SAIDA = AQUI / "Tawper_OS_2.0_Fase_2.pdf"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def logo(cor):
    return "data:image/png;base64," + base64.b64encode((AQUI / f"metricz-logo-{cor}.png").read_bytes()).decode()


html = (AQUI / "fase-2.html").read_text().replace("{{LOGO_BRANCO}}", logo("branco")).replace("{{LOGO_VERDE}}", logo("verde"))
with tempfile.TemporaryDirectory() as tmp:
    pagina = pathlib.Path(tmp) / "fase-2.html"
    pagina.write_text(html)
    subprocess.run(
        [CHROME, "--headless=new", "--disable-gpu", f"--user-data-dir={tmp}/perfil", "--no-pdf-header-footer",
         "--virtual-time-budget=8000", f"--print-to-pdf={SAIDA}", pagina.as_uri()],
        check=True, timeout=60, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
print(SAIDA)
