import { useEffect } from 'react';
import { motion } from 'motion/react';
import { ChatRoundIcon } from '@solar-icons/react/bold/chat-round';
import { StarsMinimalisticIcon } from '@solar-icons/react/bold/stars-minimalistic';
import { IconButton, color, shellMaxWidth } from '../design-system/index.js';
import { useIsFullscreenOverlayOpen } from '../hooks/useEditingState.js';

// Ícone "chat com IA": balão de conversa com a estrelinha (símbolo de IA)
// vazada no meio — o pacote de ícones não tem um ícone único pra isso.
// Recebe size/color como qualquer ícone do pacote, então o IconButton o usa
// direto; a estrela usa a cor de fundo do botão pra parecer recortada no balão.
function ChatAiIcon({ size = 24, color: iconColor }) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex', width: size, height: size }}>
      <ChatRoundIcon size={size} color={iconColor} />
      <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: size * 0.04 }}>
        <StarsMinimalisticIcon size={size * 0.58} color={color.dark} />
      </span>
    </span>
  );
}

// Botão flutuante do assistente de IA (tela /chat). Fica acima da tab bar,
// alinhado à direita da mesma largura dela (mesma geometria do FloatingBar:
// left 50% + largura limitada ao shell). O contêiner ocupa a largura toda
// mas não captura toques (pointerEvents none) — só o botão em si captura.
// z-index 19: acima do conteúdo, abaixo da tab bar/EditActionBar (20).
// Some sozinho com qualquer overlay em tela cheia aberto (foto, vídeo), como
// a tab bar. O sumiço durante edição do Roteiro e com o mapa aberto é
// controlado por quem o renderiza (ver ScheduleScreen).
export default function ChatFab({ onClick }) {
  const isOverlayOpen = useIsFullscreenOverlayOpen();

  // Aquece o chunk da tela de chat (carregada sob demanda, ver App.jsx) pra
  // abrir sem espera quando o usuário tocar no botão.
  useEffect(() => {
    import('./ChatScreen.jsx');
  }, []);

  if (isOverlayOpen) return null;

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
      <div style={{ pointerEvents: 'auto', boxShadow: '0 4px 12px rgba(28,26,23,0.28)', borderRadius: 28 }}>
        <IconButton icon={ChatAiIcon} variant="dark" size={56} iconSize={26} onClick={onClick} />
      </div>
    </motion.div>
  );
}
