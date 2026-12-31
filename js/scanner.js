// Leitor de código de barras pela câmera. O decodificador (zxing-wasm) só é baixado no primeiro uso.
let lib;
const loadReader = () => (lib ??= new Promise((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src: 'vendor/zxing/reader.js', onload: ok, onerror: fail });
  document.head.append(s);
}).then(async () => {
  const z = window.ZXingWASM;
  await z.prepareZXingModule({ overrides: { locateFile: (f) => new URL(`vendor/zxing/${f}`, document.baseURI).href }, fireImmediately: true });
  return z;
}).catch((e) => { lib = null; throw e; }));

const REASONS = {
  NotAllowedError: 'O acesso à câmera foi negado. Libere a câmera para este site nas configurações do navegador ou digite o número.',
  NotFoundError: 'Este aparelho não tem uma câmera disponível. Digite o número do código.',
  NotReadableError: 'A câmera está em uso por outro app. Feche-o e tente de novo, ou digite o número.',
};

/**
 * Lê até achar um código ou o vídeo sair da tela (painel fechado ou trocado); nos dois casos a câmera é desligada.
 * Devolve o código, ou null se o vídeo saiu da tela. Falhas viram Error com mensagem pronta para mostrar.
 */
export async function scan(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador não dá acesso à câmera. Digite o número do código.');
  const reader = loadReader(); reader.catch(() => {}); // tratado abaixo, junto com a câmera
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) { throw new Error(REASONS[e.name] ?? 'Não foi possível abrir a câmera. Digite o número do código.'); }
  try {
    if (!video.isConnected) return null;
    video.srcObject = stream;
    await video.play().catch(() => {});
    let z;
    try { z = await reader; } catch { throw new Error('Não foi possível carregar o leitor. Verifique a conexão ou digite o número.'); }
    const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let last = '';
    while (video.isConnected) {
      if (video.videoWidth && !document.hidden) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const [hit] = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 });
        const code = hit?.isValid ? hit.text.replace(/\D/g, '') : '';
        if (code && code === last) return code; // duas leituras iguais evitam número trocado
        if (code) last = code;
      }
      await new Promise((ok) => setTimeout(ok, 120));
    }
    return null;
  } finally { stream.getTracks().forEach((t) => t.stop()); }
}
