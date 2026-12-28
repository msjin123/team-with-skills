# 팀빌딩 신청 사이트 요구사항

6개 주제 중 하나를 골라 선착순으로 신청하는 사이트를 만든다.

## 사용자 기능
1. 첫 화면에서 6개 주제의 이름, 정원, 현재 신청 인원을 볼 수 있다.
2. 이름과 학번을 입력하고 주제 하나를 골라 신청한다.
3. 정원이 찬 주제는 마감으로 표시되고 선택할 수 없다.
4. 신청 성공과 실패 이유를 한국어로 알려준다.
5. 휴대폰 화면(너비 375px)에서도 쓸 수 있다.

## 규칙
- 주제는 `주제 1` ~ `주제 6` (id 1~6), 정원은 각 5명.
- 한 학번은 전체 주제를 통틀어 한 번만 신청할 수 있다.
- 어떤 경우에도 정원을 넘지 않는다.
- 이름은 앞뒤 공백을 뺀 1~20자, 학번은 숫자 9자리.
- 신청자의 이름과 학번은 외부에서 조회할 수 없다.
- 신청은 아래 `apply_team`으로만 가능하다. 외부에서 데이터를 직접 추가, 수정, 삭제할 수 없다.
- 신청 취소, 관리자 화면, 로그인은 만들지 않는다.

## 기술
- DB: Supabase / 배포: Vercel / 코드: GitHub
- 이 PC에는 Node.js가 없다. 빌드 과정이 없는 정적 HTML/CSS/JS로 만든다.

## 고정 인터페이스 (이름을 바꾸지 말 것)
테이블
- `topics(id, title, capacity)`
- `applications(topic_id, name, student_id, ...)`

Supabase RPC 함수 (공개 키로 호출)
- `list_topics()` → JSON 배열 `[{"id":1,"title":"주제 1","capacity":5,"applied":0}, ...]` (id 순)
- `apply_team(p_topic_id int, p_name text, p_student_id text)` → JSON 객체 `{"ok":true,"code":"OK"}`
  - 실패하면 `ok`는 `false`, `code`는 다음 중 하나
  - `INVALID`: 이름이나 학번 형식이 틀렸거나 없는 주제
  - `DUPLICATE`: 이미 신청한 학번
  - `FULL`: 정원 마감

## 결과물
- `schema.sql`: Supabase SQL Editor에 그대로 붙여 넣으면 DB가 완성되는 파일
- `index.html`과 필요한 CSS/JS 파일
- `config.js`: Supabase URL과 공개 키를 넣는 곳 (비밀 키는 절대 넣지 않는다)
- `README.md`: 배포 순서
