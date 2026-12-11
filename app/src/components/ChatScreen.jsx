import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { TrashBinTrashIcon } from '@solar-icons/react/linear/trash-bin-trash';
import { ArrowUpIcon } from '@solar-icons/react/bold/arrow-up';
import { useScrollY } from '../hooks/useScrollY.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { useTapHandler } from '../hooks/useTapHandler.js';
import { FixedHeader, FloatingBar, IconButton, color, radius, space } from '../design-system/index.js';

// Tela do assistente de IA — aberta pelo botão flutuante do Roteiro (ver
// ChatFab.jsx). O servidor (api/_chat.js, via POST /api/itinerary?action=chat)
// já injeta o roteiro no prompt; aqui só existe a conversa.
const CHAT_ENDPOINT = '/api/itinerary?action=chat';
const HISTORY_KEY = 'chat:history:v1';
const MAX_SAVED_MESSAGES = 30;

const SUGGESTIONS = [
  'O que tem no roteiro de hoje?',
  'Quais dias são de parque?',
  'Onde vamos almoçar amanhã?',
];

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(messages) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-MAX_SAVED_MESSAGES)));
  } catch {
    // localStorage indisponível/cheio — a conversa só não sobrevive a recarregar.
  }
}

function messageText(message) {
  return message.parts
    .filter((p) => p.type === 'text')
    .map((p) => p.text)
    .join('');
}

// Erro de rede/HTTP chega como texto cru da resposta (um JSON do servidor,
// ver api/_chat.js); erro durante o stream chega como a própria mensagem.
function friendlyError(error) {
  if (!error) return null;
  try {
    const parsed = JSON.parse(error.message);
    if (parsed?.message) return parsed.message;
  } catch {
    // não era JSON
  }
  if (/failed to fetch|networkerror|load failed/i.test(error.message || '')) {
    return 'Sem conexão. Verifique a internet e tente de novo.';
  }
  return error.message || 'O assistente não conseguiu responder agora. Tente de novo em instantes.';
}

function Bubble({ role, children }) {
  const isUser = role === 'user';
  return (
    <div style={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
      <div
        style={{
          maxWidth: '84%',
          padding: '10px 14px',
          borderRadius: radius.card,
          background: isUser ? color.dark : color.surfaceMuted,
          color: isUser ? color.white : color.dark,
          fontSize: 14.5,
          fontWeight: 500,
          lineHeight: 1.4,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function SuggestionChip({ text, onSend }) {
  const tapHandlers = useTapHandler(() => onSend(text));
  return (
    <div
      {...tapHandlers}
      role="button"
      tabIndex={0}
      style={{
        padding: '9px 14px',
        borderRadius: radius.chip,
        background: color.surfaceMuted,
        color: color.dark,
        fontSize: 13.5,
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      {text}
    </div>
  );
}

export default function ChatScreen() {
  const navigate = useNavigate();
  const { scrollY, anchorRef } = useScrollY();
  const { ref: headerRef, height: headerHeight } = useElementHeight();
  const endRef = useRef(null);
  const [input, setInput] = useState('');
  const [initialMessages] = useState(loadHistory);

  const { messages, sendMessage, setMessages, regenerate, status, error, clearError } = useChat({
    messages: initialMessages,
    transport: new DefaultChatTransport({ api: CHAT_ENDPOINT }),
  });

  const busy = status === 'submitted' || status === 'streaming';
  const canSend = input.trim().length > 0 && !busy;

  // Só grava a conversa quando a resposta terminou (não a cada pedaço do stream).
  useEffect(() => {
    if (status === 'ready') saveHistory(messages);
  }, [messages, status]);

  // Mantém o fim da conversa visível conforme chegam mensagens/pedaços de resposta.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, status, error]);

  const send = (text) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    clearError();
    sendMessage({ text: trimmed });
    setInput('');
  };

  const clearConversation = () => {
    setMessages([]);
    clearError();
    saveHistory([]);
  };

  const sendTap = useTapHandler(() => canSend && send(input));
  const retryTap = useTapHandler(() => regenerate());
  const errorText = friendlyError(error);
  const lastMessage = messages[messages.length - 1];
  // A resposta já começou a aparecer quando a última mensagem é do assistente
  // com texto — antes disso (status "submitted") mostra o "Pensando...".
  const showThinking = busy && !(lastMessage?.role === 'assistant' && messageText(lastMessage));

  return (
    <div ref={anchorRef} style={{ position: 'relative', width: '100%', minHeight: '100dvh', background: color.bg, boxSizing: 'border-box' }}>
      <FixedHeader
        headerRef={headerRef}
        scrollY={scrollY}
        title="Assistente"
        titleSize="compact"
        left={<IconButton icon={CloseIcon} size={38} iconSize={20} onClick={() => navigate(-1)} style={{ borderRadius: 13 }} />}
        right={messages.length > 0 && !busy && <IconButton icon={TrashBinTrashIcon} size={38} iconSize={17} onClick={clearConversation} style={{ borderRadius: 13 }} />}
      />

      <div style={{ marginTop: headerHeight + 18, boxSizing: 'border-box', padding: `0 ${space.screenGutter}px 130px` }}>
        {messages.length === 0 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.25 }}>
            <div style={{ color: color.dark, fontSize: 17, fontWeight: 800, marginTop: 8 }}>Pergunte sobre a viagem</div>
            <div style={{ color: color.muted, fontSize: 14, fontWeight: 500, lineHeight: 1.4, marginTop: 6 }}>
              Eu conheço o roteiro: dias, horários, lugares e atrações. Posso ajudar a decidir o que fazer e a tirar dúvidas.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
              {SUGGESTIONS.map((s) => (
                <SuggestionChip key={s} text={s} onSend={send} />
              ))}
            </div>
          </motion.div>
        )}

        {messages.map((message) => {
          const text = messageText(message);
          if (!text) return null;
          return (
            <Bubble key={message.id} role={message.role}>
              {text}
            </Bubble>
          );
        })}

        {showThinking && (
          <Bubble role="assistant">
            <span style={{ color: color.muted }}>Pensando...</span>
          </Bubble>
        )}

        {errorText && !busy && (
          <div style={{ marginBottom: 10, padding: '10px 14px', borderRadius: radius.card, background: color.surfaceMuted, border: `1px solid ${color.border}` }}>
            <div style={{ color: color.danger, fontSize: 13.5, fontWeight: 600, lineHeight: 1.4 }}>{errorText}</div>
            <div
              {...retryTap}
              role="button"
              tabIndex={0}
              style={{ display: 'inline-block', marginTop: 8, color: color.dark, fontSize: 13, fontWeight: 800, cursor: 'pointer' }}
            >
              Tentar de novo
            </div>
          </div>
        )}

        <div ref={endRef} style={{ scrollMarginBottom: 110 }} />
      </div>

      <FloatingBar padding="6px 6px 6px 18px" style={{ gap: 8 }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) send(input);
            }
          }}
          placeholder="Pergunte sobre o roteiro"
          maxLength={500}
          enterKeyHint="send"
          style={{
            flex: 1,
            minWidth: 0,
            height: 44,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: color.dark,
            fontFamily: 'inherit',
            fontWeight: 600,
          }}
        />
        <div
          {...sendTap}
          role="button"
          tabIndex={0}
          aria-label="Enviar"
          style={{
            flex: 'none',
            width: 44,
            height: 44,
            borderRadius: 22,
            background: canSend ? color.dark : color.surfaceMuted,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: canSend ? 'pointer' : 'default',
            transition: 'background 0.15s',
          }}
        >
          <ArrowUpIcon size={20} color={canSend ? color.white : color.faintIcon} />
        </div>
      </FloatingBar>
    </div>
  );
}
