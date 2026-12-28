import copy
import json
import shutil
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from refresh_release import prepare_release, OUTPUTS, read, validate

class RefreshReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        for p in ('web','scripts','experience'):
            shutil.copytree(ROOT/p,self.root/p,ignore=shutil.ignore_patterns('node_modules','cf-public','.wrangler','__pycache__','.test-preview.html'))
        self.raw = read(self.root/OUTPUTS[0])
        current = date.fromisoformat(read(self.root/OUTPUTS[2])['regions'][0]['week'])
        self.new_week = current + timedelta(days=7)
        self.today = self.new_week + timedelta(days=1)
        self.raw['regions'] = [dict(r, week=self.new_week.isoformat(), from_week=(self.new_week-timedelta(days=21)).isoformat()) for r in self.raw['regions']]
        self.before = {p:(self.root/p).read_bytes() for p in OUTPUTS if (self.root/p).exists()}

    def fake(self, raw):
        def write(stage):
            (stage/OUTPUTS[0]).write_text(json.dumps(raw),encoding='utf-8')
        return write

    def unchanged(self):
        for p,data in self.before.items():
            self.assertEqual((self.root/p).read_bytes(),data,p)

    def test_fetch_failure_preserves_release(self):
        def fail(stage):
            (stage/OUTPUTS[0]).write_text('{}')
            raise OSError('test API failure')
        with self.assertRaises(OSError):
            prepare_release(self.root,fail,self.today)
        self.unchanged()

    def test_old_measurement_rejected(self):
        old=copy.deepcopy(self.raw)
        for r in old['regions']:
            r.update(week=(self.new_week-timedelta(days=14)).isoformat(),from_week=(self.new_week-timedelta(days=35)).isoformat())
        with self.assertRaisesRegex(ValueError,'오래된'):
            prepare_release(self.root,self.fake(old),self.today)
        self.unchanged()

    def test_missing_region_and_bad_matrix_rejected(self):
        with self.assertRaisesRegex(ValueError,'지역'):
            prepare_release(self.root,self.fake(dict(self.raw,regions=self.raw['regions'][:1])),self.today)
        self.unchanged()
        bad=copy.deepcopy(self.raw)
        bad['regions'][0]['observed_entities'][0]['model_mentions'].clear()
        with self.assertRaises((ValueError,KeyError)):
            prepare_release(self.root,self.fake(bad),self.today)
        self.unchanged()

    def test_new_period_and_retrieval_timestamp_noop(self):
        self.assertTrue(prepare_release(self.root,self.fake(self.raw),self.today))
        new=read(self.root/OUTPUTS[2])
        self.assertEqual(validate(new,2,self.today),self.new_week)
        before={p:(self.root/p).read_bytes() for p in OUTPUTS}
        raw=copy.deepcopy(self.raw)
        for r in raw['regions']:r['fetched_at']='2027-01-04T00:00:00Z'
        self.assertFalse(prepare_release(self.root,self.fake(raw),self.today))
        for p,data in before.items():self.assertEqual((self.root/p).read_bytes(),data)

if __name__=='__main__':
    unittest.main()
