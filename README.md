# RankRipple — 내가 고른 골목, AI가 바꾼 도시

**AI 추천을 보기 전과 후, 당신은 같은 카페를 고를까요?**

[지금 직접 체험하기](https://rankripple.sooinkim2084.workers.dev/) · [자동 갱신 및 배포 검증](https://github.com/heyyou0/rank_ripple/actions/workflows/genrank-refresh-deploy.yml) · [개발자 실행·검증 안내](ai-city/experience/README.md)

GenRank.com 개발·영상 공모전 2027 | 개발 트랙

RankRipple은 성수·강남에서 카페를 고르는 사람을 위한 **AI 추천 정보 공개 전후 선택 실험**입니다. AI가 언급한 매장의 순위를 다시 보여 주는 대신, 거리·리뷰를 보고 고른 나의 첫 선택과 실제 AI 추천 정보를 본 뒤의 선택을 비교합니다. 선택 변화가 가상 도시에서 어떤 파동을 일으키는지 체험하고, 별도로 동의한 참가자의 선택을 모아 집단 도시와 주간 기록을 살펴볼 수 있습니다.

## 지금 할 수 있는 일

| 체험 | 실제 결과와 다음 행동 |
| --- | --- |
| 카페 선택 실험 | 상황마다 세 후보의 거리·공개 리뷰 평점을 보고 선택한 뒤 GenRank의 관측 언급을 공개하고 다시 선택 |
| 나의 결과 | 유지·변경 횟수, 언급이 더 많은/적은 매장으로 이동한 횟수, AI 언급 최다·최단거리·최고평점 선택 비교. 실제 지도 검색과 친구 비교로 이어짐 |
| 도시 실험 | 내 선택을 가상 소비자 집단으로 확장하거나 AI 활용 비율, 추천 정책 등 설정을 바꿔 동일 조건에서 파급 효과 비교 |
| 친구·그룹방 | 같은 데이터 회차와 후보 조합에서 각자의 선택을 완료하고 비교 (초대 링크 또는 선택 코드) |
| 우리의 도시 | 명시적으로 동의한 브라우저 기록만 모아 제시 대비 선택률을 도시 모형으로 표현. 주간 기록으로 돌아와 비교 |
| 나의 파동 일지 | 직접 저장한 결과와 새로운 데이터 회차의 선택을 비교. 반복 실험마다 다른 후보 조합 제공 |

가상 시뮬레이션과 가상 예시는 실제 참가자의 선택과 섞이지 않습니다. 선택 실험은 반복 선택 관측으로, AI의 인과적 영향이나 실제 방문·매출을 추정하지 않습니다.

## GenRank 데이터가 필요한 이유

- [성수 카페 추천 질문](https://www.genrank.com/ko-kr/q/places-cafes--seoul-seongdong) · [카테고리](https://www.genrank.com/ko-kr/c/places-cafes/r/seoul-seongdong)
- [강남 카페 추천 질문](https://www.genrank.com/ko-kr/q/places-cafes--seoul-gangnam) · [카테고리](https://www.genrank.com/ko-kr/c/places-cafes/r/seoul-gangnam)
- [GenRank API 문서](https://www.genrank.com/data/api)

GenRank API에서 최신 완료 주의 4주간 응답 집계를 읽습니다. 매장·모델별 실제 언급 횟수, 전체 응답 수를 검증하고 위치와 연결합니다. 추천 후보는 언급 비율 25% 이상, 각각의 비교 후보보다 20%p 이상 높고 언급 횟수가 2배 이상인 후보를 사용합니다. 비교 후보의 언급 비율은 1/6 이하로 제한합니다. 같은 세 후보와 표시 순서를 유지하면서 두 번째 선택에서만 AI 정보를 공개합니다. 언급이 적거나 집계에 나타나지 않는 것과 품질이 낮은 것은 다릅니다.

- 거리: [소상공인시장진흥공단 상가(상권)정보](https://www.data.go.kr/data/15083033/fileData.do) 서울 CSV와 검토한 공개 주소·좌표를 매칭. 세 후보의 가상 중심에서 구한 직선거리이며 도보 거리가 아님.
- 리뷰: [다이닝코드](https://www.diningcode.com/) 공개 평가의 수동 확인 스냅샷. 확인일·개별 출처 링크를 함께 표시하고 자료가 없으면 미확인으로 처리.
- 비교: 언급 비율은 관측 응답 중의 비율이며 GenRank 공식 점수·판매 순위·품질 평가가 아님. 최고 리뷰 평점 비교는 세 후보의 자료가 모두 확인된 상황으로 제한.

출처: [GenRank.com](https://www.genrank.com/ko-kr/). 측정 기간은 서비스 및 자료 페이지에서 최신 검증 스냅샷에 맞춰 표시합니다.

## 로컬 실행

Node.js 24 이상이 필요합니다. 기존 검증 스냅샷으로 시작하므로 GenRank API 키나 Cloudflare 계정 없이 실행할 수 있습니다.

```bash
git clone https://github.com/heyyou0/rank_ripple.git
cd rank_ripple/ai-city/experience
npm ci
npm run build
npm test
npm start
# http://localhost:8000
```

서버 없이 개인 체험을 검토하려면 [preview.html](ai-city/experience/preview.html)을 내려받아 브라우저로 열어보세요. 실제 참가자 집계 및 온라인 그룹방은 공유 서버가 필요합니다.

## 시스템 구조

```mermaid
flowchart LR
    A["GenRank API / 4주 응답 집계"] --> B["Python: 검증·매장 매칭"]
    P["공공 좌표·확인된 평점"] --> B
    B --> C["후보 조합 · edition.json"]
    C --> D["HTML 생성 / 자료 페이지"]
    C --> E["공유 API"]
    D --> F["Cloudflare Workers"]
    E --> G["SQLite Durable Object"]
    F --> H["개인 실험 · 도시 모형 · 주간 기록"]
    H -->|별도 동의| E
    E -->|공개 가능한 집계| H
```

- 데이터: `ai-city/scripts/refresh.py`, `refresh_release.py`, `refresh_locations.py`, `build_comparisons.py`
- 후보 생성: `ai-city/experience/build_experience.mjs`, `group_core.cjs`
- 실험 및 시각화: `experience.js`, `group_ui.js`, `city_ui.js`, `journal.js`
- 공유 집계: `backend.mjs` (Node SQLite / Cloudflare SQLite Durable Object 공통), `city_core.cjs`
- 정적 생성 및 배포: `build_cloudflare.mjs`, `seo.mjs`, `worker.mjs`, `wrangler.toml`

## 실제 GenRank API 및 갱신

`GENRANK_API_KEY`는 저장소의 GitHub Actions Secret으로 관리하고, 브라우저에서는 API를 직접 호출하지 않습니다.

- `GET /api/v2/questions/{slug}/results?language=ko&region_id={region}` — 두 지역
- `GET /api/v2/models?language=ko&scope=regional` — 모델 카탈로그

매주 최신 완료 측정을 확인하기 위해 [GenRank measured release](.github/workflows/genrank-refresh-deploy.yml)를 월~토 09:17(KST)에 예약 실행합니다. 모든 지역 검증·실험 테스트 통과 후 변경된 스냅샷만 main에 커밋하고 Cloudflare 자동 배포를 확인합니다. 실패하거나 새 데이터가 없으면 기존 검증본을 유지합니다. [공개 배포 확인 메타데이터](https://rankripple.sooinkim2084.workers.dev/release.json)에서 측정 주와 edition SHA-256을 확인할 수 있습니다.

공유 그룹방에는 만료·권한·철회 기준을 적용합니다. 실제 도시 집계는 동의한 브라우저 제출 기록이 일정 기준을 충족할 때 공개하며 실제 고유 사람 수로 해석하지 않습니다. 자세한 집계·보관 기준은 [개발자 문서](ai-city/experience/README.md)를 참고하세요.

## 검증 및 개발 도구

```bash
# 저장소 루트
python3 -m unittest discover -s ai-city/tests -p 'test_*.py'
(cd ai-city && npm test)
(cd ai-city/experience && npm ci && npm run build && npm test && npm run test:ui && npm run test:cloudflare)
```

[실제 API 갱신·배포 검증 실행](https://github.com/heyyou0/rank_ripple/actions/runs/52282044766). Node HTTP/SQLite, 후보 대비·데이터 무결성, 모의 DOM/캔버스, Cloudflare workerd의 SQLite Durable Object 및 크롤링용 정적 페이지의 회귀 테스트를 제공합니다.

개발에는 생성형 AI 도구(ChatGPT)를 기획 검토, 코드 작성·개선, 테스트 및 문서화에 활용했습니다. 코드와 화면의 검토 및 운영 배포는 프로젝트 개발 과정에서 진행했습니다. 외부 데이터 및 출처는 위 문서와 화면에서 명시합니다. 기존 상권 모델의 기술 설명은 [이전 시뮬레이터 문서](ai-city/README.md)에 보존합니다.
