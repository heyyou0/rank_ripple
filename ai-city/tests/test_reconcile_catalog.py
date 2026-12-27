import copy,csv,json,tempfile,unittest,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from build_cafe_index import FIELDS,build_index,validate_index,unpack
from reconcile_catalog import reconcile
from refresh_locations import SOURCE
from test_comparisons import R,row
BATCH='2026-09-30'
RID='seoul-seongdong';GID='seoul-gangnam'
def item(id,name,mentions=3):return {'id':id,'name':name,'mentions':mentions}
def reg(rid,top,extra=(),week='2026-12-27'):
    return {'id':rid,'week':week,'shops':top,'observed_entities':[*top,*extra]}
def index(rows):
    return {'schema':1,'batch':BATCH,'source_url':SOURCE,'input_sha256':'a'*64,'fields':list(FIELDS),
         'regions':{RID:[[r[k] for k in FIELDS] for r in rows],GID:[[row('g','강남테스트카페','서울 강남구 테스트로 1')[k] for k in FIELDS]]}}
def g():return reg(GID,[item('g1','강남테스트카페'),item('g2','등록되지않은강남카페'),item('g3','또다른강남카페')])
def reviewed():return {**R,'region_id':RID,'source_type':'public_csv','match_method':'exact_name_address','address_url':SOURCE,'coordinate_url':SOURCE}
class CatalogTests(unittest.TestCase):
    def test_new_top_unique_name_and_missing_duplicate_names(self):
        rows=[row('new','새로운카페','서울 성동구 테스트로 5'),row('dup1','동일한카페','서울 성동구 테스트로 6'),row('dup2','동일한카페','서울 성동구 테스트로 7'),
              row('lower','새하위카페','서울 성동구 테스트로 8'),row('near','독립주변카페','서울 성동구 테스트로 9',lat=37.545)]
        rr=reg(RID,[item('a','상위카페'),item('new-id','새로운카페'),item('ambig','동일한카페')],[item('lower-id','새하위카페')])
        out=reconcile([rr,g()],[reviewed()],index(rows))['regions'][0]
        self.assertEqual(out['anchor_week'],'2026-12-27')
        self.assertEqual(out['anchor_ids'],['a','new-id'])
        self.assertEqual([x['shop_id'] for x in out['primary_locations']],['new-id'])
        self.assertEqual(out['primary_locations'][0]['match_method'],'unique_name_region')
        self.assertEqual([x['id'] for x in out['unmatched_primary']],['ambig'])
        self.assertEqual([x['shop_id'] for x in out['measured_locations']],['lower-id'])
        self.assertNotIn('ambig',{l['shop_id'] for l in out['measured_locations']})
        self.assertEqual(reconcile([rr,g()],[reviewed()],index(rows)),reconcile([rr,g()],[reviewed()],index(list(reversed(rows)))))
    def test_removed_renamed_or_unmatched_top_never_inherits_old_location(self):
        rows=[row('old','상위카페'),row('branch','체인카페','서울 성동구 테스트로 12')]
        rows[1]['지점명']='다른지점'
        rr=reg(RID,[item('a','이름이바뀐카페'),item('missing','미등록카페'),item('branch','체인카페')])
        result=reconcile([rr,g()],[reviewed()],index(rows))['regions'][0]
        self.assertEqual(result['anchor_ids'],[])
        self.assertEqual(result['primary_locations'],[])
        self.assertEqual(result['measured_locations'],[])
        self.assertEqual(result['shops'],[])
        self.assertEqual(len(result['unmatched_primary']),3)
    def test_csv_add_delete_and_batch_change(self):
        rr=reg(RID,[item('x','신규업체카페'),item('y','다른매장카페'),item('z','추가매장카페')])
        old=index([row('x-row','신규업체카페'),row('u','임의테스트카페','서울 성동구 테스트로 15')])
        out=reconcile([rr,g()],[],old)['regions'][0]
        self.assertEqual([l['shop_id'] for l in out['primary_locations']],['x'])
        new=index([row('y-row','다른매장카페'),row('v','임의테스트카페','서울 성동구 테스트로 15')]);new['batch']='2026-12-31'
        out=reconcile([rr,g()],[],new)['regions'][0]
        self.assertEqual([l['shop_id'] for l in out['primary_locations']],['y'])
        self.assertEqual(out['primary_locations'][0]['source_batch'],'2026-12-31')
        self.assertEqual({s['id'] for s in out['unmatched_primary']},{'x','z'})
    def test_ambiguous_invalid_coordinate_row_still_blocks_name_match(self):
        rr=reg(RID,[item('x','유일하지않음'),item('y','미확인카페'),item('z','추가미확인카페')])
        rows=[row('r1','유일하지않음'),{**row('r2','유일하지않음'),'위도':''}]
        out=reconcile([rr,g()],[],index(rows))['regions'][0]
        self.assertEqual(out['primary_locations'],[])
    def test_corrupted_index_is_rejected(self):
        a=index([row('x','테스트카페')]);a['regions'][RID].append(a['regions'][RID][0])
        with self.assertRaisesRegex(ValueError,'중복'):validate_index(a)
        a=index([row('x','테스트카페')]);a['regions'].pop(GID)
        with self.assertRaisesRegex(ValueError,'지역 누락'):unpack(a)
    def test_build_index_keeps_only_required_district_and_industry_fields(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'sample.csv'
            rows=[{**row('a','성동카페'),'시군구명':'성동구','unused':'not exported'},
                  {**row('b','강남카페'),'시군구명':'강남구','unused':'not exported'},
                  {**row('c','강남다른업종'),'시군구명':'강남구','상권업종소분류코드':'X','unused':'not exported'},
                  {**row('d','다른구카페'),'시군구명':'종로구','unused':'not exported'}]
            with f.open('w',encoding='utf8',newline='') as out:
                w=csv.DictWriter(out,fieldnames=[*FIELDS,'시군구명','unused']);w.writeheader();w.writerows(rows)
            built=build_index(f,BATCH)
            self.assertEqual([len(v) for v in built['regions'].values()],[1,1])
            self.assertNotIn('not exported',json.dumps(built))
    def test_real_index_reconciles_current_snapshot(self):
        idx=json.loads((ROOT/'scripts/data/cafe-index.json').read_text());rs=json.loads((ROOT/'web/data/regions.json').read_text())['regions']
        loc=json.loads((ROOT/'web/data/locations.json').read_text())['locations']
        out=reconcile(rs,loc,idx)
        for r,p in zip(rs,out['regions']):
            self.assertEqual(p['anchor_week'],r['week'])
            self.assertEqual(set(p['anchor_ids'])|{s['id'] for s in p['unmatched_primary']},{s['id'] for s in r['shops']})
            self.assertFalse(set(p['anchor_ids'])&{s['id'] for s in p['unmatched_primary']})
            self.assertTrue(all(s['anchor_id'] in p['anchor_ids'] for s in p['shops']))
if __name__=='__main__':unittest.main()
