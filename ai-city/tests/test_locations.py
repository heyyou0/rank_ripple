import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from refresh_locations import road_key,match,norm

ADDR="서울 성동구 아차산로9길 8"
ITEM={"shop_id":"a","name":"어니언 성수","address":ADDR,"address_url":"https://example.com/address",
      "aliases":["어니언컴퍼니"],"lat":37.54469,"lon":127.05811,"source_type":"place_web"}
def row(name="어니언컴퍼니",lat=37.5447,lon=127.0581,idx="1"):
    return {"상호명":name,"지점명":"성수점","상가업소번호":idx,"위도":str(lat),"경도":str(lon)}
class Locations(unittest.TestCase):
    def evaluate(self,*rows):
        data,review=match({"schema":1,"locations":[ITEM]},[(road_key(ADDR),r) for r in rows],"2026-09-30","2026-12-26")
        return data["locations"][0],review[0]
    def test_address_road_building_normalization(self):
        self.assertEqual(road_key("서울특별시 성동구 아차산로9길 8, 2층"),road_key(ADDR))
        self.assertNotEqual(road_key("서울특별시 성동구 아차산로9길 80"),road_key(ADDR))
        self.assertEqual(road_key("서울 강남구 강남대로 102길 32"),road_key("서울특별시 강남구 강남대로102길 32"))
        self.assertEqual(norm("AB CAFE"),"abcafe")
    def test_direct_match(self):
        item,review=self.evaluate(row())
        self.assertEqual(review["status"],"exact_name_address")
        self.assertEqual(item["source_record_ids"],["1"])
    def test_same_location_duplicates_are_grouped(self):
        item,review=self.evaluate(row(idx="1"),row(idx="2"))
        self.assertEqual(review["status"],"same_name_address_shared_point")
        self.assertEqual(item["source_record_ids"],["1","2"])
    def test_building_coordinate_does_not_claim_entity_match(self):
        item,review=self.evaluate(row("다른 상호"),row("다른 상호2",idx="2"))
        self.assertEqual(review["status"],"address_only_building")
        self.assertNotIn("source_record_ids",item)
    def test_conflicting_coordinates_remain_web_source(self):
        item,review=self.evaluate(row(),row(lat=37.5457,idx="2"))
        self.assertEqual(review["status"],"ambiguous_or_coordinate_conflict")
        self.assertEqual(item,ITEM)
    def test_no_match_preserves_web_source(self):
        item,review=self.evaluate()
        self.assertEqual(review["status"],"no_address_match")
        self.assertEqual(item,ITEM)
    def test_coordinate_conflict_with_web_point(self):
        item,review=self.evaluate(row(lat=37.6))
        self.assertEqual(review["status"],"ambiguous_or_coordinate_conflict")
        self.assertEqual(item,ITEM)
    def test_repeated_coordinate_drift_rejected(self):
        first,_=self.evaluate(row(lat=ITEM["lat"]+.00117,lon=ITEM["lon"]))
        self.assertEqual(first["anchor_lat"],ITEM["lat"])
        result,review=match({"locations":[first]},[(road_key(ADDR),row(lat=ITEM["lat"]+.00234,lon=ITEM["lon"]))],"2026-10-01","2026-12-27")
        self.assertEqual(review[0]["status"],"ambiguous_or_coordinate_conflict")
        self.assertEqual(result["locations"][0],first)
if __name__=="__main__":unittest.main()
