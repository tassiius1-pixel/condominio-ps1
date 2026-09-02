alter table public.requests
  add column if not exists type text not null default 'Sugestões',
  add column if not exists sector text not null default 'Outros',
  add column if not exists priority text not null default 'Média',
  add column if not exists photos text[] not null default '{}'::text[];

comment on column public.requests.type is 'Tipo da demanda exibido pelo aplicativo.';
comment on column public.requests.sector is 'Área do condomínio relacionada à demanda.';
comment on column public.requests.priority is 'Prioridade informada para a demanda.';
comment on column public.requests.photos is 'URLs das fotos anexadas à demanda.';
