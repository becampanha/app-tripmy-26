import { Fragment, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AttractionCard from './AttractionCard.jsx';
import PlaceCard from './PlaceCard.jsx';
import { useAttractionsData } from '../hooks/useAttractionsData.js';
import { fetchPlaces } from '../api/itineraryApi.js';
import { color, radius } from '../design-system/index.js';
import { findMentions } from '../utils/chatMentions.js';

// Conteúdo de uma resposta do assistente: um mini renderizador de markdown
// (negrito, itálico, links, listas, parágrafos) + cards de atrações e lugares.
// O modelo escreve o card como um código sozinho numa linha — [[atracao:12]]
// ou [[lugar:5]] (ver as instruções em api/_chat.js) — e aqui o código vira o
// mesmo card das telas de Atrações e Lugares, que abre o detalhe ao tocar.
// Lugar ou atração citado só pelo nome também ganha card, no fim da resposta
// (ver utils/chatMentions.js).

// O id de atração é numérico, mas o de lugar é texto (place_id do Google, ex:
// "ChIJT1L41zt_3YgRnmUJq_t_FCE", ou "xlsx-<slug>") — por isso não é só \d+.
const CARD_TOKEN = /\[\[(atracao|lugar):([A-Za-z0-9_-]+)\]\]/g;
const MAX_CARDS = 3;

// ---- Inline ----------------------------------------------------------------

// **negrito**, *itálico*, [texto](https://link) e links soltos. O que não casa
// com nada continua texto puro (nunca se perde caractere).
const INLINE = /(\*\*([^*]+?)\*\*|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)]+))/g;

function renderInline(text, keyPrefix = '') {
  const out = [];
  let last = 0;
  let match;
  // Uma cópia da expressão por chamada: ela é recursiva (negrito dentro de
  // negrito/itálico) e uma regex /g compartilhada guarda a posição (lastIndex)
  // dentro dela — a chamada de dentro zerava a posição da de fora, que voltava
  // ao início e achava o mesmo negrito pra sempre (a tela travava).
  const re = new RegExp(INLINE.source, 'g');
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const key = `${keyPrefix}${match.index}`;
    if (match[2] != null) out.push(<strong key={key} style={{ fontWeight: 800 }}>{renderInline(match[2], `${key}-`)}</strong>);
    else if (match[3] != null) out.push(<em key={key}>{renderInline(match[3], `${key}-`)}</em>);
    else {
      const href = match[5] || match[6];
      out.push(
        <a key={key} href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>
          {match[4] || href}
        </a>
      );
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// ---- Blocos ----------------------------------------------------------------

const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;

// Transforma o texto em blocos: parágrafos, listas e cards, na ordem em que
// aparecem. Enquanto a resposta ainda está chegando, um código de card
// incompleto no fim ("[[atrac") é escondido pra não piscar na tela.
export function parseMessage(rawText) {
  const text = rawText.replace(/\[\[[^\]]*$/, '').replace(/\[$/, '');
  const blocks = [];
  let paragraph = [];
  let list = null;
  let cards = 0;
  const seen = new Set();

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'p', lines: paragraph });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const rawLine of text.split('\n')) {
    // Cards: tira os códigos da linha e guarda; o card entra depois da linha.
    const found = [];
    const line = rawLine.replace(CARD_TOKEN, (_, kind, id) => {
      found.push({ kind, id });
      return '';
    });

    const bullet = line.match(BULLET);
    const ordered = !bullet && line.match(ORDERED);
    if (bullet || ordered) {
      flushParagraph();
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push((bullet || ordered)[1].trim());
    } else if (line.trim() === '') {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line.trim());
    }

    if (found.length) {
      flushParagraph();
      flushList();
      for (const card of found) {
        const key = `${card.kind}:${card.id}`;
        if (seen.has(key) || cards >= MAX_CARDS) continue;
        seen.add(key);
        cards += 1;
        blocks.push({ type: 'card', ...card });
      }
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}

// ---- Cards -----------------------------------------------------------------

const CARD_HEIGHT = 150;

function CardShell({ children }) {
  return <div style={{ width: '88%', maxWidth: 360, marginBottom: 10 }}>{children}</div>;
}

function CardSkeleton() {
  return (
    <CardShell>
      <div style={{ height: CARD_HEIGHT, borderRadius: radius.cardPhoto, background: color.surfaceMuted, animation: 'image-pulse 1.4s ease-in-out infinite' }} />
    </CardShell>
  );
}

function AttractionChatCard({ id }) {
  const { parks, loading } = useAttractionsData();
  let found = null;
  for (const park of parks) {
    for (const area of park.areas || []) {
      const hit = (area.attractions || []).find((a) => String(a.id) === String(id));
      if (hit) found = hit;
    }
  }
  if (!found) return loading ? <CardSkeleton /> : null;
  return (
    <CardShell>
      <AttractionCard attraction={found} style={{ height: CARD_HEIGHT, marginBottom: 0 }} />
    </CardShell>
  );
}

// Lista de lugares buscada uma vez e reaproveitada pelos cards da conversa.
let placesPromise = null;
let placesFetchedAt = 0;
function loadPlaces() {
  if (!placesPromise || Date.now() - placesFetchedAt > 60000) {
    placesFetchedAt = Date.now();
    placesPromise = fetchPlaces().catch(() => {
      placesPromise = null;
      return [];
    });
  }
  return placesPromise;
}

function usePlaces() {
  const [places, setPlaces] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadPlaces().then((data) => !cancelled && setPlaces(data));
    return () => {
      cancelled = true;
    };
  }, []);

  return places;
}

function PlaceChatCard({ id }) {
  const navigate = useNavigate();
  const places = usePlaces();

  if (!places) return <CardSkeleton />;
  const place = places.find((p) => String(p.id) === String(id));
  if (!place) return null;
  return (
    <CardShell>
      <PlaceCard place={place} onAction={() => navigate(`/lugares/${place.id}`)} style={{ height: CARD_HEIGHT, marginBottom: 0 }} />
    </CardShell>
  );
}

// Cards dos itens citados pelo nome que ainda não têm card, até o teto.
function useMentionCards(text, blocks) {
  const places = usePlaces();
  const { parks } = useAttractionsData();
  const catalog = [
    ...(places || []).map((p) => ({ kind: 'lugar', id: String(p.id), name: p.name, isPark: p.category === 'Parque' })),
    ...parks.flatMap((park) => (park.areas || []).flatMap((area) => (area.attractions || []).map((a) => ({ kind: 'atracao', id: String(a.id), name: a.name })))),
  ];
  const shown = blocks.filter((b) => b.type === 'card');
  const isShown = (item) => shown.some((c) => c.kind === item.kind && c.id === item.id);
  const shownNames = new Set(catalog.filter(isShown).map((item) => item.name));
  return findMentions(text, catalog)
    .filter((item) => !isShown(item) && !shownNames.has(item.name))
    .filter((item, i, all) => all.findIndex((o) => o.name === item.name) === i)
    .slice(0, Math.max(0, MAX_CARDS - shown.length))
    .map(({ kind, id }) => ({ type: 'card', kind, id }));
}

// ---- Texto -----------------------------------------------------------------

const textStyles = {
  p: { margin: '0 0 8px' },
  list: { margin: '0 0 8px', paddingLeft: 20 },
  item: { margin: '0 0 3px', paddingLeft: 2 },
};

function TextBlocks({ blocks }) {
  return blocks.map((block, i) => {
    const last = i === blocks.length - 1;
    const spacing = last ? { marginBottom: 0 } : null;
    if (block.type === 'p') {
      return (
        <p key={i} style={{ ...textStyles.p, ...spacing }}>
          {block.lines.map((line, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {renderInline(line, `${i}-${j}-`)}
            </Fragment>
          ))}
        </p>
      );
    }
    const Tag = block.type;
    return (
      <Tag key={i} style={{ ...textStyles.list, ...spacing }}>
        {block.items.map((item, j) => (
          <li key={j} style={{ ...textStyles.item, ...(j === block.items.length - 1 ? { marginBottom: 0 } : null) }}>
            {renderInline(item, `${i}-${j}-`)}
          </li>
        ))}
      </Tag>
    );
  });
}

// `Bubble` é o balão do ChatScreen (recebido por prop pra não importar a tela
// aqui): o texto fica dentro dele e os cards, soltos, logo abaixo do trecho
// de texto a que pertencem.
export default function ChatMessageContent({ text, Bubble }) {
  const blocks = parseMessage(text);
  const mentions = useMentionCards(text, blocks);
  const groups = [];
  for (const block of [...blocks, ...mentions]) {
    const group = groups[groups.length - 1];
    if (block.type === 'card') groups.push({ card: block });
    else if (group && !group.card) group.blocks.push(block);
    else groups.push({ blocks: [block] });
  }
  return groups.map((group, i) =>
    group.card ? (
      group.card.kind === 'atracao' ? <AttractionChatCard key={i} id={group.card.id} /> : <PlaceChatCard key={i} id={group.card.id} />
    ) : (
      <Bubble key={i} role="assistant" rich>
        <TextBlocks blocks={group.blocks} />
      </Bubble>
    )
  );
}
