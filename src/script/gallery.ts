import { SPRITE_SOURCES, isValidForSource } from '../data/sprite-sources';

declare global {
  interface Window {
    __INITIAL_POKEMON_ID__?: number;
  }
}

interface PokemonInfo {
  names: { en: string; ja: string; zh: string };
  types: string[];
}

let currentId = 1;
let selectedSourceId: string | null = null;
const pokeCache = new Map<number, PokemonInfo>();
const sourceMap = new Map(SPRITE_SOURCES.map((s) => [s.id, s]));

function markImage(img: HTMLImageElement, available: boolean) {
  img.classList.toggle('error', !available);
  img.parentElement?.classList.toggle('show-placeholder', !available);
  if (available) {
    img.parentElement?.removeAttribute('aria-label');
    img.parentElement?.removeAttribute('role');
  } else {
    img.parentElement?.setAttribute('role', 'img');
    img.parentElement?.setAttribute('aria-label', img.alt + (document.documentElement.lang === 'zh' ? '：图片不可用' : ': image unavailable'));
  }
}

export function showToast(message: string) {
  const toast = document.getElementById('toast') as HTMLDivElement | null;
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2000);
}

export function getValidId(): number {
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  const val = parseInt(idInput?.value ?? '1', 10);
  if (Number.isNaN(val)) return 1;
  return Math.max(1, Math.min(1025, val));
}

export function getActiveSourceId(): string | null {
  const grid = document.getElementById('sprite-grid') as HTMLDivElement;
  if (!grid) return null;
  const visibleCards = Array.from(grid.querySelectorAll('.sprite-card:not([hidden])'));
  if (selectedSourceId) {
    const match = visibleCards.find((card) => card.getAttribute('data-source-id') === selectedSourceId);
    if (match) return match.getAttribute('data-source-id');
  }
  return visibleCards[0]?.getAttribute('data-source-id') || null;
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
  if (id !== currentId) return;
  if (info) {
    const { names, types } = info;
    const typeText = types.map((t: string) => `<span class="type-badge type-${t}">${t}</span>`).join('');
    pokeName.innerHTML = `#${id} <span class="name-en">${names.en}</span>` +
      (names.ja ? ` <span class="name-ja">${names.ja}</span>` : '') +
      (names.zh ? ` <span class="name-zh">${names.zh}</span>` : '');
    if (pokeTypes) pokeTypes.innerHTML = typeText;
  }

  // Sync favicon preview when info is available
  if (info) {
    const name = info.names.en.toLowerCase().replace(/[^a-z0-9]/g, '');
    const faviconUrl = `/sprites-gallery/favicons/msikma_pokesprite/pokemon-gen8/regular/${name}.png`;
    const previewImg = document.getElementById('favicon-preview-img') as HTMLImageElement | null;
    if (previewImg) previewImg.src = faviconUrl;
    const hasFaviconPref = localStorage.getItem('preferred-sprite-source');
    if (hasFaviconPref) {
      const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null;
      if (link) link.href = faviconUrl;
    }
  }
}

export function updateImages(): void {
  const id = getValidId();
  currentId = id;
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  if (idInput) idInput.value = String(id);

  const grid = document.getElementById('sprite-grid') as HTMLDivElement;
  if (!grid) return;

  const images = grid.querySelectorAll('.sprite-img');
  images.forEach((img) => {
    const el = img as HTMLImageElement;
    const sourceId = el.dataset.source;
    if (!sourceId) return;
    const source = sourceMap.get(sourceId);
    if (!source) return;

    if (!isValidForSource(id, source)) {
      el.removeAttribute('src');
      markImage(el, false);
    } else {
      const newUrl = source.url(id);
      if (el.src !== newUrl) {
        markImage(el, true);
        el.src = newUrl;
      } else if (el.complete) markImage(el, !!el.naturalWidth);
    }
  });

  const urlTemplate = document.getElementById('url-template') as HTMLElement;
  if (urlTemplate) {
    const sid = getActiveSourceId();
    const source = sid ? SPRITE_SOURCES.find((s) => s.id === sid) : undefined;
    if (source) {
      urlTemplate.textContent = source.url(1).replace(/\/(\d+)\.(png|svg)$/, '/{id}.$2');
    }
  }
}

export function applyGenFilter(): void {
  const genFilter = document.getElementById('gen-filter') as HTMLSelectElement;
  const grid = document.getElementById('sprite-grid') as HTMLDivElement;
  if (!genFilter || !grid) return;

  const gen = genFilter.value;
  let count = 0;
  const cards = grid.querySelectorAll('[data-source-id]');
  cards.forEach((card) => {
    if (card.getAttribute('data-source-id') === 'favicon-preview') return;
    const cardGen = card.getAttribute('data-generation') || '';
    if (!gen || cardGen === gen) {
      count++;
      (card as HTMLElement).hidden = false;
    } else {
      (card as HTMLElement).hidden = true;
    }
  });
  const status = document.getElementById('source-count');
  if (status) status.textContent = document.documentElement.lang.startsWith('zh')
    ? `显示 ${count} 个素材来源` : `${count} sprite source${count === 1 ? '' : 's'} shown`;
  updateImages();
}

export function randomize(): void {
  const id = Math.floor(Math.random() * 1025) + 1;
  const idInput = document.getElementById('poke-id') as HTMLInputElement;
  if (idInput) idInput.value = String(id);
  updateImages();
}

export async function setAsFavicon(sourceId: string, pokemonId: number): Promise<void> {
  const info = await fetchPokemonInfo(pokemonId);
  if (!info) {
    showToast(`Failed to load #${pokemonId}`);
    return;
  }

  let faviconUrl: string;
  if (sourceId === 'favicon-preview') {
    faviconUrl = `/sprites-gallery/favicons/msikma_pokesprite/pokemon-gen8/regular/${info.names.en.toLowerCase().replace(/[^a-z0-9]/g, '')}.png`;
  } else {
    // Build the source URL and fetch as data URI to avoid CORS
    const source = sourceMap.get(sourceId);
    if (!source) {
      showToast(`Unknown source: ${sourceId}`);
      return;
    }
    const imgUrl = source.url(pokemonId);
    try {
      faviconUrl = await urlToDataUri(imgUrl);
    } catch (err) {
      console.warn(`[gallery] Failed to load image from ${source.name}:`, err);
      showToast(`Failed to load image from ${source.name}`);
      return;
    }
  }

  const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null;
  if (link) link.href = faviconUrl;
  localStorage.setItem('preferred-pokemon-id', String(pokemonId));
  localStorage.setItem('preferred-sprite-source', sourceId);
  localStorage.removeItem('preferred-favicon-url');
  showToast(`Set favicon to #${pokemonId} (${info.names.en}) via ${sourceId}`);
}

async function urlToDataUri(url: string): Promise<string> {
  const response = await fetch(url);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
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
    const target = (e.target as HTMLElement).closest('.action-btn') as HTMLElement | null;
    if (!target) return;
    const sid = target.dataset.source;
    if (!sid) return;

    const source = sourceMap.get(sid);
    if (!source) return;
    const label = target.textContent?.trim() || '';
    if (label.includes('URL') || label.includes('复制')) {
      navigator.clipboard.writeText(source.url(currentId));
      showToast('URL copied');
    } else if (label.includes('Favicon') || label.includes('图标')) {
      selectedSourceId = sid;
      setAsFavicon(sid, currentId);
      updateImages();
    }
  });

  copyTemplateBtn?.addEventListener('click', () => {
    const urlTemplate = document.getElementById('url-template') as HTMLElement;
    const text = urlTemplate?.textContent || '';
    if (text) {
      navigator.clipboard.writeText(text);
      showToast('Template copied');
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return;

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
        const sid = getActiveSourceId();
        if (sid) {
          selectedSourceId = sid;
          setAsFavicon(sid, currentId);
          updateImages();
        } else {
          showToast('No visible source to set as favicon');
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

  // Capture cached failures as well as future load/error events, including the local favicon preview.
  grid?.querySelectorAll<HTMLImageElement>('img').forEach(img => {
    img.addEventListener('error', () => markImage(img, false));
    img.addEventListener('load', () => markImage(img, true));
    if (img.complete) markImage(img, !!img.naturalWidth);
  });

  // Theme toggle
  themeToggle?.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  });

  // Initial load
  const initialId = window.__INITIAL_POKEMON_ID__ || 1;
  currentId = initialId;
  if (idInput) idInput.value = String(initialId);
  applyGenFilter();
  updatePokemonInfo(currentId).then(() => {
    // Update favicon href using local trimmed favicons
    const info = pokeCache.get(currentId);
    if (info) {
      const name = info.names.en.toLowerCase().replace(/[^a-z0-9]/g, '');
      const faviconLink = document.getElementById('pokemon-favicon') as HTMLLinkElement | null;
      if (faviconLink) {
        faviconLink.href = `/sprites-gallery/favicons/msikma_pokesprite/pokemon-gen8/regular/${name}.png`;
      }
    }
  });
}

// Auto-init when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGallery);
} else {
  initGallery();
}
