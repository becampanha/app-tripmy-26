import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { StarsIcon } from '@solar-icons/react/bold/stars';
import { color, radius, shellMaxWidth } from '../design-system/index.js';
import { useChatIndicator } from '../hooks/chatStatus.js';
import { useIsFullscreenOverlayOpen } from '../hooks/useEditingState.js';
import { useTapHandler } from '../hooks/useTapHandler.js';

// Rolagem (px) acima da qual o botão deixa de mostrar o texto, e quanto
// precisa subir pra ele voltar a mostrar.
const COLLAPSE_AFTER = 80;
const EXPAND_ON_SCROLL_UP = 14;

// Botão flutuante do assistente de IA (tela /chat), no formato "estendido":
// ícone + "Pergunte" no topo da tela e só o ícone depois que o usuário rola
// pra baixo (volta a mostrar o texto ao rolar pra cima). Mostra o andamento
// da conversa mesmo com o chat fechado (ver hooks/chatStatus.js): pulsa
// enquanto a IA está pensando e ganha uma bolinha vermelha quando chegou uma
// resposta que o usuário ainda não viu (some ao abrir o chat).
// Fica acima da tab bar, alinhado à direita da mesma largura dela (mesma
// geometria do FloatingBar: left 50% + largura limitada ao shell). O contêiner
// ocupa a largura toda mas não captura toques (pointerEvents none) — só o
// botão em si captura. z-index 19: acima do conteúdo, abaixo da tab bar/
// EditActionBar (20). Some sozinho com qualquer overlay em tela cheia aberto
// (foto, vídeo), como a tab bar. O sumiço durante edição do Roteiro e com o
// mapa aberto é controlado por quem o renderiza (ver ScheduleScreen).
export default function ChatFab({ onClick, scrollY = 0 }) {
  const isOverlayOpen = useIsFullscreenOverlayOpen();
  const { busy, unread } = useChatIndicator();
  const tapHandlers = useTapHandler(onClick);
  const [expanded, setExpanded] = useState(true);
  const lastScrollY = useRef(0);

  // Aquece o chunk da tela de chat (carregada sob demanda, ver App.jsx) pra
  // abrir sem espera quando o usuário tocar no botão.
  useEffect(() => {
    import('./ChatScreen.jsx');
  }, []);

  // Expande no topo ou ao rolar pra cima; recolhe ao rolar pra baixo.
  useEffect(() => {
    const delta = scrollY - lastScrollY.current;
    if (scrollY < COLLAPSE_AFTER) {
      setExpanded(true);
      lastScrollY.current = scrollY;
    } else if (delta > 6) {
      setExpanded(false);
      lastScrollY.current = scrollY;
    } else if (delta < -EXPAND_ON_SCROLL_UP) {
      setExpanded(true);
      lastScrollY.current = scrollY;
    }
  }, [scrollY]);

  if (isOverlayOpen) return null;

  const pulsing = busy && !unread;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
      style={{
        position: 'fixed',
        left: '50%',
        x: '-50%',
        width: `min(calc(100% - 44px), ${shellMaxWidth - 44}px)`,
        bottom: 104,
        display: 'flex',
        justifyContent: 'flex-end',
        pointerEvents: 'none',
        zIndex: 19,
      }}
    >
      <motion.div
        animate={pulsing ? { scale: [1, 1.06, 1] } : { scale: 1 }}
        transition={pulsing ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.15 }}
        style={{ position: 'relative', pointerEvents: 'auto', boxShadow: '0 4px 12px rgba(28,26,23,0.28)', borderRadius: radius.card }}
      >
        {/* Degradê que acende em volta de tempos em tempos (ver .fab-halo em
            index.css): um anel nítido e um brilho borrado por trás. */}
        <div aria-hidden className="fab-halo" style={{ position: 'absolute', inset: -2, borderRadius: radius.card + 2, pointerEvents: 'none' }} />
        <div aria-hidden className="fab-halo" style={{ position: 'absolute', inset: -4, borderRadius: radius.card + 4, filter: 'blur(9px)', pointerEvents: 'none' }} />
        <motion.div
          {...tapHandlers}
          layout
          role="button"
          tabIndex={0}
          aria-label="Perguntar ao assistente"
          style={{
            height: 56,
            minWidth: 56,
            padding: '0 15px',
            boxSizing: 'border-box',
            borderRadius: radius.card,
            background: color.dark,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {/* Reflexo de luz que atravessa o botão na diagonal (ver .fab-shine). */}
          <span
            aria-hidden
            className="fab-shine"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: '45%',
              background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.38), rgba(255,255,255,0))',
              pointerEvents: 'none',
            }}
          />
          <motion.span layout style={{ display: 'flex', flex: 'none', position: 'relative' }}>
            <span className="fab-twinkle" style={{ display: 'flex' }}>
              <StarsIcon size={26} color={color.white} />
            </span>
          </motion.span>
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.span
                key="label"
                initial={{ opacity: 0, width: 0, marginLeft: 0 }}
                animate={{ opacity: 1, width: 'auto', marginLeft: 8 }}
                exit={{ opacity: 0, width: 0, marginLeft: 0 }}
                transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                style={{ color: color.white, fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', position: 'relative' }}
              >
                Pergunte
              </motion.span>
            )}
          </AnimatePresence>
        </motion.div>
        {unread && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
            aria-label="Nova resposta"
            style={{
              position: 'absolute',
              top: -5,
              right: -5,
              width: 16,
              height: 16,
              borderRadius: 8,
              background: color.danger,
              border: `2px solid ${color.white}`,
              boxSizing: 'border-box',
              pointerEvents: 'none',
            }}
          />
        )}
      </motion.div>
    </motion.div>
  );
}
