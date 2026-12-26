"""Fetch regional question results with GenRank API v2; publish only aggregates.
No API key is written to disk or returned to the client. Atomic all-region refresh.
"""
import argparse
from collections import Counter
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlencode, quote
from urllib.error import HTTPError, URLError

ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/"web/data/regions.json"
CONFIG=[("seoul-seongdong","성수"),("seoul-gangnam","강남")]
BASE="https://www.genrank.com/api/v2"

def get(path, params, key):
    req=Request(BASE+path+"?"+urlencode(params), headers={"Authorization":"Bearer "+key,"Accept":"application/json","User-Agent":"AI-City/0.1"})
    try:
        with urlopen(req,timeout=15) as res:
            if res.headers.get("X-GenRank-Stale"):
                raise ValueError("API가 오래된 응답을 반환했습니다. 기존 캐시를 유지합니다.")
            return json.load(res)
    except HTTPError as e:
        raise RuntimeError(f"GenRank HTTP {e.code} (키·권한·호출 한도 확인)") from None
    except (URLError,TimeoutError) as e:
        raise RuntimeError("GenRank 연결 지연 또는 네트워크 오류") from None

def aggregate(raw, rid, name):
    # Documented fields: cells_4w.cells[].entity_id/model_id/mentions/trials;
    # each entity has one row per surface. Trials are per model, not per entity.
    q=raw["question"]; w=raw["cells_4w"]; models={m["model_id"]:m["name"] for m in raw["models"]}
    if q["slug"]!=f"places-cafes--{rid}" or q.get("status")!="active":
        raise ValueError("질문 ID 또는 상태가 예상과 다릅니다.")
    if w["to_week"]!=raw["week_start"]:
        raise ValueError("4주 집계와 측정 주가 일치하지 않습니다.")
    if not w["cells"]:
        raise ValueError("집계 데이터가 비어 있습니다.")
    entities={e["id"]:e for e in raw["entities"]}
    # Validate references with counts only; never print the API key or raw answers.
    cells=w["cells"]
    pairs=Counter((c["entity_id"], c["model_id"]) for c in cells)
    unknown_entities=[c for c in cells if c["entity_id"] not in entities]
    unknown_models=[c for c in cells if c["model_id"] not in models]
    duplicates=sum(count-1 for count in pairs.values() if count>1)
    if unknown_entities or unknown_models or duplicates:
        raise ValueError(
            f"region={rid} cells={len(cells)} entities={len(entities)} models={len(models)} "
            f"unknown_entity_rows={len(unknown_entities)} "
            f"unknown_entity_positive_rows={sum(isinstance(c['mentions'], int) and c['mentions']>0 for c in unknown_entities)} "
            f"unknown_model_rows={len(unknown_models)} "
            f"unknown_model_positive_rows={sum(isinstance(c['mentions'], int) and c['mentions']>0 for c in unknown_models)} "
            f"duplicate_rows={duplicates}"
        )
    totals={}; model_trials={}; per={}
    for c in cells:
        eid,mid=c["entity_id"],c["model_id"]
        m,t=c["mentions"],c["trials"]
        if not isinstance(t,int) or not isinstance(m,int) or not 0<=m<=t:
            raise ValueError("언급 횟수 검증 실패")
        if mid in model_trials and model_trials[mid]!=t:
            raise ValueError("모델별 trials 불일치")
        model_trials[mid]=t
        totals[eid]=totals.get(eid,0)+m
        per.setdefault(eid,{})[mid]=m
    trials=sum(model_trials.values())
    if trials<=0: raise ValueError("답변 표본 없음")
    selected=sorted((eid for eid in totals if totals[eid]>0),key=lambda eid:(-totals[eid],entities[eid]["name"],eid))[:10]
    if len(selected)<3: raise ValueError("양의 언급이 있는 업체가 3곳 미만입니다.")
    shops=[{"id":eid,"name":entities[eid]["name"],"mentions":totals[eid],
            "model_mentions":per[eid],"rank":None} for eid in selected]
    return {"id":rid,"name":name,"question":q["text"],"week":raw["week_start"],
            "from_week":w["from_week"],"source_type":"genrank_api_v2",
            "source_url":f"https://www.genrank.com/ko-kr/c/places-cafes/r/{rid}",
            "question_url":f"https://www.genrank.com/ko-kr/q/{q['slug']}",
            "selection":"API 4주 언급 횟수 상위 최대 10곳 (공식 점수 순위와 다름)",
            "methodology_version":raw.get("methodology_version"),
            "fetched_at":datetime.now(timezone.utc).isoformat(),
            "trials":trials,"models":[{"id":mid,"name":models[mid],"trials":t} for mid,t in model_trials.items()],
            "shops":shops}

def main():
    p=argparse.ArgumentParser(); p.add_argument("--week",help="Sunday date YYYY-MM-DD (default latest completed)")
    args=p.parse_args()
    key=os.environ.get("GENRANK_API_KEY","").strip()
    if not key:
        print("GENRANK_API_KEY 환경변수를 설정하세요. 기존 공개 웹 스냅샷을 변경하지 않았습니다.",file=sys.stderr); return 2
    try:
        out=[]
        for rid,name in CONFIG:
            params={"language":"ko","region_id":rid}
            if args.week: params["week"]=args.week
            raw=get("/questions/"+quote(f"places-cafes--{rid}")+"/results",params,key)
            out.append(aggregate(raw,rid,name))
        if len({r["week"] for r in out})!=1:
            raise ValueError("지역별 측정 주 불일치; 캐시 유지")
        tmp=DEST.with_suffix(".tmp")
        tmp.write_text(json.dumps({"schema":1,"regions":out},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        tmp.replace(DEST)
        print("GenRank API 집계 갱신 완료:",out[0]["week"])
        return 0
    except (ValueError,KeyError,TypeError,RuntimeError) as e:
        print("갱신 실패. 기존 파일을 유지했습니다.",str(e),file=sys.stderr);return 1
if __name__=="__main__": sys.exit(main())
