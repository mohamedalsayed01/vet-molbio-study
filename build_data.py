"""Build the offline course from course_content using the installed markdown-it-py."""
import argparse
import json
import re
from collections import Counter
from pathlib import Path

from markdown_it import MarkdownIt

ROOT = Path(__file__).resolve().parent
INPUT = ROOT / "course_content"
REQUIRED = ("sections_shaimaa.json", "sections_omnia.json", "questions.json", "cards_glossary.json")
BOOKS = [
    {"id": "book1", "title": "الجزء الأول: د. شيماء (كيمياء وأيض النيوكليوبروتينات — 29 صفحة)"},
    {"id": "book2", "title": "الجزء الثاني: د. أمنية (1) (الفصل الثالث: DNA و RNA والتضاعف والنسخ — 21 صفحة)"},
    {"id": "book3", "title": "الجزء الثالث: د. أمنية (2) (الفصل الرابع والخامس: تخليق البروتين والطفرات — 14 صفحة)"},
]
TITLES = [
    "Ch. 1: Nucleoprotein Chemistry",
    "Ch. 2A: Digestion, Purine Synthesis, Salvage & Ribonucleotide Reduction",
    "Ch. 2B: Purine Catabolism, Gout & Pyrimidine Metabolism",
    "Ch. 3A: DNA Structure, Denaturation, Chromatin & Packing",
    "Ch. 3B: RNA Types, DNA Replication & Transcription",
    "Ch. 4: Protein Biosynthesis & Operon Theory",
    "Ch. 5: Gene Mutations",
]
MD = MarkdownIt("commonmark", {"html": False}).enable("table").disable(["image", "link", "autolink"])


def render_markdown(markdown: str) -> str:
    html = MD.render(markdown)
    html = re.sub(r'<pre><code[^>]*>', '<pre class="eq-block" dir="ltr"><code>', html)
    return (html.replace("<blockquote>", '<blockquote class="callout">')
            .replace("<table>", '<div class="table-wrap"><table>')
            .replace("</table>", "</table></div>")
            .replace("<td>", '<td dir="auto">').replace("<th>", '<th dir="auto">'))


def read(name: str) -> dict | list:
    try:
        return json.loads((INPUT / name).read_text("utf-8-sig"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"{name}: {exc}") from exc


def validate_pages(item: dict) -> None:
    for src in item["pages"]:
        path = (ROOT / src).resolve()
        if not path.is_relative_to(ROOT) or not path.is_file():
            raise ValueError(f"{item['id']}: missing or invalid slide {src}")


def words(value: str) -> set[str]:
    return set(re.findall(r"[a-z]{3,}", value.lower()))


def best_section(q: dict, candidates: list[dict]) -> str:
    # Source pages are local to each PDF. Only compare within the question's unit.
    cited = re.search(r"\bpp?\.\s*([\d, &–-]+)", q.get("source", ""))
    pages = set()
    if cited:
        for start, end in re.findall(r"(\d+)(?:\s*[-–]\s*(\d+))?", cited[1]):
            pages.update(range(int(start), min(int(end or start), 999) + 1))
    terms = words(q["prompt"] + " " + q["answer"])

    def score(section: dict) -> tuple[int, int]:
        numbers = {int(n) for src in section["pages"] for n in re.findall(r"(\d+)\.\w+$", src)}
        overlap = len(terms & words(section["markdown"]))
        return len(numbers & pages), 3 * len(terms & words(section["title"])) + overlap

    return max(candidates, key=score)["id"]


def mock_exams(bank: list[dict]) -> list[dict]:
    essays = sorted((q for q in bank if q["type"] == "essay"),
                    key=lambda q: not q.get("examPriority"))
    exams = [dict(id="illustrate", title="Illustrate & Equations Exam (Doctor's Priority)",
                  minutes=30, questions=[q["id"] for q in essays])]
    for key, title, units, minutes, limit in [
        ("shaimaa", "Dr. Shaimaa Full Exam (Ch. 1 & 2)", range(1, 4), 45, 30),
        ("omnia", "Dr. Omnia Full Exam (Ch. 3, 4 & 5)", range(4, 8), 45, 30),
        ("comprehensive", "Comprehensive Final Mock Exam (All 3 PDFs)", range(1, 8), 60, 45),
    ]:
        pool = [q for q in bank if q["unit"] in {f"u{i}" for i in units}]
        selected = [q for q in pool if q["type"] == "essay" and q.get("examPriority")]
        if len(selected) > limit:
            raise ValueError(f"{key}: priority essays exceed exam capacity")
        remaining = [q for q in pool if q not in selected]
        # Prefer an even unit distribution and a 5:3:2 mix where supply allows.
        weights = {"mcq": 5, "tf": 3, "essay": 2}
        while remaining and len(selected) < limit:
            counts = Counter(q["unit"] for q in selected)
            kinds = Counter(q["type"] for q in selected)
            pick = min(remaining, key=lambda q: (counts[q["unit"]], kinds[q["type"]] / weights[q["type"]]))
            selected.append(pick)
            remaining.remove(pick)
        exams.append(dict(id=key, title=title, minutes=minutes, questions=[q["id"] for q in selected]))
    return exams


def build() -> None:
    missing = [name for name in REQUIRED if not (INPUT / name).is_file()]
    if missing:
        raise ValueError("Missing required files in course_content: " + ", ".join(missing))
    shaimaa, omnia, questions, cards = map(read, REQUIRED)
    tracks = read("audio_cues.json") if (INPUT / "audio_cues.json").is_file() else []
    units = {f"u{i}": dict(id=f"u{i}", title=title, book=f"book{book}", sections=[])
             for i, (title, book) in enumerate(zip(TITLES, (1, 1, 1, 2, 2, 3, 3)), 1)}
    sections = {}
    for section in shaimaa + omnia:
        uid = section.get("unitId") or section["unit"]
        validate_pages(section)
        section.setdefault("highYield", False)
        section.setdefault("illustrateTopic", None)
        section.pop("audioCue", None)
        section["html"] = render_markdown(section["markdown"])
        units[uid]["sections"].append(section)
        sections[section["id"]] = section
    for uid, unit in units.items():
        if not unit["sections"]:
            raise ValueError(f"No sections for {uid}")

    for q in questions:
        candidates = units[q["unit"]]["sections"]
        if not q.get("section"):
            q["section"] = best_section(q, candidates)
        if q["section"] not in {s["id"] for s in candidates}:
            raise ValueError(f"{q['id']}: invalid section {q['section']}")
        if q["type"] == "essay":
            q.pop("options", None)
            if not q.get("rubric"):
                q["rubric"] = [q["answer"]]
        elif q["type"] in ("mcq", "tf"):
            if q["type"] == "tf" and not q.get("options"):
                q["options"] = ["True", "False"]
            options = q.get("options")
            if (not isinstance(options, list) or len(options) < 2 or len(set(options)) != len(options)
                    or q["answer"] not in options):
                raise ValueError(f"{q['id']}: invalid options or answer does not match")
        else:
            raise ValueError(f"{q['id']}: unknown question type")

    for item in cards["flashcards"] + cards["glossary"]:
        if item["unit"] not in units:
            raise ValueError(f"{item['id']}: invalid unit")
    for card in cards["illustrateCards"]:
        validate_pages(card)
        if card["sectionId"] not in sections:
            raise ValueError(f"{card['id']}: unknown section")
    for track in tracks:
        src = track["src"]
        if not (ROOT / src).resolve().is_relative_to(ROOT) or ":" in src:
            raise ValueError(f"Invalid local track path: {src}")
        track["cues"].sort(key=lambda cue: cue["start"])
        for cue in track["cues"]:
            section = sections[cue["sectionId"]]
            if not 0 <= cue["start"] < cue["end"] <= track["duration"]:
                raise ValueError(f"{track['id']}: invalid cue time for {section['id']}")
            if "headings" in cue:
                h_count = len(re.findall(r"<h[23]\b", section["html"]))
                lo, hi = cue["headings"]
                if not (0 <= lo <= hi < h_count):
                    raise ValueError(f"{track['id']}: invalid headings {cue['headings']} for {section['id']} ({h_count} headings)")
            cue["sectionTitle"] = section["title"]
            section.setdefault("audioCue", dict(trackId=track["id"], start=cue["start"]))

    data = dict(books=BOOKS, units=list(units.values()), questions=questions, audioTracks=tracks,
                mockExams=mock_exams(questions), flashcards=cards["flashcards"],
                glossary=cards["glossary"], illustrateCards=cards["illustrateCards"])
    seen = set()
    for group in [*data.values(), shaimaa, omnia, [c for t in tracks for c in t["cues"] if "id" in c]]:
        for item in group:
            key = item["id"]
            if not re.fullmatch(r"[a-zA-Z0-9_-]+", key) or key in seen or key in ("__proto__", "constructor", "toString"):
                raise ValueError(f"Duplicate or unsafe ID: {key}")
            seen.add(key)
    payload = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    (ROOT / "data.js").write_text("window.COURSE_DATA = " + payload + ";\n", encoding="utf-8", newline="\n")
    print(f"Built data.js: {len(sections)} sections, {len(questions)} questions, {len(tracks)} tracks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check-syntax", action="store_true", help="Check the builder without reading course data")
    if not parser.parse_args().check_syntax:
        try:
            build()
        except (ValueError, KeyError, TypeError, OSError) as error:
            parser.error(str(error))
