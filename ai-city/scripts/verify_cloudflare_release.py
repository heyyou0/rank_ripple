"""Check the public deployment; trigger a scoped deploy hook only if not current."""
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import URLError
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://rankripple.sooinkim2084.workers.dev/release.json'

def expected():
    experience = ROOT / 'experience'
    return (json.loads((experience / 'package.json').read_text())['version'],
            hashlib.sha256((experience / 'edition.json').read_bytes()).hexdigest())

def matches(version, digest):
    try:
        req = Request(URL + '?check=' + str(time.time_ns()), headers={'Cache-Control': 'no-cache'})
        with urlopen(req, timeout=10) as res:
            data = json.load(res)
        return isinstance(data, dict) and data.get('version') == version and data.get('editionSha256') == digest
    except (URLError, TimeoutError, ValueError, OSError):
        return False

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
            if result.get('branch', 'feature/cloudflare-deploy') != 'feature/cloudflare-deploy' or result.get('worker', 'rankripple') != 'rankripple':
                raise ValueError('Cloudflare deploy hook 대상 브랜치/Worker 확인 필요')
    except (URLError, TimeoutError, OSError):
        raise ValueError('Cloudflare deploy hook 연결 실패') from None

if __name__ == '__main__':
    version, digest = expected()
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
