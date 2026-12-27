# RankRipple Experience v0.2.2

AI 추천 정보를 모르는 상태에서 카페를 선택하고, 실제 GenRank 답변 언급 횟수를 확인한 뒤 다시 선택하는 사용자 실험 프로토타입입니다. 이후 같은 가상 소비자 120명의 목적지 이동을 비교할 수 있습니다. 가상의 소비 행동 실험이며 실제 방문·매출 예측이나 AI의 인과 효과 측정이 아닙니다.

## 실행

별도 서버 또는 API 키 없이 `preview.html`을 브라우저에서 열면 됩니다. 성수·강남의 2026-12-06~2026-12-27 GenRank API 집계 스냅샷을 사용합니다. 각 지역마다 관측된 6개 AI, 24개 응답, 위치와 언급이 확인된 9개 후보(상위 10위 밖 후보 3개 포함)를 구성합니다. 매장 사진·가격은 추정하지 않고, 위치 출처를 표시합니다. 거리는 상황별 후보 좌표 중심점에서의 직선 거리이며 도시 그림은 가상의 도식입니다.

## 유지보수 (이 디렉터리에서 실행)

- `template.html`: 화면 스타일과 HTML 셸
- `experience.js`: 선택 실험, 가상 도시, 친구 코드 로직
- `edition.json`: 승인된 12월 27일 집계에서 검증 및 선별한 실험용 스냅샷
- `build_experience.mjs`: GenRank 집계, 검증된 좌표, 비교 후보를 사용한 HTML 생성

```sh
# 저장된 승인 스냅샷으로 동일한 HTML 재생성
node build_experience.mjs --pinned preview.html

# 공용 web/data가 갱신된 이후 새 실험 데이터 구축 (edition.json도 갱신됨)
node build_experience.mjs ../web preview.html
```

공용 web/data 파일이 반영한 집계 회차와 이 실험의 고정 회차는 다를 수 있습니다. 새로 구축한 회차의 친구 비교 코드는 기존 회차와 혼용할 수 없습니다. 공용 기존 웹 시뮬레이터는 이 실험과 별도입니다.

## 회귀 테스트

Node.js 22+ 권장. 생성기 테스트는 별도 의존성이 필요 없습니다. 화면/Canvas 테스트는 네이티브 렌더러를 설치해야 합니다.

```sh
node test_builder.cjs ../web
npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100
node test_mock.cjs preview.html
```

테스트는 DOM 모형과 실제 캔버스 픽셀 래스터를 사용합니다. 브라우저 기기별 실제 레이아웃 테스트를 대체하지는 않습니다.
