"""Build a validated GenRank release in isolation. The workflow pushes only after tests."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IDS = {'seoul-seongdong', 'seoul-gangnam'}
OUTPUTS = ('web/data/regions.json', 'web/data/comparisons.json',
           'experience/edition.json', 'experience/preview.html', 'preview.html')

def read(path):
    return json.loads(path.read_text(encoding='utf-8'))

def run(stage, *args, fetch=False):
    env = os.environ.copy()
    if not fetch:
        env.pop('GENRANK_API_KEY', None)
    subprocess.run(args, cwd=stage, env=env, check=True)

def validate(data, schema, today):
    if data.get('schema') != schema or not isinstance(data.get('regions'), list):
        raise ValueError('잘못된 스냅샷 형식')
    rs = data['regions']
    if len(rs) != len(IDS) or {r['id'] for r in rs} != IDS:
        raise ValueError('필수 지역 누락 또는 중복')
    if schema == 2 and any(r.get('unavailable') or not r.get('rounds') or not r.get('edition') for r in rs):
        raise ValueError('실험 불가 지역: 기존 배포본 유지')
    weeks = {r['week'] for r in rs}
    if len(weeks) != 1:
        raise ValueError('지역별 측정 주차 불일치')
    week = date.fromisoformat(weeks.pop())
    if week.weekday() != 6 or week > today:
        raise ValueError('측정 주차가 일요일이 아니거나 미래 날짜')
    for r in rs:
        if date.fromisoformat(r['from_week']) != week - timedelta(days=21):
            raise ValueError('4주 측정 기간 불일치')
        if schema == 1:
            if r.get('source_type') != 'genrank_api_v2' or not r.get('observed_entities'):
                raise ValueError('검증된 전체 API 집계 없음')
            observed = r['observed_entities']
            positives = sorted((s for s in observed if s['mentions'] > 0),
                               key=lambda s: (-s['mentions'], s['name'], s['id']))
            if [s['id'] for s in positives[:10]] != [s['id'] for s in r['shops']]:
                raise ValueError('상위 후보와 전체 관측 순서 불일치')
    return week

def semantic(data):
    return {**data, 'regions': [{k: v for k, v in r.items() if k != 'fetched_at'}
                               for r in data['regions']]}

def prepare_release(root=ROOT, fetcher=None, today=None):
    today = today or datetime.now(timezone(timedelta(hours=9))).date()
    old_edition = read(root / 'experience/edition.json')
    old_week = validate(old_edition, 2, today)
    old_raw = read(root / 'web/data/regions.json')
    with tempfile.TemporaryDirectory(prefix='rankripple-refresh-') as temp:
        stage = Path(temp)
        for directory in ('web', 'scripts', 'experience'):
            shutil.copytree(root / directory, stage / directory,
                            ignore=shutil.ignore_patterns('node_modules', 'cf-public', '.wrangler', '__pycache__', '.test-preview.html'))
        if fetcher:
            fetcher(stage)
        else:
            run(stage, sys.executable, 'scripts/refresh.py', fetch=True)
        raw = read(stage / OUTPUTS[0])
        week = validate(raw, 1, today)
        if week < old_week:
            raise ValueError(f'기존 배포 {old_week}보다 오래된 측정 회차 {week}')
        # Ignore the time of retrieval, not the measured evidence.
        if semantic(raw) == semantic(old_raw) and week == old_week:
            print(f'기측정 데이터와 동일: {week} (배포 파일 유지)')
            return False
        run(stage, sys.executable, 'scripts/reconcile_catalog.py')
        run(stage, 'node', 'experience/build_experience.mjs', 'web', 'experience/preview.html')
        new = read(stage / OUTPUTS[2])
        if validate(new, 2, today) != week:
            raise ValueError('실험 및 API 측정 주차 불일치')
        pools = read(stage / OUTPUTS[1])['regions']
        if len(pools) != len(IDS) or {p['id'] for p in pools} != IDS:
            raise ValueError('비교 위치 지역 불일치')
        for r in raw['regions']:
            p = next(p for p in pools if p['id'] == r['id'])
            top = {s['id'] for s in r['shops']}
            anchors = set(p['anchor_ids'])
            missing = {s['id'] for s in p['unmatched_primary']}
            observed = {s['id'] for s in r['observed_entities']}
            if (p['anchor_week'] != r['week'] or anchors & missing or anchors | missing != top
                or any(l['shop_id'] not in anchors for l in p['primary_locations'])
                or any(s['anchor_id'] not in anchors for s in p['shops'])
                or any(l['shop_id'] not in observed or l['shop_id'] in top for l in p['measured_locations'])):
                raise ValueError('비교 위치 연결 검증 실패')
        run(stage, sys.executable, 'scripts/build_preview.py')
        # All outputs are prepared before replacing any working-tree file.
        # Git publishes these together in one commit; a failed job never pushes.
        for relative in OUTPUTS:
            target = root / relative
            scratch = target.with_name(target.name + '.refresh-tmp')
            shutil.copyfile(stage / relative, scratch)
            os.replace(scratch, target)
        print(f'검증된 측정 회차 준비 완료: {week}')
        return True

if __name__ == '__main__':
    try:
        prepare_release()
    except (ValueError, KeyError, TypeError, OSError, subprocess.CalledProcessError) as exc:
        print(f'갱신 중단: {exc}', file=sys.stderr)
        sys.exit(1)
