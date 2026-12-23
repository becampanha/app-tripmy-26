-- Catálogo de lugares (restaurantes, lojas, parques, mercados)
CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,               -- place_id do Google, ou "xlsx-<slug>" para fallback
  name TEXT NOT NULL,
  category TEXT NOT NULL,            -- Restaurante | Mercado | Loja | Parque | Hotel | Aeroporto | Outro
  subcategory TEXT,                  -- opcional; lista de opções varia por category (ex: área/zona para Restaurante)
  tag TEXT,                          -- ex: "🍕 Pizza"
  address TEXT,
  rating REAL,
  google_maps_uri TEXT,
  photo TEXT,                        -- caminho da foto de fachada
  dish_photos JSONB DEFAULT '[]',    -- array de caminhos de fotos de prato/produto
  cost REAL,
  hours TEXT,
  -- Horário estruturado por dia da semana, substituindo gradualmente o
  -- campo `hours` (texto livre) acima — mantido lado a lado por enquanto
  -- pra não quebrar lugares antigos sem esse dado. Formato:
  -- { mon: [{open:"11:00", close:"22:00"}], tue: [...], ..., sun: [...] }
  -- Array vazio = fechado nesse dia. Mais de um período no mesmo dia cobre
  -- casos tipo almoço/jantar separados (ex: fecha 14h-18h no meio-tarde).
  -- chave ausente (lugar nunca editado com o novo formato) é tratada igual
  -- a array vazio em todo o código que lê isso.
  hours_schedule JSONB,
  distance_from_hotel REAL,
  menu_label TEXT,
  review_label TEXT,
  recommendation TEXT,
  menu_uri TEXT,                     -- link do cardápio/site do restaurante (só exibido pra category='Restaurante')
  favorite BOOLEAN NOT NULL DEFAULT false,  -- marcado como favorito pelo usuário (coraçãozinho no card/detalhe)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Dias do roteiro
CREATE TABLE IF NOT EXISTS days (
  id SERIAL PRIMARY KEY,
  date TEXT NOT NULL,                -- "25/12"
  weekday TEXT NOT NULL,             -- "Sex"
  theme TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

-- Itens/atividades de cada dia
CREATE TABLE IF NOT EXISTS activities (
  id SERIAL PRIMARY KEY,
  day_id INTEGER NOT NULL REFERENCES days(id) ON DELETE CASCADE,
  time TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  address TEXT,                      -- endereço verificado, texto livre (legado)
  place_id TEXT REFERENCES places(id) ON DELETE SET NULL,  -- vínculo opcional a um lugar do catálogo
  attraction_id INTEGER REFERENCES attractions(id) ON DELETE SET NULL,  -- vínculo opcional a uma atração (mutuamente exclusivo com place_id — nunca os dois ao mesmo tempo, aplicado pela API)
  photo TEXT,                        -- imagem própria do item (URL do Blob); tem prioridade sobre a foto do lugar/atração vinculado
  icon TEXT,                         -- chave do ícone ao lado do título (src/data/activityIcons.js), opcional
  sort_order INTEGER NOT NULL,
  -- 'simple' = atividade normal (comportamento de sempre, sem mudança).
  -- 'itinerary' = card "Roteiro": mini-roteiro dentro do dia, com horário e
  -- local guarda-chuva opcionais (place_id/attraction_id acima), agrupando
  -- subitens (type='itinerary_item') via parent_activity_id.
  -- 'itinerary_item' = subitem de um card 'itinerary' — sempre time='',
  -- sort_order relativo só aos irmãos do mesmo parent_activity_id (não ao
  -- dia inteiro), place_id/attraction_id opcionais (igual a uma atividade
  -- simples). Um card 'itinerary' nunca tem parent_activity_id preenchido
  -- (sem aninhamento de 2 níveis); validado na API, não via CHECK no banco.
  type TEXT NOT NULL DEFAULT 'simple',
  parent_activity_id INTEGER REFERENCES activities(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_activities_day_id ON activities(day_id);
CREATE INDEX IF NOT EXISTS idx_activities_place_id ON activities(place_id);
CREATE INDEX IF NOT EXISTS idx_activities_attraction_id ON activities(attraction_id);
CREATE INDEX IF NOT EXISTS idx_activities_parent_activity_id ON activities(parent_activity_id);
CREATE INDEX IF NOT EXISTS idx_places_category ON places(category);

-- Recomendações publicadas por usuários, opcionalmente vinculadas a um lugar
-- (tipo "postagem"). title/author foram removidos da UI numa sessão, depois
-- trazidos de volta numa seguinte — mantidos nullable pra não quebrar
-- registros antigos. place_id também é nullable (dica "solta", sem lugar) e
-- description também (uma dica pode trazer só título e/ou autor) — mas pelo
-- menos um dos três (title/author/description) é exigido pela API.
CREATE TABLE IF NOT EXISTS place_recommendations (
  id SERIAL PRIMARY KEY,
  place_id TEXT REFERENCES places(id) ON DELETE CASCADE,
  title TEXT,
  author TEXT,
  description TEXT,
  photo TEXT,
  category TEXT NOT NULL DEFAULT 'Outro',  -- Comida | Compras | Passeios | Transporte | Hospedagem | Outro — vira aba de filtro em Dicas
  youtube_video_id TEXT,              -- só o ID de 11 caracteres (não o link completo) — mesmo padrão de attractions.youtube_video_id
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Catálogo de atrações (ver tabela `attractions`, criada fora deste arquivo
-- na sessão original de importação da planilha — schema documentado aqui
-- por consistência: park_id, park_name, park_emoji, park_sort_order, area,
-- area_sort_order, name, sort_order, required, type, duration, queue_time,
-- best_time, restrictions, parent_swap, intensity, photo, youtube_video_id —
-- esse último cadastrado manualmente por atração, link de um vídeo mostrando
-- como é a atração na prática, exibido como player embutido na tela de
-- detalhe).

-- Resumo de estratégia de visita por parque (rope drop/ordem sugerida),
-- escrito manualmente, cruzando as atrações marcadas required=true de cada
-- parque com como esses parques de fato funcionam na prática.
-- `route`: a mesma ordem sugerida, como array JSON de nomes de atração
-- (precisam bater com attractions.name) — usado para traçar a rota no mapa.
CREATE TABLE IF NOT EXISTS park_strategies (
  park_id TEXT PRIMARY KEY,
  summary TEXT NOT NULL,
  route JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_place_recommendations_place_id ON place_recommendations(place_id);

-- Opções de "área" (subcategoria geográfica) disponíveis por categoria de
-- lugar, editável na tela Configurações > Áreas de lugares — substitui a
-- lista antes hardcoded em src/data/subcategories.js. Cada categoria tem sua
-- própria lista independente (editar/remover uma área de "Outlets" não afeta
-- "Restaurante"), mesmo que o seed inicial duplique os mesmos nomes em várias
-- categorias. `position` define a ordem de exibição nas abas/filtros.
-- `places.subcategory` guarda o NOME da área (texto livre, não FK) — ver
-- api/places/index.js (?resource=areas) para o CRUD, que bloqueia remover uma
-- área em uso e propaga renomeação para places.subcategory em cascata.
CREATE TABLE IF NOT EXISTS place_areas (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (category, name)
);

CREATE INDEX IF NOT EXISTS idx_place_areas_category ON place_areas(category);

-- Lista de compras de cada viajante (ver TRAVELERS em TravelersScreen.jsx —
-- não é uma tabela própria, a lista de nomes é fixa no front). `traveler` é
-- o nome do viajante dono do item (texto livre, mas sempre um dos nomes
-- fixos na prática) — não existe conceito de "dono" com permissão: qualquer
-- pessoa pode navegar e editar a lista de qualquer viajante (ver conversa
-- de design da feature). `category` é uma das categorias fixas (Vestuário,
-- Eletrônicos, Brinquedos, Beleza, Casa, Outros).
-- link_image: URL da og:image extraída da página do link (ver action
-- fetchLinkImage em api/shopping.js) — só usada como foto do card quando
-- `photo` (upload manual) está vazio E use_link_image é true. Foto manual
-- sempre tem prioridade sobre a imagem do link.
CREATE TABLE IF NOT EXISTS shopping_items (
  id SERIAL PRIMARY KEY,
  traveler TEXT NOT NULL,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT,
  link TEXT,
  price REAL,
  quantity INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  photo TEXT,
  link_image TEXT,
  use_link_image BOOLEAN NOT NULL DEFAULT false,
  purchased BOOLEAN NOT NULL DEFAULT false,
  place_id TEXT REFERENCES places(id) ON DELETE SET NULL, -- local de compra (opcional)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Abas de categoria adicionadas manualmente em Compras (botão "+"), mesmo
-- sem item ainda. Categorias com item aparecem como aba de qualquer forma.
CREATE TABLE IF NOT EXISTS shopping_tabs (
  traveler TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY (traveler, category)
);

-- Ordem das categorias escolhida pelo viajante (arrastar na gestão de abas).
CREATE TABLE IF NOT EXISTS shopping_tab_order (
  traveler TEXT PRIMARY KEY,
  categories TEXT[] NOT NULL
);

-- Saldo em dólar de cada viajante (card "Saldo" no Resumo de Compras).
CREATE TABLE IF NOT EXISTS shopping_balances (
  traveler TEXT PRIMARY KEY,
  balance REAL,        -- saldo de compras
  food_balance REAL    -- saldo de alimentação
);

CREATE INDEX IF NOT EXISTS idx_shopping_items_traveler ON shopping_items(traveler);

-- Inscrições de Web Push (uma por navegador/dispositivo instalado como PWA).
-- `endpoint` já é o identificador único de cada inscrição (gerado pelo
-- push service do navegador) — chave primária natural, sem precisar de id
-- próprio; reinscrever o mesmo endpoint (ex: trocou as chaves) sobrescreve
-- via ON CONFLICT em vez de duplicar.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Última cotação conhecida (ex: 'USD-BRL'), salva pelo servidor pra tela de
-- Compras nunca ficar sem valor em real se a API de câmbio falhar. A própria
-- api/weather.js cria a tabela se não existir; fica aqui só como documentação.
CREATE TABLE IF NOT EXISTS exchange_rates (
  pair TEXT PRIMARY KEY,
  rate NUMERIC NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Assistente de IA: respostas guardadas quando o app estava fora de vista
-- (entregues e apagadas na volta, ver handleChatReplies em api/_chat.js) e a
-- "presença" do aparelho (chat aberto/visível). As tabelas, junto com
-- chat_usage, são criadas sob demanda pela própria api/_chat.js; ficam aqui
-- só como documentação.
CREATE TABLE IF NOT EXISTS chat_replies (
  message_id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_presence (
  device_id TEXT PRIMARY KEY,
  chat_open BOOLEAN NOT NULL DEFAULT false,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Assistente de IA: propostas de ação (criar/editar/mover/apagar) que ficam
-- pendentes até o usuário tocar em "Confirmar" no app (ver api/_chatTools.js).
-- Também criada sob demanda; aqui só como documentação.
CREATE TABLE IF NOT EXISTS chat_actions (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload JSONB NOT NULL,
  title TEXT NOT NULL,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | running | done | cancelled | failed
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Medidas de cada viajante (tela Mais > Medidas): uma linha por campo, com o
-- valor no padrão brasileiro (br) e no americano (us). Criada sob demanda por
-- api/_measurements.js. Chaves especiais: __category (masculino|feminino|
-- infantil, em br) e __notes (observação livre).
CREATE TABLE IF NOT EXISTS measurements (
  traveler TEXT NOT NULL,
  key TEXT NOT NULL,
  br TEXT NOT NULL DEFAULT '',
  us TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (traveler, key)
);
