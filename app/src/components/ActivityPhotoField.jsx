import { useRef, useState } from 'react';
import { CameraMinimalisticIcon } from '@solar-icons/react/linear/camera-minimalistic';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { color, radius } from '../design-system/index.js';
import { uploadPlacePhoto } from '../api/itineraryApi.js';
import { fileToResizedDataUrl } from '../utils/resizeImage.js';
import { showErrorToast } from '../hooks/useToast.js';

// Imagem exibida no card de um item do roteiro: a imagem própria do item tem
// prioridade; sem ela, vale a foto do lugar/atração vinculado.
export function activityDisplayPhoto(activity) {
  return activity.photo || (activity.place || activity.attraction)?.photo || null;
}

// Campo "Imagem" da edição/criação de um item do roteiro (item simples, card
// de roteiro e subitem). Envia o arquivo assim que é escolhido (mesmo upload
// de Lugares/Compras) e devolve só a URL via onChange; null remove.
export default function ActivityPhotoField({ photo, onChange, compact = false }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const thumb = compact ? 32 : 40;

  const handlePick = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await fileToResizedDataUrl(file, 1200);
      const blob = await (await fetch(dataUrl)).blob();
      const { url } = await uploadPlacePhoto(new File([blob], 'item.jpg', { type: 'image/jpeg' }));
      onChange(url);
    } catch (err) {
      showErrorToast(err, 'Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      onChange={(e) => handlePick(e.target.files[0])}
      style={{ display: 'none' }}
    />
  );

  if (photo) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 10, padding: compact ? 6 : 8, borderRadius: radius.input, background: color.surfaceMuted }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 10, flex: 1, minWidth: 0, cursor: 'pointer' }}>
          <div style={{ width: thumb, height: thumb, borderRadius: compact ? 8 : 10, flex: 'none', overflow: 'hidden', background: color.imagePlaceholder }}>
            <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          </div>
          <div style={{ flex: 1, minWidth: 0, color: color.dark, fontSize: compact ? 12 : 13, fontWeight: 800 }}>
            {uploading ? 'Enviando...' : 'Trocar imagem'}
          </div>
          {input}
        </label>
        <button
          type="button"
          aria-label="Remover imagem"
          onClick={() => onChange(null)}
          style={{ flex: 'none', width: compact ? 20 : 22, height: compact ? 20 : 22, borderRadius: 11, border: 0, background: color.danger, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
        >
          <CloseIcon size={compact ? 11 : 12} color={color.white} />
        </button>
      </div>
    );
  }

  return (
    <label
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? 4 : 6,
        padding: compact ? '5px 8px' : '6px 10px',
        borderRadius: radius.badge,
        background: color.surfaceMuted,
        color: color.dark,
        fontSize: compact ? 11 : 12,
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      <CameraMinimalisticIcon size={compact ? 12 : 14} color={color.dark} />
      {uploading ? 'Enviando...' : compact ? 'Imagem' : 'Adicionar imagem'}
      {input}
    </label>
  );
}
