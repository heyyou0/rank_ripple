# RankRipple — 100명의 손님이 AI를 켜면
GenRank.com 개발·영상 공모전 2027 개발 트랙 | 프로토타입 0.3 (2026-12-26)

같은 가상 소비자 집단에서 AI 추천을 참고하는 사람의 비율만 바꾸어 상권 내 선택 집중도·거리·가상 수용 기준 초과를 비교하는 웹 실험 도구. 대상 사용자는 지역 상권 담당자, 소상공인 및 AI 추천의 사회적 영향을 체험하고 싶은 사람이다. **현실의 방문객·매출·혼잡 예측 도구가 아니다.**

## 1. 실행
- Python 3.10+와 Node.js 18+ (테스트용). 프론트엔드 빌드나 패키지 설치가 필요하지 않다.
- 압축 해제 후 `preview.html`을 브라우저에서 열면 스냅샷으로 동작한다. (단일 HTML로 생성, 오프라인 실행)
- 또는 프로젝트 폴더에서 다음을 실행한 후 http://localhost:8000 에 접속:
  ```bash
  python3 -m http.server 8000 --directory web
  ```
- 기본값: 성수 카페, 100명, AI 이용 60%, 분산 정책 0%, 매장당 가상 기준 15명.
- 계정이나 외부 서비스 키는 초기 스냅샷 체험에 필요하지 않다.

## 2. 실제 GenRank API 연결 (검증 완료)
키 발급: https://www.genrank.com/ko-kr/api-key 또는 https://www.genrank.com/api-key .
키는 GitHub, HTML, 채팅에 넣지 않고 실행 환경의 환경변수로만 사용한다.
Linux/macOS:
```bash
read -rsp "GenRank key: " GENRANK_API_KEY; echo
export GENRANK_API_KEY
python3 scripts/refresh.py
unset GENRANK_API_KEY
python3 scripts/build_preview.py
```
PowerShell에서는 보안 환경변수로 GENRANK_API_KEY를 설정한 후 `python scripts/refresh.py`를 실행한다. 키를 소스나 명령 기록에 남기지 않는다.

실제 API 요청: `GET /api/v2/questions/{slug}/results?language=ko&region_id={region}`, 성수·강남 2건, 모델 카탈로그 `GET /api/v2/models?language=ko&scope=regional` 1건. 기본적으로 최신 완료 주차. 특정 주는 `--week YYYY-MM-DD`로 지정. 공식 API 문서 https://www.genrank.com/data/api .
- 응답의 `entities`, `models`, `cells_4w.cells`에서 매장별 양의 멘션 합계와 모델별 trials를 계산.
- 동일 모델의 trials는 매장마다 반복되므로 1회만 합산.
- 질문의 현재 모델 패널과 4주 집계에 포함된 과거 모델을 공식 regional 모델 카탈로그의 active/retired로 구분한다. 전체 집계는 과거 모델의 언급 및 trials도 포함하며, 질문 패널만의 `panel_trials` 및 `panel_mentions`를 별도로 저장한다. 따라서 공식 순위의 분모나 스냅샷과 다를 수 있다.
- 카탈로그에도 없는 모델 ID, 누락된 매장 ID, 중복 셀 또는 일관되지 않은 trials는 계속 오류로 처리한다.
- 4주 언급 횟수 상위 최대 10곳을 선택한다(GenRank 공식 점수 순위와 다른 지표).
- 15초 타임아웃, HTTP 오류/빈 결과/스키마 불일치/주차 불일치/서버 stale 응답에서 실패를 명시하며 기존 캐시 보존. 모든 지역 성공 때만 파일 교체.
- API 키와 원문 답변은 저장하지 않고 필요한 집계만 브라우저에 전달.
- [GitHub Actions 실행 51913275899](https://github.com/heyyou0/rank_ripple/actions/runs/51913275899)에서 성수·강남 모두 2026-12-20 에디션 수집 및 검증 성공. 4주 26답변(현재 패널 24답변, 종료 모델 2답변), 지역별 언급 상위 10개 매장을 기본 데이터로 저장했다.
- 이전 공개 스냅샷은 API 집계가 아니다. 현재 기본 데이터는 검증된 API 아티팩트이며 수집 시점 및 출처는 JSON에 저장된다.

## 3. 데이터 출처
1. [성수 카페 및 베이커리](https://www.genrank.com/ko-kr/c/places-cafes/r/seoul-seongdong), [성수 원문 질문](https://www.genrank.com/ko-kr/q/places-cafes--seoul-seongdong)
2. [강남 카페 및 베이커리](https://www.genrank.com/ko-kr/c/places-cafes/r/seoul-gangnam), [강남 원문 질문](https://www.genrank.com/ko-kr/q/places-cafes--seoul-gangnam)
3. 2026-12-26 수집한 API 데이터로 2026-11-29~2026-12-20 4주 전체 언급 상위 최대 10곳을 고정한다. 질문 패널 및 개별 모델을 선택해도 동일 후보와 가상 배치를 유지하며, 후보 밖 추천은 분석하지 않는다.
4. 위치, 매장별 수용기준, 소비자 취향, 출발점, 이용 비율, 추천 강도는 **모두 가정**. 실제 좌표 및 영업 상태 미확인. 전국 상권을 대표하는 데이터가 아니다.
5. GenRank.com 언급 수는 실제 검색량, 이용자 수, 방문객이나 판매량이 아니다. 동일 응답 내 여러 매장이 등장할 수 있어 언급 수의 합은 답변 수를 넘을 수 있다.

## 4. 시뮬레이션 알고리즘
가상 좌표 0~1, 소비자 50~300명, 최대 10개 후보. 시드 재현 가능한 PRNG를 사용한다.
소비자 i의 매장 j 거리·취향 효용:
`U_ij = -3 * distanceSensitivity_i * distance_ij + 1.5 * (preference_ij - 0.5)`.
기존 선택 확률 `P0 = softmax(U)`. AI 이용자의 선택확률 `P1 = softmax(U + strength * log(1 + mentions * fullWindowTrials / selectedSourceTrials))`.
전체 집계·현재 패널·개별 현재 모델을 선택할 수 있다. 서로 다른 답변 표본 수 때문에 언급률을 동일 지역의 전체 집계 분모로 환산한다. 전체 집계에서는 기존 공식과 동일하다. 단일 모델의 답변 4개는 작은 표본이므로 모델 품질 비교나 실제 방문 추정이 아니다. 모델 비교표는 동일 시드에서의 상위 3곳 선택 비중, 기준 대비 차이, HHI를 표시한다.
분산 비율 f가 주어지면 AI 이용자의 선택확률은 `(1-f)*P1 + f*P0`.
같은 소비자·출발 좌표·취향·균일난수를 기준 A와 실험 B에 공유한다. AI 이용 여부는 소비자별 난수 임계값과 슬라이더 비율을 비교하여 결정(기대 비율, 개별 실행에서 정확히 일치하지 않을 수 있음).
- A: AI 이용 0%.
- B: AI 이용 비율 및 가상 분산 정책.
- 별도 비교: 같은 비율에서 분산 정책 0%.
- HHI = 10,000 × sum(share²), 상위 3곳 비중은 실험별 최다 선택 3곳 합계, 초과 수는 max(선택 수 - 가상 수용기준, 0)의 합계. 시간·대기열 시뮬레이션 아님.
- 20개 시드 반복 결과의 평균과 차이 범위를 보여준다. 확률 모형의 민감도이며 신뢰구간이 아니다.
- 분석 결과 보고서(JSON)는 원본 집계, 데이터 종류, 실험 조건, 매장별 가상 선택 수, 반복 실험까지 저장. 공유 URL은 주차와 조건을 기록하나 과거 주 데이터 캐시는 고정하지 않으므로 주차 불일치 시 안내한다.

## 5. 테스트
```bash
node --test tests/sim.test.mjs
python3 -m unittest discover -s tests -p 'test_*.py'
```
JS 14개 + Python 12개 테스트 통과. 시드 결정성/이용률 0%/분산 100%/추천 강도 0/선택 인원 보존/지표 범위/GenRank 데이터 변경 효과/입력 범위/잘못된 데이터/반복 실험 및 API 합산/중복/빈 데이터/주차 불일치 검증.
출시 전 PC/모바일 실제 브라우저 검수 필수.

## 6. 일정 및 다음 개발
| 날짜 | 목표 |
|---|---|
| 12/26 | 기획 확정, 엔진, 2지역 공개 스냅샷, 초기 웹 UI |
| 12/27–28 | GenRank 실 API 수집 검증, 모델별 응답과 4~8주 추이, 자료 출처 강화 |
| 12/29–30 | 공공 인허가/상가 DB와 주소·좌표 매칭, 표본 검수, 지도 적용 |
| 12/31–1/2 | 사용자 시나리오·정책 실험, 민감도·보고서, 지역별 독립 URL/정적 HTML/OG |
| 1/3–4 | 공개 배포, 모바일/접근성/오류 검수, 공개 GitHub, 시연 영상 |
| 1/5 | 1차 제출, AI 평가 피드백 기반 개선 |
| 1/6–11 | 재심사·검수·최종 제출 |

현 단계는 실제 GenRank 데이터 수집 검증 및 모델별 가상 실험을 구현한 프로토타입이다. 실제 지도, 실제 소비 데이터, 검증된 접근성, 개별 매장 URL, 배포 자동화, 실측 기반 원인 분석, 시연 영상은 미완료. 공모전 예선 점수나 입상은 보장할 수 없다.
