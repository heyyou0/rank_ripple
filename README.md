# RankRipple — 골목의 나비효과

**100명의 손님이 AI를 켜면?**

GenRank의 추천 데이터를 활용해 AI 추천 이용 비율과 추천 분산 정책에 따른 가상 상권 변화를 비교하는 웹 실험 도구입니다. 실제 방문객·매출·혼잡을 예측하는 서비스가 아닙니다.

- [프로젝트 소스 및 실행 안내](ai-city/README.md)
- [GenRank API 문서](https://www.genrank.com/data/api)
- [API 데이터 검증 워크플로](.github/workflows/genrank-validate.yml)

## v0.5 — 시뮬레이션 UX 개선

AI 미사용(A), AI 사용(B), 추천 분산(C)을 동시에 비교하고, 지도에 매장 번호·선택 인원·상위 3곳을 표시합니다. 실험 설정과 결과에 자연어 설명을 추가했습니다. 기존 데이터와 시뮬레이션 엔진은 그대로 유지했습니다.

## v0.4 — 검증된 API 집계, 모델별 실험 및 실제 위치

[실제 API 수집 및 검증 성공](https://github.com/heyyou0/rank_ripple/actions/runs/51913275899): 2026-12-20 에디션 성수·강남 각각 4주 26답변, 현재 패널 24답변, 종료 모델 2답변, 언급 상위 10개 매장. 검증된 API 아티팩트를 기본 데이터로 반영했습니다. 전체 집계, 현재 질문 패널, 개별 현재 모델을 동일 시드와 후보에서 비교합니다. 가상 실험은 실제 방문·매출을 예측하지 않습니다.

실제 위치 데이터: 사용자 제공 [소상공인시장진흥공단 상가(상권)정보 서울 CSV](https://www.data.go.kr/data/15083033/fileData.do) (2026-09-30). 20개 후보의 위치를 확인했고, 16개 매장은 상호·주소 일치(복수 동일 지점 포함), 3개는 같은 건물 주소 확인, 1개는 공개 웹 좌표를 사용했습니다. 매장별 근거를 표시하고 직선거리를 계산합니다. 실제 도로망이나 소비자 위치는 반영하지 않습니다.

### 향후 데이터 갱신

1. 이 저장소의 **Settings → Secrets and variables → Actions → New repository secret**에서 `GENRANK_API_KEY`를 등록합니다.
2. **Actions → RankRipple - GenRank data validation → Run workflow**에서 main을 선택하고 실행합니다.
3. 실행 결과의 Summary에서 지역별 집계 주차, 응답 수, 후보 업체 수와 모델 수를 확인합니다.
4. 성공 시 `rank-ripple-genrank-validation` 아티팩트를 내려받으면 API 집계 `regions.json` 및 `preview.html`이 있습니다. 검토 후 저장소 데이터에 반영합니다.

워크플로는 수동 실행 전용입니다. API 키는 데이터 수집 단계의 환경변수에만 전달되고, 결과 파일에 저장하지 않습니다. 워크플로는 저장소에 쓰기 권한을 요청하지 않으며 자동 커밋·배포하지 않습니다. 실패하면 기존 검증 데이터는 그대로 유지됩니다.

## 로컬 실행

```bash
cd ai-city
python3 -m http.server 8000 --directory web
```

브라우저에서 http://localhost:8000 을 엽니다.
