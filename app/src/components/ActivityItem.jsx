import { useNavigate } from 'react-router-dom';
import { Reorder, useDragControls } from 'motion/react';
import { TrashBinTrashIcon } from '@solar-icons/react/linear/trash-bin-trash';
import { HamburgerMenuIcon } from '@solar-icons/react/linear/hamburger-menu';
import { AltArrowUpIcon } from '@solar-icons/react/linear/alt-arrow-up';
import { AltArrowDownIcon } from '@solar-icons/react/linear/alt-arrow-down';
import { CalendarAddIcon } from '@solar-icons/react/linear/calendar-add';
import { CopyIcon } from '@solar-icons/react/linear/copy';
import { PointOnMapIcon } from '@solar-icons/react/linear/point-on-map';
import { FerrisWheelIcon } from '@solar-icons/react/bold/ferris-wheel';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right';
import { ClockCircleIcon } from '@solar-icons/react/bold/clock-circle';
import { FieldLabel, inputStyle, color, radius, type } from '../design-system/index.js';
import { useTapHandler } from '../hooks/useTapHandler.js';
import ActivityPhotoField, { activityDisplayPhoto } from './ActivityPhotoField.jsx';
import ActivityIconPicker from './ActivityIconPicker.jsx';
import { getActivityIcon } from '../data/activityIcons.js';

export default function ActivityItem({
  activity,
  editing,
  onEditTime,
  onEditTitle,
  onEditSubtitle,
  onSelectPlace,
  onUnlinkPlace,
  onSelectAttraction,
  onUnlinkAttraction,
  onEditPhoto,
  onEditIcon,
  onDelete,
  onMoveUp,
  onMoveDown,
  onMoveToDay,
  onDuplicate,
  isFirst,
  isLast,
  footer,
  disableNavigate,
  bottomContent,
  style,
}) {
  const { place, attraction } = activity;
  const displayPhoto = activityDisplayPhoto(activity);
  const titleIcon = getActivityIcon(activity.icon);
  const navigate = useNavigate();
  const clickable = !editing && (!!place || !!attraction) && !disableNavigate;
  const dragControls = useDragControls();

  const cardStyle = {
    position: 'relative',
    display: 'flex',
    gap: editing ? 12 : 0,
    flexDirection: editing ? 'row' : 'column',
    alignItems: editing ? 'flex-start' : 'stretch',
    padding: 14,
    background: color.bg,
    border: `1px solid ${color.border}`,
    borderRadius: radius.card,
    cursor: clickable ? 'pointer' : 'default',
    listStyle: 'none',
    boxSizing: 'border-box',
    ...style,
  };

  // Reorder.Item só funciona dentro de um Reorder.Group (motion/react lê
  // contexto por useContext) — fora do modo de edição este componente é
  // reaproveitado em telas sem Group (ex: card do lugar no mapa do dia,
  // DayMap.jsx), então vira uma div comum pra não quebrar nesses casos.
  const Container = editing ? Reorder.Item : 'div';
  const tapHandlers = useTapHandler(
    clickable ? () => navigate(place ? `/lugares/${place.id}` : `/atracoes/${attraction.id}`) : null
  );
  const containerProps = editing
    ? { value: activity, dragListener: false, dragControls }
    : tapHandlers;

  return (
    <>
    <Container
      {...containerProps}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      style={cardStyle}
    >
      {editing && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', width: 64, flex: 'none', paddingTop: 2 }}>
          <FieldLabel>Horário</FieldLabel>
          <input
            value={activity.time}
            onChange={(e) => onEditTime(e.target.value)}
            style={{ ...inputStyle, marginTop: 3, padding: '4px 2px', fontSize: 12, fontWeight: 700, textAlign: 'center' }}
          />
        </div>
      )}

      <div style={{ flex: 1, minWidth: 0, display: editing ? 'block' : 'flex', gap: editing ? 0 : 12, alignItems: editing ? undefined : 'stretch' }}>
        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <FieldLabel>Título</FieldLabel>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                {onEditIcon && <ActivityIconPicker value={activity.icon} onChange={onEditIcon} />}
                <input
                  value={activity.title}
                  onChange={(e) => onEditTitle(e.target.value)}
                  placeholder="Título"
                  style={{ ...inputStyle, flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700 }}
                />
              </div>
            </div>

            <div>
              <FieldLabel>Descrição</FieldLabel>
              <textarea
                value={activity.subtitle || ''}
                onChange={(e) => onEditSubtitle(e.target.value)}
                placeholder="Descrição (opcional)"
                rows={3}
                style={{ ...inputStyle, marginTop: 3, resize: 'vertical', fontFamily: 'inherit' }}
              />
            </div>

            <div>
              <FieldLabel>Lugar ou atração</FieldLabel>
              {place || attraction ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 5,
                  padding: 8,
                  borderRadius: radius.input,
                  background: color.surfaceMuted,
                }}
              >
                <div
                  onClick={place ? onSelectPlace : onSelectAttraction}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }}
                >
                  <div style={{ width: 40, height: 40, borderRadius: 10, flex: 'none', overflow: 'hidden', background: color.imagePlaceholder }}>
                    {(place || attraction).photo && (
                      <img src={(place || attraction).photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: color.dark, fontSize: 13, fontWeight: 800, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {(place || attraction).name}
                    </div>
                    <div style={{ color: color.muted, fontSize: 11, fontWeight: 500, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {place ? (place.address ? place.address.split(',')[0].trim() : '') : `${attraction.parkName} · ${attraction.area}`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={place ? onUnlinkPlace : onUnlinkAttraction}
                  style={{
                    flex: 'none',
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    border: 0,
                    background: color.danger,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <CloseIcon size={12} color={color.white} />
                </button>
              </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, marginTop: 5 }}>
                  <div
                    onClick={onSelectPlace}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 10px',
                      borderRadius: radius.badge,
                      background: color.surfaceMuted,
                      color: color.dark,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <PointOnMapIcon size={14} color={color.dark} />
                    Selecionar lugar
                  </div>
                  <div
                    onClick={onSelectAttraction}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 10px',
                      borderRadius: radius.badge,
                      background: color.surfaceMuted,
                      color: color.dark,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <FerrisWheelIcon size={14} color={color.dark} />
                    Selecionar atração
                  </div>
                </div>
              )}
            </div>

            {onEditPhoto && (
              <div>
                <FieldLabel>Imagem (opcional)</FieldLabel>
                <div style={{ marginTop: 5 }}>
                  <ActivityPhotoField photo={activity.photo} onChange={onEditPhoto} />
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <div style={{ flex: 1, minWidth: 0 }}>
              {activity.time && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: color.muted, ...type.label, marginBottom: 4 }}>
                  <ClockCircleIcon size={13} color={color.muted} />
                  {activity.time}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: color.dark, ...type.itemTitle }}>
                {titleIcon && <titleIcon.Icon size={type.itemTitle.fontSize} color={color.dark} style={{ flex: 'none' }} />}
                <span style={{ minWidth: 0 }}>{activity.title}</span>
              </div>
              {activity.subtitle && (
                <div style={{ color: color.dark, ...type.paragraph, marginTop: 2 }}>
                  {activity.subtitle}
                </div>
              )}
              {(place || attraction) && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    marginTop: 10,
                    padding: '4px 8px 4px 10px',
                    borderRadius: radius.badge,
                    background: color.surfaceMuted,
                    color: color.dark,
                    fontSize: 11.5,
                    fontWeight: 700,
                    maxWidth: '100%',
                  }}
                >
                  {place
                    ? place.tag && <span style={{ flex: 'none' }}>{place.tag.split(' ')[0]}</span>
                    : attraction.parkEmoji && <span style={{ flex: 'none' }}>{attraction.parkEmoji}</span>}
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(place || attraction).name}</span>
                  <AltArrowRightIcon size={13} color={color.dark} style={{ flex: 'none' }} />
                </div>
              )}
            </div>

            {(place || attraction || displayPhoto) && (
              <div
                className={displayPhoto ? 'allow-native-touch' : undefined}
                style={{
                  position: 'relative',
                  flex: 'none',
                  width: 96,
                  minHeight: 84,
                  alignSelf: 'stretch',
                  borderRadius: radius.chip,
                  overflow: 'hidden',
                  background: color.imagePlaceholder,
                }}
              >
                {displayPhoto && (
                  <img
                    src={displayPhoto}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>

      {editing && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 'none', paddingTop: 2 }}>
          <button
            type="button"
            onPointerDown={(e) => dragControls.start(e)}
            style={{ border: 0, background: 'none', padding: 2, cursor: 'grab', touchAction: 'none' }}
          >
            <HamburgerMenuIcon size={16} color={color.dark} />
          </button>
          <button
            type="button"
            onClick={onMoveUp}
            disabled={isFirst}
            style={{ border: 0, background: 'none', padding: 2, cursor: isFirst ? 'default' : 'pointer', opacity: isFirst ? 0.3 : 1 }}
          >
            <AltArrowUpIcon size={16} color={color.dark} />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={isLast}
            style={{ border: 0, background: 'none', padding: 2, cursor: isLast ? 'default' : 'pointer', opacity: isLast ? 0.3 : 1 }}
          >
            <AltArrowDownIcon size={16} color={color.dark} />
          </button>
          {onMoveToDay && (
            <button type="button" onClick={onMoveToDay} style={{ border: 0, background: 'none', padding: 2, cursor: 'pointer' }}>
              <CalendarAddIcon size={16} color={color.dark} />
            </button>
          )}
          {onDuplicate && (
            <button type="button" aria-label="Duplicar" title="Duplicar" onClick={onDuplicate} style={{ border: 0, background: 'none', padding: 2, cursor: 'pointer' }}>
              <CopyIcon size={16} color={color.dark} />
            </button>
          )}
          <button type="button" onClick={onDelete} style={{ border: 0, background: 'none', padding: 2, cursor: 'pointer' }}>
            <TrashBinTrashIcon size={16} color={color.danger} />
          </button>
        </div>
      )}

      {bottomContent && <div style={{ marginTop: 'auto' }}>{bottomContent}</div>}
    </Container>
    {footer}
    </>
  );
}
