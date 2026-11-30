import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';

interface ImagePickerProps {
  value: string;
  onChange: (value: string) => void;
}

const compressImage = async (file: File): Promise<string> => {
  const objectUrl = window.URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Não foi possível abrir a imagem selecionada.'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, 1200 / image.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar a imagem para salvar.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    window.URL.revokeObjectURL(objectUrl);
  }
};

const ImagePicker: React.FC<ImagePickerProps> = ({ value, onChange }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState(false);

  useEffect(() => {
    setPreviewError(false);
  }, [value]);

  const chooseFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setIsProcessing(true);
    try {
      if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
      onChange(await compressImage(file));
    } catch (caughtError) {
      console.error('Não foi possível processar a foto:', caughtError);
      setError(caughtError instanceof Error ? caughtError.message : 'Não foi possível processar a foto.');
    } finally {
      setIsProcessing(false);
      event.target.value = '';
    }
  };

  const urlValue = value.startsWith('data:image/') ? '' : value;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isProcessing}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          <ImagePlus size={17} />
          {isProcessing ? 'Processando foto...' : value ? 'Trocar foto' : 'Escolher foto do PC'}
        </button>
        {value && (
          <button type="button" onClick={() => onChange('')} className="min-h-11 rounded-lg bg-slate-100 px-3 text-sm font-semibold text-slate-700">
            Remover foto
          </button>
        )}
        <input ref={inputRef} type="file" accept="image/*" onChange={chooseFile} className="sr-only" />
      </div>
      <label className="block text-sm font-bold">
        Ou cole URL da foto
        <input
          type="url"
          value={urlValue}
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://..."
          className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2 font-normal"
        />
      </label>
      {value && !previewError ? (
        <img src={value} alt="Prévia da foto escolhida" onError={() => setPreviewError(true)} className="h-36 w-full rounded-lg bg-slate-100 object-cover" />
      ) : (
        <div className="flex h-36 items-center justify-center rounded-lg bg-slate-100 text-sm text-slate-500">
          {previewError ? 'Não foi possível carregar esta imagem.' : 'A prévia da foto aparecerá aqui.'}
        </div>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
};

export default ImagePicker;
