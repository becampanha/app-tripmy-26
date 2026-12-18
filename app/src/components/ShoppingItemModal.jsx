import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right';
import PlaceSelectorModal from './PlaceSelectorModal.jsx';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { AddIcon } from '@solar-icons/react/linear/add';
import { CheckSquareIcon } from '@solar-icons/react/bold/check-square';
import { CameraMinimalisticIcon } from '@solar-icons/react/linear/camera-minimalistic';
import { useHidesTabBar } from '../hooks/useEditingState.js';
import { fetchLinkImage } from '../api/itineraryApi.js';
import { SHOPPING_CATEGORIES, SHOPPING_CATEGORY_ICON, shoppingItemQuantity, shoppingUnitTax, shoppingUnitWithTax, FLORIDA_SALES_TAX_RATE } from '../data/shoppingCategories.js';
import { FieldLabel, QuantityStepper, Select, Toggle, color, inputStyle, radius } from '../design-system/index.js';

const LINK_DEBOUNCE_MS = 700;

// Medida única dos campos do formulário: a do seletor de categoria (38px),
// com texto maior (14.5) — todo campo/seletor/quantidade usa isto.
const FIELD = { height: 38, boxSizing: 'border-box', padding: '0 14px', fontSize: 14.5, fontWeight: 700, borderRadius: radius.input };
const SELECT_BUTTON = { height: 38, padding: '0 14px', fontSize: 14.5, fontWeight: 700 };

// Bottom sheet de criar/editar um item da lista de compras — mesmo padrão
// visual de RecommendationModal.jsx. `initialValues` presente = modo edição
// (pré-preenche os campos); ausente = criação, categoria inicial vem de
// `initialCategory` (a aba em que o usuário estava quando clicou "+").
// Formato dos campos de valor (vírgula decimal + ponto de milhar, igual ao
// campo Saldo do Resumo).
function formatBRL(value) {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatUSD(value) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ShoppingItemModal({ initialValues, initialCategory, categoryOptions, onManageCategories, onSubmit, onDelete, onClose }) {
  const [category, setCategory] = useState(initialValues?.category || initialCategory || SHOPPING_CATEGORIES[0]);
  const [name, setName] = useState(initialValues?.name || '');
  const [brand, setBrand] = useState(initialValues?.brand || '');
  const [link, setLink] = useState(initialValues?.link || '');
  const [price, setPrice] = useState(initialValues?.price ?? '');
  const [quantity, setQuantity] = useState(initialValues ? shoppingItemQuantity(initialValues) : 1);
  const [notes, setNotes] = useState(initialValues?.notes || '');
  // Local de compra (lugar do app, opcional) — mesmo seletor do Roteiro.
  const [place, setPlace] = useState(
    initialValues?.placeId ? { id: initialValues.placeId, name: initialValues.placeName, tag: initialValues.placeTag } : null
  );
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [purchased, setPurchased] = useState(false); // só na criação: já nasce marcado como comprado
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(initialValues?.photo || null);
  const [saving, setSaving] = useState(false);

  // Imagem extraída da og:image do link (ver fetchLinkImage) — só é
  // relevante quando não existe foto manual (ela sempre vence, ver
  // ShoppingScreen.jsx). useLinkImage é o toggle "mostrar imagem do link":
  // começa ligado automaticamente assim que uma imagem é encontrada (se o
  // item já tinha isso salvo, respeita a escolha anterior).
  const [linkImage, setLinkImage] = useState(initialValues?.linkImage || null);
  const [useLinkImage, setUseLinkImage] = useState(initialValues?.useLinkImage ?? false);
  const [loadingLinkImage, setLoadingLinkImage] = useState(false);
  const debounceRef = useRef(null);
  const lastFetchedLinkRef = useRef(initialValues?.link || null);

  useHidesTabBar(true);

  // Busca a imagem do link automaticamente, com debounce — dispara de novo
  // só quando o link muda de verdade (não a cada re-render), e nunca refaz
  // a busca pro mesmo link que já tinha sido buscado antes (ex: reabrir o
  // modal em modo edição sem mexer no campo).
  useEffect(() => {
    const trimmed = link.trim();
    if (!trimmed || trimmed === lastFetchedLinkRef.current) return;

    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      lastFetchedLinkRef.current = trimmed;
      setLoadingLinkImage(true);
      try {
        const result = await fetchLinkImage(trimmed);
        setLinkImage(result.image);
        // Liga o toggle sozinho só se achou uma imagem nova e o usuário
        // ainda não tinha uma foto manual — não sobrescreve uma decisão
        // anterior (ex: ele já tinha desligado de propósito antes).
        if (result.image) setUseLinkImage(true);
      } catch {
        setLinkImage(null);
      } finally {
        setLoadingLinkImage(false);
      }
    }, LINK_DEBOUNCE_MS);

    return () => clearTimeout(debounceRef.current);
  }, [link]);

  const handlePickPhoto = (file) => {
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const [attemptedSave, setAttemptedSave] = useState(false);
  const nameValid = name.trim().length > 0;
  const canSave = nameValid && !saving;

  const handleSave = async () => {
    if (!canSave) {
      setAttemptedSave(true);
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        category,
        name: name.trim(),
        brand: brand.trim() || null,
        link: link.trim() || null,
        price: price === '' ? null : Number(price),
        quantity,
        notes: notes.trim() || null,
        placeId: place?.id || null,
        placeName: place?.name || null,
        placeTag: place?.tag || null,
        photoFile,
        linkImage,
        useLinkImage,
        ...(initialValues ? {} : { purchased }),
      });
    } finally {
      setSaving(false);
    }
  };

  // A imagem do link só é relevante de mostrar/escolher se não houver foto
  // manual — ela sempre tem prioridade (ver ShoppingScreen.jsx).
  const hasManualPhoto = Boolean(photoFile || photoPreview);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'rgba(28,26,23,0.5)' }}
      />

      <motion.div
        initial={{ y: 24 }}
        animate={{ y: 0 }}
        exit={{ y: 24 }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 480,
          maxHeight: '88dvh',
          overflowY: 'auto',
          background: '#fff',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          boxSizing: 'border-box',
          padding: '18px 22px calc(22px + env(safe-area-inset-bottom))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#1c1a17' }}>
            {initialValues ? 'Editar item' : 'Novo item'}
          </div>
          <div
            onClick={onClose}
            style={{
              width: 30,
              height: 30,
              borderRadius: 11,
              background: '#f9f7f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <CloseIcon size={16} color="#1c1a17" />
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <FieldLabel plain>Categoria</FieldLabel>
          <div style={{ marginTop: 5 }}>
            <Select
              value={category}
              onChange={setCategory}
              options={(categoryOptions || SHOPPING_CATEGORIES).map((c) => ({ value: c, label: c, icon: SHOPPING_CATEGORY_ICON[c] }))}
              allowClear={false}
              buttonStyle={SELECT_BUTTON}
              footerAction={onManageCategories ? { label: 'Adicionar outra', icon: AddIcon, onClick: onManageCategories } : undefined}
              fullWidth
            />
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <FieldLabel plain error={attemptedSave && !nameValid}>Produto</FieldLabel>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Tênis Nike Air Max"
            style={{ ...inputStyle, ...FIELD, marginTop: 5 }}
          />
        </div>

        <div style={{ marginTop: 14 }}>
          <FieldLabel plain>Marca (opcional)</FieldLabel>
          <input
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="Ex: Nike"
            style={{ ...inputStyle, ...FIELD, marginTop: 5 }}
          />
        </div>

        <div style={{ marginTop: 14 }}>
          <FieldLabel plain>Local de compra (opcional)</FieldLabel>
          <div
            onClick={() => setSelectorOpen(true)}
            style={{ ...inputStyle, ...FIELD, marginTop: 5, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}
          >
            {place ? (
              <>
                {place.tag && <span style={{ flex: 'none' }}>{place.tag.split(' ')[0]}</span>}
                <span style={{ flex: 1, minWidth: 0, color: color.dark, fontSize: 14.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{place.name}</span>
                <div
                  onClick={(e) => { e.stopPropagation(); setPlace(null); }}
                  style={{ flex: 'none', width: 22, height: 22, borderRadius: 11, background: color.border, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <CloseIcon size={12} color={color.dark} />
                </div>
              </>
            ) : (
              <>
                <span style={{ flex: 1, color: color.faint, fontSize: 14.5, fontWeight: 600 }}>Vincular a um lugar</span>
                <AltArrowRightIcon size={15} color={color.faintIcon} style={{ flex: 'none' }} />
              </>
            )}
          </div>
        </div>

        <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
          <div style={{ flex: 1 }}>
            <FieldLabel plain>Valor unitário</FieldLabel>
            <input
              value={price === '' || Number(price) === 0 ? '' : formatBRL(Number(price))}
              onChange={(e) => {
                // Máscara de centavos: só os dígitos digitados entram, da
                // direita pra esquerda ("1","2","9","9" -> 12,99).
                const digits = e.target.value.replace(/\D/g, '');
                setPrice(digits === '' || Number(digits) === 0 ? '' : String(Number(digits) / 100));
              }}
              inputMode="numeric"
              placeholder="US$ 0,00"
              style={{ ...inputStyle, ...FIELD, marginTop: 5 }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <FieldLabel plain>Imposto ({(FLORIDA_SALES_TAX_RATE * 100).toFixed(1)}%)</FieldLabel>
            <input
              value={formatBRL(shoppingUnitTax(Number(price)))}
              readOnly
              tabIndex={-1}
              style={{ ...inputStyle, ...FIELD, marginTop: 5, background: color.surfaceMuted, color: color.muted }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <FieldLabel plain>Total c/ imposto</FieldLabel>
            <input
              value={formatBRL(shoppingUnitWithTax(Number(price)))}
              readOnly
              tabIndex={-1}
              style={{ ...inputStyle, ...FIELD, marginTop: 5, background: color.surfaceMuted, color: color.muted, fontWeight: 800 }}
            />
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <FieldLabel plain>Quantidade</FieldLabel>
            {quantity > 1 && price !== '' && Number(price) > 0 && (
              <div style={{ color: color.muted, fontSize: 12, fontWeight: 700 }}>
                Total: US$ {formatUSD(shoppingUnitWithTax(Number(price)) * quantity)}
              </div>
            )}
          </div>
          <div style={{ marginTop: 5 }}>
            <QuantityStepper value={quantity} onChange={setQuantity} field />
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <FieldLabel plain>Onde comprar online (opcional)</FieldLabel>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://..."
            style={{ ...inputStyle, ...FIELD, marginTop: 5 }}
          />
        </div>

        {!hasManualPhoto && (loadingLinkImage || linkImage) && (
          <div
            style={{
              marginTop: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: 10,
              borderRadius: 14,
              background: '#f9f7f2',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                flex: 'none',
                overflow: 'hidden',
                background: '#eee9df',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {loadingLinkImage ? (
                <div style={{ width: 16, height: 16, borderRadius: 8, border: '2px solid #d8d2c4', borderTopColor: '#1c1a17', animation: 'spin 0.7s linear infinite' }} />
              ) : (
                <img src={linkImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: '#1c1a17', fontSize: 13, fontWeight: 700 }}>
                {loadingLinkImage ? 'Buscando imagem do link...' : 'Imagem encontrada no link'}
              </div>
              {!loadingLinkImage && (
                <div style={{ color: '#9a9186', fontSize: 11.5, fontWeight: 600, marginTop: 1 }}>
                  Usar como foto do produto
                </div>
              )}
            </div>
            {!loadingLinkImage && <Toggle checked={useLinkImage} onChange={setUseLinkImage} />}
          </div>
        )}

        <div style={{ marginTop: 14 }}>
          <FieldLabel plain>Observação (opcional)</FieldLabel>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex: Comprar no tamanho M"
            rows={2}
            style={{ ...inputStyle, ...FIELD, height: 'auto', padding: '10px 14px', marginTop: 5, resize: 'vertical', fontFamily: 'inherit' }}
          />
        </div>

        <div style={{ marginTop: 14 }}>
          <FieldLabel plain>Foto (opcional)</FieldLabel>
          <label
            style={{
              marginTop: 5,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: 10,
              borderRadius: 14,
              background: '#f9f7f2',
              cursor: 'pointer',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                flex: 'none',
                overflow: 'hidden',
                background: '#eee9df',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {photoPreview ? (
                <img src={photoPreview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <CameraMinimalisticIcon size={18} color="#b3ab9c" />
              )}
            </div>
            <span style={{ color: '#1c1a17', fontSize: 13, fontWeight: 700 }}>
              {photoFile || photoPreview ? 'Trocar foto' : 'Adicionar foto'}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handlePickPhoto(e.target.files[0])}
              style={{ display: 'none' }}
            />
          </label>
          {hasManualPhoto && linkImage && (
            <div style={{ color: '#9a9186', fontSize: 11.5, fontWeight: 600, marginTop: 6 }}>
              A foto enviada aqui tem prioridade sobre a imagem do link.
            </div>
          )}
        </div>

        {!initialValues && (
          <div
            onClick={() => setPurchased((v) => !v)}
            style={{
              marginTop: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: 14,
              borderRadius: radius.card,
              background: purchased ? '#eaf6ee' : color.surfaceMuted,
              border: `1px solid ${purchased ? color.success : 'transparent'}`,
              cursor: 'pointer',
              transition: 'background .2s, border-color .2s',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: color.dark, fontSize: 14, fontWeight: 800 }}>
                {purchased && <CheckSquareIcon size={18} color={color.success} />}
                Item comprado
              </div>
              <div style={{ color: purchased ? color.success : color.muted, fontSize: 12, fontWeight: 600, marginTop: 2 }}>
                {purchased ? 'Será adicionado já marcado como comprado' : 'Será adicionado como pendente'}
              </div>
            </div>
            <Toggle checked={purchased} onChange={setPurchased} />
          </div>
        )}

        <div
          onClick={handleSave}
          style={{
            marginTop: 20,
            padding: 14,
            borderRadius: 16,
            background: canSave ? '#1c1a17' : '#e2ddd2',
            color: '#fff',
            textAlign: 'center',
            fontSize: 14.5,
            fontWeight: 700,
            cursor: canSave ? 'pointer' : 'default',
          }}
        >
          {saving ? 'Salvando...' : 'Salvar'}
        </div>

        {onDelete && (
          <div
            onClick={onDelete}
            style={{
              marginTop: 10,
              padding: 14,
              borderRadius: 16,
              textAlign: 'center',
              fontSize: 14.5,
              fontWeight: 700,
              color: color.danger,
              cursor: 'pointer',
            }}
          >
            Remover item
          </div>
        )}
      </motion.div>

      <AnimatePresence>
        {selectorOpen && (
          <PlaceSelectorModal
            key="place-selector"
            zIndex={40}
            onSelect={(p) => { setPlace(p); setSelectorOpen(false); }}
            onClose={() => setSelectorOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
