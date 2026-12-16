-- Ejecuta este script en el SQL Editor de tu proyecto en Supabase
-- Crea las tablas para TecnoRastreo (Prototipo 2 - Tecnoganadero)

create table if not exists public.tr_telefonos (
  numero text primary key,
  nombre text not null,
  tipo text default 'Ganado (Collar / Teléfono)',
  collar_id text default '',
  activo boolean not null default true,
  fecha_registro text not null
);

create table if not exists public.tr_ubicaciones (
  id bigint generated always as identity primary key,
  numero text not null,
  nombre text default '',
  collar_id text default '',
  lat double precision not null,
  lon double precision not null,
  precision double precision default 0,
  velocidad double precision default 0,
  fecha text not null,
  distancia_km double precision not null,
  alerta integer not null default 0
);

create index if not exists idx_tr_ubicaciones_numero_id
  on public.tr_ubicaciones (numero, id desc);

create table if not exists public.tr_config (
  id integer primary key,
  lat double precision not null,
  lon double precision not null,
  radio_km double precision not null,
  nombre text not null
);

insert into public.tr_config (id, lat, lon, radio_km, nombre)
values (1, 16.75, -93.11, 2.0, 'Rancho / Punto Central - Tecnoganadero')
on conflict (id) do nothing;

-- Permisos de acceso directo desde la web (API REST / PostgREST de Supabase)
alter table public.tr_telefonos disable row level security;
alter table public.tr_ubicaciones disable row level security;
alter table public.tr_config disable row level security;

grant usage on schema public to anon, authenticated;
grant all on table public.tr_telefonos to anon, authenticated;
grant all on table public.tr_ubicaciones to anon, authenticated;
grant all on table public.tr_config to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
