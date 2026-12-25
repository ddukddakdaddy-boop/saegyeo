# 싹다새겨

읽은 책과 떠오른 생각을 내 말로 새기고, 7일·30일 뒤 다시 꺼내 덧쓰는 앱.

- 주소: https://saegyeo.ddukddakdaddy.com
- 화면: 고치는 곳은 `app/`, 폰이 받는 곳은 `public/`. `app/`을 고친 뒤 `node scripts/pack.mjs`를 돌리면 `public/index.html` 한 파일로 합쳐진다(업데이트 때 새 파일과 옛 파일이 섞이지 않게). main 브랜치에 올리면 Cloudflare Pages `saegyeo`가 `public/`을 그대로 배포한다.
  - `app.js` 화면과 흐름, `paper.js` 새겨지는 종이(WebGL2), `shelf.js` 책장(three.js r183, `public/lib/`), `books.js` 책 옷(천, 무늬, 제목), `db.js` 기록
  - `public/app.js`는 0.4 버전을 쓰던 폰을 새 화면으로 옮겨 주는 짧은 파일이다. 지우지 않는다.
  - 배포할 때 `public/sw.js`의 캐시 이름과 `app/app.js`의 VERSION을 함께 올린다.
- 디자인: 내 문장이 색종이 화면을 채우고, 지문 자리를 꾹 누르는 동안 새겨진다. 7일·30일 뒤 다시 꺼내 누르면 더 깊어진다. 책장 오른쪽은 찾아보기 표 자리로 비워 둔다.
- 기록은 기기(IndexedDB, `app/db.js`)에만 저장한다. 서버에는 책 정보 캐시와 알림 구독만 둔다.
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
