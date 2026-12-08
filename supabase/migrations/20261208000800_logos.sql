-- Logo das empresas (Supabase Storage, bucket público "logos").
-- Leitura: qualquer pessoa pela URL pública. Envio/troca/remoção: só a própria
-- empresa (pasta empresas/<id>/) ou o admin (qualquer pasta, inclusive
-- vagas/<id>/ para vagas com o nome da empresa digitado).
-- No SQL Editor, rode uma "Parte" de cada vez.

-- Parte 1: colunas com o caminho do arquivo no bucket
alter table public.empresas add column if not exists logo_path text;
alter table public.vagas add column if not exists empresa_logo_path text;

-- Parte 2: o caminho só pode apontar para a pasta da própria empresa/vaga
alter table public.empresas drop constraint if exists empresas_logo_path_ok;
alter table public.empresas add constraint empresas_logo_path_ok
  check (logo_path is null or logo_path ~ ('^empresas/' || id::text || '/[A-Za-z0-9._-]+$'));
alter table public.vagas drop constraint if exists vagas_logo_path_ok;
alter table public.vagas add constraint vagas_logo_path_ok
  check (empresa_logo_path is null or empresa_logo_path ~ ('^vagas/' || id::text || '/[A-Za-z0-9._-]+$'));

-- Parte 3: bucket público, até 2 MB, só JPG/PNG/WebP
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Parte 4: quem pode mexer em cada arquivo
create or replace function public.pode_gerenciar_logo(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (public.my_role() = 'empresa'
          and split_part(p_nome, '/', 1) = 'empresas'
          and split_part(p_nome, '/', 2) = auth.uid()::text);
$$;
revoke execute on function public.pode_gerenciar_logo(text) from anon, public;
grant execute on function public.pode_gerenciar_logo(text) to authenticated;

-- Parte 5: políticas do Storage (não há política para anon: a leitura é pela URL pública)
drop policy if exists logos_insert on storage.objects;
create policy logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.pode_gerenciar_logo(name));
drop policy if exists logos_select on storage.objects;
create policy logos_select on storage.objects for select to authenticated
  using (bucket_id = 'logos' and public.pode_gerenciar_logo(name));
drop policy if exists logos_update on storage.objects;
create policy logos_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.pode_gerenciar_logo(name))
  with check (bucket_id = 'logos' and public.pode_gerenciar_logo(name));
drop policy if exists logos_delete on storage.objects;
create policy logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.pode_gerenciar_logo(name));

-- Parte 6: nome e logo da empresa de cada vaga que a pessoa pode ver
-- (o candidato não lê a tabela empresas; esta view mostra só nome e logo)
create or replace view public.vagas_marca
with (security_barrier = true)
as
select
  v.id as vaga_id,
  coalesce(e.nome, v.empresa_nome) as empresa,
  case when v.empresa_id is null then v.empresa_logo_path else e.logo_path end as logo_path
from public.vagas v
left join public.empresas e on e.id = v.empresa_id
where v.status = 'aberta'
   or v.empresa_id = auth.uid()
   or public.applied_to(v.id)
   or public.is_admin();
revoke all on public.vagas_marca from anon, public;
grant select on public.vagas_marca to authenticated;
