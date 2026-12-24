import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { useChat } from '@ai-sdk/react';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { TrashBinTrashIcon } from '@solar-icons/react/linear/trash-bin-trash';
import { Plane2Icon } from '@solar-icons/react/bold/plane-2';
import { useScrollY } from '../hooks/useScrollY.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { useTapHandler } from '../hooks/useTapHandler.js';
import { fetchChatUsage } from '../api/itineraryApi.js';
import { getChat, retryChat, saveHistory, sendChatMessage, syncPendingReplies } from '../hooks/chatStore.js';
import { setChatScreenOpen } from '../hooks/chatStatus.js';
import { decideChatAction, useChatAction } from '../hooks/chatActions.js';
import ChatMessageContent from './ChatMessageContent.jsx';
import { FixedHeader, FloatingBar, IconButton, color, radius, space } from '../design-system/index.js';

// Tela do assistente de IA — aberta pelo botão flutuante do Roteiro (ver
// ChatFab.jsx). O servidor (api/_chat.js, via POST /api/itinerary?action=chat)
// já injeta o roteiro no prompt. A conversa em si vive em hooks/chatStore.js
// (continua chegando com esta tela fechada); aqui só se assiste a ela.
// Intervalo de atualização do contador de mensagens do dia (que soma o uso de
// todo mundo, não só deste aparelho).
const USAGE_POLL_MS = 8000;

const SUGGESTIONS = [
  'O que tem no roteiro de hoje?',
  'Quais dias são de parque?',
  'Onde vamos almoçar amanhã?',
];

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

// Quantas mensagens o assistente já recebeu hoje, de todos os aparelhos —
// busca ao abrir, a cada USAGE_POLL_MS (só com a aba visível) e sempre que o
// `refreshKey` muda (ex: terminou de enviar/receber uma mensagem daqui).
// Falha de rede só esconde o número, nunca atrapalha o chat.
function useChatUsage(refreshKey) {
  const [usage, setUsage] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      fetchChatUsage()
        .then((data) => !cancelled && setUsage(data))
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, USAGE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refreshKey]);

  return usage;
}

function Bubble({ role, children, rich }) {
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
          whiteSpace: rich ? 'normal' : 'pre-wrap',
          overflowWrap: 'anywhere',
        }}
      >
        {children}
      </div>
    </div>
  );
}

// Cartão de confirmação de uma ação que a IA PREPAROU (criar/editar/mover/
// apagar). A IA não grava nada: só o toque em "Confirmar" aplica (ver
// api/_chatTools.js). `output` é o resultado da ferramenta: { actionId, title, lines }.
function ActionButton({ label, onTap, variant }) {
  const tapHandlers = useTapHandler(onTap);
  const styles = {
    primary: { background: color.dark, color: color.white },
    danger: { background: color.danger, color: color.white },
    ghost: { background: color.bg, color: color.dark, border: `1px solid ${color.border}` },
  };
  return (
    <div
      {...tapHandlers}
      role="button"
      tabIndex={0}
      style={{
        flex: 1,
        height: 40,
        boxSizing: 'border-box',
        borderRadius: radius.chip,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 14,
        fontWeight: 800,
        cursor: 'pointer',
        ...styles[variant],
      }}
    >
      {label}
    </div>
  );
}

function ActionCard({ output }) {
  const state = useChatAction(output.actionId);
  const status = state?.status;
  const destructive = /^(Remover|Trocar)/.test(output.title);
  const decided = status === 'done' || status === 'cancelled' || status === 'failed' || status === 'expired';

  return (
    <div style={{ maxWidth: '88%', marginBottom: 10, padding: 14, borderRadius: radius.card, background: color.bg, border: `1px solid ${color.border}`, boxSizing: 'border-box' }}>
      <div style={{ color: color.muted, fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.3 }}>{output.title}</div>
      <div style={{ marginTop: 6 }}>
        {output.lines.map((line, i) => (
          <div key={i} style={{ color: color.dark, fontSize: 14, fontWeight: i === 0 ? 700 : 500, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
            {line}
          </div>
        ))}
      </div>

      {!decided && status !== 'running' && (
        <>
          {status === 'error' && <div style={{ marginTop: 8, color: color.danger, fontSize: 13, fontWeight: 600 }}>{state.message}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <ActionButton label="Cancelar" variant="ghost" onTap={() => decideChatAction(output.actionId, 'cancel')} />
            <ActionButton label={destructive ? output.title.split(' ')[0] : 'Confirmar'} variant={destructive ? 'danger' : 'primary'} onTap={() => decideChatAction(output.actionId, 'confirm')} />
          </div>
        </>
      )}
      {status === 'running' && <div style={{ marginTop: 12, color: color.muted, fontSize: 13.5, fontWeight: 700 }}>Aplicando...</div>}
      {status === 'done' && <div style={{ marginTop: 12, color: color.success, fontSize: 13.5, fontWeight: 800 }}>✓ {state.message || 'Feito'}</div>}
      {status === 'cancelled' && <div style={{ marginTop: 12, color: color.muted, fontSize: 13.5, fontWeight: 700 }}>Cancelado</div>}
      {(status === 'failed' || status === 'expired') && <div style={{ marginTop: 12, color: color.danger, fontSize: 13.5, fontWeight: 700 }}>{state.message}</div>}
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

  const { messages, setMessages, status, error, clearError } = useChat({ chat: getChat() });

  const busy = status === 'submitted' || status === 'streaming';
  const usage = useChatUsage(status);
  const canSend = input.trim().length > 0 && !busy;

  // Enquanto esta tela está aberta, uma resposta que chega não conta como
  // "não lida" no botão flutuante; ao abrir, qualquer pendência é zerada.
  useEffect(() => {
    setChatScreenOpen(true);
    syncPendingReplies();
    return () => setChatScreenOpen(false);
  }, []);

  // Mantém o fim da conversa visível conforme chegam mensagens/pedaços de resposta.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, status, error]);

  const send = (text) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    clearError();
    sendChatMessage(trimmed);
    setInput('');
  };

  const clearConversation = () => {
    setMessages([]);
    clearError();
    saveHistory([]);
  };

  const sendTap = useTapHandler(() => canSend && send(input));
  const retryTap = useTapHandler(() => {
    clearError();
    retryChat();
  });
  const errorText = friendlyError(error);
  const lastMessage = messages[messages.length - 1];
  // A resposta já começou a aparecer quando a última mensagem é do assistente
  // com texto — antes disso (status "submitted") mostra o "Pensando...".
  // Pergunta sem resposta (app fechado/recarregado no meio): oferece reenviar.
  const dangling = !busy && !error && lastMessage?.role === 'user';
  const showThinking = busy && !(lastMessage?.role === 'assistant' && messageText(lastMessage));

  return (
    <div ref={anchorRef} style={{ position: 'relative', width: '100%', minHeight: '100dvh', background: color.bg, boxSizing: 'border-box' }}>
      <FixedHeader
        headerRef={headerRef}
        scrollY={scrollY}
        title={
          <>
            Assistente Mágico
            {usage && (
              <span style={{ marginLeft: 8, color: color.faint, fontSize: 11, fontWeight: 600 }}>
                {usage.count}/{usage.limit} hoje
              </span>
            )}
          </>
        }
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
          // O texto da IA vem antes dos cartões de ação da mesma mensagem
          // ("Preparei isso, confirme no botão" fica acima do botão, não abaixo).
          const texts = message.parts
            .map((part, index) => ({ part, index }))
            .filter(({ part }) => part.type === 'text' && part.text?.trim());
          const actions = message.parts
            .map((part, index) => ({ part, index }))
            .filter(({ part }) => part.type?.startsWith('tool-') && part.state === 'output-available' && part.output?.pending);
          return (
            <div key={message.id}>
              {texts.map(({ part, index }) =>
                message.role === 'assistant' ? (
                  <ChatMessageContent key={index} text={part.text} Bubble={Bubble} />
                ) : (
                  <Bubble key={index} role={message.role}>
                    {part.text}
                  </Bubble>
                )
              )}
              {actions.map(({ part, index }) => (
                <ActionCard key={index} output={part.output} />
              ))}
            </div>
          );
        })}

        {showThinking && (
          <Bubble role="assistant">
            <span style={{ color: color.muted }}>Pensando...</span>
          </Bubble>
        )}

        {dangling && (
          <div style={{ marginBottom: 10, padding: '10px 14px', borderRadius: radius.card, background: color.surfaceMuted, border: `1px solid ${color.border}` }}>
            <div style={{ color: color.muted, fontSize: 13.5, fontWeight: 600, lineHeight: 1.4 }}>A resposta não chegou.</div>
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
        {/* textarea de uma linha, não input: o iOS trata input solto como campo
            de formulário e oferece preenchimento automático acima do teclado. */}
        <textarea
          rows={1}
          wrap="off"
          autoComplete="off"
          value={input}
          onChange={(e) => setInput(e.target.value.replace(/[\r\n]+/g, ' '))}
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
            boxSizing: 'border-box',
            padding: '11px 0',
            lineHeight: '22px',
            resize: 'none',
            overflow: 'hidden',
            whiteSpace: 'pre',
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
          <Plane2Icon size={20} color={canSend ? color.white : color.faintIcon} />
        </div>
      </FloatingBar>
    </div>
  );
}
