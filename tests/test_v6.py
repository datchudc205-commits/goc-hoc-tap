"""Kiểm thử 006_sao_luu.sql (người giao bài / admin xoá được ảnh của học sinh mình) trên Postgres thật.
Dùng: python tests/test_v3.py supabase/schema.sql supabase/002_nang_cap.sql supabase/003_thuong_phat.sql supabase/004_tu_chon_bai.sql supabase/005_de_bai_tro_choi.sql supabase/006_sao_luu.sql"""
import json, sys, tempfile, uuid
import pgserver, psycopg

srv = pgserver.get_server(tempfile.mkdtemp(), cleanup_mode="stop")
conn = psycopg.connect(srv.get_uri(), autocommit=True)
cur = conn.cursor()
cur.execute("""
create role anon nologin; create role authenticated nologin;
create schema auth; create schema extensions;
create function extensions.gen_salt(t text) returns text language sql volatile as $$ select '$fake$' || substr(md5(random()::text), 1, 8) || '$' $$;
create function extensions.crypt(p text, s text) returns text language sql immutable as
  $$ select substring(s from '^(\\$fake\\$[^$]*\\$)') || md5(substring(s from '^(\\$fake\\$[^$]*\\$)') || p) $$;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb,
  encrypted_password text, last_sign_in_at timestamptz, banned_until timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated;
""")
for f in sys.argv[1:]:
    sql = open(f, encoding="utf-8").read(); cur.execute(sql); cur.execute(sql)
print(f"{len(sys.argv)-1} file SQL chạy 2 lần OK")

passed = 0
def ok(c, label):
    global passed
    if not c: raise AssertionError("FAIL: " + label)
    passed += 1; print("  ✔", label)
def admin(): cur.execute("reset role"); cur.execute("select set_config('request.jwt.claim.sub', '', false)")
def as_user(u):
    admin(); cur.execute("select set_config('request.jwt.claim.sub', %s, false)", (str(u),)); cur.execute("set role authenticated")
def err(fn, frag, label):
    try: fn()
    except psycopg.Error as e:
        ok(frag.lower() in str(e).lower(), f"{label} → '{frag}'"); return
    raise AssertionError("FAIL (không lỗi): " + label)
def one(q, *a): cur.execute(q, a); return cur.fetchone()
def rows(q, *a): cur.execute(q, a); return cur.fetchall()
def signup(email, meta):
    admin(); u = uuid.uuid4()
    cur.execute("insert into auth.users (id, email, raw_user_meta_data) values (%s,%s,%s)", (u, email, json.dumps(meta))); return u
def bal(u): admin(); return one("select coalesce(sum(amount),0) from star_events where student_id=%s", u)[0]

T = signup("anh@gmail.com", {"role": "teacher", "full_name": "Anh"})
code = one("select invite_code from profiles where id=%s", T)[0]
S = signup("bena@hocsinh.example", {"role": "student", "full_name": "Bé", "invite_code": code})
X = signup("la@gmail.com", {"role": "teacher", "full_name": "Lạ"})



def put(name):
    admin(); cur.execute("insert into storage.objects (bucket_id, name) values ('bai-lam', %s)", (name,))
def deleted(user, name):
    as_user(user); cur.execute("delete from storage.objects where name = %s", (name,)); return cur.rowcount
print("\nXoá ảnh trong kho")
put(f"{S}/a/1.jpg"); put(f"{S}/a/2.jpg"); put(f"{S}/a/3.jpg"); put(f"{T}/x.jpg")
ok(deleted(X, f"{S}/a/1.jpg") == 0, "người lạ không xoá được ảnh của em")
ok(deleted(T, f"{S}/a/1.jpg") == 1, "anh (người giao bài) xoá được ảnh của em mình")
ok(deleted(S, f"{S}/a/2.jpg") == 1, "em vẫn tự xoá được ảnh của mình")
ok(deleted(S, f"{T}/x.jpg") == 0, "em không xoá được ảnh của người khác")
admin(); cur.execute("update profiles set is_admin = true where id = %s", (X,))
ok(deleted(X, f"{S}/a/3.jpg") == 1, "admin xoá được (để dọn khi xoá tài khoản)")
print(f"\nTẤT CẢ {passed} KIỂM TRA ĐỀU ĐẠT")
