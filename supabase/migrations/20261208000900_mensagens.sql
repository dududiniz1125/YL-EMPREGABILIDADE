-- Mensagens entre candidato e equipe YL (só texto).
-- Candidato vê só as próprias conversas; admin vê todas; empresa não vê nada.
-- No SQL Editor, rode uma "Parte" de cada vez.

-- Parte 1: conversas (uma geral por candidato + uma por vaga)
create table if not exists public.conversas (
  id uuid primary key default gen_random_uuid(),
  candidato_id uuid not null references public.candidatos (id) on delete cascade,
  vaga_id uuid references public.vagas (id) on delete set null,
  geral boolean not null default false,
  assunto text not null default 'Geral',
  ultima_mensagem text,
  ultima_mensagem_em timestamptz not null default now(),
  ultima_de_admin boolean not null default false,
  lida_candidato_em timestamptz not null default 'epoch',
  lida_admin_em timestamptz not null default 'epoch',
  created_at timestamptz not null default now()
);
create unique index if not exists conversas_geral_unica on public.conversas (candidato_id) where geral;
create unique index if not exists conversas_vaga_unica on public.conversas (candidato_id, vaga_id);
create index if not exists conversas_recentes_idx on public.conversas (ultima_mensagem_em desc);

-- Parte 2: mensagens
create table if not exists public.mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.conversas (id) on delete cascade,
  autor_id uuid references public.profiles (id) on delete set null,
  de_admin boolean not null default false,
  texto text not null check (char_length(btrim(texto)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists mensagens_conversa_idx on public.mensagens (conversa_id, id);

-- Parte 3: quem pode ver cada conversa
create or replace function public.can_see_conversa(p_conversa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.conversas c
     where c.id = p_conversa and (c.candidato_id = auth.uid() or public.is_admin())
  );
$$;

-- Parte 4: RLS (sem insert/update direto em conversas: só pelas funções)
alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;
revoke all on public.conversas, public.mensagens from anon;
drop policy if exists conversas_select on public.conversas;
create policy conversas_select on public.conversas for select to authenticated
  using (candidato_id = auth.uid() or public.is_admin());
drop policy if exists mensagens_select on public.mensagens;
create policy mensagens_select on public.mensagens for select to authenticated
  using (public.can_see_conversa(conversa_id));
drop policy if exists mensagens_insert on public.mensagens;
create policy mensagens_insert on public.mensagens for insert to authenticated
  with check (
    public.can_see_conversa(conversa_id)
    and (public.my_role() = 'candidato' or public.is_admin())
  );

-- Parte 5: autor e "lado" da mensagem vêm do login, nunca do formulário
create or replace function public.mensagem_antes()
returns trigger language plpgsql as $$
begin
  if public.is_site_user() then
    new.autor_id := auth.uid();
    new.de_admin := public.is_admin();
    new.created_at := now();
  end if;
  new.texto := btrim(new.texto);
  return new;
end $$;
drop trigger if exists mensagens_antes on public.mensagens;
create trigger mensagens_antes before insert on public.mensagens
  for each row execute function public.mensagem_antes();

-- Parte 6: atualiza a conversa (prévia, horário e "lida" de quem enviou)
create or replace function public.mensagem_depois()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.conversas
     set ultima_mensagem = left(new.texto, 160),
         ultima_mensagem_em = new.created_at,
         ultima_de_admin = new.de_admin,
         lida_admin_em = case when new.de_admin then new.created_at else lida_admin_em end,
         lida_candidato_em = case when new.de_admin then lida_candidato_em else new.created_at end
   where id = new.conversa_id;
  return new;
end $$;
drop trigger if exists mensagens_depois on public.mensagens;
create trigger mensagens_depois after insert on public.mensagens
  for each row execute function public.mensagem_depois();

-- Parte 7: abre (ou reaproveita) a conversa e envia a primeira mensagem
create or replace function public.abrir_conversa(p_texto text, p_vaga uuid default null, p_candidato uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.is_admin();
  v_cand uuid;
  v_id uuid;
  v_assunto text := 'Geral';
begin
  if v_admin then
    v_cand := p_candidato;
  elsif public.my_role() = 'candidato' then
    v_cand := auth.uid();
  else
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if v_cand is null or not exists (select 1 from public.candidatos where id = v_cand) then
    raise exception 'candidato inválido' using errcode = '22023';
  end if;
  if p_vaga is not null then
    select v.titulo into v_assunto from public.vagas v
     where v.id = p_vaga
       and (v_admin or v.status = 'aberta'
            or exists (select 1 from public.candidaturas c where c.vaga_id = v.id and c.candidato_id = v_cand));
    if not found then
      raise exception 'vaga indisponível' using errcode = '22023';
    end if;
    select id into v_id from public.conversas where candidato_id = v_cand and vaga_id = p_vaga;
  else
    select id into v_id from public.conversas where candidato_id = v_cand and geral;
  end if;
  if v_id is null then
    insert into public.conversas (candidato_id, vaga_id, geral, assunto)
    values (v_cand, p_vaga, p_vaga is null, v_assunto)
    on conflict do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.conversas
       where candidato_id = v_cand and (case when p_vaga is null then geral else vaga_id = p_vaga end);
    end if;
  end if;
  if nullif(btrim(coalesce(p_texto, '')), '') is not null then
    insert into public.mensagens (conversa_id, autor_id, de_admin, texto)
    values (v_id, auth.uid(), v_admin, left(p_texto, 2000));
  end if;
  return v_id;
end $$;

-- Parte 8: marcar como lida e contar não lidas
create or replace function public.marcar_conversa_lida(p_conversa uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then
    update public.conversas set lida_admin_em = now() where id = p_conversa;
  else
    update public.conversas set lida_candidato_em = now()
     where id = p_conversa and candidato_id = auth.uid();
  end if;
end $$;

create or replace view public.conversas_resumo
with (security_invoker = true)
as
select
  c.*,
  ca.nome as candidato_nome,
  ca.email as candidato_email,
  (select count(*) from public.mensagens m
    where m.conversa_id = c.id and not m.de_admin and m.created_at > c.lida_admin_em)::int as nao_lidas_admin,
  (select count(*) from public.mensagens m
    where m.conversa_id = c.id and m.de_admin and m.created_at > c.lida_candidato_em)::int as nao_lidas_candidato
from public.conversas c
join public.candidatos ca on ca.id = c.candidato_id;

create or replace function public.mensagens_nao_lidas()
returns integer language sql stable set search_path = public as $$
  select coalesce(sum(case when public.is_admin() then nao_lidas_admin else nao_lidas_candidato end), 0)::int
    from public.conversas_resumo
   where public.is_admin() or candidato_id = auth.uid();
$$;

-- Parte 9: permissões das funções e da view
revoke all on public.conversas_resumo from anon, public;
grant select on public.conversas_resumo to authenticated;
revoke execute on function public.abrir_conversa(text, uuid, uuid) from anon, public;
revoke execute on function public.marcar_conversa_lida(uuid) from anon, public;
revoke execute on function public.mensagens_nao_lidas() from anon, public;
revoke execute on function public.can_see_conversa(uuid) from anon, public;
grant execute on function public.abrir_conversa(text, uuid, uuid) to authenticated;
grant execute on function public.marcar_conversa_lida(uuid) to authenticated;
grant execute on function public.mensagens_nao_lidas() to authenticated;
grant execute on function public.can_see_conversa(uuid) to authenticated;

-- Parte 10: tempo real (Supabase Realtime) para novas mensagens
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensagens') then
    alter publication supabase_realtime add table public.mensagens;
  end if;
end $$;
