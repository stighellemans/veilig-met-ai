"""Build the offline HTML and the Chrome package using only Python's standard library."""
import base64
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extensie"
BRON = EXT / "bron"
ENGINE = EXT / "engine"
# An explicit list keeps browser profiles, samples and local developer files out of the store ZIP.
PACKAGE = (
    "manifest.json", "controle.html", "controle.css", "controle.js", "invoegen.js",
    "chat.css", "chat.js", "diensten.js", "kiezer.js", "route.js", "namenlijst.js",
    "schild-16.png", "schild-32.png", "schild-48.png", "schild-128.png",
    "engine/matching.js", "engine/mupdf.wasm", "engine/ocrBin.b64", "engine/ocrNld.b64",
    "engine/ocrEng.b64", "engine/office.js", "engine/phone.js", "engine/pictures.js",
    "engine/worker.js", "engine/zip.js", "bron/LICENTIES.txt", "bron/Lees mij.txt",
    "bron/mupdf-bron.tar.xz", "bron/ocr-bron.tar.xz", "bron/libphonenumber-js-1.13.17.tgz",
)


def b64(data):
    return base64.b64encode(data).decode("ascii")


def build_html(target):
    source = (ROOT / "standalone/werkruimte.html").read_text(encoding="utf-8")
    assets = {
        "binary": b64(gzip.compress((ENGINE / "mupdf.wasm").read_bytes(), mtime=0)),
        "phoneEngine": (ENGINE / "phone.js").read_text(encoding="utf-8").strip(),
    }
    for key in ("ocrBin", "ocrNld", "ocrEng"):
        assets[key] = (ENGINE / f"{key}.b64").read_text(encoding="ascii").strip()
    for key, filename in (
        ("sourceData", "mupdf-bron.tar.xz"), ("ocrSources", "ocr-bron.tar.xz"),
        ("phoneSources", "libphonenumber-js-1.13.17.tgz"),
    ):
        assets[key] = b64((BRON / filename).read_bytes())
    for key, data in assets.items():
        marker = f"@@VEILIG_{key}@@"
        if source.count(marker) != 1:
            raise ValueError(f"Ontbrekend of dubbel sjabloonveld: {key}")
        source = source.replace(marker, data)
    if "@@VEILIG_" in source:
        raise ValueError("Onbekend sjabloonveld in de HTML")
    target.write_bytes(source.encode("utf-8"))


def build_zip(target):
    with ZipFile(target, "w") as archive:
        for name in sorted(PACKAGE):
            path = EXT / name
            if path.is_symlink() or not path.is_file():
                raise ValueError(f"Pakketbestand ontbreekt of is een koppeling: {name}")
            entry = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=6)


if __name__ == "__main__":
    version = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))["version"]
    dest = ROOT / "dist"
    dest.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=dest) as tmp:
        html = Path(tmp) / "PDF-anonimiseerder.html"
        package = Path(tmp) / f"Veilig-met-AI-{version}.zip"
        build_html(html)
        build_zip(package)
        for file in (html, package):
            print(file.replace(dest / file.name))
