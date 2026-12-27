"""Fetch regional question results with GenRank API v2; publish only aggregates.
No API key is written to disk or returned to the client. Atomic all-region refresh.
"""
import argparse
from collections import Counter
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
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

def model_registry(raw):
    """Current and retired surfaces, using the regional /models endpoint."""
    registry={}
    for section,status in (("models","active"),("retired","retired")):
        entries=raw[section]
        if not isinstance(entries,list):
            raise ValueError("모델 카탈로그 형식 오류")
        for info in entries:
            mid=info["model_id"]; label=info["name"]
            if not isinstance(mid,str) or not mid or not isinstance(label,str) or not label or mid in registry:
                raise ValueError("모델 카탈로그 식별자/이름/중복 오류")
            registry[mid]={"name":label,"status":status}
    if not registry or not raw["models"]:
        raise ValueError("현재 모델 카탈로그가 비어 있습니다.")
    return registry

def sunday(value):
    if not isinstance(value,str):
        raise ValueError("측정 주 날짜 형식 오류")
    parsed=date.fromisoformat(value)
    if parsed.isoformat()!=value or parsed.weekday()!=6:
        raise ValueError("측정 주는 YYYY-MM-DD 형식의 일요일이어야 합니다.")
    return parsed

def aggregate(raw, rid, name, registry=None, requested_week=None):
    # Documented fields: cells_4w.cells[].entity_id/model_id/mentions/trials;
    # each entity has one row per surface. Trials are per model, not per entity.
    q=raw["question"]; w=raw["cells_4w"]
    raw_models=raw["models"]
    if not isinstance(raw_models,list) or any(not isinstance(m,dict) or not isinstance(m.get("model_id"),str) or not m["model_id"] or not isinstance(m.get("name"),str) or not m["name"].strip() for m in raw_models):
        raise ValueError("질문 모델 패널 형식 오류")
    panel={m["model_id"]:m["name"] for m in raw_models}
    if not panel or len(panel)!=len(raw_models):
        raise ValueError("질문 모델 패널이 비어 있거나 중복되었습니다.")
    # The 4-week cells can contain surfaces retired since the first week.
    # Resolve those using the official current+retired regional registry.
    registry=registry or {}
    models={mid:info["name"] for mid,info in registry.items()}
    models.update(panel)
    if q["slug"]!=f"places-cafes--{rid}" or q.get("status")!="active":
        raise ValueError("질문 ID 또는 상태가 예상과 다릅니다.")
    end=sunday(raw["week_start"])
    start=sunday(w["from_week"])
    if w["to_week"]!=raw["week_start"] or end-start!=timedelta(days=21):
        raise ValueError("4주 집계와 측정 주가 일치하지 않습니다.")
    if requested_week is not None and raw["week_start"]!=requested_week:
        raise ValueError("요청한 측정 주와 응답 측정 주가 다릅니다.")
    if not w["cells"]:
        raise ValueError("집계 데이터가 비어 있습니다.")
    raw_entities=raw["entities"]
    if not isinstance(raw_entities,list) or not raw_entities:
        raise ValueError("업체 목록 형식 오류")
    entities={e["id"]:e for e in raw_entities}
    if len(entities)!=len(raw_entities) or any(not isinstance(i,str) or not i or not isinstance(e["name"],str) or not e["name"].strip() for i,e in entities.items()):
        raise ValueError("업체 ID 중복 또는 식별 정보 오류")
    # Validate references with counts only; never print the API key or raw answers.
    cells=w["cells"]
    pairs=Counter((c["entity_id"], c["model_id"]) for c in cells)
    unknown_entities=[c for c in cells if c["entity_id"] not in entities]
    unknown_models=[c for c in cells if c["model_id"] not in models]
    duplicates=sum(count-1 for count in pairs.values() if count>1)
    if unknown_entities or unknown_models or duplicates:
        raise ValueError(
            f"region={rid} cells={len(cells)} entities={len(entities)} question_panel_models={len(panel)} known_models={len(models)} "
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
        if type(t) is not int or type(m) is not int or not 0<=m<=t:
            raise ValueError("언급 횟수 검증 실패")
        if mid in model_trials and model_trials[mid]!=t:
            raise ValueError(f"region={rid} 모델별 trials 불일치: 기존={model_trials[mid]} 신규={t}")
        model_trials[mid]=t
        totals[eid]=totals.get(eid,0)+m
        per.setdefault(eid,{})[mid]=m
    # Absence is not an observed zero. Reject incomplete entity × measured-model cells.
    measured=set(model_trials)
    if not set(panel)<=measured or any(set(per.get(eid,{}))!=measured for eid in entities):
        raise ValueError("업체 × 모델 집계 누락: 0회와 누락을 구분할 수 없습니다.")
    trials=sum(model_trials.values())
    panel_trials=sum(t for mid,t in model_trials.items() if mid in panel)
    if trials<=0 or panel_trials<=0: raise ValueError("답변 표본 또는 질문 패널 표본 없음")
    outside_panel=sum(mid not in panel for mid in model_trials)
    print(f"region={rid} week={w['to_week']} window_models={len(model_trials)} question_panel_models={sum(mid in panel for mid in model_trials)} outside_panel_models={outside_panel} window_trials={trials} panel_trials={panel_trials}")
    positive=sorted((eid for eid in totals if totals[eid]>0),key=lambda eid:(-totals[eid],entities[eid]["name"],eid))
    rank={eid:i+1 for i,eid in enumerate(positive)}
    selected=positive[:10]
    if len(selected)<3: raise ValueError("양의 언급이 있는 업체가 3곳 미만입니다.")
    shops=[{"id":eid,"name":entities[eid]["name"],"mentions":totals[eid],
            "model_mentions":per[eid],"panel_mentions":sum(m for mid,m in per[eid].items() if mid in panel),"rank":None} for eid in selected]
    # Keep aggregate counts for the full enumerated entity set, including measured zero.
    # This is not a raw answer archive or the official GenRank ranking.
    observed_entities=[{"id":eid,"name":entities[eid]["name"],"mentions":totals[eid],
        "model_mentions":per[eid],"panel_mentions":sum(m for mid,m in per[eid].items() if mid in panel),
        "mention_rank":rank.get(eid),"slug":entities[eid].get("slug")} for eid in sorted(entities)]
    return {"id":rid,"name":name,"question":q["text"],"week":raw["week_start"],
            "from_week":w["from_week"],"source_type":"genrank_api_v2",
            "source_url":f"https://www.genrank.com/ko-kr/c/places-cafes/r/{rid}",
            "question_url":f"https://www.genrank.com/ko-kr/q/{q['slug']}",
            "selection":f"API 4주 전체 {len(model_trials)}개 모델 언급 상위 최대 10곳 (질문 패널 밖 {outside_panel}개 포함, 공식 점수 순위와 다름)",
            "methodology_version":raw.get("methodology_version"),
            "fetched_at":datetime.now(timezone.utc).isoformat(),
            "trials":trials,"panel_trials":panel_trials,
            "question_panel_model_ids":list(panel),
            "models":[{"id":mid,"name":models[mid],"trials":t,
                       "in_question_panel":mid in panel,
                       "registry_status":registry.get(mid,{}).get("status","question_panel_only")} for mid,t in model_trials.items()],
            "shops":shops,"observed_entities":observed_entities}

def main():
    p=argparse.ArgumentParser(); p.add_argument("--week",help="Sunday date YYYY-MM-DD (default latest completed)")
    args=p.parse_args()
    key=os.environ.get("GENRANK_API_KEY","").strip()
    if not key:
        print("GENRANK_API_KEY 환경변수를 설정하세요. 기존 공개 웹 스냅샷을 변경하지 않았습니다.",file=sys.stderr); return 2
    try:
        if args.week: sunday(args.week)
        registry=model_registry(get("/models",{"language":"ko","scope":"regional"},key))
        out=[]
        for rid,name in CONFIG:
            params={"language":"ko","region_id":rid}
            if args.week: params["week"]=args.week
            raw=get("/questions/"+quote(f"places-cafes--{rid}")+"/results",params,key)
            out.append(aggregate(raw,rid,name,registry,args.week))
        if len({r["week"] for r in out})!=1:
            raise ValueError("지역별 측정 주 불일치; 캐시 유지")
        tmp=DEST.with_suffix(".tmp")
        tmp.write_text(json.dumps({"schema":1,"regions":out},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        tmp.replace(DEST)
        print("GenRank API 집계 갱신 완료:",out[0]["week"])
        return 0
    except (ValueError,KeyError,TypeError,RuntimeError,OSError) as e:
        print("갱신 실패. 기존 파일을 유지했습니다.",str(e),file=sys.stderr);return 1
if __name__=="__main__": sys.exit(main())
