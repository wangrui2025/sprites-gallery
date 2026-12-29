import { SPRITE_SOURCES, isValidForSource } from '../data/sprite-sources';
import { ui } from '../i18n/ui';

declare global {
  interface Window {
    __INITIAL_POKEMON_ID__?: number;
  }
}

interface PokemonInfo {
  names: { en: string; ja: string; zh: string };
  types: string[];
}

interface FaviconChoice {
  sourceId: string;
  pokemonId: number;
}

let currentId = 1;
let faviconChoice: FaviconChoice | null = null;
let faviconRequest = 0;
let toastTimer: number | undefined;
const pokeCache = new Map<number, PokemonInfo>();
const sourceMap = new Map(SPRITE_SOURCES.map((s) => [s.id, s]));
const t = document.documentElement.lang === 'zh' ? ui.zh : ui.en;
const faviconCacheKey = 'preferred-favicon-url';

export function showToast(message: string) {
  const toast = document.getElementById('toast') as HTMLDivElement | null;
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2000);
}

export function getValidId(): number {
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  const val = parseInt(idInput?.value ?? '1', 10);
  if (Number.isNaN(val)) return 1;
  return Math.max(1, Math.min(1025, val));
}

export function getActiveSourceId(): string | null {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.source-card:not([hidden]) [data-action="favicon"]:enabled');
  const active = Array.from(buttons).find((button) => button.getAttribute('aria-pressed') === 'true') ?? buttons[0];
  return active?.closest<HTMLElement>('.source-card')?.dataset.sourceId ?? null;
}

export async function fetchPokemonInfo(id: number): Promise<PokemonInfo | null> {
  if (pokeCache.has(id)) {
    return pokeCache.get(id)!;
  }
  try {
    const [pokemonRes, speciesRes] = await Promise.all([
      fetch(`https://pokeapi.co/api/v2/pokemon/${id}`),
      fetch(`https://pokeapi.co/api/v2/pokemon-species/${id}`),
    ]);
    if (!pokemonRes.ok) return null;
    const pokemon = await pokemonRes.json();
    const species = speciesRes.ok ? await speciesRes.json() : null;

    const names = species?.names ?? [];
    const getName = (lang: string) =>
      names.find((n: any) => n.language.name === lang)?.name ?? '';

    const info: PokemonInfo = {
      names: {
        en: getName('en') || pokemon.name.charAt(0).toUpperCase() + pokemon.name.slice(1),
        ja: getName('ja-hrkt') || getName('ja') || '',
        zh: getName('zh-hans') || getName('zh-hant') || '',
      },
      types: pokemon.types.map((t: any) => t.type.name),
    };
    pokeCache.set(id, info);
    return info;
  } catch (err) {
    console.warn(`[gallery] Failed to fetch Pokemon #${id}:`, err);
    return null;
  }
}

export async function updatePokemonInfo(id: number): Promise<void> {
  const pokeName = document.getElementById('poke-name') as HTMLElement;
  const pokeTypes = document.getElementById('poke-types') as HTMLElement;
  if (!pokeName) return;

  // Show ID immediately — name comes from async fetch
  pokeName.textContent = `#${id}`;
  if (pokeTypes) pokeTypes.innerHTML = '';

  const info = await fetchPokemonInfo(id);
  if (info && id === currentId) {
    const { names, types } = info;
    const typeText = types.map((t: string) => `<span class="type-badge type-${t}">${t}</span>`).join('');
    pokeName.innerHTML = `#${id} <span class="name-en">${names.en}</span>` +
      (names.ja ? ` <span class="name-ja">${names.ja}</span>` : '') +
      (names.zh ? ` <span class="name-zh">${names.zh}</span>` : '');
    if (pokeTypes) pokeTypes.innerHTML = typeText;
  }
}

function setSpriteAvailability(img: HTMLImageElement, available: boolean) {
  img.parentElement?.classList.toggle('show-placeholder', !available);
  img.closest('.source-card')?.querySelectorAll<HTMLButtonElement>('.action-btn').forEach((button) => {
    button.disabled = !available;
  });
}

function updateFaviconSelection() {
  document.querySelectorAll<HTMLButtonElement>('[data-action="favicon"]').forEach((button) => {
    const sourceId = button.closest<HTMLElement>('.source-card')?.dataset.sourceId;
    const selected = faviconChoice?.pokemonId === currentId && faviconChoice.sourceId === sourceId;
    button.setAttribute('aria-pressed', String(selected));
  });
}

function updateUrlTemplate() {
  const urlTemplate = document.getElementById('url-template');
  const copyTemplate = document.querySelector<HTMLButtonElement>('#copy-template');
  const sourceId = getActiveSourceId();
  const source = sourceId ? sourceMap.get(sourceId) : undefined;
  if (urlTemplate) {
    urlTemplate.textContent = source
      ? source.url(1).replace(/\/(\d+)\.(png|svg)$/, '/{id}.$2')
      : t['section.noTemplate'];
  }
  if (copyTemplate) copyTemplate.disabled = !source;
}

export function updateImages(): void {
  const id = getValidId();
  currentId = id;
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  if (idInput) idInput.value = String(id);

  const grid = document.getElementById('sprite-grid') as HTMLDivElement;
  if (!grid) return;

  grid.querySelectorAll<HTMLImageElement>('.sprite-img').forEach((img) => {
    const sourceId = img.dataset.source;
    if (!sourceId) return;
    const source = sourceMap.get(sourceId);
    if (!source) return;

    if (!isValidForSource(id, source)) {
      img.removeAttribute('src');
      setSpriteAvailability(img, false);
    } else {
      const newUrl = source.url(id);
      if (img.src !== newUrl) {
        setSpriteAvailability(img, true);
        img.src = newUrl;
      } else if (img.complete && img.naturalWidth === 0) {
        setSpriteAvailability(img, false);
      }
    }
  });

  updateFaviconSelection();
  updateUrlTemplate();
}

export function applyGenFilter(): void {
  const genFilter = document.getElementById('gen-filter') as HTMLSelectElement;
  const grid = document.getElementById('sprite-grid') as HTMLDivElement;
  if (!genFilter || !grid) return;

  const gen = genFilter.value;
  genFilter.toggleAttribute('data-filtered', !!gen);
  grid.querySelectorAll<HTMLElement>('.source-card').forEach((card) => {
    card.hidden = !!gen && card.dataset.generation !== gen;
  });
  updateUrlTemplate();
}

export function randomize(): void {
  const id = Math.floor(Math.random() * 1025) + 1;
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  if (idInput) idInput.value = String(id);
  updateImages();
}

function displayFavicon(url: string, description: string) {
  const link = document.querySelector<HTMLLinkElement>('#pokemon-favicon');
  const preview = document.querySelector<HTMLImageElement>('#favicon-preview-img');
  const caption = document.getElementById('favicon-source');
  if (link) {
    // A source favicon may be SVG or PNG.
    link.removeAttribute('type');
    link.href = url;
  }
  if (preview) preview.src = url;
  if (caption) caption.textContent = description;
}

export async function setAsFavicon(sourceId: string, pokemonId: number, restore = false): Promise<void> {
  const source = sourceMap.get(sourceId);
  if (!source || !isValidForSource(pokemonId, source)) return;
  const request = ++faviconRequest;
  if (faviconChoice?.pokemonId === pokemonId && faviconChoice.sourceId === sourceId) return;

  const cachedUrl = restore ? await readCachedFavicon({ sourceId, pokemonId }) : null;
  let url: string;
  try {
    url = cachedUrl ?? await urlToDataUri(source.url(pokemonId));
    if (!cachedUrl) await decodeImage(url);
  } catch {
    if (request === faviconRequest) showToast(t['toast.faviconFailed']);
    return;
  }
  if (request !== faviconRequest) return;

  faviconChoice = { sourceId, pokemonId };
  const description = `#${pokemonId} · ${source.name}`;
  displayFavicon(url, description);
  updateFaviconSelection();
  updateUrlTemplate();
  try {
    if (!restore) {
      localStorage.setItem('preferred-pokemon-id', String(pokemonId));
      localStorage.setItem('preferred-sprite-source', sourceId);
    }
    // Keep the choice usable after reload even when the source CDN is unavailable.
    if (!cachedUrl) localStorage.setItem(faviconCacheKey, JSON.stringify({ ...faviconChoice, url }));
  } catch {
    // If the image exceeds the storage quota, its source and ID can still restore it.
  }
  if (!restore) {
    showToast(`${t['toast.faviconSet']} ${description}`);
  }
}

async function readCachedFavicon(choice: FaviconChoice): Promise<string | null> {
  try {
    const cached = JSON.parse(localStorage.getItem(faviconCacheKey) ?? 'null');
    if (cached?.sourceId === choice.sourceId && cached.pokemonId === choice.pokemonId &&
        typeof cached.url === 'string' && cached.url.startsWith('data:image/')) {
      await decodeImage(cached.url);
      return cached.url;
    }
  } catch {
    // Older or undecodable cache entries fall back to the canonical source URL.
  }
  return null;
}

async function decodeImage(url: string): Promise<void> {
  const image = new Image();
  image.src = url;
  await image.decode();
}

async function urlToDataUri(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Sprite request returned HTTP ${response.status}`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('Sprite response is not an image');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    showToast(t['toast.copyFailed']);
  }
}

export function initGallery(): void {
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  const btnRandom = document.getElementById('btn-random') as HTMLButtonElement;
  const genFilter = document.getElementById('gen-filter') as HTMLSelectElement;
  const grid = document.getElementById('sprite-grid') as HTMLDivElement;
  const copyTemplateBtn = document.getElementById('copy-template') as HTMLButtonElement;
  const themeToggle = document.getElementById('theme-toggle') as HTMLButtonElement;

  // Event listeners
  idInput?.addEventListener('change', () => {
    updateImages();
    updatePokemonInfo(currentId);
  });
  idInput?.addEventListener('input', updateImages);
  btnRandom?.addEventListener('click', () => {
    randomize();
    updatePokemonInfo(currentId);
  });
  genFilter?.addEventListener('change', applyGenFilter);

  grid?.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('.action-btn');
    if (!target || target.disabled) return;
    const sourceId = target.closest<HTMLElement>('.source-card')?.dataset.sourceId;
    const source = sourceId ? sourceMap.get(sourceId) : undefined;
    if (!source || !isValidForSource(currentId, source)) return;
    if (target.dataset.action === 'copy') {
      void copyText(source.url(currentId), t['toast.urlCopied']);
    } else if (target.dataset.action === 'favicon') {
      void setAsFavicon(source.id, currentId);
    }
  });

  copyTemplateBtn?.addEventListener('click', () => {
    const urlTemplate = document.getElementById('url-template') as HTMLElement;
    const text = urlTemplate?.textContent || '';
    if (text) {
      void copyText(text, t['toast.templateCopied']);
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest('input, select, textarea') || target?.isContentEditable) return;

    const idInputEl = document.getElementById('poke-id') as HTMLInputElement;
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        if (idInputEl) idInputEl.value = String(Math.max(1, currentId - 1));
        updateImages();
        updatePokemonInfo(currentId);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (idInputEl) idInputEl.value = String(Math.min(1025, currentId + 1));
        updateImages();
        updatePokemonInfo(currentId);
        break;
      case 'r':
      case 'R':
        e.preventDefault();
        randomize();
        updatePokemonInfo(currentId);
        break;
      case 'f':
      case 'F': {
        e.preventDefault();
        const card = target?.closest<HTMLElement>('.source-card');
        const focusedSource = card?.querySelector('[data-action="favicon"]:enabled') ? card?.dataset.sourceId : null;
        const sourceId = focusedSource || getActiveSourceId();
        if (sourceId) {
          void setAsFavicon(sourceId, currentId);
        } else {
          showToast(t['toast.noSource']);
        }
        break;
      }
    }
  });

  // Hover preloading — prefetch next/prev Pokemon images
  grid?.addEventListener('mouseover', (e) => {
    const img = (e.target as HTMLElement).closest('.sprite-img') as HTMLImageElement | null;
    if (!img) return;
    const sourceId = img.dataset.source;
    if (!sourceId) return;
    const source = sourceMap.get(sourceId);
    if (!source) return;
    // Prefetch current + next 2 IDs
    const nextIds = [currentId, currentId + 1, currentId + 2].filter((id) => id <= 1025);
    nextIds.forEach((id) => {
      if (!isValidForSource(id, source)) return;
      const preload = new Image();
      preload.src = source.url(id);
    });
  });

  // Image error handler
  grid?.addEventListener('error', (e) => {
    const target = e.target as HTMLImageElement;
    if (target.classList.contains('sprite-img')) {
      setSpriteAvailability(target, false);
      updateUrlTemplate();
    }
  }, true);

  // Theme toggle
  themeToggle?.setAttribute('aria-pressed', String(document.documentElement.classList.contains('dark')));
  themeToggle?.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    themeToggle.setAttribute('aria-pressed', String(isDark));
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  });

  // Initial load
  const preferredId = Number(localStorage.getItem('preferred-pokemon-id'));
  const preferredSourceId = localStorage.getItem('preferred-sprite-source');
  const preferredSource = preferredSourceId ? sourceMap.get(preferredSourceId) : undefined;
  const hasPreference = preferredSource && Number.isInteger(preferredId) && isValidForSource(preferredId, preferredSource);
  const initialId = hasPreference ? preferredId : window.__INITIAL_POKEMON_ID__ || 1;
  const initialIcon = document.querySelector<HTMLLinkElement>('#pokemon-favicon');
  if (initialIcon) displayFavicon(initialIcon.href, t['tag.randomFavicon']);
  if (idInput) idInput.value = String(initialId);
  updateImages();
  applyGenFilter();

  const initialInfo = updatePokemonInfo(initialId);
  if (hasPreference) {
    void setAsFavicon(preferredSource.id, preferredId, true);
  } else {
    void initialInfo.then(async () => {
      const info = pokeCache.get(initialId);
      if (!info || faviconRequest) return;
      const name = info.names.en.toLowerCase().replace(/[^a-z0-9]/g, '');
      const url = `/sprites-gallery/favicons/msikma_pokesprite/pokemon-gen8/regular/${name}.png`;
      try {
        await decodeImage(url);
      } catch {
        // Some species lack a local icon. Keep the manifest's random fallback.
        return;
      }
      if (!faviconRequest) displayFavicon(url, `${t['tag.randomFavicon']} · #${initialId}`);
    });
  }
}

// Auto-init when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGallery);
} else {
  initGallery();
}
