-- Vagas publicadas pelo admin para empresas que ainda não têm conta no site:
-- a vaga pode ter só o NOME da empresa (empresa_nome), sem empresa_id.
-- Rode as partes em ordem.

-- Parte 1
alter table public.vagas alter column empresa_id drop not null;

-- Parte 2
alter table public.vagas add column if not exists empresa_nome text;

-- Parte 3
alter table public.vagas drop constraint if exists vagas_empresa_ou_nome;
alter table public.vagas add constraint vagas_empresa_ou_nome
  check (empresa_id is not null or nullif(trim(empresa_nome), '') is not null);
