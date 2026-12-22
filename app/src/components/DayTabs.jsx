import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useDragScroll } from '../hooks/useDragScroll.js';
import { useTapHandler } from '../hooks/useTapHandler.js';
import { color } from '../design-system/index.js';

function todayDDMM() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit' }).format(new Date());
  return parts; // "26/12"
}

const bubbleBase = {
  flex: 'none',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  width: 48,
  height: 58,
  borderRadius: 18,
  cursor: 'pointer',
  transition: 'background .2s',
  userSelect: 'none',
};

// Separado do DayTabs porque useTapHandler é um hook — não pode ser chamado
// dentro do .map() do componente pai (regra dos hooks).
function DayTab({ day, active, isToday, isPast, activeRef, dragRef, onSelect, instanceId }) {
  const tapHandlers = useTapHandler(() => {
    if (!dragRef.current || !dragRef.current.moved) onSelect();
  });

  return (
    <div
      ref={active ? activeRef : undefined}
      {...tapHandlers}
      role="button"
      tabIndex={0}
      style={{
        ...bubbleBase,
        position: 'relative',
        background: active ? undefined : color.surfaceMuted,
        opacity: isPast ? 0.45 : 1,
      }}
    >
      {active && (
        <motion.div
          layoutId={`day-tabs-pill-${instanceId}`}
          transition={{ type: 'spring', stiffness: 500, damping: 35 }}
          style={{ position: 'absolute', inset: 0, borderRadius: 18, background: color.dark }}
        />
      )}
      <div
        style={{
          position: 'relative',
          fontSize: 10.5,
          fontWeight: 700,
          letterSpacing: 0.3,
          textTransform: 'uppercase',
          color: active ? 'rgba(255,255,255,0.65)' : color.muted,
        }}
      >
        {day.weekday}
      </div>
      <div style={{ position: 'relative', fontSize: 16, fontWeight: 800, color: active ? color.white : color.dark }}>
        {day.date.split('/')[0]}
      </div>
      {/* Bolinha de "hoje", estilo badge de notificação do iOS (mesmo vermelho
          do ponto de resposta nova do assistente). Fica metade para fora do
          canto da aba; o scroller ganha 5px de respiro no topo (ver DayTabs)
          porque o overflow horizontal cortaria a parte de cima. */}
      {isToday && (
        <div
          aria-label="Hoje"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: 10,
            height: 10,
            borderRadius: 5,
            background: color.danger,
            boxShadow: '0 0 0 2px #fff',
          }}
        />
      )}
    </div>
  );
}

// `instanceId` (opcional): DayTabs é renderizado em paralelo em dois lugares
// (ScheduleScreen normal + DayMap aberto por cima, ambos montados ao mesmo
// tempo) — sem um layoutId diferente por instância, o Motion tentaria animar
// o indicador ativo como se fosse o MESMO elemento voando entre essas duas
// árvores não relacionadas. Cada chamador passa um id fixo e distinto.
export default function DayTabs({ days, selected, onSelect, style, instanceId = 'default' }) {
  const { scrollerRef, dragRef, dragHandlers } = useDragScroll();
  const activeRef = useRef(null);

  // Este componente é renderizado em paralelo em dois lugares (título
  // normal da tela + dentro do FixedHeader) — cada instância tem seu
  // próprio scroll horizontal nativo, sem sincronia entre elas. Sem isso, a
  // instância que acabou de aparecer (ex: a do FixedHeader, ao rolar a
  // página) ficava com o scroll "resetado", mostrando a aba ativa fora do
  // lugar onde o usuário a tinha deixado na outra instância.
  // `inline: 'nearest'` (não 'center'): só move o scroll o mínimo pra trazer
  // a aba pra dentro da área visível — se ela já está visível (ex: usuário
  // clicou numa aba perto da borda, já vendo ela), não move nada. Com
  // 'center' toda seleção recentralizava a aba, mesmo quando já visível,
  // o que deixava a navegação por clique estranha (a tela "pulava").
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  const todayIndex = days ? days.findIndex((d) => d.date.startsWith(todayDDMM())) : -1;

  if (!days) {
    return (
      <div style={{ display: 'flex', gap: 10, marginTop: 14, padding: '2px 2px 6px', ...style }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            style={{ ...bubbleBase, background: color.surfaceMuted, animation: 'pulse 1.2s ease-in-out infinite' }}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={scrollerRef}
      {...dragHandlers}
      style={{
        display: 'flex',
        gap: 10,
        overflowX: 'auto',
        marginTop: 14,
        padding: '2px 2px 6px',
        WebkitOverflowScrolling: 'touch',
        cursor: 'grab',
        userSelect: 'none',
        ...style,
        // Espaço no topo pra bolinha de "hoje" sair do contorno da aba sem ser
        // cortada; compensado na margem pra não mexer na altura do conjunto.
        paddingTop: 5,
        marginTop: (typeof style?.marginTop === 'number' ? style.marginTop : 14) - 5,
      }}
    >
      {days.map((day, i) => (
        <DayTab
          key={day.date}
          day={day}
          active={i === selected}
          isToday={i === todayIndex}
          isPast={todayIndex > 0 && i < todayIndex}
          activeRef={activeRef}
          dragRef={dragRef}
          onSelect={() => onSelect(i)}
          instanceId={instanceId}
        />
      ))}
    </div>
  );
}
