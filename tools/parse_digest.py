import re, json, sys
from datetime import datetime

SECTIONS = ["Miami Beach", "City of Miami Beach press releases", "Miami / Miami-Dade", "Interesting news"]
SRC_HEAD = "Sources that didn't load"
BADGES = ["new development", "roundup", "older", "follow-up", "updated"]

def parse(path, iso):
    lines = [l.rstrip() for l in open(path, encoding='utf-8').read().replace('\r\n', '\n').split('\n')]
    title = lines[0].strip()
    display = next(l.strip() for l in lines[1:] if l.strip())
    sections = {s: {"name": s, "stories": [], "notes": []} for s in SECTIONS}
    sources = []
    cur = None
    buf = []  # pending block lines
    def flush():
        nonlocal buf
        block = [b.strip() for b in buf if b.strip()]
        buf = []
        if not block or cur is None:
            return
        if cur == SRC_HEAD:
            for b in block:
                b = re.sub(r"^Sources that didn't load:?\s*", "", b)
                b = re.sub(r'^\*\s+', '', b)
                if b: sources.append(b)
            return
        sec = sections[cur]
        # find link line
        li = next((i for i, b in enumerate(block) if b.startswith('Read more<')), None)
        if li is None:
            # note line(s), possibly with a trailing link "label<url>"
            text = ' '.join(block)
            m = re.search(r'([^\s][^<]*?)<(https?://[^>]+)>\s*$', text)
            note = {"text": text}
            if m:
                label = m.group(1).strip()
                # split label from preceding sentence
                mm = re.match(r'^(.*?)\s*(Press releases page)$', label)
                if mm:
                    note = {"text": mm.group(1).strip(), "linkText": mm.group(2), "url": m.group(2)}
                else:
                    note = {"text": label, "url": m.group(2)}
            sec["notes"].append(note)
            return
        url = block[li][len('Read more<'):-1]
        head_lines = block[:li]
        story = {}
        # meta line is the one containing ' · '
        mi = next((i for i, b in enumerate(head_lines) if ' · ' in b), None)
        headline = ' '.join(head_lines[:mi]) if mi is not None else head_lines[0]
        meta = head_lines[mi] if mi is not None else ''
        summary = ' '.join(head_lines[mi+1:]) if mi is not None else ' '.join(head_lines[1:])
        badges = []
        bm = re.search(r'\s*\(([^()]*(?:' + '|'.join(BADGES) + r')[^()]*)\)\s*$', headline, re.I)
        if bm:
            badges.append(bm.group(1).strip())
            headline = headline[:bm.start()].strip()
        src, _, date = meta.partition(' · ')
        dm = re.search(r'\s*\(([^()]*)\)\s*$', date)
        if dm and re.search('|'.join(BADGES), dm.group(1), re.I):
            badges.append(dm.group(1).strip()); date = date[:dm.start()].strip()
        story['headline'] = headline
        story['source'] = src.strip()
        story['date'] = date.strip()
        if summary: story['summary'] = re.sub(r"^Why it's cool:\s*", "", summary)
        story['url'] = url
        if badges: story['badge'] = badges[0] if len(badges) == 1 else badges
        sec['stories'].append(story)
    for l in lines[1:]:
        s = l.strip()
        if s in SECTIONS or s == SRC_HEAD or s.startswith(SRC_HEAD + ':'):
            flush()
            cur = SRC_HEAD if s.startswith(SRC_HEAD) else s
            if s.startswith(SRC_HEAD + ':'):
                buf.append(s)
            continue
        if re.fullmatch(r'_+', s):
            flush(); continue
        if not s:
            flush(); continue
        buf.append(s)
    flush()
    return {
        "date": iso,
        "displayDate": display,
        "title": title,
        "sections": [sections[s] for s in SECTIONS],
        "sourcesNote": sources,
    }

if __name__ == '__main__':
    d = parse(sys.argv[1], sys.argv[2])
    print(json.dumps(d, ensure_ascii=False, indent=2))
