import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { CheckCircleIcon } from '@solar-icons/react/bold/check-circle';
import { DangerTriangleIcon } from '@solar-icons/react/bold/danger-triangle';
import { GalleryMinimalisticIcon } from '@solar-icons/react/linear/gallery-minimalistic';
import { useHidesTabBar } from '../hooks/useEditingState.js';
import { fileToResizedDataUrl } from '../utils/resizeImage.js';
import { color, radius } from '../design-system/index.js';

const READ_TIMEOUT_MS = 70000;

// Scanner de nota fiscal em tela cheia: câmera ao vivo + botão de captura.
// Ao capturar, a câmera some e o mesmo espaço mostra a leitura em andamento;
// quando termina vira "Concluído" por um instante e a modal fecha sozinha
// (onDone recebe o resultado, que a tela abre na revisão). Em erro, a própria
// tela mostra a mensagem com "Tentar novamente" (volta à câmera) e "Fechar".
// Sem câmera (permissão negada, navegador sem suporte): oferece escolher uma
// foto da galeria. `onRead(imageDataUrl)` devolve a promise da leitura.
export default function ReceiptScannerModal({ onRead, onDone, onClose }) {
  useHidesTabBar(true);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const [phase, setPhase] = useState('camera'); // camera | reading | done | error
  const [error, setError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [noCamera, setNoCamera] = useState(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    setCameraReady(false);
    setNoCamera(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setNoCamera(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setNoCamera(true);
    }
  }, []);

  useEffect(() => {
    if (phase === 'camera') startCamera();
    return stopCamera;
  }, [phase, startCamera, stopCamera]);

  const read = async (image) => {
    stopCamera();
    setPhase('reading');
    try {
      const receipt = await Promise.race([
        onRead(image),
        new Promise((_, reject) => setTimeout(() => reject(new Error('A leitura demorou demais.')), READ_TIMEOUT_MS)),
      ]);
      if (!receipt.items?.length) {
        throw new Error('Não encontrei itens nessa foto. Tente de novo com a nota inteira e bem iluminada.');
      }
      setPhase('done');
      setTimeout(() => onDone(receipt), 900);
    } catch (err) {
      setError(err?.message || 'Não foi possível ler a nota.');
      setPhase('error');
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    read(canvas.toDataURL('image/jpeg', 0.82));
  };

  const pickFromGallery = async (file) => {
    try {
      read(await fileToResizedDataUrl(file));
    } catch (err) {
      setError(err.message);
      setPhase('error');
    }
  };

  const centered = { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' };
  const pill = { padding: '12px 22px', borderRadius: radius.button, fontSize: 13.5, fontWeight: 800, cursor: 'pointer' };
  const inCamera = phase === 'camera';

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={phase === 'reading' ? undefined : onClose}
        style={{ position: 'absolute', inset: 0, background: 'rgba(28,26,23,0.5)' }}
      />

      <motion.div
        initial={{ y: 24 }}
        animate={{ y: 0 }}
        exit={{ y: 24, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 480,
          background: '#fff',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          padding: '18px 22px calc(22px + env(safe-area-inset-bottom))',
          boxSizing: 'border-box',
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) pickFromGallery(file);
          }}
        />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: color.dark }}>Escanear nota fiscal</div>
          <div
            onClick={phase === 'reading' ? undefined : onClose}
            style={{ width: 30, height: 30, borderRadius: 11, background: color.surfaceMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: phase === 'reading' ? 0.4 : 1 }}
          >
            <CloseIcon size={16} color={color.dark} />
          </div>
        </div>

        {/* Área única: câmera, leitura, concluído ou erro ocupam o mesmo espaço. */}
        <div
          style={{
            position: 'relative',
            marginTop: 14,
            height: '56dvh',
            maxHeight: 520,
            borderRadius: 20,
            overflow: 'hidden',
            background: inCamera ? '#000' : color.surfaceMuted,
          }}
        >
          {inCamera && (
            <>
              <video ref={videoRef} playsInline muted autoPlay style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              {noCamera && (
                <div style={{ ...centered, color: '#fff' }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>Não consegui abrir a câmera</div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, opacity: 0.75 }}>Permita o acesso à câmera ou escolha uma foto da galeria.</div>
                  <div onClick={() => fileRef.current?.click()} style={{ ...pill, background: '#fff', color: color.dark }}>Escolher da galeria</div>
                </div>
              )}
              {cameraReady && (
                <div style={{ position: 'absolute', top: 12, left: 0, right: 0, textAlign: 'center', color: '#fff', fontSize: 12.5, fontWeight: 700, textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>
                  Enquadre a nota inteira
                </div>
              )}
              <div style={{ position: 'absolute', left: 0, right: 0, bottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div
                  onClick={cameraReady ? capture : undefined}
                  style={{ width: 68, height: 68, borderRadius: 34, border: '4px solid #fff', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: cameraReady ? 1 : 0.4, cursor: cameraReady ? 'pointer' : 'default' }}
                >
                  <div style={{ width: 50, height: 50, borderRadius: 25, background: '#fff' }} />
                </div>
                <div
                  onClick={() => fileRef.current?.click()}
                  style={{ position: 'absolute', right: 16, width: 42, height: 42, borderRadius: 14, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                >
                  <GalleryMinimalisticIcon size={20} color="#fff" />
                </div>
              </div>
            </>
          )}

          {phase === 'reading' && (
            <div style={centered}>
              <style>{'@keyframes rcpt-spin{to{transform:rotate(360deg)}}'}</style>
              <div style={{ width: 44, height: 44, borderRadius: 22, border: `4px solid ${color.border}`, borderTopColor: color.dark, animation: 'rcpt-spin 0.9s linear infinite' }} />
              <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Lendo a nota fiscal...</div>
              <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600 }}>Isso pode levar alguns segundos</div>
            </div>
          )}

          {phase === 'done' && (
            <motion.div initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25 }} style={centered}>
              <CheckCircleIcon size={56} color={color.success} />
              <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Concluído</div>
            </motion.div>
          )}

          {phase === 'error' && (
            <div style={centered}>
              <DangerTriangleIcon size={48} color={color.danger} />
              <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Não foi possível ler</div>
              <div style={{ color: color.muted, fontSize: 13, fontWeight: 600, maxWidth: 300 }}>{error}</div>
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <div onClick={onClose} style={{ ...pill, background: '#fff', color: color.dark }}>Fechar</div>
                <div onClick={() => setPhase('camera')} style={{ ...pill, background: color.dark, color: '#fff' }}>Tentar novamente</div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
