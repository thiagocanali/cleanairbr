# Clean Air

Site institucional para apresentar serviços de higienização e manutenção de ar-condicionado e facilitar o contato para orçamento.

**Vue · Vue Router · Vite · CSS**

[Visitar o site](https://cleanairbr.vercel.app) · [Código-fonte](https://github.com/thiagocanali/cleanairbr)

## Entrega atual

A `main` contém a apresentação pública: serviços, diferenciais, informações da empresa, páginas de navegação e links de contato pelo WhatsApp.

O site é a vitrine do negócio. Não representa, por si só, um sistema administrativo de clientes, agenda ou ordens de serviço.

## Organização

- `src/components/`: seções e elementos da interface pública.
- `src/App.vue`: composição da aplicação.
- `database/001_initial_schema.sql`: modelo inicial versionado, cuja existência não prova configuração remota.
- [Plano de gestão](docs/CLEAN-AIR-GESTAO.md): evolução e limites da área administrativa.

Para inspecionar uma entrega concreta: [contato e chamadas para orçamento](src/components/ContactSection.vue).

## Executar localmente

Use Node.js e npm compatíveis com as dependências do projeto.

```sh
npm ci
npm run dev
```

Para compilar e conferir o resultado local:

```sh
npm run build
npm run preview
```

O `package.json` da `main` não possui scripts de teste ou typecheck. Não confunda scripts e testes acrescentados em branches de trabalho com recursos já integrados.

## Gestão — evolução em revisão

A [PR #4](https://github.com/thiagocanali/cleanairbr/pull/4) concentra a evolução administrativa, separada da `main`. Clientes, equipamentos, visitas, medições, lembretes, autenticação e permissões devem ser avaliados no estado específico dessa PR.

Testes com PostgreSQL descartável ou um Preview disponível não comprovam, isoladamente, homologação do fluxo autenticado completo. Não apresente a área de gestão como produto liberado até concluir os gates registrados na PR.

Objetivos futuros incluem agenda, histórico de atendimentos e relatórios. Escopo comercial, dados pessoais, segurança e uso real precisam de validação antes de ativação.

## Segurança e publicação

- Não versionar credenciais ou dados reais de clientes.
- Não tratar proteção visual de rotas como autorização.
- Não aplicar SQL em ambientes existentes sem revisão.
- Merge, migrations hospedadas e deploy exigem autorização específica.
- O script legado `deploy` publica artefatos; não é necessário para desenvolvimento local.

[Histórico e verificações](https://github.com/thiagocanali/cleanairbr/actions) · [Mudanças em revisão](https://github.com/thiagocanali/cleanairbr/pulls)

---

Projeto de Thiago Canali · [LinkedIn](https://www.linkedin.com/in/thiagocanali/)
