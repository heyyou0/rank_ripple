import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from build_comparisons import public_candidates,measured_candidates
R={'shop_id':'a','name':'상위카페','aliases':['별칭'],'address':'서울 성동구 아차산로9길 8','lat':37.5447,'lon':127.0581,'source_record_ids':['original']}
def row(i,name,address='서울 성동구 아차산로9길 10',lat=37.54495):
    return {'상가업소번호':i,'상호명':name,'지점명':'','도로명주소':address,'경도':'127.0581','위도':str(lat),'상권업종소분류코드':'I21201','상권업종소분류명':'카페'}
class Comparisons(unittest.TestCase):
    def test_nearest_distinct_record(self):
        rows=[row('original','복제'),row('alias','별칭'),row('same','같은건물','서울 성동구 아차산로9길 8'),row('far','멀리',lat=37.55),row('near','근처'),row('farther','조금멀리',lat=37.545)]
        result=public_candidates(rows,[R])
        self.assertEqual([s['record_id'] for s in result],['near']);self.assertNotIn('mentions',result[0])
    def test_deterministic_tie(self):
        rows=[row('b','카페B'),row('a','카페A')]
        self.assertEqual(public_candidates(rows,[R]),public_candidates(list(reversed(rows)),[R]))
    def test_conservative_crosswalk(self):
        items=[row('good','테스트카페'),row('dup1','복수카페','서울 성동구 아차산로9길 11'),row('dup2','복수카페','서울 성동구 아차산로9길 12'),row('far','먼거리카페',lat=37.55),row('same','같은건물카페','서울 성동구 아차산로9길 8'),{**row('branch','브랜드카페'),'지점명':'다른지점'}]
        names=['테스트카페','복수카페','먼거리카페','같은건물카페','브랜드카페']
        r={'id':'seoul-seongdong','observed_entities':[{'id':str(i),'name':name,'mentions':2} for i,name in enumerate(names)]}
        matched=measured_candidates(items,r,[R],'2026-09-30')
        self.assertEqual([s['source_record_ids'] for s in matched],[['good']])
        self.assertEqual(matched[0]['match_method'],'unique_name_region_nearby')
        self.assertEqual(public_candidates(items,[R],names),[])
if __name__=='__main__':unittest.main()
