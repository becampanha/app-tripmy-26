import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon } from '@solar-icons/react/linear/arrow-left';
import { useScrollY } from '../hooks/useScrollY.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { useTapHandler } from '../hooks/useTapHandler.js';
import { getTravelerIdentity } from '../hooks/useTravelerIdentity.js';
import { showToast } from '../hooks/useToast.js';
import { TRAVELERS } from '../data/travelers.js';
import {
  CATEGORIES,
  DEFAULT_CATEGORY,
  MEASUREMENT_GROUPS,
  fieldsForCategory,
  suggestUs,
  usLabel,
} from '../data/measurements.js';
import { fetchMeasurements, saveMeasurement } from '../api/itineraryApi.js';
import { ButtonGroup, FixedHeader, FieldLabel, Select, TextField, color, radius, spacing, type } from '../design-system/index.js';

function BackButton({ onClick }) {
  const tapHandlers = useTapHandler(onClick);
  return (
    <div
      {...tapHandlers}
      role="button"
      tabIndex={0}
      style={{ width: 38, height: 38, borderRadius: 13, background: color.surfaceMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
    >
      <ArrowLeftIcon size={19} color={color.dark} />
    </div>
  );
}

function travelerOption(t) {
  return { value: t.name, label: `${t.emoji} ${t.name}` };
}

// Uma linha de medida: nome do campo + as unidades de cada lado, e logo abaixo
// o campo do Brasil e o dos EUA lado a lado.
function MeasurementRow({ field, category, value, onChangeBr, onChangeUs }) {
  return (
    <div style={{ padding: `${spacing.gapMd}px 0`, borderTop: `1px solid ${color.borderFaint}` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <div style={{ color: color.dark, fontSize: 13.5, fontWeight: 700 }}>{field.label}</div>
        <div style={{ color: color.muted, fontSize: 11, fontWeight: 600 }}>
          {field.br} | {usLabel(field, category)}
        </div>
      </div>
      <div style={{ display: 'flex', gap: spacing.gapMd }}>
        <TextField
          value={value.br}
          onCommit={onChangeBr}
          className="measure-input"
          placeholder={field.brPh}
          inputMode="text"
          autoCapitalize="characters"
          aria-label={`${field.label} (Brasil)`}
          style={{ flex: 1, minWidth: 0 }}
        />
        <TextField
          value={value.us}
          onCommit={onChangeUs}
          className="measure-input"
          placeholder={field.usPh}
          autoCapitalize="characters"
          aria-label={`${field.label} (EUA)`}
          style={{ flex: 1, minWidth: 0 }}
        />
      </div>
    </div>
  );
}

// Cada card tem a sua observação. O primeiro (Corpo) continua usando a chave
// antiga "__notes", pra não perder a observação única que já existia.
const noteKey = (group) => (group.title === MEASUREMENT_GROUPS[0].title ? '__notes' : `__notes:${group.title}`);

export default function MeasurementsScreen() {
  const navigate = useNavigate();
  const { scrollY, anchorRef } = useScrollY();
  const { ref: headerRef, height: headerHeight } = useElementHeight();

  const [traveler, setTraveler] = useState(() => getTravelerIdentity() || TRAVELERS[0].name);
  const [values, setValues] = useState({});
  const [loaded, setLoaded] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    const request = ++requestRef.current;
    setLoaded(false);
    setValues({});
    fetchMeasurements(traveler)
      .then((data) => {
        if (request !== requestRef.current) return;
        setValues(data.values || {});
        setLoaded(true);
      })
      .catch(() => {
        if (request !== requestRef.current) return;
        setLoaded(true);
        showToast('Não foi possível carregar as medidas');
      });
  }, [traveler]);

  const category = values.__category?.br || DEFAULT_CATEGORY[traveler] || 'm';

  const persist = useCallback((key, br, us) => {
    setValues((prev) => ({ ...prev, [key]: { br, us } }));
    saveMeasurement({ traveler, key, br, us }).catch(() => showToast('Não foi possível salvar'));
  }, [traveler]);

  const handleChangeBr = (field, nextBr) => {
    const prev = values[field.key] || { br: '', us: '' };
    // Só sobrescreve o lado EUA se ele estiver vazio ou ainda for exatamente a
    // sugestão do valor antigo — um valor que a pessoa digitou à mão fica.
    const prevAuto = suggestUs(field, category, prev.br);
    const nextUs = prev.us === '' || prev.us === prevAuto ? suggestUs(field, category, nextBr) || prev.us : prev.us;
    persist(field.key, nextBr, nextUs === prevAuto && nextBr === '' ? '' : nextUs);
  };

  const handleChangeUs = (field, nextUs) => {
    const prev = values[field.key] || { br: '', us: '' };
    persist(field.key, prev.br, nextUs);
  };

  const handleChangeCategory = (next) => persist('__category', next, '');

  return (
    <div ref={anchorRef} style={{ position: 'relative', width: '100%', minHeight: '100dvh', background: color.bg, boxSizing: 'border-box' }}>
      <FixedHeader
        headerRef={headerRef}
        scrollY={scrollY}
        title="Medidas"
        left={<BackButton onClick={() => navigate(-1)} />}
        right={
          <Select
            value={traveler}
            onChange={setTraveler}
            options={TRAVELERS.map(travelerOption)}
            align="right"
            buttonStyle={{ padding: '7px 10px', fontSize: 12.5 }}
          />
        }
      />

      <div style={{ marginTop: headerHeight + spacing.controlGap, boxSizing: 'border-box', padding: `2px ${spacing.screenGutter}px 120px` }}>
        <ButtonGroup options={CATEGORIES} value={category} onChange={handleChangeCategory} />

        <div style={{ marginTop: spacing.gapMd, color: color.muted, ...type.label, fontWeight: 600 }}>
          Digite o número do Brasil e o valor dos EUA aparece sozinho onde há conversão segura. Dá para ajustar os dois lados, porque cada marca veste de um jeito.
        </div>

        <div style={{ opacity: loaded ? 1 : 0.5, pointerEvents: loaded ? 'auto' : 'none', transition: 'opacity .15s' }}>
          {MEASUREMENT_GROUPS.map((group) => {
            const fields = fieldsForCategory(group, category);
            if (fields.length === 0) return null;
            return (
              <section
                key={group.title}
                style={{
                  marginTop: spacing.sectionGap,
                  padding: `${spacing.gapMd}px ${spacing.cardPadding}px 0`,
                  border: `1px solid ${color.border}`,
                  borderRadius: 18,
                  background: color.bg,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: spacing.gapMd }}>
                  <div style={{ color: color.dark, ...type.sectionTitle }}>{group.title}</div>
                  <div style={{ display: 'flex', gap: 14, color: color.muted, ...type.eyebrow }}>
                    <span>🇧🇷 Brasil</span>
                    <span>🇺🇸 EUA</span>
                  </div>
                </div>
                {fields.map((field) => (
                  <MeasurementRow
                    key={`${traveler}-${field.key}`}
                    field={field}
                    category={category}
                    value={values[field.key] || { br: '', us: '' }}
                    onChangeBr={(v) => handleChangeBr(field, v)}
                    onChangeUs={(v) => handleChangeUs(field, v)}
                  />
                ))}
                <div style={{ padding: `${spacing.gapMd}px 0 ${spacing.cardPadding}px` }}>
                  <FieldLabel plain>Observações</FieldLabel>
                  <div style={{ marginTop: 6 }}>
                    <TextField
                      key={`${traveler}-${noteKey(group)}`}
                      value={values[noteKey(group)]?.br || ''}
                      onCommit={(v) => persist(noteKey(group), v, '')}
                      className="measure-input"
                      placeholder="Ex.: veste justo, prefere folgado, marca preferida"
                      style={{ borderRadius: radius.input }}
                    />
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
