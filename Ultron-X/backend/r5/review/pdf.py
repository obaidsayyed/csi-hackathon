"""Bounded, text-only summary. No markup, remote assets, filesystem paths or link actions."""

from io import BytesIO
from pathlib import Path
from threading import Lock
import unicodedata

import reportlab
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from ..intelligence import summary as threat_text
from .evidence import conclusion, key, location, test_summary

INK = "#172B40"
TEXT = "#263E4D"
MUTED = "#4D6573"
SEA = "#046B62"
RULE = "#D8E2E5"
LIGHT = "#F1F6F6"
WHITE = "#FFFFFF"
COLOR = {"critical": "#A13227", "high": "#9F4A1D", "medium": "#806319",
         "low": SEA, "review": "#566287"}
W, H = A4
LEFT = 41
WIDTH = W - 2 * LEFT
MAX_EVIDENCE = 200
LOCK = Lock()
BODY = "R5Vera"
BOLD = "R5VeraBold"


def prepare_fonts():
    if BODY not in pdfmetrics.getRegisteredFontNames():
        root = Path(reportlab.__file__).parent / "fonts"
        for name, file in [(BODY, "Vera.ttf"), (BOLD, "VeraBd.ttf")]:
            pdfmetrics.registerFont(TTFont(name, str(root / file)))


def clean(value):
    text = str(value)
    valid = pdfmetrics.getFont(BODY).face.charWidths
    return "".join(ch if ord(ch) in valid and unicodedata.category(ch)[0] != "C"
                   else ascii(ch)[1:-1] for ch in text)


def fit(text, size, width, font=BODY):
    text = clean(str(text)[:2400])
    measure = lambda x: pdfmetrics.stringWidth(x, font, size)
    if measure(text) <= width:
        return text
    low, high = 0, len(text)
    while low < high:
        mid = (low + high + 1) // 2
        if measure(text[:mid] + "...") <= width:
            low = mid
        else:
            high = mid - 1
    return text[:low] + "..."


class Paper:
    def __init__(self, review):
        self.review = review
        self.output = BytesIO()
        self.c = canvas.Canvas(self.output, pagesize=A4, invariant=1, pageCompression=1)
        self.c.setTitle("Ultron X | Dependency review")
        self.c.setAuthor("Ultron X local analysis")
        self.page = 0

    def box(self, x, y, w, h, color):
        self.c.setFillColor(HexColor(color))
        self.c.rect(x, H-y-h, w, h, fill=1, stroke=0)

    def text(self, x, y, message, size=10, color=TEXT, bold=False, width=None):
        font = BOLD if bold else BODY
        self.c.setFillColor(HexColor(color))
        self.c.setFont(font, size)
        self.c.drawString(x, H-y, fit(message, size, width or W-LEFT-x, font))

    def paragraph(self, y, value, lines=3, size=9.5, color=TEXT, x=LEFT, width=WIDTH):
        remaining = clean(str(value)[:4000])
        for i in range(lines):
            if not remaining:
                break
            shown = fit(remaining, size, width)
            if shown != remaining and i < lines-1:
                stop = max(1, len(shown)-3)
                space = remaining.rfind(" ", 0, stop)
                if space > stop // 2:
                    stop = space
                shown = remaining[:stop]
            self.text(x, y, shown, size, color, width=width)
            remaining = remaining[len(shown):].strip()
            y += size + 4
        return y

    def start(self, section):
        if self.page:
            self.c.showPage()
        self.page += 1
        self.box(LEFT, 32, 78, 27, INK)
        self.text(LEFT+7, 50, "Ultron X", 13, WHITE, True)
        self.text(LEFT+89, 50, "DEPENDENCY REVIEW    /    " + section, 9, SEA, True)
        self.text(W-LEFT-143, 50, "OSV snapshot   " + self.review.scan["catalog"]["built_utc"][:10], 8.5, MUTED)
        self.box(LEFT, 780, WIDTH, 1, RULE)
        self.text(LEFT, 797, f"Scan {self.review.sid[:12]}   /   Catalog {self.review.scan['catalog']['revision'][:12]}"
                  "   /   Original project", 8, MUTED)
        self.text(W-LEFT-50, 797, f"Page {self.page:02d}", 8, SEA, True)

    def heading(self, y, text):
        self.text(LEFT, y, text, 14, INK, True)
        self.box(LEFT, y+10, WIDTH, 0.8, RULE)

    def cover(self):
        self.start("SUMMARY")
        r, s = self.review, self.review.scan["summary"]
        p, paths = s["priorities"], s["reachability"]
        self.text(LEFT, 107, "Software supply chain review", 24, INK, True)
        self.text(LEFT, 129, "Scan started " + r.created[:19].replace("T", " ") +
                  " UTC     /     " + str(r.scan["catalog"]["records"]) + " advisory records", 9, MUTED)
        self.box(LEFT, 151, WIDTH, 81, LIGHT)
        cards = [(s["packages"], "Packages"), (s["version_matches"], "Version matches"),
                 (p["critical"] + p["high"], "High or critical"), (s["unresolved"], "Unresolved pins")]
        for i, (n, title) in enumerate(cards):
            x = LEFT + i*WIDTH/4
            if i:
                self.box(x, 166, 1, 51, RULE)
            self.text(x+14, 192, n, 23, INK, True)
            self.text(x+14, 213, title, 8.7, MUTED)
        self.text(LEFT, 250, "   /   ".join(feed["type"].upper()+" "+str(feed.get("published") or "undated")[:10] for feed in r.scan["catalog"].get("feeds",[]) if feed["type"] in ("kev","epss")), 8.5, MUTED)
        self.heading(270, "Review order")
        for i, t in enumerate(("PACKAGE", "ADVISORY", "PRIORITY", "PATH")):
            self.text([LEFT, 191, 350, 450][i], 300, t, 8, SEA, True)
        for i, f in enumerate(r.findings[:6]):
            y, a = 324+24*i, f["assessment"]
            self.text(LEFT, y, f["package"] + " " + f["version"], 9, INK, True, 145)
            self.text(191, y, f["advisory_id"], 8.8, TEXT, width=151)
            self.text(350, y, a["priority"].upper(), 8.5, COLOR[a["priority"]], True, 95)
            self.text(450, y, a["classification"].replace("_", " "), 8.5)
        if not r.findings:
            self.paragraph(329, "No advisory matches were recorded for evaluated package versions. "
                           "Check unresolved packages, dependency coverage and snapshot date.")
        y = 333 + 24 * min(6, len(r.findings))
        self.text(LEFT, y, f"{paths['reachable']} reachable    /    {paths['no_path_found']} no path found"
                  f"    /    {paths['unknown']} unknown    /    {len(r.findings)} total", 9, MUTED)
        y += 43
        self.heading(y, "Verification decision")
        decision = ("Alternative verified" if r.selected else "Unverified" if r.verification else "Scan only")
        self.text(LEFT, y + 34, decision, 11, SEA if r.selected else INK, True)
        note = self.paragraph(y + 54, conclusion(r.verification), 5)
        self.heading(note + 20, "Scope and limits")
        self.text(LEFT, note + 50, f"Incomplete advisory data   {s['incomplete_advisory_data']}     /     "
                  f"Missing links   {s['missing_dependency_edges']}     /     Scan warnings   {s['warning_count']}", 9, INK)
        self.paragraph(note + 70, "Static evidence cannot establish exploitability. "
                       "A passing test applies only to its tested environment. Changes are never applied to your project. "
                       f"Evidence pages cover {min(len(r.findings), MAX_EVIDENCE)} of {len(r.findings)} findings in priority order. "
                       "Use the JSON export for full details.", 6, color=MUTED)

    def coverage(self, c):
        self.start("ANALYSIS COVERAGE")
        self.heading(96, "Python source coverage")
        self.text(LEFT, 133, f"{c['parsed']} parsed out of {c['python_files']} received    /    "
                  f"{c['excluded_tests_or_setup']} tests or setup files excluded    /    {c['omitted']} omitted", 10, INK, True)
        self.text(LEFT, 155, f"{c['incomplete']} incomplete    /    {c['not_processed']} outside worker runs"
                  f"    /    {c['unassigned']} without an enclosing manifest", 9, MUTED)
        self.text(LEFT, 177, f"{c['scopes']} analysed scopes    /    {c['entries']} entry points    /    "
                  f"{c['call_edges']} graph edges", 9, MUTED)
        self.paragraph(201, "Parsing a file does not mean every line was reached. Files without an enclosing "
                       "manifest are included in the count outside worker runs. Omitted files are counted separately.", 3, 9)
        self.heading(261, "Evidence by package")
        self.text(LEFT, 294, f"{c['mapped']} of {c['findings']} findings have active API rules. "
                  f"{c['rule_kinds'].get('direct_only', 0)} support positive matches only.", 9, SEA, True)
        self.text(LEFT, 318, "PACKAGE AND SCOPE", 8, MUTED, True)
        for i, label in enumerate(("TOTAL", "MAPPED", "REACHED", "NO PATH", "UNKNOWN")):
            self.text(LEFT+232+57*i, 318, label, 7.6, MUTED, True)
        for i, row in enumerate(c["packages"][:10]):
            y = 340 + 17*i
            self.text(LEFT, y, f"{row['name']} {row['version']}   /   {row['scope']}", 8.6, INK, width=224)
            for j, field in enumerate(("findings", "mapped", "reachable", "no_path_found", "unknown")):
                self.text(LEFT+232+57*j, y, str(row.get(field, 0)), 8.6)
        if len(c["packages"]) > 10:
            self.text(LEFT, 515, "The first ten package rows are shown. All rows are included in JSON.", 8, MUTED)
        self.heading(546, "Why findings remain unknown")
        gaps = sorted(c["unknown_reasons"].items(), key=lambda pair: (-pair[1], pair[0]))
        if not gaps:
            self.text(LEFT, 581, "No findings were classified as unknown.", 9, MUTED)
        for i, (code, count) in enumerate(gaps[:10]):
            self.text(LEFT+(i//5)*253, 581+(i%5)*18, f"{count}   {code.replace('_', ' ')}", 9)
        links = c["dependency"]["parent_links"]
        self.text(LEFT, 684, f"Parent links    /    {links.get('submitted', 0)} submitted    /    "
                  f"{links.get('annotation', 0)} annotated    /    {links.get('release_metadata', 0)} from release metadata",
                  9, SEA, True)
        self.paragraph(708, "A possible parent does not establish which library code executed. Check the installed "
                       "graph and the relevant call sites. Scope limitations, sampled calls and full evidence are in JSON.", 3, 9, MUTED)

    def finding(self, f, number, top):
        a = f["assessment"]
        self.box(LEFT, top, 3, 28, COLOR[a["priority"]])
        self.text(LEFT+11, top+18, f"{number:02d}   {f['package']} {f['version']}    /    {f['advisory_id']}",
                  11.5, INK, True, WIDTH-106)
        self.text(LEFT+WIDTH-79, top+17, a["priority"].upper(), 8.5, COLOR[a["priority"]], True)
        src = self.review.inventory[key(f)]["evidence"][0]
        where = src["path"] + (f"  line {src['line']}" if src.get("line") else "")
        labels = ", ".join(f["severity_labels"]) or "unrated"
        self.text(LEFT, top+43, f"{where}    /    {f['relationship']}    /    Advisory severity {labels}", 8.6, MUTED)
        self.text(LEFT, top+68, a["classification"].replace("_", " ").capitalize(), 10, SEA, True)
        detail = a.get("review_detail", {})
        self.paragraph(top+86, detail.get("gap") or a["reason"], 2, 9)
        path, flow = a["call_path"], a["input_origin"]
        if path:
            steps = path if len(path) <= 4 else [*path[:2], None, path[-1]]
            for i, step in enumerate(steps):
                if step:
                    msg = location(step) + "    /    " + step["symbol"]
                else:
                    msg = f"{len(path)-3} intermediate calls recorded in JSON"
                self.text(LEFT+10, top+119+i*13, msg, 8.5, TEXT)
        else:
            note = (a["mapping"] or a.get("knowledge", {})).get("condition", "")
            usage = a.get("usage", {})
            points = usage.get("calls") or usage.get("imports")
            summary = usage.get("detail", "")
            if points:
                summary = ("Package call" if usage.get("calls") else "Import") + "    /    " + points[0]["symbol"] + " at " + location(points[0])
            self.text(LEFT, top+119, summary, 8.5, TEXT)
            self.paragraph(top+134, note or "Confirm the affected API before tracing a call path.", 3, 8.5, MUTED)
        self.text(LEFT, top+177, "Possible input at " + location(flow) if flow else "Input origin unresolved.", 8.7, MUTED)
        answers = ", ".join(f"{k.replace('_', ' ')} = {v}" for k,v in sorted(a["answers"].items()))
        self.text(LEFT, top+194, "Reported context    /    " + (answers or "None supplied"), 8.7, MUTED)
        if detail and a["classification"] == "unknown":
            self.paragraph(top+214, (detail["observation"] + " " + detail["next_step"]).strip(), 3, 8.5)
        else:
            self.paragraph(top+214, " ".join(r["text"] for r in a["rationale"][-2:]), 3, 9)
        self.paragraph(top+260, self.review.action(f), 3, 9, SEA)
        self.text(LEFT, top+302, threat_text(f), 8.3, INK, True)
        self.text(LEFT, top+319, f["sources"][0], 8, MUTED)

    def comparison(self, v):
        rows = [v["baseline"], *v["candidates"]]
        for i, row in enumerate(rows):
            if i % 4 == 0:
                self.start("VERIFICATION")
                self.text(LEFT, 94, "Test environments  /  " + v.get("strategy","minimum").title(), 19, INK, True)
                self.text(LEFT, 115, "Verification " + self.review.vid[:12] + "   /   " +
                      ("Original unchanged" if v["original_unchanged"] else "Original changed") +
                      "   /   " + ("No plan selected" if not v["recommendation"] else v["optimizer"].replace("_"," ")), 8.7, MUTED)
            y = 142 + i % 4 * 153
            chosen = row.get("selection") == "selected"
            self.box(LEFT, y, WIDTH, 29, INK if chosen else LIGHT)
            title = ", ".join(c["package"] + " " + c["to"] for c in row.get("changes", []))
            self.text(LEFT+9, y+19, f"{row['id']}   /   {title or 'Original pins'}", 9.2,
                      WHITE if chosen else INK, True, WIDTH-127)
            self.text(LEFT+WIDTH-104, y+19, "SELECTED" if chosen else row["status"].upper(),
                      8.7, WHITE if chosen else SEA, True)
            self.text(LEFT, y+47, test_summary(row), 9.2, INK, True)
            if "rescan" in row:
                keys = row["rescan"]["findings"]
                note = f"Rescan found {len(keys)} matches. " + ", ".join(keys)
            else:
                note = "No installed package rescan was available."
            self.paragraph(y+64, note, 2, 8.7)
            details = row.get("comparison", {})
            codes = ", ".join(row.get("reasons", [])) or row.get("selection", "")
            failed = details.get("new_failures", row.get("existing_failures", []))
            msg = ("New failures" if i else "Existing failures") + "    /    " + ", ".join(failed) if failed else ""
            if details:
                msg = (f"{len(details['resolved'])} resolved, {len(details['introduced'])} introduced, "
                       f"{len(details['new_failures'])} new failures. " + msg)
            self.paragraph(y+94, msg, 2, 8.6)
            self.text(LEFT, y+125, codes.replace("_", " ").capitalize(), 8.7, MUTED)
        self.text(LEFT, 761, "The JSON report contains the full test IDs, environment changes and recorded reasons.", 8.6, MUTED)

    def build(self):
        self.cover()
        if self.review.verification:
            self.comparison(self.review.verification)
        coverage = self.review.scan.get("analysis", {}).get("coverage")
        if coverage:
            self.coverage(coverage)
        for i, f in enumerate(self.review.findings[:MAX_EVIDENCE]):
            if i % 2 == 0:
                self.start("FINDING EVIDENCE")
            else:
                self.box(LEFT, 419, WIDTH, 0.8, RULE)
            self.finding(f, i+1, 85 + (i%2) * 356)
        self.c.save()
        return self.output.getvalue()


def summary(review):
    # ReportLab's dynamic font registry is shared by all request threads.
    with LOCK:
        prepare_fonts()
        return Paper(review).build()
