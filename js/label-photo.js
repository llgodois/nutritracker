// Da foto escolhida até os valores do rótulo. O trabalho pesado fica no ocr-worker.js.
const MAX = 1600;

async function toCanvas(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('Não foi possível abrir essa imagem. Tente tirar uma foto nova.'); }
  const k = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  return { canvas, image: ctx.getImageData(0, 0, canvas.width, canvas.height) };
}

/** Devolve { label, photo }. alive() diz se a tela ainda está aberta; se fechar, a leitura é cancelada. */
export async function readLabel(file, { alive, onPhoto, onStep }) {
  const { canvas, image } = await toCanvas(file);
  onPhoto(canvas); onStep('Preparando o leitor…', 0.05);
  const worker = new Worker('js/ocr-worker.js', { type: 'module' });
  let watch;
  try {
    const label = await new Promise((ok, fail) => {
      const broken = () => fail(new Error('Não foi possível carregar o leitor. Verifique a conexão e tente de novo.'));
      watch = setInterval(() => { if (!alive()) ok(null); }, 500);
      worker.onerror = broken;
      worker.onmessage = ({ data }) => {
        if (data.label) ok(data.label);
        else if (data.error === 'load') broken();
        else if (data.error) fail(new Error('A leitura falhou neste aparelho. Tente outra foto ou digite os valores.'));
        else onStep('Lendo os números…', 0.2 + 0.8 * (data.progress ?? 0));
      };
      worker.postMessage({ data: image.data, w: image.width, h: image.height }, [image.data.buffer]);
    });
    return { label, photo: canvas };
  } finally { clearInterval(watch); worker.terminate(); }
}
