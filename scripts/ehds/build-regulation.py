import re, sys, yaml
ehds = open(sys.argv[1]).read().split('\n')  # plain text of the official EHDS Regulation (see scripts/ehds/README.md)
ai = open(sys.argv[2]).read().split('\n')
out_path = sys.argv[3]

def article(lines, n):
    s = lines.index(f'Article {n}')
    e = next(i for i in range(s + 1, len(lines)) if re.fullmatch(r'Article \d+', lines[i]) or lines[i].startswith('CHAPTER') or lines[i].startswith('Done at'))
    return lines[s + 2:e]  # skip "Article n" and title

def join(block):
    # "(a)" on its own line followed by its text -> "(a) text"
    out = []
    i = 0
    while i < len(block):
        l = block[i]
        if re.fullmatch(r'\([a-z]+\)|\([ivx]+\)', l) and i + 1 < len(block):
            out.append(f'{l} {block[i+1]}'); i += 2
        else:
            out.append(l); i += 1
    return out

def para(lines, n, p, upto=None):
    blk = join(article(lines, n))
    start = next(i for i, l in enumerate(blk) if l.startswith(f'{p}. ')) if p else 0
    end = next((i for i in range(start + 1, len(blk)) if re.match(r'^\d+\. ', blk[i])), len(blk))
    seg = blk[start:end]
    if upto is not None: seg = seg[:upto]
    return '\n'.join(seg)

def defn(key):
    s = ehds.index('Article 2'); e = ehds.index('Article 3')
    seg = ehds[s:e]
    i = next(i for i, l in enumerate(seg) if l.startswith(key))
    return seg[i]

def title(lines, n):
    return lines[lines.index(f'Article {n}') + 1]

E, A = 'ehds', 'aiact'
items = []
def add(id, src, ref, text, n=None, lines=None):
    t = title(lines, n) if n else 'Definitions'
    items.append({'id': id, 'source': src, 'ref': ref, 'title': t, 'text': text})

add('ehds-a1-1', E, 'Article 1(1)', para(ehds, 1, 1), 1, ehds)
add('ehds-def-primary-use', E, 'Article 2(2), point (d)', defn('‘primary use’'))
add('ehds-def-secondary-use', E, 'Article 2(2), point (e)', defn('‘secondary use’'))
add('ehds-def-health-data-holder', E, 'Article 2(2), point (t)', defn('‘health data holder’') + ' […]')
add('ehds-def-data-permit', E, 'Article 2(2), point (v)', defn('‘data permit’'))
add('ehds-def-health-data-user', E, 'Article 2(2), point (u)', defn('‘health data user’'))
add('ehds-def-non-personal', E, 'Article 2(2), point (b)', defn('‘non-personal electronic health data’'))
add('ehds-def-dataset-catalogue', E, 'Article 2(2), point (y)', defn('‘dataset catalogue’'))
add('ehds-def-data-quality-label', E, 'Article 2(2), point (aa)', defn('‘data quality and utility label’'))
add('ehds-a3-1', E, 'Article 3(1)', para(ehds, 3, 1), 3, ehds)
add('ehds-a3-2', E, 'Article 3(2)', para(ehds, 3, 2), 3, ehds)
add('ehds-a4-1', E, 'Article 4(1)', para(ehds, 4, 1), 4, ehds)
add('ehds-a5', E, 'Article 5', para(ehds, 5, None), 5, ehds)
add('ehds-a6', E, 'Article 6, first paragraph', para(ehds, 6, None).split('\n')[0] + '\n[…]', 6, ehds)
add('ehds-a7-1', E, 'Article 7(1)', para(ehds, 7, 1), 7, ehds)
add('ehds-a7-2', E, 'Article 7(2)', para(ehds, 7, 2), 7, ehds)
a8 = para(ehds, 8, None).split('\n')
add('ehds-a8', E, 'Article 8, first and third paragraphs', a8[0] + '\n[…]\n' + a8[2] + '\n[…]', 8, ehds)
add('ehds-a9-1', E, 'Article 9(1)', para(ehds, 9, 1), 9, ehds)
add('ehds-a9-2', E, 'Article 9(2)', para(ehds, 9, 2), 9, ehds)
add('ehds-a11-5', E, 'Article 11(5)', para(ehds, 11, 5), 11, ehds)
add('ehds-a12', E, 'Article 12', para(ehds, 12, None), 12, ehds)
add('ehds-a13-1', E, 'Article 13(1)', para(ehds, 13, 1), 13, ehds)
add('ehds-a13-2', E, 'Article 13(2)', para(ehds, 13, 2), 13, ehds)
add('ehds-a13-4', E, 'Article 13(4)', para(ehds, 13, 4), 13, ehds)
add('ehds-a14-1', E, 'Article 14(1)', para(ehds, 14, 1, upto=7), 14, ehds)
add('ehds-a15-1', E, 'Article 15(1)', para(ehds, 15, 1), 15, ehds)
add('ehds-a15-4', E, 'Article 15(4)', para(ehds, 15, 4), 15, ehds)
a23_2 = para(ehds, 23, 2)
add('ehds-a23-2', E, 'Article 23(2)', a23_2[:a23_2.index('primary use.') + len('primary use.')] + ' […]', 23, ehds)
add('ehds-a23-3', E, 'Article 23(3)', para(ehds, 23, 3).split('\n')[0] + '\n[…]', 23, ehds)
a19 = para(ehds, 19, 1)
add('ehds-a19-1', E, 'Article 19(1)', a19[:a19.index('by 26 March 2027.') + len('by 26 March 2027.')] + ' […]', 19, ehds)
add('ehds-a23-1', E, 'Article 23(1)', para(ehds, 23, 1), 23, ehds)
add('ehds-a23-5', E, 'Article 23(5)', para(ehds, 23, 5), 23, ehds)
add('ehds-a25-1', E, 'Article 25(1)', para(ehds, 25, 1), 25, ehds)
add('ehds-a26-2', E, 'Article 26(2)', para(ehds, 26, 2), 26, ehds)
add('ehds-a50-1', E, 'Article 50(1)', para(ehds, 50, 1), 50, ehds)
a51 = para(ehds, 51, 1).split('\n')
add('ehds-a51-1', E, 'Article 51(1)', '\n'.join(a51[:2]) + '\n[…]', 51, ehds)
a53 = para(ehds, 53, 1).split('\n')
add('ehds-a53-1', E, 'Article 53(1)', a53[0] + '\n[…]', 53, ehds)
blk53 = para(ehds, 53, 1).split('\n')
i_e = next(i for i, l in enumerate(blk53) if l.startswith('(e) '))
add('ehds-a53-1e', E, 'Article 53(1), point (e)', '\n'.join(blk53[i_e:i_e + 3]), 53, ehds)
add('ehds-a51-1-list', E, 'Article 51(1)', para(ehds, 51, 1), 51, ehds)
add('ehds-a54', E, 'Article 54', para(ehds, 54, None), 54, ehds)
a55 = para(ehds, 55, 1)
add('ehds-a55-1', E, 'Article 55(1)', a55[:a55.index('Articles 57, 58 and 59.') + len('Articles 57, 58 and 59.')] + ' […]', 55, ehds)
add('ehds-a60-1', E, 'Article 60(1)', para(ehds, 60, 1), 60, ehds)
add('ehds-a60-2', E, 'Article 60(2)', para(ehds, 60, 2), 60, ehds)
add('ehds-a60-3', E, 'Article 60(3)', para(ehds, 60, 3), 60, ehds)
add('ehds-a60-4', E, 'Article 60(4)', para(ehds, 60, 4), 60, ehds)
add('ehds-a66-2', E, 'Article 66(2)', para(ehds, 66, 2), 66, ehds)
add('ehds-a66-1', E, 'Article 66(1)', para(ehds, 66, 1), 66, ehds)
add('ehds-a66-3', E, 'Article 66(3)', para(ehds, 66, 3), 66, ehds)
add('ehds-a71-1', E, 'Article 71(1)', para(ehds, 71, 1), 71, ehds)
add('ehds-a71-3', E, 'Article 71(3)', para(ehds, 71, 3), 71, ehds)
add('ehds-a71-2', E, 'Article 71(2)', para(ehds, 71, 2), 71, ehds)
a714 = para(ehds, 71, 4)
add('ehds-a71-4', E, 'Article 71(4), first subparagraph', a714[:a714.index('The national law providing')].rstrip() + '\n[…]', 71, ehds)
add('ehds-a71-8', E, 'Article 71(8)', para(ehds, 71, 8), 71, ehds)
add('ehds-a61-4', E, 'Article 61(4)', para(ehds, 61, 4), 61, ehds)
a62 = para(ehds, 62, 1).split('\n')
add('ehds-a62-1', E, 'Article 62(1), first and second subparagraphs', '\n'.join(a62[:2]) + '\n[…]', 62, ehds)
add('ehds-a67-2', E, 'Article 67(2)', para(ehds, 67, 2), 67, ehds)
add('ehds-a68-1', E, 'Article 68(1)', para(ehds, 68, 1), 68, ehds)
add('ehds-a68-4', E, 'Article 68(4)', para(ehds, 68, 4), 68, ehds)
add('ehds-a68-7', E, 'Article 68(7)', para(ehds, 68, 7), 68, ehds)
add('ehds-a69-1', E, 'Article 69(1)', para(ehds, 69, 1), 69, ehds)
add('ehds-a69-4', E, 'Article 69(4)', para(ehds, 69, 4), 69, ehds)
add('ehds-a70', E, 'Article 70', para(ehds, 70, None), 70, ehds)
a72 = para(ehds, 72, 1)
add('ehds-a72-1', E, 'Article 72(1)', a72, 72, ehds)
add('ehds-a73-1', E, 'Article 73(1)', para(ehds, 73, 1), 73, ehds)
add('ehds-a73-2', E, 'Article 73(2)', para(ehds, 73, 2), 73, ehds)
add('ehds-a74-1', E, 'Article 74(1)', para(ehds, 74, 1).split('\n')[0], 74, ehds)
add('ehds-a75-5', E, 'Article 75(5)', para(ehds, 75, 5), 75, ehds)
add('ehds-a77-1', E, 'Article 77(1)', para(ehds, 77, 1), 77, ehds)
add('ehds-a77-4', E, 'Article 77(4)', para(ehds, 77, 4), 77, ehds)
add('ehds-a78-1', E, 'Article 78(1)', para(ehds, 78, 1), 78, ehds)
add('ehds-a78-2', E, 'Article 78(2)', para(ehds, 78, 2), 78, ehds)
a786 = para(ehds, 78, 6)
add('ehds-a78-6', E, 'Article 78(6)', a786[:a786.index('paragraph 3 of this Article.') + len('paragraph 3 of this Article.')] + ' […]', 78, ehds)
add('ehds-a78-3', E, 'Article 78(3)', para(ehds, 78, 3), 78, ehds)
add('ehds-a79-1', E, 'Article 79(1)', para(ehds, 79, 1), 79, ehds)
add('ehds-a82', E, 'Article 82', '\n'.join(article(ehds, 82)), 82, ehds)
a105 = article(ehds, 105)
add('ehds-a105', E, 'Article 105', '\n'.join(join(a105[1:a105.index('This Regulation shall be binding in its entirety and directly applicable in all Member States.')])), 105, ehds)
add('aiact-a4', A, 'Article 4', '\n'.join(article(ai, 4)), 4, ai)
a113 = article(ai, 113)
add('aiact-a113', A, 'Article 113', '\n'.join(join(a113[1:a113.index('This Regulation shall be binding in its entirety and directly applicable in all Member States.')])), 113, ai)

# Annex I: one excerpt per priority category (the patient summary row lists its 18 parts).
annex = ehds[ehds.index('ANNEX I'):ehds.index('ANNEX II')]
annex_title = annex[1]
body = annex[4:]  # after the title and the two column headings
starts = [i for i, l in enumerate(body) if re.fullmatch(r'[1-6]\.', l) and i + 1 < len(body) and not re.fullmatch(r'\d+\.', body[i + 1]) and body[i + 1][0].isupper() and not body[i + 1].endswith('.')]
for k, i in enumerate(starts):
    end = starts[k + 1] if k + 1 < len(starts) else len(body)
    n = int(body[i][0]); name = body[i + 1]; rest = body[i + 2:end]
    joined, j = [], 0
    while j < len(rest):  # "1." on its own line followed by its text -> "1. text"
        if re.fullmatch(r'\d+\.', rest[j]) and j + 1 < len(rest):
            joined.append(f'{rest[j]} {rest[j + 1]}'); j += 2
        else:
            joined.append(rest[j]); j += 1
    ids = {1: 'ps', 2: 'ep', 3: 'ed', 4: 'mi', 5: 'tr', 6: 'dr'}
    items.append({'id': f'ehds-annex1-{ids[n]}', 'source': E, 'ref': f'Annex I, point {n}', 'title': annex_title, 'text': '\n'.join([name] + joined)})

# Every excerpt must appear verbatim in the official text (ellipsis markers aside).
norm = lambda s: re.sub(r'\s+', ' ', s)
full = {E: norm('\n'.join(join(ehds))), A: norm('\n'.join(join(ai)))}
for it in items:
    for part in it['text'].replace('[…]', '\n').split('\n'):
        part = part.strip()
        if part and norm(part) not in full[it['source']]:
            sys.exit(f"NOT VERBATIM: {it['id']}: {part[:80]}")

doc = {
  'sources': [
    {'id': E, 'title': 'Regulation (EU) 2025/327 of the European Parliament and of the Council of 11 February 2025 on the European Health Data Space and amending Directive 2011/24/EU and Regulation (EU) 2024/2847',
     'short': 'EHDS Regulation (EU) 2025/327', 'oj': 'OJ L, 2025/327, 5.3.2025', 'url': 'https://eur-lex.europa.eu/eli/reg/2025/327/oj', 'retrieved': '2026-12-08'},
    {'id': A, 'title': 'Regulation (EU) 2024/1689 of the European Parliament and of the Council of 13 June 2024 laying down harmonised rules on artificial intelligence (Artificial Intelligence Act)',
     'short': 'AI Act, Regulation (EU) 2024/1689', 'oj': 'OJ L, 2024/1689, 12.7.2024', 'url': 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj', 'retrieved': '2026-12-08'},
  ],
  'excerpts': items,
}
header = """# yaml-language-server: $schema=../schemas/ehds-regulation.schema.json
#
# Verbatim excerpts from the Official Journal texts listed under `sources`. GENERATED by a script
# that copies each excerpt from the official text and refuses anything that is not verbatim.
# Do not edit the excerpt text by hand. "[…]" marks text left out. Never paraphrase a legal
# obligation elsewhere in the hub: cite an excerpt id instead.

"""
open(out_path, 'w').write(header + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=1000))
print(len(items), 'excerpts written, all verbatim')
