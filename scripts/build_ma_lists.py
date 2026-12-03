"""
Build the Massachusetts lists used by the Martha's Vineyard Atlas of Life (mval) species profile, both
from MassWildlife's 2025 State Wildlife Action Plan SGCN list:
  - data/sgcn_ma.csv: every SGCN (dataConfig.sgcnListPath in gbifDataConfig.js)
  - data/tne_ma.csv:  the species listed under the Massachusetts Endangered Species Act (MESA), with the
                      same columns as data/tne_vt.csv (dataConfig.tneListPath). Every MESA species is an
                      SGCN, so the SGCN list holds the whole MESA list. State Status is E, T or SC.

Source: 'Species of Greatest Conservation Need List Download' (XLSX) on
https://www.mass.gov/info-details/species-of-greatest-conservation-need
saved as data/source/Massachusetts SGCN 2025 SWAP.xlsx. mass.gov refuses scripted downloads, so
download it in a browser when MassWildlife updates the list, replace that file and rerun this.

Massachusetts does not rank its SGCN in tiers the way Vermont does (High, Medium, ...), so MA_SGCN
is 'Yes', or 'Yes, Regional SGCN' for species the Northeast states also list as Regional SGCN
(the RSGCN column). The profile shows MA_SGCN (dataConfig.sgcnListColumn in gbifDataConfig.js).
The other columns are carried over for reference.

Usage:  python3 scripts/build_ma_lists.py      (standard library only)
"""
import csv, os, re, zipfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'data', 'source', 'Massachusetts SGCN 2025 SWAP.xlsx')
OUT = os.path.join(HERE, '..', 'data', 'sgcn_ma.csv')
TNE_OUT = os.path.join(HERE, '..', 'data', 'tne_ma.csv')
MESA_CODE = {'Endangered': 'E', 'Threatened': 'T', 'Special Concern': 'SC'}
SHEET = 'SGCN List'
M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'

def read_sheet(path, name):
    z = zipfile.ZipFile(path)
    strings = [''.join(t.text or '' for t in si.iter(M + 't'))
               for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(M + 'si')]
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheet = next(s for s in ET.fromstring(z.read('xl/workbook.xml')).iter(M + 'sheet') if s.get('name') == name)
    target = rels[sheet.get(R + 'id')].lstrip('/')
    target = target if target.startswith('xl/') else 'xl/' + target
    rows = []
    for row in ET.fromstring(z.read(target)).iter(M + 'row'):
        vals = {}
        for c in row.findall(M + 'c'):
            col = 0
            for ch in re.match(r'[A-Z]+', c.get('r')).group(0):
                col = col * 26 + ord(ch) - 64
            v = c.find(M + 'v')
            if c.get('t') == 'inlineStr':
                val = ''.join(t.text or '' for t in c.iter(M + 't'))
            elif v is None:
                val = ''
            elif c.get('t') == 's':
                val = strings[int(v.text)]
            else:
                val = v.text
            vals[col - 1] = val.strip()
        if vals:
            rows.append([vals.get(i, '') for i in range(max(vals) + 1)])
    return rows

rows = read_sheet(SRC, SHEET)
head = rows[0]
need = ['Scientific Name', 'Common Name', 'Taxon', 'MESA Status', 'Federal Status', 'Global Rank', 'State Rank', 'RSGCN']
missing = [h for h in need if h not in head]
if missing:
    raise SystemExit(f'{SRC} sheet {SHEET!r} lacks columns {missing}; found {head}')
ix = {h: head.index(h) for h in need}
na = lambda s: '' if s in ('N/A', 'NA') else s
seen, out = set(), []
for r in rows[1:]:
    r = r + [''] * (len(head) - len(r))
    name = r[ix['Scientific Name']]
    if not name or name in seen:
        continue
    seen.add(name)
    regional = r[ix['RSGCN']].lower() == 'yes'
    out.append({'scientificName': name,
                'vernacularName': r[ix['Common Name']],
                'MA_SGCN': 'Yes, Regional SGCN' if regional else 'Yes',
                'Regional_SGCN': 'Regional SGCN' if regional else '',
                'taxonGroup': r[ix['Taxon']],
                'MESA_Status': na(r[ix['MESA Status']]),
                'Federal_Status': na(r[ix['Federal Status']]),
                'G_Rank': na(r[ix['Global Rank']]),
                'S_Rank': na(r[ix['State Rank']])})
#The list splits some species into populations ('Ambystoma laterale pop. 1'). The profile looks names
#up exactly, so add the plain binomial too, carrying the first population's values.
for row in list(out):
    m = re.fullmatch(r'(\S+ \S+) pop\. \S+', row['scientificName'])
    if m and m.group(1) not in seen:
        seen.add(m.group(1))
        out.append({**row, 'scientificName': m.group(1)})
out.sort(key=lambda row: row['scientificName'])
with open(OUT, 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(out[0]))
    w.writeheader()
    w.writerows(out)
print('wrote', OUT, len(out), 'species')

#T&E: the MESA-listed rows, in tne_vt.csv's columns that the list has. Federal Status as codes too ('T/E').
tne = []
for row in out:
    if not row['MESA_Status']:
        continue
    if row['MESA_Status'] not in MESA_CODE:
        raise SystemExit(f"Unknown MESA Status {row['MESA_Status']!r} for {row['scientificName']}")
    fed = [MESA_CODE[f.strip()] for f in row['Federal_Status'].split(',') if f.strip()]
    tne.append({'Scientific Name': row['scientificName'],
                'Taxonomic Group': row['taxonGroup'],
                'vernacularName': row['vernacularName'],
                'State Status': MESA_CODE[row['MESA_Status']],
                'Federal Status': '/'.join(fed)})
with open(TNE_OUT, 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(tne[0]))
    w.writeheader()
    w.writerows(tne)
print('wrote', TNE_OUT, len(tne), 'species')
