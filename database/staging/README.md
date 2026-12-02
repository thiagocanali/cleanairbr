# Staging isolado — CleanAirBR / PR ZERO C13

A branch Neon `przero-c13-cleanair-auth-staging` (`br-cold-math-b6093rav`) foi derivada de `main`, que mantém seis tabelas operacionais e nenhuma identidade Better Auth. Nessa **branch isolada**, foram aplicadas `003_auth_tables.sql` e `004_explicit_admin_provisioning.sql`; existem 10 tabelas, zero clientes e usuários após a limpeza. Nenhuma migration foi executada na branch principal.

Uma role descartável `przero_c13_runtime` foi criada com acesso read_write ao esquema `public`, mas sem `BYPASSRLS` e sem superuser. Na primeira chamada da função de atendimento, o PostgreSQL retornou `42501 permission denied for function create_service_visit`. A concessão restrita `002_preview_runtime_function_grant.sql` foi aplicada **apenas ao staging**, com teste positivo de `public.create_service_visit` na mesma role.

## Evidência de persistência sintética (02/12/2026)

- Cliente sintético e equipamento: INSERT e SELECT concluídos pela role de runtime.
- Atendimento `higienizacao` via função transacional: aprovado, com medições `antes=2.5 m/s` e `depois=3.2 m/s`.
- Próximo contato: lembrete criado com prazo `2026-12-09`, UPDATE de status `pendente` para `concluido` e preenchimento de `contacted_at` confirmados.
- Remoção do cliente de teste: excluiu em cascata o equipamento, atendimento, medições e lembrete; a verificação final retornou **zero registros** para os cinco IDs sintéticos.
- Segurança: nenhuma conta foi provisionada como admin; default da coluna `app_users.role` permanece ausente. A role não tem `rolbypassrls`.
- Separação obrigatória: essas provas são exclusivamente de PostgreSQL staging. Não equivalem a login Better Auth hospedado, sessão do navegador, teste SSO da Vercel, isolamento entre usuários humanos ou revisão independente.

## Condições para integração

Acesso à Preview Vercel com SSO do próprio projeto; `BETTER_AUTH_URL`, `DATABASE_URL` e segredos devem ser apenas do ambiente de Preview da branch, nunca VITE_*. Abrir `/gestao-neon` autenticado, realizar cadastro, login, sessão, logout, CRUD e tratamento de erro com identidades sintéticas. Verificar explicitamente autorização negativa `401/403` para usuários não administradores, e uso de cookies com SameSite. Revisão independente de segurança e validação do esquema antes de promover a PR do estado draft.

Rollback: desabilitar as flags `CLEANAIR_NEON_API_ENABLED` e `VITE_NEON_PREVIEW_ENABLED` da Preview e reverter o deployment de Preview; preservar as tabelas e o Supabase legado, não executar DROP automático. Para interromper acesso SQL da role de ensaio, revogar apenas o EXECUTE dessa função após validar que não há consumidores.
