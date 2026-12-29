# Plano de migração — Convex, Better Auth e Cloudflare R2

Estado: preparação técnica; ainda não migrado nem publicado.

## Objectivo

Substituir a persistência actual baseada em Neon/JSON local e a autenticação própria por Convex + Better Auth, e mover todos os anexos de utilizadores para Cloudflare R2 privado. Preservar a aplicação React/Vite, os fluxos de cidadãos sem conta e as funcionalidades existentes.

## Arquitectura alvo

- **Cloudflare Pages:** alojamento do frontend React/Vite e Pages Functions apenas para endpoints auxiliares necessários.
- **Convex:** fonte única de verdade para dados da aplicação, consultas, mutações, lógica de negócio e actualizações em tempo real.
- **Better Auth + `@convex-dev/better-auth`:** autenticação de administradores e organizações, sessões, credenciais e gestão de contas.
- **Cloudflare R2:** armazenamento de objectos para fotografias, vídeos e documentos. Bucket privado; sem credenciais no browser.
- **Cloudflare Turnstile:** considerar para proteger submissões anónimas e emissão de URLs de carregamento contra abuso.

Neon, Supabase e Firebase não fazem parte da arquitectura alvo. Não manter duas bases de dados como fontes de verdade.

## Regras de produto que não podem ser alteradas

1. Cidadãos podem consultar e submeter pedidos/denúncias sem criar conta.
2. A submissão pode ser anónima ou identificada voluntariamente.
3. Apenas administradores e organizações têm autenticação.
4. Organizações novas ficam pendentes até aprovação administrativa; contas suspensas/rejeitadas não podem aceder às áreas reservadas.
5. Dados privados de contacto e anexos de denúncias não podem ser expostos no mapa público.
6. Permissões têm de ser verificadas no backend, nunca apenas na interface.
7. Preservar os dados e as funcionalidades existentes; qualquer importação de dados deve ser repetível e validada antes de cortar o sistema antigo.

## Modelo de dados Convex a preparar

- `helpRequests`: pedidos e denúncias, estado, categoria, localização aproximada, código de acompanhamento, anonimato, timestamps e referências de anexos.
- `organizations` / `accounts`: perfis institucionais, tipo, áreas de intervenção, estado de aprovação, suspensão e dados de contacto protegidos.
- `distributionPoints`, `campaigns`, `donations`, `surpluses`, `volunteers`, `volunteerTasks`, `helpGroups`.
- `siteConfig`: configurações públicas e administrativas separadas por permissões.
- `auditLogs`: acções administrativas e institucionais.
- `mediaObjects`: chave R2, pedido associado, tipo MIME, tamanho, nome original sanitizado, hash opcional, autor/grant, estado de verificação, data de criação e data de eliminação.

Não guardar Base64, bytes de ficheiros, passwords em texto simples, tokens de sessão próprios ou segredos nas tabelas de negócio.

## Fluxo seguro de carregamento R2

1. O frontend pede autorização para carregar um ficheiro, indicando apenas tamanho, MIME e contexto.
2. O backend valida a permissão, limites, tipo permitido e quota; para cidadãos anónimos valida também uma protecção anti-abuso (por exemplo Turnstile e rate limit).
3. O backend cria uma chave aleatória não previsível e um registo temporário de carregamento.
4. O backend emite uma URL pré-assinada de curta duração para PUT. A chave secreta R2 nunca chega ao browser.
5. O browser carrega o ficheiro directamente para o bucket privado.
6. O backend confirma o objecto (HEAD), valida tamanho e tipo e associa o anexo ao pedido/denúncia.
7. Para visualizar, o backend confirma autorização e emite URL GET temporária; não expor URLs públicas permanentes.
8. Remoções devem eliminar o objecto R2 e actualizar o registo Convex de forma consistente, com tratamento de falhas e auditoria.

As URLs pré-assinadas são credenciais temporárias: usar validade curta, object keys aleatórias, Content-Type assinado, limites de tamanho e nunca as registar em logs públicos.

## Limites iniciais propostos (configuráveis)

- Até 3 anexos por pedido/denúncia.
- Imagem: até 10 MB por ficheiro; JPEG, PNG e WebP.
- Vídeo: até 100 MB por ficheiro; MP4, WebM e MOV apenas se o MIME e a assinatura real do ficheiro forem compatíveis.
- Documentos institucionais: definir lista explícita de formatos e limite próprio antes de activar uploads KYC.
- Remover EXIF/GPS de fotografias quando possível, sem alterar ou destruir o original de prova sem uma política definida. Se for necessário preservar prova original, guardar original privado e criar uma cópia sanitizada para apresentação.
- Não confiar no MIME enviado pelo browser; validar conteúdo no backend ou através de processo de verificação.

Estes limites são decisões iniciais de produto, não limites impostos pelo R2.

## Better Auth

- Seguir o guia oficial React (Vite SPA) de Convex + Better Auth.
- Instalar versões compatíveis e fixar versões testadas de `convex`, `better-auth` e `@convex-dev/better-auth`.
- Activar email/password inicialmente; OAuth só quando o utilizador fornecer credenciais de fornecedor.
- Migrar as contas institucionais sem importar passwords em texto simples. Forçar redefinição de password quando hashes antigos não forem compatíveis.
- Mapear papéis e estado institucional no perfil Convex; validar autorização e aprovação nas funções backend.
- Não criar login para cidadãos comuns.

## Migração sem perda de dados

1. Fazer cópia exportável do estado Neon/JSON actual e registar contagens por entidade.
2. Criar schema e funções Convex em paralelo, sem desligar o sistema actual.
3. Criar importador idempotente com IDs de origem preservados e relatório de erros.
4. Migrar primeiro dados de negócio; migrar anexos Base64 para R2 em lotes, verificar hash/tamanho e substituir referências apenas após confirmação do upload.
5. Comparar contagens, IDs, relações, estados e amostras de conteúdo.
6. Testar autenticação, permissões, submissões anónimas, moderação, anexos e recuperação de falhas.
7. Só depois de aprovação e backup validado, alterar a aplicação para usar Convex em produção.
8. Manter plano de rollback até à validação final. Não eliminar Neon, JSON antigo nem dados antigos durante a fase de migração.

## Critérios de aceitação

- Um cidadão anónimo consegue submeter pedido e denúncia sem conta.
- Pode anexar até 3 ficheiros permitidos, incluindo vídeo de tamanho suportado.
- O upload não envia Base64 para Convex nem para o endpoint da aplicação.
- O bucket R2 permanece privado e credenciais R2 não aparecem no frontend, bundle, Git ou logs.
- Uma ONG pendente/rejeitada/suspensa não acede ao painel reservado.
- Administrador consegue aprovar ONG e moderar pedidos/anexos.
- Um cidadão não consegue ler anexos privados de terceiros.
- Dados de contacto e localização exacta não aparecem em respostas públicas.
- Build, lint, testes e verificações de permissões passam antes do deploy.
- Nenhuma migração destrutiva ocorre sem backup verificado e aprovação explícita.

## Bloqueios externos para activar os serviços

A implementação e os testes integrados exigem:
- Um projecto Convex criado e URL de deployment.
- Conta Cloudflare com bucket R2 criado.
- R2 Account ID, Access Key ID e Secret Access Key guardadas como secrets no ambiente backend/Cloudflare (nunca no Git).
- Domínios/URLs autorizados e variáveis de ambiente configuradas.
- Aprovação para executar migração real e, separadamente, publicar em produção.

## Referências oficiais

- Better Auth + Convex: https://labs.convex.dev/better-auth
- Guia React/Vite: https://labs.convex.dev/better-auth/framework-guides/react
- Cloudflare R2 uploads: https://developers.cloudflare.com/r2/objects/upload-objects/
- R2 presigned URLs: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
