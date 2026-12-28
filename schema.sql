-- 팀빌딩 신청 사이트 DB
-- Supabase 대시보드 > SQL Editor에 전체를 붙여 넣고 실행한다.
-- 여러 번 실행해도 기존 신청 내역은 지워지지 않는다.

begin;

-- 1. 테이블 ---------------------------------------------------------------

create table if not exists public.topics (
  id       int  primary key,
  title    text not null,
  capacity int  not null check (capacity >= 0)
);

-- student_id가 기본 키이므로 한 학번은 전체 주제를 통틀어 한 번만 들어갈 수 있다.
create table if not exists public.applications (
  student_id text        primary key check (student_id ~ '^[0-9]{9}$'),
  topic_id   int         not null references public.topics (id),
  name       text        not null check (char_length(name) between 1 and 20),
  created_at timestamptz not null default now()
);

create index if not exists applications_topic_id_idx
  on public.applications (topic_id);

insert into public.topics (id, title, capacity)
select n, '주제 ' || n, 5
from generate_series(1, 6) as n
on conflict (id) do nothing;

-- 2. 직접 접근 차단 ---------------------------------------------------------
-- 정책 없는 RLS와 권한 회수로 이중 차단한다. 외부에서는 아래 함수만 쓸 수 있다.

alter table public.topics       enable row level security;
alter table public.applications enable row level security;

revoke all on table public.topics, public.applications
  from public, anon, authenticated;

-- 3. 함수 -----------------------------------------------------------------

-- 주제별 신청 인원. 신청자 정보는 내보내지 않는다.
create or replace function public.list_topics()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(t order by t.id), '[]'::json)
  from (
    select
      tp.id,
      tp.title,
      tp.capacity,
      (select count(*) from public.applications a where a.topic_id = tp.id) as applied
    from public.topics tp
  ) t;
$$;

create or replace function public.apply_team(
  p_topic_id   int,
  p_name       text,
  p_student_id text
)
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- 브라우저의 trim()이 지우는 공백 문자와 같은 목록
  c_spaces constant text :=
    E' \t\n\r\f\u000b\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
    || E'\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  v_name     text := btrim(p_name, c_spaces);
  v_capacity int;
begin
  -- "is not true"로 비교해 null도 형식 오류로 처리한다.
  if (char_length(v_name) between 1 and 20) is not true
     or (p_student_id ~ '^[0-9]{9}$') is not true then
    return json_build_object('ok', false, 'code', 'INVALID');
  end if;

  -- 주제 행을 잠가 같은 주제의 신청을 한 줄로 세운다.
  -- 인원 확인과 추가 사이에 다른 신청이 끼어들 수 없어 정원을 넘지 않는다.
  select capacity into v_capacity
  from public.topics
  where id = p_topic_id
  for update;

  if not found then
    return json_build_object('ok', false, 'code', 'INVALID');
  end if;

  if (select count(*) from public.applications where topic_id = p_topic_id) >= v_capacity then
    -- 마감된 주제는 아무 흔적 없이 반복 호출할 수 있다. 여기서 학번만으로 DUPLICATE를
    -- 돌려주면 누가 신청했는지 알아낼 수 있으므로, 이름까지 맞아야 알려 준다.
    -- (응답을 받지 못한 신청자가 다시 신청해 접수 여부를 확인하는 경우)
    if exists (
      select 1 from public.applications where student_id = p_student_id and name = v_name
    ) then
      return json_build_object('ok', false, 'code', 'DUPLICATE');
    end if;
    return json_build_object('ok', false, 'code', 'FULL');
  end if;

  -- 이미 신청한 학번은 기본 키가 막는다. 여러 주제에 동시에 신청해도 하나만 들어간다.
  insert into public.applications (topic_id, name, student_id)
  values (p_topic_id, v_name, p_student_id)
  on conflict (student_id) do nothing;

  if not found then
    return json_build_object('ok', false, 'code', 'DUPLICATE');
  end if;

  return json_build_object('ok', true, 'code', 'OK');
end;
$$;

revoke all on function public.list_topics() from public;
revoke all on function public.apply_team(int, text, text) from public;
grant execute on function public.list_topics() to anon, authenticated;
grant execute on function public.apply_team(int, text, text) to anon, authenticated;

commit;

-- API가 새 함수를 바로 인식하게 한다.
notify pgrst, 'reload schema';
