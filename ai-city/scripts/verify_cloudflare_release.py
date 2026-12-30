"""Check the public deployment; trigger a scoped deploy hook only if not current."""
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
URL = (os.environ.get('RANKRIPPLE_PUBLIC_URL') or 'https://rankripple.sooinkim2084.workers.dev').rstrip('/') + '/release.json'

def expected():
    experience = ROOT / 'experience'
    return (json.loads((experience / 'package.json').read_text())['version'],
            hashlib.sha256((experience / 'edition.json').read_bytes()).hexdigest())

def probe(version, digest, url, headers, label):
    """Log sanitized evidence for every attempt; never log the response body."""
    try:
        req = Request(url, headers=headers)
        with urlopen(req, timeout=10) as res:
            data = json.load(res)
        if isinstance(data, dict) and data.get('version') == version and data.get('editionSha256') == digest:
            print(f'[{label}] 배포 지문 일치: {version} {digest[:12]}', flush=True)
            return True
        actual = data.get('editionSha256') if isinstance(data, dict) else None
        prefix = actual[:12] if isinstance(actual, str) and re.fullmatch(r'[0-9a-f]{64}', actual) else '(invalid)'
        print(f'[{label}] 지문 불일치: 기대 {digest[:12]}, 관측 {prefix}', flush=True)
    except HTTPError as exc:
        print(f'[{label}] HTTP 오류: {exc.code}', flush=True)
    except URLError as exc:
        # Log only the exception type and errno, not possibly credential-bearing URLs.
        print(f'[{label}] 연결 오류: {type(exc.reason).__name__}, errno={getattr(exc.reason, "errno", None)}', flush=True)
    except TimeoutError:
        print(f'[{label}] 요청 시간 초과', flush=True)
    except (ValueError, OSError) as exc:
        print(f'[{label}] 응답 오류: {type(exc).__name__}', flush=True)
    return False

def matches(version, digest):
    # The asset already carries Cache-Control: no-cache. Never accept a stale digest.
    return probe(version, digest, URL,
                 {'Cache-Control': 'no-cache', 'Accept': 'application/json',
                  'User-Agent': 'RankRipple-Release-Verification/1.0'},
                 '공개 주소')

def diagnose(version, digest):
    """Compare the previous check with the fixed check without changing data."""
    old_headers = {'Cache-Control': 'no-cache'}
    previous = probe(version, digest, URL + '?check=' + str(time.time_ns()), old_headers, '이전 요청 (쿼리 추가)')
    canonical = probe(version, digest, URL, old_headers, '쿼리 없는 요청 (동일 헤더)')
    fixed = matches(version, digest)
    print(f'진단 결과: previous={previous}, canonical={canonical}, fixed={fixed}', flush=True)
    return fixed

def poll(version, digest, attempts):
    for i in range(attempts):
        if matches(version, digest):
            print('Cloudflare 공개 측정판 일치:', version, digest[:12])
            return True
        if i + 1 < attempts:
            time.sleep(10)
    return False

def trigger(hook):
    u = urlsplit(hook)
    if (u.scheme, u.netloc) != ('https', 'api.cloudflare.com') or u.query or u.fragment or not re.fullmatch(r'/client/v4/workers/builds/deploy_hooks/[A-Za-z0-9_-]+', u.path):
        raise ValueError('CLOUDFLARE_DEPLOY_HOOK 형식 확인 필요')
    # Never disclose the credential-bearing URL or response body.
    try:
        with urlopen(Request(hook, data=b'', method='POST'), timeout=15) as res:
            data = json.load(res)
            if not isinstance(data, dict) or not data.get('success'):
                raise ValueError('Cloudflare deploy hook 실패')
            result = data.get('result') or {}
            if result.get('branch', 'main') != 'main' or result.get('worker', 'rankripple') != 'rankripple':
                raise ValueError('Cloudflare deploy hook 대상 브랜치/Worker 확인 필요')
    except (URLError, TimeoutError, OSError):
        raise ValueError('Cloudflare deploy hook 연결 실패') from None

if __name__ == '__main__':
    version, digest = expected()
    if sys.argv[1:] == ['--diagnose']:
        sys.exit(0 if diagnose(version, digest) else 1)
    if sys.argv[1:]:
        sys.exit('지원하지 않는 실행 옵션')
    if poll(version, digest, 7):
        sys.exit(0)
    hook = os.environ.get('CLOUDFLARE_DEPLOY_HOOK', '').strip()
    if hook:
        try:
            trigger(hook)
        except ValueError as exc:
            print(str(exc), file=sys.stderr)
            sys.exit(1)
    if poll(version, digest, 19):
        sys.exit(0)
    print('공개 배포본이 아직 일치하지 않습니다. Cloudflare 배포 로그 및 선택적 deploy hook secret 확인.', file=sys.stderr)
    sys.exit(1)
