import importlib.util
from pathlib import Path
import unittest
path=Path(__file__).resolve().parents[1]/"scripts/refresh.py"
spec=importlib.util.spec_from_file_location("refresh",path)
refresh=importlib.util.module_from_spec(spec);spec.loader.exec_module(refresh)
def fixture():
    return {"question":{"slug":"places-cafes--seoul-seongdong","text":"성수 카페 추천해 줘","status":"active"},"week_start":"2026-12-20","models":[{"model_id":"a","name":"Model A"},{"model_id":"b","name":"Model B"}],"entities":[{"id":str(i),"name":f"fixture {i}"} for i in range(3)],"cells_4w":{"from_week":"2026-11-29","to_week":"2026-12-20","cells":[{"entity_id":str(i),"model_id":m,"mentions":i+1,"trials":4} for i in range(3) for m in "ab"]}}
class AggregateTests(unittest.TestCase):
    def test_counts_by_entity(self):
        r=refresh.aggregate(fixture(),"seoul-seongdong","성수")
        self.assertEqual(r["trials"],8)
        self.assertEqual([x["mentions"] for x in r["shops"]],[6,4,2])
        self.assertEqual(r["source_type"],"genrank_api_v2")
    def test_duplicates_raise(self):
        raw=fixture();raw["cells_4w"]["cells"].append(raw["cells_4w"]["cells"][0])
        with self.assertRaises(ValueError):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_window_mismatch_raises(self):
        raw=fixture();raw["cells_4w"]["to_week"]="2026-12-13"
        with self.assertRaises(ValueError):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_empty_raises(self):
        raw=fixture();raw["cells_4w"]["cells"]=[]
        with self.assertRaises(ValueError):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_unknown_entity_diagnostic(self):
        raw=fixture()
        raw["cells_4w"]["cells"][0]["entity_id"]="unlisted"
        with self.assertRaisesRegex(ValueError, r"region=seoul-seongdong.*unknown_entity_rows=1.*unknown_entity_positive_rows=1"):
            refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_unknown_model_diagnostic(self):
        raw=fixture()
        raw["cells_4w"]["cells"][0]["model_id"]="unlisted"
        with self.assertRaisesRegex(ValueError, r"unknown_model_rows=1.*unknown_model_positive_rows=1"):
            refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_duplicate_diagnostic(self):
        raw=fixture()
        raw["cells_4w"]["cells"].append(raw["cells_4w"]["cells"][0])
        with self.assertRaisesRegex(ValueError, r"duplicate_rows=1"):
            refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_unknown_zero_mention_diagnostic(self):
        raw=fixture()
        raw["cells_4w"]["cells"][0].update(entity_id="unlisted",mentions=0)
        with self.assertRaisesRegex(ValueError, r"unknown_entity_rows=1.*unknown_entity_positive_rows=0"):
            refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_retired_window_models_preserved(self):
        raw=fixture()
        # Reproduce observed shape of failing actual response with synthetic values:
        # 95 entities * 8 surface IDs, six question panel IDs, two retired IDs.
        active=[{"model_id":f"a{i}","name":f"Active {i}"} for i in range(6)]
        retired=[{"model_id":f"r{i}","name":f"Retired {i}"} for i in range(2)]
        raw["models"]=active
        raw["entities"]=[{"id":str(i),"name":f"fixture {i:02}"} for i in range(95)]
        raw["cells_4w"]["cells"]=[
          {"entity_id":str(i),"model_id":m["model_id"],"trials":4 if m in active else 1,
           "mentions":int(i<3)}
          for i in range(95) for m in active+retired
        ]
        self.assertEqual(len(raw["cells_4w"]["cells"]),760)
        registry=refresh.model_registry({"models":active,"retired":retired})
        result=refresh.aggregate(raw,"seoul-seongdong","성수",registry)
        self.assertEqual(result["trials"],26)
        self.assertEqual(result["panel_trials"],24)
        self.assertEqual(len(result["models"]),8)
        self.assertEqual(sum(m["in_question_panel"] for m in result["models"]),6)
        self.assertEqual(sum(m["registry_status"]=="retired" for m in result["models"]),2)
        self.assertEqual(sum(s["mentions"] for s in result["shops"]),24)
        self.assertEqual(sum(s["panel_mentions"] for s in result["shops"]),18)
        self.assertEqual(sum(s["model_mentions"][m["model_id"]] for s in result["shops"] for m in retired),6)
    def test_unknown_model_not_in_registry_remains_rejected(self):
        raw=fixture()
        raw["cells_4w"]["cells"][0]["model_id"]="not-in-registry"
        registry=refresh.model_registry({"models":raw["models"],"retired":[]})
        with self.assertRaisesRegex(ValueError,r"unknown_model_rows=1"):
            refresh.aggregate(raw,"seoul-seongdong","성수",registry)
    def test_catalog_duplicate_rejected(self):
        raw=fixture()
        with self.assertRaises(ValueError):
            refresh.model_registry({"models":raw["models"],"retired":[raw["models"][0]]})
    def test_trials_inconsistent_still_rejected(self):
        raw=fixture()
        raw["cells_4w"]["cells"][2]["trials"]=5
        with self.assertRaisesRegex(ValueError,r"trials 불일치"):
            refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_missing_matrix_cell_rejected(self):
        raw=fixture();raw["cells_4w"]["cells"].pop()
        with self.assertRaisesRegex(ValueError,"집계 누락"):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_missing_panel_surface_rejected(self):
        raw=fixture();raw["cells_4w"]["cells"]=[x for x in raw["cells_4w"]["cells"] if x["model_id"]!="b"]
        with self.assertRaisesRegex(ValueError,"집계 누락"):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_duplicate_entity_rejected(self):
        raw=fixture();raw["entities"].append({"id":"0","name":"duplicate"})
        with self.assertRaisesRegex(ValueError,"ID 중복"):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_reverse_window_rejected(self):
        raw=fixture();raw["cells_4w"]["from_week"]="2027-01-03"
        with self.assertRaises(ValueError):refresh.aggregate(raw,"seoul-seongdong","성수")
    def test_wrong_week_rejected(self):
        with self.assertRaisesRegex(ValueError,"요청한 측정 주"):
            refresh.aggregate(fixture(),"seoul-seongdong","성수",requested_week="2026-12-13")
    def test_zero_measured_entity_preserved(self):
        raw=fixture();raw["entities"].append({"id":"zero","name":"No mentions"})
        raw["cells_4w"]["cells"] += [{"entity_id":"zero","model_id":m,"trials":4,"mentions":0} for m in "ab"]
        result=refresh.aggregate(raw,"seoul-seongdong","성수")
        zero=next(x for x in result["observed_entities"] if x["id"]=="zero")
        self.assertEqual(zero["mentions"],0);self.assertIsNone(zero["mention_rank"])
        self.assertNotIn("zero",{s["id"] for s in result["shops"]})
    def test_malformed_new_model_panel_rejected(self):
        raw=fixture();raw['models'][0]['model_id']=None
        with self.assertRaisesRegex(ValueError,'모델 패널 형식 오류'):refresh.aggregate(raw,'seoul-seongdong','성수')
    def test_changed_week_with_large_entity_catalog_and_changed_model_panel(self):
        raw=fixture()
        raw['week_start']=raw['cells_4w']['to_week']='2026-12-27'
        raw['cells_4w']['from_week']='2026-12-06'
        raw['models']=[{'model_id':'new-model','name':'New Model'},{'model_id':'a','name':'Model A'}]
        raw['entities']=[{'id':'2','name':'Renamed shop'}]+[{'id':f'new-{i}','name':f'New shop {i}'} for i in range(250)]
        raw['cells_4w']['cells']=[{'entity_id':e['id'],'model_id':m['model_id'],'mentions':int(i<20)*2,'trials':4} for i,e in enumerate(raw['entities']) for m in raw['models']]
        r=refresh.aggregate(raw,'seoul-seongdong','성수')
        self.assertEqual(len(r['observed_entities']),251)
        self.assertEqual(len(r['shops']),10)
        self.assertEqual(r['trials'],8)
        self.assertEqual({m['id'] for m in r['models']},{'a','new-model'})
        self.assertNotIn('0',{e['id'] for e in r['observed_entities']})
        self.assertEqual(next(e['name'] for e in r['observed_entities'] if e['id']=='2'),'Renamed shop')
class MainAtomicTests(unittest.TestCase):
    def test_cache_kept_if_second_region_fails_or_week_wrong(self):
        import tempfile,os,sys,copy,contextlib,io
        from unittest.mock import patch
        for mode in ("network","wrong_week","invalid_matrix","no_key","ok"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as td:
                dest=Path(td)/"regions.json";old=b"previous validated snapshot";dest.write_bytes(old)
                def get(path,params,key):
                    if path=="/models":return {"models":fixture()["models"],"retired":[]}
                    raw=copy.deepcopy(fixture());rid=params["region_id"];raw["question"]["slug"]="places-cafes--"+rid
                    if mode=="network" and rid=="seoul-gangnam":raise RuntimeError("mock network failure")
                    if mode=="wrong_week" and rid=="seoul-gangnam":
                        raw["week_start"]=raw["cells_4w"]["to_week"]="2026-12-13";raw["cells_4w"]["from_week"]="2026-11-22"
                    if mode=="invalid_matrix" and rid=="seoul-gangnam":raw["cells_4w"]["cells"].pop()
                    return raw
                with patch.object(refresh,"DEST",dest),patch.object(refresh,"get",side_effect=get),patch.dict(os.environ,{"GENRANK_API_KEY":"" if mode=="no_key" else "TEST_ONLY"}),patch.object(sys,"argv",["refresh.py","--week","2026-12-20"]),contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
                    result=refresh.main()
                self.assertEqual(result,0 if mode=="ok" else 2 if mode=="no_key" else 1)
                self.assertEqual(dest.read_bytes()==old,mode!="ok")

if __name__=="__main__":unittest.main()
