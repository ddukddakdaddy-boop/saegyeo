# 싹다새겨

읽은 책과 떠오른 생각을 내 말로 새기고, 7일·30일 뒤 다시 꺼내 덧쓰는 앱.

- 주소: https://saegyeo.ddukddakdaddy.com
- 화면: `public/` (Cloudflare Pages `saegyeo`, 빌드 없음, main 브랜치 자동 배포)
- 기록은 기기(IndexedDB, `public/db.js`)에만 저장한다. 서버에는 책 정보 캐시와 알림 구독만 둔다.
- 글꼴: Pretendard(SIL OFL 1.1, `public/fonts/OFL.txt`)를 앱에 같이 넣었다.

## 개발 단계

1. 뼈대: 탭, 뒤로 가기, 디자인 토큰·다크 모드, 처음 안내, 처리방침
2. 책장: 국립중앙도서관 책 찾기(Worker `saegyeo-api`, D1 `saegyeo`), 바코드
3. 생각 카드: 바로 쓰기·문장 담기, 출처, 자유·세 줄, 공유 받기
4. 다시 꺼내기와 실천, 하루 질문
5. 생각 잇기(뜻 계산은 서버, 비교는 기기)
6. 알림과 근무표
7. 돌아보기, 백업 파일
8. 플레이스토어 준비
