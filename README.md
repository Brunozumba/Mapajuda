# Mapa Solidário África 🌍🤝

> **"Quem precisa encontra. Quem pode ajudar chega mais perto."**

Plataforma humanitária digital georreferenciada de combate à fome e segurança alimentar em África. Liga com segurança famílias vulneráveis, doadores, cozinhas comunitárias, empresas com excedentes comerciais e voluntários certificados com privacidade de ponta a ponta (*Privacy by Design*).

---

## 🚀 Funcionalidades Principais

1. **Mapa Interativo Georreferenciado**:
   - Camadas ativas: Pedidos de Apoio (coordenadas aproximadas para proteger vulneráveis), Organizações Verificadas, Excedentes Comerciais, Pontos de Distribuição ("Onde encontrar alimentos") e Campanhas.
   - Filtros dinâmicos por província, município, categoria alimentar, urgência e raio de proximidade.
   - Suporte a geolocalização do utilizador ("Usar Minha Localização").

2. **Wizard Acessível de Pedidos de Apoio**:
   - 7 passos simplificados para baixa literacia digital.
   - Detalhamento de agregados (crianças, idosos, adultos).
   - Nomes seguros ("Família #1042", "Maria A.") e consentimento explícito.
   - Contactos e morada protegidos contra raspagem pública.

3. **Resgate de Excedente Alimentar (Supermercados, Padarias, Restaurantes)**:
   - Publicação rápida de refeições e bens em bom estado.
   - Alertas de validade e controlo de cadeia de frio.
   - Reserva direta por organizações sociais certificadas.

4. **Motor Inteligente de Correspondência (Matching Engine)**:
   - Algoritmo de proximidade baseado na fórmula Haversine / PostGIS.
   - Sugestões automáticas cruzando necessidade com ONGs, excedentes e voluntários num raio configurável.

5. **Pontos de Distribuição Comunitária**:
   - Indicador de "Aberto Agora" e "Distribuição Hoje".
   - Horários, tipologia de apoio e instruções de acesso digno.

6. **Campanhas e Sistema de Doações**:
   - Metas financeiras e de cabazes com barra de progresso em tempo real.
   - Suporte a **Multicaixa Express**, **Referência Multicaixa**, Transferência Bancária e gateway internacional.

7. **Verificação Institucional KYC**:
   - Auditoria documental para concessão do selo "Organização Verificada".
   - Storage privado para estatutos e certidões governamentais.

8. **Voluntariado e Missões de Terreno**:
   - Gestão de disponibilidade, veículos e tarefas (recolha, triagem, distribuição).

9. **Painéis de Gestão Especializados**:
   - **Administrador & Super Administrador**: KPIs nacionais, moderação, auditoria, países e CMS.
   - **Organização Social**: Gestão de beneficiários, campanhas e voluntários.
   - **Doador**: Histórico de contribuições e recibos de impacto.
   - **Beneficiário**: Acompanhamento de pedidos e centros mais próximos.

10. **Internacionalização e Moedas**:
    - Suporte a Português, Inglês, Francês e Swahili.
    - Moedas africanas (AOA, MZN, CVE, KES, NGN, ZAR, etc.).

---

## 🛠️ Stack Tecnológico

- **Frontend**: React 19, TypeScript, Tailwind CSS, Motion.
- **Cartografia**: Leaflet & OpenStreetMap / CARTO Tiles (zero dependência de chaves de API para rodar de imediato).
- **Backend / Database**: PostgreSQL + PostGIS (ver ficheiro `schema.sql`) com Row Level Security (RLS) completo.
- **PWA**: Suporte a Web App Manifest e cache offline para conexões instáveis.

---

## 📦 Como Executar Localmente

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento
npm run dev

# 3. Compilar para produção
npm run build
```

---

## 🔐 Base de dados Neon PostgreSQL

O backend actual utiliza Neon PostgreSQL através de `@neondatabase/serverless`. A persistência operacional da aplicação é guardada em `mapajuda_app_state` (JSONB), criada automaticamente pelo backend quando `NEON_DATABASE_URL` ou `DATABASE_URL` está configurada. A estrutura relacional documentada em `schema.sql` é uma referência legada e não deve ser confundida com o esquema que a aplicação inicializa actualmente.

### Ambientes separados

- **Production** — projecto Neon `Mapajuda` (`cold-voice-77058281`): reservado aos dados reais.
- **Development** — projecto Neon `MapaAjuda-Development` (`summer-union-33195848`): testes e desenvolvimento.
- O workflow de Pull Requests cria branches temporárias apenas no projecto Development. Nunca utiliza o identificador nem as credenciais de Production.

### Variáveis de ambiente

Configura `NEON_DATABASE_URL` (preferencial) ou `DATABASE_URL` com a connection string PostgreSQL do ambiente correspondente. Nunca coloques connection strings, passwords ou API keys no código ou no Git. Consulta `.github/NEON_DEVELOPMENT_SETUP.md` para a configuração segura do GitHub Actions.

**Importante:** não apontar ambientes de teste para Production. O backend tem um fallback local em ficheiro JSON quando não existe uma connection string; esse fallback não deve ser usado como persistência de produção.
