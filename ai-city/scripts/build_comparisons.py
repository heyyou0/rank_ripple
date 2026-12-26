"""Deterministically select nearby public-record cafes, not alleged zero-mention shops.
No raw CSV is published. Same name/road address as any reference candidate is excluded.
Each located reference shop contributes at most one nearest distinct cafe within 250 m.
"""
import argparse,csv,hashlib,json,math
from pathlib import Path
from refresh_locations import norm,road_key,distance_m,SOURCE
ROOT=Path(__file__).resolve().parents[1]
DISTRICTS={'seoul-seongdong':'성동구','seoul-gangnam':'강남구'}
CODES={'I21201'} # cafe, not study cafe or other food retail
MAX_DISTANCE=250
def name_keys(row):
    return {norm(row['상호명']),norm(row['상호명']+row.get('지점명',''))}-{''}
def public_candidates(rows,refs):
    blocked_names={norm(n) for r in refs for n in [r['name'],*r.get('aliases',[])]}
    blocked_addresses={road_key(r['address']) for r in refs}
    blocked_records={i for r in refs for i in r.get('source_record_ids',[])}
    pool=[]
    for row in rows:
        addr=row.get('도로명주소','').replace('서울특별시','서울').replace('서울시','서울')
        k=road_key(addr); names=name_keys(row)
        if not k or not names or k in blocked_addresses or names & blocked_names or row['상가업소번호'] in blocked_records:continue
        try:lat,lon=float(row['위도']),float(row['경도'])
        except (ValueError,TypeError):continue
        if not (math.isfinite(lat) and math.isfinite(lon) and 37.4<lat<37.7 and 126.8<lon<127.2):continue
        if not row['상가업소번호'] or not row['상호명'].strip():continue
        pool.append((row,addr,k,names,lat,lon))
    used_names=set();used_addr=set();used_ids=set();selected=[]
    for ref in refs:
        choices=[]
        for row,addr,k,names,lat,lon in pool:
            if names & used_names or k in used_addr or row['상가업소번호'] in used_ids:continue
            d=distance_m((ref['lat'],ref['lon']),(lat,lon))
            if 15<=d<=MAX_DISTANCE:choices.append((d,row['상가업소번호'],row,addr,k,names,lat,lon))
        if not choices:continue
        d,record,row,addr,k,names,lat,lon=min(choices,key=lambda x:(x[0],x[1]))
        used_names.update(names);used_addr.add(k);used_ids.add(record)
        name=row['상호명'].strip();branch=row.get('지점명','').strip()
        if branch and norm(branch) not in norm(name):name+=' '+branch
        selected.append({'record_id':record,'name':name,'source_name':row['상호명'],'branch':branch,'address':addr,'lat':round(lat,5),'lon':round(lon,5),
           'industry_code':row['상권업종소분류코드'],'industry':row['상권업종소분류명'],'anchor_id':ref['shop_id'],'anchor_distance_m':round(d,1)})
    return selected
def build(csvfile,regions,locations,batch):
    data={rid:[] for rid in DISTRICTS}
    with csvfile.open(encoding='utf-8-sig',newline='') as f:
        for row in csv.DictReader(f):
            if row['상권업종소분류코드'] not in CODES:continue
            for rid,district in DISTRICTS.items():
                if row['시군구명']==district:data[rid].append(row)
    h=hashlib.sha256()
    with csvfile.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    out=[]
    for r in regions:
        byid={l['shop_id']:l for l in locations if l['region_id']==r['id']}
        refs=[byid[s['id']] for s in r['shops'] if s['id'] in byid]
        if len(refs)!=len(r['shops']):raise ValueError('All anchor locations must be verified before rebuilding comparison pool.')
        stores=public_candidates(data[r['id']],refs)
        out.append({'id':r['id'],'anchor_week':r['week'],'anchor_ids':[r['shop_id'] for r in refs],'shops':stores})
    return {'schema':1,'source_url':SOURCE,'batch':batch,'input_sha256':h.hexdigest(),'selection':'상위 후보별 15~250m 이내 가장 가까운 독립 공공 카페 기록 1곳, 상호·도로명 주소·기록 ID 중복 제외; 측정된 GenRank 언급 여부 미확인','regions':out}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('csv',type=Path);p.add_argument('--batch',required=True);p.add_argument('--output',type=Path,default=ROOT/'web/data/comparisons.json');a=p.parse_args()
    from datetime import date
    date.fromisoformat(a.batch)
    result=build(a.csv,json.loads((ROOT/'web/data/regions.json').read_text())['regions'],json.loads((ROOT/'web/data/locations.json').read_text())['locations'],a.batch)
    tmp=a.output.with_suffix('.tmp');tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');tmp.replace(a.output)
    for r in result['regions']:
        print(r['id'],len(r['shops']),[(s['name'],s['anchor_distance_m']) for s in r['shops']])
