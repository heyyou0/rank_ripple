"""Build a minimal public-cafe index from the official 서울 CSV for repeatable refreshes.
Only two districts, cafe industry and necessary identity/location fields; never copy the full CSV.
Retain rows with incomplete coordinates so ambiguous names cannot be mistaken for unique matches.
"""
import argparse,csv,hashlib,json
from datetime import date
from pathlib import Path
from build_comparisons import DISTRICTS,CODES
from refresh_locations import SOURCE
ROOT=Path(__file__).resolve().parents[1]
INDEX=ROOT/'scripts/data/cafe-index.json'
FIELDS=('상가업소번호','상호명','지점명','도로명주소','위도','경도','상권업종소분류코드','상권업종소분류명')
def build_index(csvfile,batch):
    if date.fromisoformat(batch).isoformat()!=batch:raise ValueError('잘못된 CSV 기준일')
    rows={rid:[] for rid in DISTRICTS}
    districts={d:rid for rid,d in DISTRICTS.items()}
    with csvfile.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        if not set(FIELDS+('시군구명',))<=set(reader.fieldnames or []):raise ValueError('상가 CSV 필수 열 누락')
        for row in reader:
            rid=districts.get(row['시군구명'])
            if rid and row['상권업종소분류코드'] in CODES:
                rows[rid].append([row[x] for x in FIELDS])
    h=hashlib.sha256()
    with csvfile.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    index={'schema':1,'batch':batch,'source_url':SOURCE,'input_sha256':h.hexdigest(),'fields':list(FIELDS),'regions':rows}
    validate_index(index)
    return index
def validate_index(index):
    if index.get('schema')!=1 or index.get('source_url')!=SOURCE or index.get('fields')!=list(FIELDS):raise ValueError('공공 카페 색인 오류')
    if date.fromisoformat(index['batch']).isoformat()!=index['batch']:raise ValueError('공공 카페 기준일 오류')
    sha=index['input_sha256']
    if not isinstance(sha,str) or len(sha)!=64 or any(c not in '0123456789abcdef' for c in sha):raise ValueError('원본 SHA-256 오류')
    if set(index['regions'])!=set(DISTRICTS):raise ValueError('공공 카페 지역 누락')
    records=set()
    for rid,rows in index['regions'].items():
        if not isinstance(rows,list) or not rows:raise ValueError(f'공공 카페 자료 없음: {rid}')
        for row in rows:
            if not isinstance(row,list) or len(row)!=len(FIELDS) or not all(isinstance(v,str) for v in row) or row[6] not in CODES:raise ValueError('공공 카페 레코드 형식 오류')
            if not row[0] or row[0] in records:raise ValueError('공공 카페 기록 ID 누락 또는 중복')
            records.add(row[0])
    return index
def unpack(index):
    validate_index(index)
    return {rid:[dict(zip(FIELDS,row)) for row in rows] for rid,rows in index['regions'].items()}
def atomic_json(path,value,compact=False):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value,ensure_ascii=False,**({'separators':(',',':')} if compact else {'indent':2}))+'\n',encoding='utf-8')
    tmp.replace(path)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('csv',type=Path);p.add_argument('--batch',required=True);p.add_argument('--output',type=Path,default=INDEX);args=p.parse_args()
    result=build_index(args.csv,args.batch);atomic_json(args.output,result,compact=True)
    print('공공 카페 색인:',{rid:len(rows) for rid,rows in result['regions'].items()})
