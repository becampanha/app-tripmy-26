import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import useEmblaCarousel from 'embla-carousel-react';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { GpsIcon } from '@solar-icons/react/bold/gps';
import { GlobeIcon } from '@solar-icons/react/bold/globe';
import { CheckCircleIcon } from '@solar-icons/react/bold/check-circle';
import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right';
import { MagnifierZoomInIcon } from '@solar-icons/react/bold/magnifier-zoom-in';
import PlaceCard from './PlaceCard.jsx';
import { CATEGORY_ICON_MAP } from '../data/placeTags.js';
import { useAddressesLocations } from '../hooks/useAddressesLocations.js';
import { useGoogleMaps } from '../hooks/useGoogleMaps.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { useHidesTabBar } from '../hooks/useEditingState.js';
import { usePlacesInItinerary } from '../hooks/usePlacesInItinerary.js';
import { subcategoriesFor } from '../data/subcategories.js';
import { FixedHeader, HScrollTabs, FilterMenu, MapCardButton, color, shellMaxWidth, spacing, type } from '../design-system/index.js';

const CATEGORIES = ['Restaurante', 'Mercado', 'Centros', 'Outlets', 'Shopping', 'Loja', 'Parque', 'Hotel', 'Aeroporto', 'Outro'];

const CATEGORY_LABELS = {
  Restaurante: 'Restaurantes',
  Mercado: 'Mercados',
  Centros: 'Centros',
  Outlets: 'Outlets',
  Shopping: 'Shopping',
  Loja: 'Lojas',
  Parque: 'Parques',
  Hotel: 'Hotéis',
  Aeroporto: 'Aeroportos',
  Outro: 'Outros',
};

function myLocationElement() {
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'position:relative;width:18px;height:18px;';
  wrapper.innerHTML = `
    <div style="position:absolute;inset:-6px;border-radius:50%;background:rgba(66,133,244,0.25);"></div>
    <div style="position:absolute;inset:0;border-radius:50%;background:#4285f4;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>
  `;
  return wrapper;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Mesmo balão de pino do DayMap.jsx (fundo claro/escuro conforme seleção,
// seta embaixo) — aqui o texto é o nome do lugar.
function pinElement({ label, isSelected, photo, inItinerary }) {
  const bg = isSelected ? color.dark : '#fff';
  const fg = isSelected ? '#fff' : color.dark;
  const arrowColor = isSelected ? color.dark : '#fff';
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'position:relative;display:flex;flex-direction:column;align-items:center;';
  // Miniatura acima do nome (só se o lugar tem foto) e check verde no canto
  // quando está no roteiro — mesmo selo do pino das Atrações.
  const thumb = photo
    ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" style="display:block;width:100%;height:62px;object-fit:cover;border-radius:7px;margin:0 0 4px;background:#eee9df;" />`
    : '';
  const checkBadge = inItinerary
    ? `<div style="position:absolute;top:-6px;right:-6px;width:16px;height:16px;border-radius:8px;background:${color.success};border:2px solid #fff;display:flex;align-items:center;justify-content:center;">
         <svg width="8" height="8" viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
       </div>`
    : '';
  wrapper.innerHTML = `
    <div style="position:relative;padding:${photo ? '4px 4px 5px' : '4px 9px'};${photo ? 'width:100px;box-sizing:border-box;white-space:normal;overflow-wrap:anywhere;' : 'white-space:nowrap;'}border-radius:10px;background:${bg};box-shadow:0 2px 6px rgba(28,26,23,0.3);font:700 11px/1.3 'Nunito', system-ui, sans-serif;color:${fg};">
      ${thumb}<div style="${photo ? 'padding:0 3px;text-align:center;' : ''}">${escapeHtml(label)}</div>
      ${checkBadge}
    </div>
    <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${arrowColor};margin-top:-1px;"></div>
  `;
  return wrapper;
}

// Mapa fullscreen de Lugares — mesmo padrão técnico/visual do DayMap.jsx
// (Google Maps JS API real, pino balão, fit bounds automático, GPS,
// satélite, carrossel de cards sincronizado com o pino selecionado),
// adaptado para a tela de Lugares: as abas no header filtram por categoria
// (igual PlacesScreen, mas independentes dela — não herdam subcategoria/
// busca/toggle "no roteiro" da lista), um pino por lugar da categoria ativa.
export default function PlacesMap({ places, onClose }) {
  useHidesTabBar(true);
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map());
  const googleMaps = useGoogleMaps();
  const { ref: headerRef, height: headerHeight } = useElementHeight();
  const { position: myLocation, error: locationError } = useGeolocation();
  const placesInItinerary = usePlacesInItinerary();
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [subcategory, setSubcategory] = useState('');
  const [onlyInItinerary, setOnlyInItinerary] = useState(false);
  const [selected, setSelected] = useState(null);
  const [satellite, setSatellite] = useState(false);
  // Troca de slide pelo carrossel (arrastar) e troca por clique no pino do
  // mapa disparam o mesmo setSelected — esse ref distingue as duas origens
  // pra não ficar um "empurrando" o outro num loop (mesmo padrão do DayMap).
  const selectingFromMapRef = useRef(false);
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: false, align: 'center', containScroll: 'trimSnaps' });

  const subcategoryOptions = subcategoriesFor(category);
  // Mesmos filtros da lista de Lugares (roteiro + área), mas independentes
  // dela. A área é por categoria: zera ao trocar de aba (ver onSelect).
  const placesInCategory = places.filter(
    (p) =>
      p.category === category &&
      (!subcategory || p.subcategory === subcategory) &&
      (!onlyInItinerary || (placesInItinerary && placesInItinerary.has(p.id)))
  );
  const uniqueAddresses = [...new Set(placesInCategory.filter((p) => p.address).map((p) => p.address))];
  const { byAddress, loading } = useAddressesLocations(uniqueAddresses);

  const pins = placesInCategory
    .map((place) => ({ place, coords: byAddress.get(place.address) }))
    .filter((p) => p.coords);

  // Pinos já resolvidos aparecem sem esperar os 100+ endereços restantes
  // terminarem de geocodificar (ou travarem numa rede ruim).
  const ready = !loading || pins.length > 0;
  const filterSummary = subcategory || 'Todas as áreas';
  // Chave do conjunto de pinos: filtrar pode trocar os lugares mantendo a
  // mesma quantidade, e só pins.length não refaria o mapa nesse caso.
  const pinsKey = pins.map((p) => p.place.id).join(',');

  const countByCategory = {};
  for (const p of places) countByCategory[p.category] = (countByCategory[p.category] || 0) + 1;
  const tabItems = CATEGORIES.map((cat) => ({
    key: cat,
    label: CATEGORY_LABELS[cat] || cat,
    icon: CATEGORY_ICON_MAP[cat].icon,
    iconColor: CATEGORY_ICON_MAP[cat].color,
    count: countByCategory[cat],
  }));

  // Arrastar o carrossel troca o pin selecionado (preto no mapa) e centraliza
  // suavemente nele — só quando a mudança veio do próprio arrasto, não de um
  // scrollTo disparado por clique no pino (ver selectingFromMapRef acima).
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => {
      if (selectingFromMapRef.current) {
        selectingFromMapRef.current = false;
        return;
      }
      const pin = pins[emblaApi.selectedScrollSnap()];
      if (!pin) return;
      setSelected(pin);
      mapRef.current?.panTo({ lat: pin.coords.lat, lng: pin.coords.lng });
    };
    emblaApi.on('select', onSelect);
    return () => emblaApi.off('select', onSelect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emblaApi, pinsKey]);

  // Clicar um pino no mapa faz o carrossel pular pro card correspondente,
  // sem animação de arrasto (jump: true) — já que o usuário não arrastou.
  const selectPin = useCallback(
    (pin) => {
      setSelected(pin);
      const index = pins.findIndex((p) => p.place.id === pin.place.id);
      if (index >= 0 && emblaApi) {
        selectingFromMapRef.current = true;
        emblaApi.scrollTo(index, true);
      }
    },
    [pins, emblaApi]
  );
  // Markers são criados dentro de um useEffect que não depende de selectPin
  // (recriar o mapa inteiro a cada render seria caro) — a ref garante que o
  // listener de clique sempre chama a versão mais recente da função.
  const selectPinRef = useRef(selectPin);
  useEffect(() => {
    selectPinRef.current = selectPin;
  }, [selectPin]);

  useEffect(() => {
    if (!googleMaps || !containerRef.current || pins.length === 0) return;

    const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID;
    const map = new googleMaps.Map(containerRef.current, {
      disableDefaultUI: true,
      fullscreenControl: false,
      zoomControl: false,
      streetViewControl: false,
      mapTypeControl: false,
      scaleControl: false,
      rotateControl: false,
      keyboardShortcuts: false,
      ...(mapId ? { mapId } : {}),
    });
    mapRef.current = map;
    map.addListener('click', () => setSelected(null));

    // Bounds considera só os pinos dos lugares, não a localização do usuário
    // — ver mesmo comentário em DayMap.jsx.
    const bounds = new googleMaps.LatLngBounds();
    for (const pin of pins) bounds.extend({ lat: pin.coords.lat, lng: pin.coords.lng });
    map.fitBounds(bounds, { top: (headerHeight || 80) + 16, right: 32, bottom: 260, left: 32 });

    const AdvancedMarker = mapId ? googleMaps.marker?.AdvancedMarkerElement : null;

    if (myLocation && AdvancedMarker) {
      new AdvancedMarker({
        map,
        position: myLocation,
        content: myLocationElement(),
        anchorLeft: '-50%',
        anchorTop: '-50%',
        collisionBehavior: googleMaps.CollisionBehavior.REQUIRED,
      });
    } else if (myLocation) {
      new googleMaps.Marker({
        map,
        position: myLocation,
        icon: {
          path: googleMaps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#4285f4',
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 3,
        },
      });
    }

    for (const pin of pins) {
      let marker;
      if (AdvancedMarker) {
        marker = new AdvancedMarker({
          map,
          position: { lat: pin.coords.lat, lng: pin.coords.lng },
          content: pinElement({ label: pin.place.name, isSelected: false, photo: pin.place.photo, inItinerary: placesInItinerary?.has(pin.place.id) }),
          collisionBehavior: googleMaps.CollisionBehavior.REQUIRED,
        });
        marker.addListener('click', () => selectPinRef.current(pin));
      } else {
        marker = new googleMaps.Marker({ map, position: { lat: pin.coords.lat, lng: pin.coords.lng }, title: pin.place.name });
        marker.addListener('click', () => selectPinRef.current(pin));
      }
      markersRef.current.set(pin.place.id, { marker, label: pin.place.name, photo: pin.place.photo, inItinerary: !!placesInItinerary?.has(pin.place.id), usesAdvanced: !!AdvancedMarker });
    }

    return () => {
      for (const { marker } of markersRef.current.values()) {
        marker.map = null;
        marker.setMap?.(null);
      }
      markersRef.current.clear();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleMaps, category, pinsKey, !!myLocation, !!placesInItinerary]);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setMapTypeId(satellite ? 'hybrid' : 'roadmap');
  }, [satellite, category, pinsKey]);

  // Redesenha só o pino selecionado (fundo preto) e o anterior (de volta ao
  // branco) — mesmo princípio do DayMap.
  useEffect(() => {
    for (const [id, entry] of markersRef.current) {
      if (!entry.usesAdvanced) continue;
      const isSelected = selected?.place.id === id;
      entry.marker.content = pinElement({ label: entry.label, isSelected, photo: entry.photo, inItinerary: entry.inItinerary });
    }
  }, [selected]);

  // Abrir o mapa (ou trocar de categoria pelas abas) sempre seleciona o
  // primeiro lugar automaticamente — o card inferior nunca deve aparecer
  // vazio/sem nada selecionado. reInit porque trocar de categoria troca a
  // quantidade de slides do carrossel (embla não percebe isso sozinho).
  useEffect(() => {
    setSelected(pins[0] || null);
    emblaApi?.reInit();
    emblaApi?.scrollTo(0, true);
  }, [category, pinsKey, emblaApi]);

  return (
    <div
      className="allow-native-touch"
      style={{
        position: 'fixed',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        marginInline: 'auto',
        width: '100%',
        maxWidth: shellMaxWidth,
        zIndex: 40,
        overflow: 'hidden',
      }}
    >
      {/* Mesmo efeito de entrada/saída da tela Mais (ver usesWipeTransition
          em App.jsx): desce cobrindo a tela, sai voltando a subir — sem o
          stagger do conteúdo (que esse componente não usa de qualquer
          forma, mas se tivesse, não entraria em cascata aqui). */}
      <motion.div
        initial={{ y: '-100%', opacity: 1 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '-100%', opacity: 1 }}
        transition={{ type: 'tween', ease: [0.32, 0.72, 0, 1], duration: 0.36 }}
        style={{ position: 'absolute', inset: 0, background: color.surfaceMuted }}
      >
        <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />

        {(!ready || !googleMaps) && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: color.surfaceMuted,
              color: color.muted,
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            Carregando mapa…
          </div>
        )}

        {ready && googleMaps && pins.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 32,
              textAlign: 'center',
              background: color.surfaceMuted,
              color: color.muted,
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            {onlyInItinerary || subcategory ? 'Nenhum lugar com esses filtros.' : 'Não encontramos a localização dos lugares desta categoria.'}
          </div>
        )}

        <FixedHeader
          headerRef={headerRef}
          title="Lugares no mapa"
          titleSize="compact"
          scrollY={9}
          left={
            <div
              onClick={onClose}
              style={{
                width: 38,
                height: 38,
                borderRadius: 13,
                background: color.surfaceMuted,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <CloseIcon size={20} color={color.dark} />
            </div>
          }
          tabs={
            <HScrollTabs
              items={tabItems}
              activeKey={category}
              onSelect={(cat) => {
                setCategory(cat);
                setSubcategory('');
              }}
              instanceId="places-map"
              style={{ marginTop: 0, padding: `0 ${spacing.screenGutter}px` }}
            />
          }
        />

        {/* Filtro flutuante no canto superior esquerdo, mesmo "andar" dos botões
            de GPS/satélite, mostrando por escrito o que está filtrado. */}
        {subcategoryOptions.length > 0 && (
        <div style={{ position: 'absolute', top: headerHeight + 16, left: 18, zIndex: 9 }}>
          <FilterMenu
            align="left"
            active={!!subcategory}
            label={filterSummary}
            areaLabel="Filtrar por área"
            areaOptions={subcategoryOptions}
            areaValue={subcategory}
            onAreaChange={setSubcategory}
            buttonStyle={{
              background: subcategory ? color.dark : 'rgba(255,255,255,0.85)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              border: subcategory ? 'none' : `1px solid ${color.border}`,
              boxShadow: '0 2px 10px rgba(28,26,23,0.15)',
            }}
          />
        </div>
        )}

        {ready && (myLocation || locationError) && (
          <div
            onClick={() => {
              if (locationError) {
                alert(`Localização indisponível: ${locationError.message}`);
                return;
              }
              if (!mapRef.current) return;
              mapRef.current.panTo(myLocation);
              mapRef.current.setZoom(15);
            }}
            style={{
              position: 'absolute',
              top: headerHeight + 16,
              right: 18,
              zIndex: 8,
              width: 38,
              height: 38,
              borderRadius: 13,
              background: 'rgba(255,255,255,0.85)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              border: `1px solid ${color.border}`,
              boxShadow: '0 2px 10px rgba(28,26,23,0.15)',
              opacity: locationError ? 0.4 : 1,
            }}
          >
            <GpsIcon size={18} color={color.dark} />
          </div>
        )}

        <div
          onClick={() => setSatellite((v) => !v)}
          style={{
            position: 'absolute',
            top: headerHeight + 62,
            right: 18,
            zIndex: 8,
            width: 38,
            height: 38,
            borderRadius: 13,
            background: satellite ? color.dark : 'rgba(255,255,255,0.85)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            border: satellite ? 'none' : `1px solid ${color.border}`,
            boxShadow: '0 2px 10px rgba(28,26,23,0.15)',
          }}
        >
          <GlobeIcon size={18} color={satellite ? '#fff' : color.dark} />
        </div>

        <div
          onClick={() => setOnlyInItinerary((v) => !v)}
          role="button"
          aria-pressed={onlyInItinerary}
          aria-label="Mostrar só lugares do roteiro"
          style={{
            position: 'absolute',
            top: headerHeight + 108,
            right: 18,
            zIndex: 8,
            width: 38,
            height: 38,
            borderRadius: 13,
            background: onlyInItinerary ? color.dark : 'rgba(255,255,255,0.85)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            border: onlyInItinerary ? 'none' : `1px solid ${color.border}`,
            boxShadow: '0 2px 10px rgba(28,26,23,0.15)',
          }}
        >
          <CheckCircleIcon size={18} color={onlyInItinerary ? color.success : color.dark} />
        </div>

        {selected && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 14,
              zIndex: 10,
            }}
          >
            {/* Carrossel horizontal: arrastar troca de card/pin (ver efeito
                onSelect do embla acima), igual ao mapa do Roteiro — mesma lib
                (embla-carousel-react). Slide com 88% da largura (em vez de
                100%) só quando há mais de um lugar, deixando a "pontinha" do
                próximo card visível na borda. */}
            <div ref={emblaRef} style={{ overflow: 'hidden' }}>
              <div style={{ display: 'flex' }}>
                {pins.map((pin) => {
                  const isActive = pin.place.id === selected.place.id;
                  return (
                    <div
                      key={pin.place.id}
                      style={{
                        flex: pins.length > 1 ? '0 0 88%' : '0 0 100%',
                        minWidth: 0,
                        padding: `0 ${spacing.screenGutter}px`,
                        boxSizing: 'border-box',
                        display: 'flex',
                      }}
                    >
                      {/* Mesmo padrão do ParkMap/AttractionCard: botões dentro
                          do próprio card de foto (via bottomContent), fundo
                          translúcido sobre a imagem. */}
                      <PlaceCard
                        place={pin.place}
                        onAction={() => navigate(`/lugares/${pin.place.id}`)}
                        inItinerary={placesInItinerary ? placesInItinerary.has(pin.place.id) : false}
                        style={{ flex: 1, height: 220, marginBottom: 0 }}
                        bottomContent={
                          <div style={{ display: 'flex', gap: spacing.gapMd, marginTop: spacing.gapMd, pointerEvents: 'auto' }}>
                            <MapCardButton
                              icon={MagnifierZoomInIcon}
                              label="Centralizar"
                              onClick={() => {
                                if (!mapRef.current) return;
                                mapRef.current.panTo({ lat: pin.coords.lat, lng: pin.coords.lng });
                                mapRef.current.setZoom(17);
                              }}
                            />
                            <MapCardButton
                              icon={AltArrowRightIcon}
                              label="Detalhes"
                              onClick={() => navigate(`/lugares/${pin.place.id}`)}
                            />
                          </div>
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
