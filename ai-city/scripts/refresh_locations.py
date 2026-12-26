"""Reviewable optional join against SE MAS public store CSV/ZIP.
Exact aliases and exact road addresses are distinct evidence types.
Multiple records sharing a point are grouped; address-only entries are buildings, not entity matches.
Never pick an ambiguous or conflicting coordinate.
"""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import unicodedata
import zipfile
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/"web/data/locations.json"
SOURCE="https://www.data.go.kr/data/15083033/fileData.do"
REQUIRED={"상가업소번호","상호명","도로명주소","경도","위도"}

def norm(s):
    return "".join(c for c in unicodedata.normalize("NFKC",str(s or "")).casefold() if c.isalnum())

def road_key(s):
    m=re.match(r"^\s*서울(?:특별시|시)?\s+(성동구|강남구)\s+(.+?(?:대로|로|길))\s*(\d+(?:-\d+)?)(?=\s|,|\(|$)",str(s or ""))
    return (m[1],norm(m[2]),m[3]) if m else None

def distance_m(a,b):
    return 111195*math.hypot(a[0]-b[0],(a[1]-b[1])*math.cos(math.radians((a[0]+b[0])/2)))

def read_rows(stream,encoding):
    with io.TextIOWrapper(stream,encoding=encoding,newline="") as text:
        reader=csv.DictReader(text)
        if not REQUIRED.issubset(reader.fieldnames or ()):
            raise ValueError("공공 상가정보 CSV 필수 열 누락: "+", ".join(sorted(REQUIRED)))
        for row in reader:
            k=road_key(row.get("도로명주소"))
            if k: yield k,row

def candidate_rows(path,keys):
    """Stream only the matching road keys; never publish an entire store dataset."""
    path=Path(path)
    def scan(open_member):
        for enc in ("utf-8-sig","cp949"):
            try:
                with open_member() as handle:
                    return [(k,r) for k,r in read_rows(handle,enc) if k in keys]
            except UnicodeDecodeError:
                if enc=="cp949": raise
    if path.suffix.lower()==".zip":
        with zipfile.ZipFile(path) as z:
            members=[m for m in z.infolist() if m.filename.lower().endswith(".csv") and ("서울" in m.filename or "seoul" in m.filename.lower())]
            if len(members)!=1: raise ValueError("ZIP에서 서울 CSV 1개를 찾지 못했습니다. 서울 CSV를 직접 지정하세요.")
            if members[0].file_size>500_000_000: raise ValueError("서울 CSV 크기 제한 초과")
            return scan(lambda:z.open(members[0]))
    if path.suffix.lower()!=".csv": raise ValueError("서울 CSV 또는 ZIP만 지원합니다.")
    return scan(lambda:path.open("rb"))

def match(data,rows,batch,checked_on):
    index=defaultdict(list)
    for k,row in rows: index[k].append(row)
    updated=[]; review=[]
    for item in data["locations"]:
        k=road_key(item["address"])
        aliases={norm(s) for s in [item["name"],*item.get("aliases",[])]}
        at_address=index[k]
        found=[r for r in at_address if norm(r.get("상호명")) in aliases or norm(str(r.get("상호명",""))+str(r.get("지점명",""))) in aliases]
        def valid(rows):
            result=[]
            for row in rows:
                try: lat,lon=float(row["위도"]),float(row["경도"])
                except (ValueError,TypeError): continue
                if not (math.isfinite(lat) and math.isfinite(lon) and 37.4<lat<37.7 and 126.8<lon<127.2): continue
                if distance_m((item.get("anchor_lat",item["lat"]),item.get("anchor_lon",item["lon"])),(lat,lon))>150: continue
                if not str(row.get("상가업소번호","")).strip(): continue
                result.append((row,lat,lon))
            return result
        # Address-only is only a building reference at an independently documented address.
        candidates=found if found else at_address if item.get("address_url") else []
        good=valid(candidates)
        shared=bool(good) and len(good)==len(candidates) and all(distance_m((good[0][1],good[0][2]),(x[1],x[2]))<=2 for x in good)
        if shared:
            lat,lon=good[0][1:]
            method=("exact_name_address" if len(found)==1 else "same_name_address_shared_point") if found else "address_only_building"
            current={**item,"anchor_lat":item.get("anchor_lat",item["lat"]),"anchor_lon":item.get("anchor_lon",item["lon"]),"lat":round(lat,5),"lon":round(lon,5),"source_type":"public_csv",
                "coordinate_url":SOURCE,"match_method":method,"source_record_count":len(good),
                "source_batch":batch,"checked_on":checked_on}
            # Do not imply that arbitrary neighboring businesses were entity matched.
            for key in ("matched_business_name","source_record_id","source_record_ids"):current.pop(key,None)
            if found:
                current["matched_business_name"]=good[0][0]["상호명"]
                current["source_record_ids"]=[x[0]["상가업소번호"] for x in good]
            status=method
        else:
            current=item
            status="no_address_match" if not candidates else "ambiguous_or_coordinate_conflict"
        updated.append(current)
        review.append({"shop_id":item["shop_id"],"name":item["name"],"address":item["address"],"status":status,
                       "name_candidate_count":len(found),"address_candidate_count":len(at_address),
                       "retained_source":current["source_type"]})
    return {**data,"locations":updated},review

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input",type=Path)
    parser.add_argument("--batch",required=True,help="공공데이터 기준일 YYYY-MM-DD")
    parser.add_argument("--report",type=Path,default=ROOT/"location-review.json")
    parser.add_argument("--apply",action="store_true",help="검토 후 검증된 매장/건물 위치만 반영; 기본은 dry run")
    args=parser.parse_args()
    date.fromisoformat(args.batch)
    data=json.loads(DEST.read_text(encoding="utf-8"))
    rows=candidate_rows(args.input,{road_key(x["address"]) for x in data["locations"]})
    updated,review=match(data,rows,args.batch,date.today().isoformat())
    h=hashlib.sha256()
    with args.input.open("rb") as f:
        for block in iter(lambda:f.read(1024*1024),b""):h.update(block)
    digest=h.hexdigest()
    report={"source":SOURCE,"batch":args.batch,"input_sha256":digest,"matches":sum(r["status"] in {"exact_name_address","same_name_address_shared_point","address_only_building"} for r in review),"entity_matches":sum(r["status"] in {"exact_name_address","same_name_address_shared_point"} for r in review),"building_matches":sum(r["status"]=="address_only_building" for r in review),"total":len(review),"applied":args.apply,"review":review}
    args.report.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    if args.apply:
        # Keep retained legacy records honest: totals describe the stored catalog,
        # while current-batch counts describe this import only.
        csv_locations=[x for x in updated["locations"] if x["source_type"]=="public_csv"]
        updated["public_data"]={"source_url":SOURCE,"batch":args.batch,"input_sha256":digest,
            "entity_matches":sum(x.get("match_method")!="address_only_building" for x in csv_locations),
            "building_matches":sum(x.get("match_method")=="address_only_building" for x in csv_locations),
            "current_batch_entity_matches":report["entity_matches"],"current_batch_building_matches":report["building_matches"]}
        tmp=DEST.with_suffix(".tmp");tmp.write_text(json.dumps(updated,ensure_ascii=False,indent=2)+"\n",encoding="utf-8");tmp.replace(DEST)
    print(f"좌표 확인 {report['matches']}/{report['total']} (매장 {report['entity_matches']} / 건물 {report['building_matches']}) · {'반영 완료' if args.apply else '검토만 수행'} · 보고서 {args.report}")

if __name__=="__main__": main()
