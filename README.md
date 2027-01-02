# NutriTracker

App web (PWA) em português para registrar alimentação, água, marmitas, peso, medidas, jejum e treinos. Funciona offline e guarda tudo no próprio aparelho, sem conta e sem servidor.

## Rodar

Não há etapa de build. Sirva a pasta com qualquer servidor estático:

```sh
npm start        # http://localhost:8080 (usa Python 3)
npm test         # testes das regras de cálculo (Node 20+)
```

Para instalar no celular o app precisa estar em HTTPS, por exemplo no GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**. Depois abra o endereço no celular e escolha "Adicionar à tela inicial".

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `js/calc.js` | Regras puras: porções, metas, sequência, recordes, volume |
| `js/db.js` | IndexedDB (Dexie), localStorage, backup |
| `js/foods.js`, `js/exercises.js` | Open Food Facts, USDA, wger e a base embutida |
| `js/view-*.js` | Uma tela por arquivo |
| `js/rest.js`, `js/scanner.js` | Cronômetro de descanso e leitor de código de barras |
| `js/ui.js`, `js/charts.js` | HTML com escape, painel, avisos, gráficos |
| `sw.js` | Uso offline. Ao criar um arquivo novo, inclua-o na lista `SHELL` |
| `data/taco.json` | Gerado por `tools/build-taco.py` a partir da planilha oficial, com medidas caseiras da POF/IBGE ligadas por `tools/medidas.json`. Ficam de fora 5 itens sem valores completos. Para refazer: `python3 tools/build-taco.py <planilha .xls> <pof_medidas_caseiras.csv>` |
| `data/pof.json` | Gerado por `tools/build-pof.py` a partir do PDF do IBGE: composição e medidas caseiras de mais de 1.800 alimentos |
| `data/lanches.json` | Gerado por `tools/build-lanches.py`: lanches do McDonald's e do Burger King (tabelas publicadas pelas redes) e hambúrgueres estimados pelos ingredientes |
| `data/produtos.json` | Gerado por `tools/build-produtos.py`: mais de 22 mil produtos vendidos no Brasil, extraídos do Open Food Facts e filtrados. Base derivada sob a licença ODbL 1.0 |
| `js/label*.js`, `js/ocr*.js` | Leitura da tabela nutricional por foto, feita no aparelho. Modelos em `vendor/ocr`, gerados por `tools/build-ocr.py` |
| `data/exercises.json` | Gerado por `npm run build:exercises`; nomes em português em `tools/nomes-pt.json` |

## Dados e licenças

- Alimentos: TACO, Tabela Brasileira de Composição de Alimentos, 4ª edição (NEPA/Unicamp, 2011), embutida em `data/taco.json`, com medidas caseiras da POF (IBGE) obtidas de [brolesi/taco](https://github.com/brolesi/taco); IBGE, Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil (POF 2008-2009), em `data/pof.json`; [Open Food Facts](https://world.openfoodfacts.org) (ODbL) e [USDA FoodData Central](https://fdc.nal.usda.gov) (domínio público). O USDA usa a chave `DEMO_KEY`, que tem limite baixo de consultas por hora.
- Exercícios: [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (Unlicense) e [wger](https://wger.de) (CC BY-SA).
- Bibliotecas em `vendor/`: Chart.js, Dexie, zxing-wasm 3.1.9 (leitor de código de barras, baixado só no primeiro uso) PP-OCRv6 com ONNX Runtime Web (leitor de rótulos, também baixado só no primeiro uso) e a fonte Inter, com as licenças ao lado.

Os registros existem apenas no navegador. Use **Perfil → Exportar JSON** para ter backup.
