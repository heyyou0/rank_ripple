"""Auditable manually transcribed public regional rankings; NOT an API response."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
regions = [
 ("seoul-seongdong","성수",95,[
 ("대림창고",13,35.7),("어니언 성수",12,31.9),("브루크 성수",8,24.0),("따우전드 성수점",3,19.7),("브루잉 세레모니",2,16.5),("베통 성수 플래그십",7,14.7),("포레스트",2,11.2),("카페씨떼",2,10.2),("LOOOP 루프 베이커리 카페",3,9.9),("와니타음악감상실 성수",2,9.5)]),
 ("seoul-gangnam","강남",68,[
 ("어퍼앤언더",15,54.3),("퍼스트커피랩",10,35.7),("셀렉티드닉스",13,35.5),("썸띵어바웃커피",11,28.4),("베이커스트 브라운",7,16.5),("알베르",6,14.5),("카페 정월",4,12.8),("사운즈커피 프리미어 강남",3,12.4),("아임뮤트 로스터리",4,12.2),("트리오드 강남역",2,11.3)])
]
def make():
    return {"schema":1,"regions":[{
      "id":rid,"name":name,"question":name+" 카페 추천해 줘","week":"2026-12-20",
      "from_week":"2026-11-29","source_type":"public_web_snapshot",
      "source_url":f"https://www.genrank.com/ko-kr/c/places-cafes/r/{rid}",
      "question_url":f"https://www.genrank.com/ko-kr/q/places-cafes--{rid}",
      "selection":"공개 GenRank 점수 상위 10곳","trials":24,
      "shops":[{"id":f"{rid}-{i+1}","name":n,"mentions":m,"score":s,"rank":i+1} for i,(n,m,s) in enumerate(rows)]
    } for rid,name,_,rows in regions]}
if __name__ == "__main__":
    (ROOT/"web/data/regions.json").write_text(json.dumps(make(),ensure_ascii=False,indent=2)+"\n")
