-- 0032: uma tarefa de cadastro por cliente.
-- A importação criou "Completar o cadastro do cliente" (426) e, para 68 clientes, também
-- "Preencher o CNPJ do cliente". O CNPJ faz parte do cadastro mínimo, então a segunda é juntada à primeira.
-- O texto passa a listar os 8 itens do cadastro mínimo; o que veio da planilha fica embaixo.
-- A tarefa se conclui sozinha quando o cadastro fica completo (web/src/server/cadastro.ts).
-- Pode rodar mais de uma vez.

update public.activities a
   set status = 'cancelled',
       outcome = 'Juntada à tarefa "Completar o cadastro do cliente".',
       updated_at = now()
 where a.status = 'pending'
   and a.type = 'registration'
   and a.title <> 'Completar o cadastro do cliente'
   and exists (
     select 1
       from public.activities b
      where b.organization_id = a.organization_id
        and b.company_id = a.company_id
        and b.status = 'pending'
        and b.type = 'registration'
        and b.title = 'Completar o cadastro do cliente'
   );

update public.activities
   set description = 'Cadastro mínimo (8 itens): CNPJ ou CPF; cidade e UF; local no mapa; ramo; já compra (sim ou não); potencial mensal; contato com WhatsApp; rota. A tarefa se conclui sozinha quando os 8 estiverem preenchidos.'
                     || case when description is not null and description <> '' then E'\n\nDa planilha: ' || description else '' end,
       updated_at = now()
 where status = 'pending'
   and type = 'registration'
   and title = 'Completar o cadastro do cliente'
   and coalesce(description, '') not like 'Cadastro mínimo (8 itens)%';
