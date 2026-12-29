<script>
  import { onMount } from 'svelte';

  const bridge = globalThis.window?.wallpaperCenter ?? {
    getState: async () => ({
      settings: {},
      library: [],
      monitors: [],
      selectedWallpaper: null,
      history: [],
      favorites: [],
      collections: []
    }),
    refreshDashboard: async () => null,
    scanLibrary: async () => null,
    refreshMonitors: async () => null,
    applyWallpaper: async () => null,
    updateSettings: async () => null,
    toggleFavorite: async () => [],
    createCollection: async () => null,
    deleteCollection: async () => [],
    toggleInCollection: async () => [],
    getDiagnostics: async () => ({ monitorState: 'unknown', wallpaper: null }),
    getWallpaperProperties: async () => [],
    onStateChanged: () => () => {}
  };

  let state = {
    settings: {},
    library: [],
    monitors: [],
    selectedWallpaper: null,
    history: [],
    favorites: [],
    collections: []
  };

  let search = '';
  let view = 'all'; // 'all', 'favorites', 'portrait' or a collection id
  let newCollectionName = '';
  let status = 'Ready';
  let reindexing = false;
  let lastIndexedAt = null;
  let activePreview = null;
  let diagnostics = {
    monitorState: 'unknown',
    wallpaper: null
  };

  let previewProperties = [];
  let previewPropValues = {}; // only the values the user changed for this wallpaper
  let previewSettings = {};
  let pageIndex = 0;
  let pageSize = 24;
  let collapsedSections = { search: false, status: false, monitors: false, diagnostics: false };
  let sidebarOpen = false;

  function toggleSidebar() {
    sidebarOpen = !sidebarOpen;
  }

  function closeSidebar() {
    sidebarOpen = false;
  }

  function toggleSection(name) {
    collapsedSections = { ...collapsedSections, [name]: !collapsedSections[name] };
  }

  function goToPage(page) {
    pageIndex = Math.max(0, Math.min(page, pageCount - 1));
  }

  function toAssetUrl(filePath) {
    if (!filePath) {
      return null;
    }

    if (filePath.startsWith('file://') || filePath.startsWith('http://') || filePath.startsWith('https://') || filePath.startsWith('/@fs/')) {
      return filePath;
    }

    // encodeURI leaves "#" and "?" alone, which would cut the path short.
    const encoded = filePath.split('/').map(encodeURIComponent).join('/');
    return import.meta.env.DEV ? `/@fs${encoded}` : `file://${encoded}`;
  }

  function isVideoFile(filePath) {
    return /\.(mp4|webm|ogv|mkv|mov)$/i.test(filePath ?? '');
  }

  function filterLibrary(library, text) {
    const query = text.trim().toLowerCase();
    if (!query) {
      return library;
    }

    return library.filter((item) => {
      return [item.name, item.author, item.type, ...(item.tags ?? [])]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }

  function filterByView(library, currentView, favorites, collections) {
    if (currentView === 'all') {
      return library;
    }
    if (currentView === 'portrait') {
      return library.filter((item) => item.portrait);
    }
    const ids = currentView === 'favorites'
      ? favorites
      : collections.find((item) => item.id === currentView)?.wallpaperIds ?? [];
    return library.filter((item) => ids.includes(item.id));
  }

  async function addCollection() {
    const name = newCollectionName.trim();
    if (!name) {
      return;
    }
    const collection = await bridge.createCollection(name);
    if (collection) {
      newCollectionName = '';
      status = `Collection ${name} created. Open a preview to add wallpapers.`;
    } else {
      status = `A collection named ${name} already exists`;
    }
  }

  async function removeCollection(collection) {
    if (window.confirm(`Delete the collection "${collection.name}"? The wallpapers are kept.`)) {
      view = 'all';
      await bridge.deleteCollection(collection.id);
    }
  }

  function resetPage(_search, _view) {
    pageIndex = 0;
  }

  $: activeCollection = state.collections.find((item) => item.id === view) ?? null;
  $: resetPage(search, view);
  $: filteredLibrary = filterLibrary(filterByView(state.library, view, state.favorites, state.collections), search);
  $: pageCount = Math.max(1, Math.ceil(filteredLibrary.length / pageSize));
  $: if (pageIndex >= pageCount) {
    pageIndex = pageCount - 1;
  }

  async function loadState() {
    state = await bridge.getState();
    lastIndexedAt = state.lastIndexedAt ?? null;
    diagnostics = await bridge.getDiagnostics();
  }

  async function refreshAll() {
    status = 'Refreshing library and monitors...';
    await bridge.refreshDashboard();
    await loadState();
    status = 'Ready';
  }

  async function forceReindex() {
    if (reindexing) return;
    reindexing = true;
    status = 'Reindexing library...';
    try {
      await bridge.scanLibrary();
      await loadState();
      status = 'Reindex complete';
      lastIndexedAt = state.lastIndexedAt ?? Date.now();
    } catch (e) {
      status = 'Reindex failed';
      console.error(e);
    } finally {
      reindexing = false;
      setTimeout(() => (status = 'Ready'), 1500);
    }
  }

  async function applyWallpaper(item) {
    status = `Applying ${item.name}...`;
    const result = await bridge.applyWallpaper({ wallpaperId: item.id, mode: 'single' });
    await loadState();
    if (result?.started) {
      status = `Selected ${item.name}`;
      return;
    }

    status = result?.reason ?? `Unable to apply ${item.name}`;
  }

  async function previewItem(item) {
    activePreview = item;
    const { scaling, fps, playMusic, volume, particles, parallax, mouseInteractive, mousePan } = state.settings ?? {};
    previewSettings = { scaling, fps, playMusic, volume, particles, parallax, mouseInteractive, mousePan };
    previewPropValues = { ...(state.settings?.wallpaperProperties?.[item.id] ?? {}) };
    previewProperties = [];
    await loadPreviewProperties();
  }

  // Some properties only show up for certain values of the others.
  async function loadPreviewProperties() {
    const item = activePreview;
    const values = previewPropValues;
    if (item.sourceType === 'steam-workshop' || item.sourceType === 'local-folder') {
      try {
        const props = await bridge.getWallpaperProperties(item.sourcePath, values);
        // Another preview or value may have been chosen while this one was loading.
        if (activePreview === item && previewPropValues === values) {
          previewProperties = props;
        }
      } catch (e) {
        console.error(e);
      }
    }
  }

  function closePreview() {
    activePreview = null;
    previewProperties = [];
  }

  function handlePreviewKeydown(event) {
    if (event.key === 'Escape' && activePreview) {
      closePreview();
    }
  }

  async function applyPreviewWallpaper() {
    if (!activePreview) {
      return;
    }

    const item = activePreview;
    await bridge.updateSettings({
      ...previewSettings,
      wallpaperProperties: { ...(state.settings?.wallpaperProperties ?? {}), [item.id]: previewPropValues }
    });
    await applyWallpaper(item);
    closePreview();
  }

  function formatArray(value) {
    return Array.isArray(value) ? value.join(', ') : 'none';
  }

  // The engine prints colors as 0-1 floats and reads "r,g,b" as 0-255 integers.
  function colorToHex(value) {
    const text = String(value ?? '');
    const scale = text.includes('.') ? 255 : 1;
    const channels = text.split(',').slice(0, 3).map((part) => Math.round(parseFloat(part) * scale));
    if (channels.length < 3 || channels.some((channel) => !Number.isFinite(channel))) {
      return '#ffffff';
    }
    return `#${channels.map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0')).join('')}`;
  }

  function hexToColor(hex) {
    return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(',');
  }

  function propLabel(prop) {
    // Untranslated Wallpaper Engine keys such as ui_browse_properties_scheme_color.
    return prop.description && !prop.description.startsWith('ui_') ? prop.description : prop.name;
  }

  function updatePreviewProp(name, value) {
    previewPropValues = { ...previewPropValues, [name]: value };
    void loadPreviewProperties();
  }

  function resetPreviewProps() {
    previewPropValues = {};
    void loadPreviewProperties();
  }

  onMount(() => {
    void loadState();
    const unsubscribe = bridge.onStateChanged((nextState) => {
      state = nextState;
    });

    return unsubscribe;
  });
</script>

<svelte:head>
  <title>Wallpaper Center</title>
</svelte:head>

<svelte:window on:keydown={handlePreviewKeydown} />

<main class="shell" class:sidebar-visible={sidebarOpen}>
  <!-- Hamburger button -->
  <button class="hamburger" on:click={toggleSidebar} aria-label="Toggle sidebar" class:open={sidebarOpen}>
    <span></span>
    <span></span>
    <span></span>
  </button>

  <!-- Overlay for mobile -->
  {#if sidebarOpen}
    <div class="sidebar-overlay" on:click={closeSidebar} role="presentation"></div>
  {/if}

  <aside class="sidebar" class:open={sidebarOpen}>
    <div class="brand">
      <div class="brand-mark"></div>
      <div>
        <h1>Wallpaper Center</h1>
        <p>Hyprland workspace</p>
      </div>
    </div>

    <div class="sidebar-label">Workspace controls</div>

    <section class="panel compact section-collapse">
      <button class="section-toggle" on:click={() => toggleSection('search')}>
        <span class="chevron" class:chevron-open={!collapsedSections.search}>▶</span>
        <h2>Search &amp; filter</h2>
      </button>
      {#if !collapsedSections.search}
        <div class="section-body">
          <input bind:value={search} placeholder="Name, author, tag, type" />
          <div class="action-row">
            <button class="btn-sm" on:click={refreshAll}>Refresh</button>
            <button class="btn-sm" on:click={forceReindex} disabled={reindexing}>Reindex</button>
            {#if lastIndexedAt}
              <small class="muted">{new Date(lastIndexedAt).toLocaleString()}</small>
            {/if}
          </div>
        </div>
      {/if}
    </section>

    <section class="panel compact section-collapse">
      <button class="section-toggle" on:click={() => toggleSection('status')}>
        <span class="chevron" class:chevron-open={!collapsedSections.status}>▶</span>
        <h2>Status</h2>
      </button>
      {#if !collapsedSections.status}
        <div class="section-body">
          <p>{status}</p>
          <label class="toggle-row">
            <span>Pause on fullscreen</span>
            <input type="checkbox" checked={state.settings?.pauseOnFullscreen !== false} on:change={(e) => bridge.updateSettings({ pauseOnFullscreen: e.target.checked })} />
          </label>
        </div>
      {/if}
    </section>

    <section class="panel compact section-collapse">
      <button class="section-toggle" on:click={() => toggleSection('monitors')}>
        <span class="chevron" class:chevron-open={!collapsedSections.monitors}>▶</span>
        <h2>Monitors</h2>
      </button>
      {#if !collapsedSections.monitors}
        <div class="section-body">
          {#if state.monitors.length > 0}
            {#each state.monitors as monitor}
              <div class="monitor-row">
                <strong>{monitor.name}</strong>
                <span>{monitor.width}x{monitor.height}</span>
              </div>
            {/each}
          {:else}
            <p class="muted">Waiting for Hyprland monitor data.</p>
          {/if}
        </div>
      {/if}
    </section>

    <section class="panel compact diagnostic-panel section-collapse">
      <button class="section-toggle" on:click={() => toggleSection('diagnostics')}>
        <span class="chevron" class:chevron-open={!collapsedSections.diagnostics}>▶</span>
        <div class="panel-head">
          <h2>Diagnostics</h2>
          <span class="diag-badge">{diagnostics.monitorState ?? 'unknown'}</span>
        </div>
      </button>
      {#if !collapsedSections.diagnostics}
        <div class="section-body">
          {#if diagnostics.wallpaper?.lastApplyTrace}
            <div class="diag-row">
              <span>Backend</span>
              <strong>{diagnostics.wallpaper.lastApplyTrace.backend ?? 'none'}</strong>
            </div>
            <div class="diag-row">
              <span>Assets dir</span>
              <strong>{diagnostics.wallpaper.lastApplyTrace.assetsDir ?? 'none'}</strong>
            </div>
            <div class="diag-row">
              <span>Wallpaper</span>
              <strong>{diagnostics.wallpaper.lastApplyTrace.selectedWallpaperId ?? 'none'}</strong>
            </div>
            <div class="diag-row">
              <span>Asset path</span>
              <strong>{diagnostics.wallpaper.lastApplyTrace.assetPath ?? 'none'}</strong>
            </div>
            <div class="diag-row">
              <span>Outputs</span>
              <strong>{formatArray(diagnostics.wallpaper.lastApplyTrace.outputs)}</strong>
            </div>
            <div class="diag-row">
              <span>Args</span>
              <strong>{formatArray(diagnostics.wallpaper.lastApplyTrace.args)}</strong>
            </div>
            <div class="diag-row">
              <span>Result</span>
              <strong>{diagnostics.wallpaper.lastApplyTrace.result?.reason ?? (diagnostics.wallpaper.lastApplyTrace.result?.started ? 'started' : 'none')}</strong>
            </div>
            <small class="muted">{diagnostics.wallpaper.lastApplyTrace.timestamp}</small>
          {:else}
            <p class="muted">No diagnostics yet. Apply a wallpaper to capture a trace.</p>
          {/if}
        </div>
      {/if}
    </section>

    {#if activePreview}
      <div class="preview-backdrop" role="presentation" on:click={closePreview}>
        <dialog class="preview-modal panel compact" open aria-modal="true" aria-label={`Preview ${activePreview.name}`} on:click|stopPropagation>
          <div class="panel-head">
            <h2>Preview</h2>
            <button on:click={closePreview}>Close</button>
          </div>

          <div class="preview-header">
            <div>
              <strong>{activePreview.name}</strong>
              <p>{activePreview.author} · {activePreview.type}</p>
            </div>
            <div class="preview-actions">
              <button aria-pressed={state.favorites.includes(activePreview.id)} on:click={() => bridge.toggleFavorite(activePreview.id)}>{state.favorites.includes(activePreview.id) ? '♥ Favorite' : '♡ Favorite'}</button>
              <button on:click={applyPreviewWallpaper}>Apply</button>
            </div>
          </div>

          <div class="preview-meta">
            <span class="meta-chip">{activePreview.resolution}</span>
            <span class="meta-chip">{activePreview.sourceType}</span>
            {#each activePreview.tags.slice(0, 6) as tag}
              <span class="meta-chip">{tag}</span>
            {/each}
          </div>

          {#if state.collections.length > 0}
            <div class="view-row preview-collections">
              <span class="muted">Collections</span>
              {#each state.collections as collection (collection.id)}
                <button
                  class="view-chip"
                  class:active={collection.wallpaperIds.includes(activePreview.id)}
                  aria-pressed={collection.wallpaperIds.includes(activePreview.id)}
                  on:click={() => bridge.toggleInCollection(collection.id, activePreview.id)}
                >{collection.name}</button>
              {/each}
            </div>
          {/if}

          {#if ['steam-workshop', 'local-folder'].includes(activePreview.sourceType)}
          <div class="preview-controls">
            <label class="preview-control">
              <span>Scaling</span>
              <select bind:value={previewSettings.scaling}>
                <option value="fill">Fill</option>
                <option value="fit">Fit</option>
                <option value="stretch">Stretch</option>
                <option value="default">Default</option>
              </select>
            </label>

            <label class="preview-control">
              <span>Music</span>
              <input type="checkbox" bind:checked={previewSettings.playMusic} />
            </label>

            {#if previewSettings.playMusic}
              <label class="preview-control">
                <span>Volume</span>
                <div class="slider-row">
                  <input type="range" min="0" max="100" step="1" bind:value={previewSettings.volume} />
                  <span class="slider-val">{previewSettings.volume}%</span>
                </div>
              </label>
            {/if}

            <label class="preview-control">
              <span>FPS limit</span>
              <div class="slider-row">
                <input type="range" min="10" max="144" step="1" bind:value={previewSettings.fps} />
                <span class="slider-val">{previewSettings.fps}</span>
              </div>
            </label>
            <label class="preview-control">
              <span>Particles</span>
              <input type="checkbox" bind:checked={previewSettings.particles} />
            </label>
            <label class="preview-control">
              <span>Parallax</span>
              <input type="checkbox" bind:checked={previewSettings.parallax} />
            </label>
            <label class="preview-control">
              <span>Mouse interaction</span>
              <input type="checkbox" bind:checked={previewSettings.mouseInteractive} />
            </label>
            {#if previewSettings.mouseInteractive && (activePreview.portrait || !['fit', 'stretch'].includes(previewSettings.scaling))}
              <label class="preview-control" title="Move the mouse over the desktop to see the hidden parts of tall or very wide wallpapers">
                <span>Explore with mouse</span>
                <input type="checkbox" bind:checked={previewSettings.mousePan} />
              </label>
            {/if}
          </div>

          {/if}

          {#if previewProperties.length > 0}
            <div class="preview-properties">
              <div class="panel-head">
                <h3>Customize this wallpaper</h3>
                <button class="btn-sm" on:click={resetPreviewProps} disabled={Object.keys(previewPropValues).length === 0}>Reset</button>
              </div>
              {#each previewProperties as prop (prop.name)}
                {#if prop.type === 'title'}
                <h4>{prop.description.startsWith('ui_') ? prop.name : prop.description}</h4>
                {:else}
                <label class="preview-control">
                  <span>{propLabel(prop)}</span>

                  {#if prop.type === 'boolean'}
                    <input type="checkbox" checked={String(previewPropValues[prop.name] ?? prop.value) === '1'} on:change={(e) => updatePreviewProp(prop.name, e.target.checked ? 1 : 0)} />
                  {:else if prop.type === 'combo' && prop.options.length > 0}
                    <select value={previewPropValues[prop.name] ?? prop.value} on:change={(e) => updatePreviewProp(prop.name, e.target.value)}>
                      {#each prop.options as opt}
                        <option value={opt.value}>{opt.label}</option>
                      {/each}
                    </select>
                  {:else if prop.type === 'slider'}
                    <div class="slider-row">
                      <input type="range" min={prop.min ?? 0} max={prop.max ?? 100} step={prop.step || 'any'} value={previewPropValues[prop.name] ?? prop.value ?? 50} on:input={(e) => updatePreviewProp(prop.name, parseFloat(e.target.value))} />
                      <span class="slider-val">{previewPropValues[prop.name] ?? prop.value ?? 50}</span>
                    </div>
                  {:else if prop.type === 'color'}
                    <input type="color" value={colorToHex(previewPropValues[prop.name] ?? prop.value)} on:change={(e) => updatePreviewProp(prop.name, hexToColor(e.target.value))} />
                  {:else}
                    <input type="text" value={previewPropValues[prop.name] ?? prop.value ?? ''} on:change={(e) => updatePreviewProp(prop.name, e.target.value)} />
                  {/if}
                </label>
                {/if}
              {/each}
            </div>
          {/if}

          <div class="preview-canvas">
            {#if activePreview.previewKind === 'html' && activePreview.previewPath}
              <iframe sandbox="allow-scripts" class="html-preview modal-preview" src={toAssetUrl(activePreview.previewPath)} title={activePreview.name}></iframe>
            {:else if activePreview.previewPath && !isVideoFile(activePreview.previewPath)}
              <img class="media-preview modal-preview" src={toAssetUrl(activePreview.previewPath)} alt={activePreview.name} />
            {:else if activePreview.previewPath}
              <video class="media-preview modal-preview" src={toAssetUrl(activePreview.previewPath)} controls muted autoplay loop></video>
            {:else if activePreview.thumbnailPath}
              <img class="media-preview modal-preview" src={toAssetUrl(activePreview.thumbnailPath)} alt={activePreview.name} />
            {:else}
              <div class="preview-empty">
                <p class="muted">No preview available for this item.</p>
              </div>
            {/if}
          </div>
        </dialog>
      </div>
    {/if}
  </aside>

  <section class="content">
    <header class="topbar">
      <div>
        <span class="eyebrow">Wallpaper Center / Dashboard</span>
        <h2>Your visual workspace</h2>
      </div>
      <div class="topbar-status">
        <span class="status-dot"></span>
        <span>{status}</span>
      </div>
    </header>

    <section class="hero panel">
      <div class="hero-copy">
        <span class="eyebrow">CURATED FOR YOUR DESKTOP</span>
        <h1>Find a background<br /><em>that feels like yours.</em></h1>
        <p>Browse your local collection and Steam Workshop wallpapers, then apply one to every monitor in seconds.</p>
        <div class="hero-actions">
          <button class="btn-primary" on:click={refreshAll}>Refresh library <span>↗</span></button>
          <button class="btn-ghost" on:click={forceReindex} disabled={reindexing}>{reindexing ? 'Indexing...' : 'Reindex library'}</button>
        </div>
      </div>
      <div class="hero-orbit" aria-hidden="true">
        <div class="orbit-ring orbit-ring-one"></div>
        <div class="orbit-ring orbit-ring-two"></div>
        <div class="orbit-glow"></div>
        <span class="orbit-star star-one">✦</span>
        <span class="orbit-star star-two">✧</span>
        <span class="orbit-star star-three">✦</span>
      </div>
    </section>

    <section class="stats">
      <article class="stat-card panel">
        <div class="stat-icon stat-icon-blue">✦</div>
        <div><span>Library</span><strong>{state.library.length}</strong></div>
      </article>
      <article class="stat-card panel">
        <div class="stat-icon stat-icon-violet">▣</div>
        <div><span>Monitors</span><strong>{state.monitors.length}</strong></div>
      </article>
      <article class="stat-card panel">
        <div class="stat-icon stat-icon-pink">♥</div>
        <div><span>Favorites</span><strong>{state.favorites.length}</strong></div>
      </article>
      <article class="stat-card panel">
        <div class="stat-icon stat-icon-green">◎</div>
        <div><span>Collections</span><strong>{state.collections.length}</strong></div>
      </article>
    </section>

    <section class="panel library-panel">
      <div class="library-heading">
        <div>
          <span class="eyebrow">YOUR COLLECTION</span>
          <h3>Wallpaper library</h3>
        </div>
        <span class="result-count">{filteredLibrary.length} wallpapers</span>
      </div>
      <div class="library-toolbar">
        <label class="search-field">
          <span>⌕</span>
          <input bind:value={search} placeholder="Search by name, author or tag" aria-label="Search wallpapers" />
        </label>
        <span class="page-info">{filteredLibrary.length > 0 ? pageIndex * pageSize + 1 : 0}&ndash;{Math.min((pageIndex + 1) * pageSize, filteredLibrary.length)} of {filteredLibrary.length}</span>
      </div>

      <div class="view-row">
        <button class="view-chip" class:active={view === 'all'} on:click={() => (view = 'all')}>All</button>
        <button class="view-chip" class:active={view === 'favorites'} on:click={() => (view = 'favorites')}>♥ Favorites ({state.favorites.length})</button>
        <button class="view-chip" class:active={view === 'portrait'} on:click={() => (view = 'portrait')}>Vertical ({state.library.filter((item) => item.portrait).length})</button>
        {#each state.collections as collection (collection.id)}
          <button class="view-chip" class:active={view === collection.id} on:click={() => (view = collection.id)}>{collection.name} ({collection.wallpaperIds.length})</button>
        {/each}
        <form class="view-form" on:submit|preventDefault={addCollection}>
          <input bind:value={newCollectionName} maxlength="60" placeholder="New collection" aria-label="New collection name" />
          <button class="btn-sm" type="submit" disabled={!newCollectionName.trim()}>Add</button>
        </form>
        {#if activeCollection}
          <button class="btn-sm" on:click={() => removeCollection(activeCollection)}>Delete collection</button>
        {/if}
      </div>

      {#if filteredLibrary.length > 0}
        <div class="library-grid">
          {#each filteredLibrary.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize) as item}
            <article class="library-card" class:selected-card={state.selectedWallpaper?.wallpaperId === item.id}>
              <div class="thumbnail" style={`background-image: linear-gradient(135deg, rgba(255,255,255,0.16), rgba(255,255,255,0.04)), url('${toAssetUrl(item.thumbnailPath) ?? ''}')`}>
                {#if !item.thumbnailPath}
                  <span>No preview</span>
                {/if}
                <div class="thumbnail-topline">
                  <span class="source-badge">{item.sourceType === 'steam-workshop' ? 'Workshop' : 'Local'}</span>
                  {#if item.portrait}<span class="source-badge" title="Fills the width; move the mouse up and down to see the rest">Vertical</span>{/if}
                  {#if state.selectedWallpaper?.wallpaperId === item.id}<span class="active-badge">Active</span>{/if}
                </div>
                <button
                  class="favorite-toggle"
                  class:active={state.favorites.includes(item.id)}
                  aria-pressed={state.favorites.includes(item.id)}
                  aria-label={`Favorite ${item.name}`}
                  on:click={() => bridge.toggleFavorite(item.id)}
                >{state.favorites.includes(item.id) ? '♥' : '♡'}</button>
                <button class="quick-preview" on:click={() => previewItem(item)} aria-label={`Preview ${item.name}`}>↗</button>
              </div>
              <div class="card-body">
                <div>
                  <h4 title={item.name}>{item.name}</h4>
                  <p>{item.author} <span class="card-dot">·</span> {item.type}</p>
                </div>
                <div class="meta-row">
                  <span class="resolution-pill">{item.resolution}</span>
                </div>
                <div class="tag-row">
                  {#each item.tags.slice(0, 4) as tag}
                    <span>{tag}</span>
                  {/each}
                </div>
                <div class="card-actions">
                  <button class="btn-card-secondary" on:click={() => previewItem(item)}>Preview</button>
                  <button class="btn-card-primary" on:click={() => applyWallpaper(item)}>Apply wallpaper <span>↗</span></button>
                </div>
              </div>
            </article>
          {/each}
        </div>

        <div class="pagination">
          <button class="btn-sm" on:click={() => goToPage(pageIndex - 1)} disabled={pageIndex <= 0}>Previous</button>
          <span class="page-dots">
            {#each Array(pageCount) as _, i}
              <button class="page-btn" class:active={i === pageIndex} on:click={() => goToPage(i)}>{i + 1}</button>
            {/each}
          </span>
          <button class="btn-sm" on:click={() => goToPage(pageIndex + 1)} disabled={pageIndex >= pageCount - 1}>Next</button>
        </div>
      {:else}
        <div class="empty-state">
          {#if search.trim()}
            <h4>No matches for "{search.trim()}"</h4>
          {:else if view === 'favorites'}
            <h4>No favorites yet</h4>
            <p>Mark wallpapers with ♡, then switch between them with SUPER + ALT + ← / →.</p>
          {:else if activeCollection}
            <h4>This collection is empty</h4>
            <p>Open a wallpaper preview and pick this collection to add it.</p>
          {:else}
            <h4>No wallpapers indexed yet</h4>
            <p>Steam Workshop scanning will populate this view automatically once the backend detects content.</p>
          {/if}
        </div>
      {/if}
    </section>
  </section>
</main>
