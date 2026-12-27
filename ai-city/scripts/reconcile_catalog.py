"""Reconcile each fresh API edition with reviewed locations and a minimal public CSV index.
Never overwrite the independent reviewed location catalog. Name-only links are tentative.
A missing/ambiguous identity is not a missing observation and is never assigned invented coordinates.
"""
import argparse,json,math
from collections import Counter,defaultdict
from pathlib import Path
from build_comparisons import name_keys,public_candidates,measured_candidates,DISTRICTS
from refresh_locations import norm,road_key,SOURCE
from build_cafe_index import INDEX,unpack,atomic_json
ROOT=Path(__file__).resolve().parents[1]
def candidates(rows):
    out=defaultdict(list)
    for row in rows:
        for key in name_keys(row):out[key].append(row)
    return out
def tentative_primary(e,rid,keys,name_counts,names,addresses,records,batch):
    key=norm(e['name'])
    if len(key)<4 or key in names or name_counts[key]!=1 or len(keys[key])!=1:return None
    row=keys[key][0]
    if row.get('지점명','').strip() and key!=norm(row['상호명']+row['지점명']):return None
    addr=row['도로명주소'].replace('서울특별시','서울').replace('서울시','서울')
    record=row['상가업소번호'];addrkey=road_key(addr)
    if not record or record in records or not addrkey or addrkey in addresses or DISTRICTS[rid] not in addr:return None
    try:lat,lon=float(row['위도']),float(row['경도'])
    except (ValueError,TypeError):return None
    if not (math.isfinite(lat) and math.isfinite(lon) and 37.4<lat<37.7 and 126.8<lon<127.2):return None
    return {'shop_id':e['id'],'region_id':rid,'name':e['name'],'aliases':[row['상호명'],row['상호명']+row['지점명']],'source_name':row['상호명'],
      'address':addr,'lat':round(lat,5),'lon':round(lon,5),'source_type':'public_csv','match_method':'unique_name_region','source_batch':batch,
      'source_record_ids':[record],'address_url':SOURCE,'coordinate_url':SOURCE}
def reconcile(regions,locations,index):
    by_region=unpack(index);batch=index['batch']
    if len({r['id'] for r in regions})!=len(regions) or set(r['id'] for r in regions)!=set(DISTRICTS):raise ValueError('지역 목록 불일치')
    if len({r['week'] for r in regions})!=1:raise ValueError('지역별 주차 불일치')
    if len({l['shop_id'] for l in locations})!=len(locations):raise ValueError('검토 위치 ID 중복')
    result=[]
    for r in regions:
        rid=r['id'];rows=by_region[rid];known={l['shop_id']:l for l in locations if l['region_id']==rid}
        top=r['shops'];observed=r.get('observed_entities',top)
        top_ids={s['id'] for s in top}
        refs={s['id']:known[s['id']] for s in top if s['id'] in known and norm(known[s['id']]['name'])==norm(s['name'])}
        primary=[];names={norm(n) for l in refs.values() for n in [l['name'],*l.get('aliases',[])]}
        addresses={road_key(l['address']) for l in refs.values()}
        records={i for l in refs.values() for i in l.get('source_record_ids',[])}
        keys=candidates(rows);counts=Counter(norm(s['name']) for s in observed)
        for s in top:
            if s['id'] in refs:continue
            loc=tentative_primary(s,rid,keys,counts,names,addresses,records,batch)
            if loc:
                refs[s['id']]=loc;primary.append(loc)
                names.update(norm(n) for n in [loc['name'],*loc['aliases']]);addresses.add(road_key(loc['address']));records.update(loc['source_record_ids'])
        anchors=[refs[s['id']] for s in top if s['id'] in refs]
        # Former top candidates remain usable only with the exact current ID + normalized name.
        # Avoid using a public record already occupied by an independently reviewed current lower candidate.
        reviewed_lower=[known[s['id']] for s in observed if s['id'] not in top_ids and s['id'] in known and norm(s['name'])==norm(known[s['id']]['name'])]
        measured=measured_candidates(rows,r,anchors,batch,excluded_locations=reviewed_lower) if anchors else []
        stores=public_candidates(rows,anchors,[e['name'] for e in observed],[*reviewed_lower,*measured]) if anchors else []
        unmatched=[{'id':s['id'],'name':s['name']} for s in top if s['id'] not in refs]
        result.append({'id':rid,'anchor_week':r['week'],'anchor_ids':[l['shop_id'] for l in anchors],'shops':stores,'primary_locations':primary,
                       'measured_locations':measured,'unmatched_primary':unmatched})
    return {'schema':1,'source_url':SOURCE,'batch':batch,'input_sha256':index['input_sha256'],
      'selection':'현재 주 상위 후보의 독립 검토 위치 우선, 구 내 유일 상호 후보 추가(주소 동일성 미검증). 250m 내 하위 관측 및 주변 카페 비교; 매칭 불가 위치는 미확인.',
      'regions':result}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--index',type=Path,default=INDEX);p.add_argument('--regions',type=Path,default=ROOT/'web/data/regions.json');p.add_argument('--locations',type=Path,default=ROOT/'web/data/locations.json');p.add_argument('--output',type=Path,default=ROOT/'web/data/comparisons.json');args=p.parse_args()
    result=reconcile(json.loads(args.regions.read_text())['regions'],json.loads(args.locations.read_text())['locations'],json.loads(args.index.read_text()))
    atomic_json(args.output,result)
    for r in result['regions']:
        print(f"{r['id']} week={r['anchor_week']} anchors={len(r['anchor_ids'])} auto_top={len(r['primary_locations'])} auto_lower={len(r['measured_locations'])} unknown_nearby={len(r['shops'])} unresolved_top={len(r['unmatched_primary'])}")
