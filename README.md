# 팀빌딩 신청 사이트

6개 주제 중 하나를 골라 선착순으로 신청하는 정적 사이트입니다. 빌드 과정이 없고 Node.js도 필요 없습니다.

| 파일 | 역할 |
| --- | --- |
| `schema.sql` | DB 테이블, 권한, 함수 |
| `config.js` | Supabase URL과 공개 키 |
| `index.html`, `style.css`, `app.js` | 화면 |
| `vercel.json`, `.vercelignore` | 보안 헤더, 배포에서 뺄 파일 |

## 배포 순서

### 1. Supabase

1. [supabase.com](https://supabase.com)에서 새 프로젝트를 만듭니다.
2. **SQL Editor**에 `schema.sql` 전체를 붙여 넣고 **Run**을 누릅니다.
3. 프로젝트 설정의 **API Keys**에서 공개 키를, **Data API**에서 프로젝트 URL을 복사합니다. 메뉴 위치는 바뀔 수 있습니다.

### 2. config.js

복사한 값을 `config.js`에 넣습니다.

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://abcdefgh.supabase.co",
  SUPABASE_KEY: "sb_publishable_...",
};
```

`sb_publishable_`로 시작하는 키나 예전 방식의 `anon` 키만 넣으세요. `sb_secret_`로 시작하는 키나 `service_role` 키를 넣으면 신청자 정보가 모두 공개됩니다.

### 3. GitHub

빈 저장소를 만든 뒤 올립니다.

```sh
git add config.js
git commit -m "Supabase 연결 정보 설정"
git remote add origin https://github.com/<계정>/<저장소>.git
git push -u origin main
```

### 4. Vercel

1. [vercel.com](https://vercel.com)에서 **Add New > Project**로 GitHub 저장소를 가져옵니다.
2. Framework Preset은 **Other**로 두고, Build Command와 Output Directory는 비워 둔 채 **Deploy**를 누릅니다.

이후에는 `main`에 push할 때마다 자동으로 배포됩니다.

### 5. 확인

1. 배포된 주소에서 6개 주제가 `0/5명`으로 보이는지 확인합니다.
2. 시험 신청을 하나 하고, 같은 학번으로 다시 신청하면 거절되는지 확인합니다.
3. SQL Editor에서 시험 신청을 지웁니다.

```sql
delete from public.applications where student_id = '시험에 쓴 학번';
```

## 운영

신청자는 Supabase 대시보드에서만 볼 수 있습니다.

```sql
select t.title, a.name, a.student_id, a.created_at
from public.applications a
join public.topics t on t.id = a.topic_id
order by t.id, a.created_at;
```

주제 이름과 정원은 `topics` 테이블에서 바꿉니다. `schema.sql`을 다시 실행해도 바꾼 값과 신청 내역은 그대로 남습니다.

## 알아 둘 점

- 로그인이 없어 학번이 본인 것인지는 확인하지 않습니다. 다른 사람의 학번으로 신청한 경우는 관리자가 위 `delete` 문으로 지워야 합니다.
- 신청 횟수 제한이나 학번 명단 대조가 없어, 누군가 가짜 학번으로 자리를 채울 수 있습니다. 신청을 마감한 뒤 위 명단을 실제 학생 명단과 대조하세요. 가짜 신청은 시간대로 묶어 지울 수 있습니다. 먼저 `select *`로 대상을 확인하세요.

  ```sql
  delete from public.applications
  where created_at between '2026-01-01 09:00+09' and '2026-01-01 09:05+09';
  ```
- 마감된 주제는 이미 신청한 학번에도 `DUPLICATE`가 아니라 `FULL`을 돌려줍니다. 마감된 주제를 반복 호출해 누가 신청했는지 알아내는 것을 막기 위해서입니다. 신청 중 연결이 끊긴 학생이 접수 여부를 물으면 위 명단에서 확인해 주세요.
- Supabase에 커스텀 도메인을 쓰면 `vercel.json`의 `connect-src`에 그 주소를 추가해야 합니다.
- `index.html`을 더블클릭해 열어도 화면을 확인할 수 있습니다.
