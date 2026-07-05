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
  let status = 'Ready';
  let reindexing = false;
  let lastIndexedAt = null;
  let activePreview = null;
  let diagnostics = {
    monitorState: 'unknown',
    wallpaper: null
  };

  let previewProperties = [];
  let previewScaling = 'fill';
  let previewPropValues = {};
  let pageIndex = 0;
  let pageSize = 24;
  let collapsedSections = { search: false, status: false, monitors: false, diagnostics: false };

  function toggleSection(name) {
    collapsedSections = { ...collapsedSections, [name]: !collapsedSections[name] };
  }

  function goToPage(page) {
    const total = Math.ceil(filteredLibrary().length / pageSize);
    pageIndex = Math.max(0, Math.min(page, total - 1));
  }

  function toAssetUrl(filePath) {
    if (!filePath) {
      return null;
    }

    if (filePath.startsWith('file://') || filePath.startsWith('http://') || filePath.startsWith('https://') || filePath.startsWith('/@fs/')) {
      return filePath;
    }

    if (import.meta.env.DEV) {
      return encodeURI(`/@fs${filePath}`);
    }

    return encodeURI(`file://${filePath}`);
  }

  const filteredLibrary = () => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return state.library;
    }

    return state.library.filter((item) => {
      return [item.name, item.author, item.type, ...(item.tags ?? [])]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  };

  async function loadState() {
    state = await bridge.getState();
    lastIndexedAt = state.lastIndexedAt ?? null;
    diagnostics = await bridge.getDiagnostics();
  }

  async function refreshAll() {
    status = 'Refreshing library and monitors...';
    await Promise.all([bridge.refreshDashboard(), bridge.refreshMonitors(), bridge.scanLibrary()]);
    await loadState();
    status = 'Ready';
  }

  async function forceReindex() {
    if (reindexing) return;
    reindexing = true;
    status = 'Reindexing library...';
    try {
      await bridge.scanLibrary({ force: true });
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
    const result = await bridge.applyWallpaper({ wallpaperId: item.id, mode: 'single', asset: item });
    await loadState();
    if (result?.started) {
      status = `Selected ${item.name}`;
      return;
    }

    status = result?.reason ?? `Unable to apply ${item.name}`;
  }

  async function previewItem(item) {
    activePreview = item;
    previewScaling = state.settings?.scaling ?? 'fill';
    previewPropValues = { ...(state.settings?.wallpaperProperties ?? {}) };

    if (item.sourceType === 'steam-workshop' || item.sourceType === 'local-folder') {
      try {
        const props = await bridge.getWallpaperProperties(item.sourcePath);
        previewProperties = props;
        for (const prop of props) {
          if (previewPropValues[prop.name] === undefined && prop.value !== null) {
            previewPropValues[prop.name] = prop.type === 'boolean' ? (String(prop.value) === '1' || String(prop.value).toLowerCase() === 'true') : prop.value;
          }
        }
      } catch {
        previewProperties = [];
      }
    } else {
      previewProperties = [];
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

    await bridge.updateSettings({ scaling: previewScaling, wallpaperProperties: previewPropValues });
    await applyWallpaper(activePreview);
    closePreview();
  }

  function formatArray(value) {
    return Array.isArray(value) ? value.join(', ') : 'none';
  }

  function updatePreviewProp(name, value) {
    previewPropValues = { ...previewPropValues, [name]: value };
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

<main class="shell">
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-mark"></div>
      <div>
        <h1>Wallpaper Center</h1>
        <p>Hyprland native control</p>
      </div>
    </div>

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

          <div class="preview-controls">
            <label class="preview-control">
              <span>Scaling</span>
              <select bind:value={previewScaling}>
                <option value="fill">Fill</option>
                <option value="fit">Fit</option>
                <option value="stretch">Stretch</option>
                <option value="default">Default</option>
              </select>
            </label>
          </div>

          {#if previewProperties.length > 0}
            <div class="preview-properties">
              <h3>Wallpaper Properties</h3>
              {#each previewProperties as prop}
                <label class="preview-control">
                  <span>{prop.description || prop.name}</span>

                  {#if prop.type === 'boolean'}
                    <input type="checkbox" checked={previewPropValues[prop.name] === true || previewPropValues[prop.name] === '1' || previewPropValues[prop.name] === 1} on:change={(e) => updatePreviewProp(prop.name, e.target.checked ? 1 : 0)} />
                  {:else if prop.type === 'combolist' && prop.options.length > 0}
                    <select value={previewPropValues[prop.name] ?? prop.value} on:change={(e) => updatePreviewProp(prop.name, parseInt(e.target.value))}>
                      {#each prop.options as opt}
                        <option value={opt.value}>{opt.label}</option>
                      {/each}
                    </select>
                  {:else if (prop.type === 'slider' || prop.type === 'slider' || prop.min !== null)}
                    <div class="slider-row">
                      <input type="range" min={prop.min ?? 0} max={prop.max ?? 100} step={prop.step ?? 1} value={previewPropValues[prop.name] ?? prop.value ?? 50} on:input={(e) => updatePreviewProp(prop.name, parseFloat(e.target.value))} />
                      <span class="slider-val">{previewPropValues[prop.name] ?? prop.value ?? 50}</span>
                    </div>
                  {:else if prop.type === 'color'}
                    <input type="color" value={previewPropValues[prop.name] ?? '#ffffff'} on:change={(e) => updatePreviewProp(prop.name, e.target.value)} />
                  {:else}
                    <input type="text" value={previewPropValues[prop.name] ?? prop.value ?? ''} on:change={(e) => updatePreviewProp(prop.name, e.target.value)} />
                  {/if}
                </label>
              {/each}
            </div>
          {/if}

          <div class="preview-canvas">
            {#if activePreview.previewKind === 'html' && activePreview.previewPath}
              <iframe class="html-preview modal-preview" src={toAssetUrl(activePreview.previewPath)} title={activePreview.name}></iframe>
            {:else if activePreview.previewPath && ['image', 'local-file', 'steam-workshop', 'local-folder'].includes(activePreview.sourceType)}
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
    <section class="stats">
      <article class="stat-card panel">
        <span>Library</span>
        <strong>{state.library.length}</strong>
      </article>
      <article class="stat-card panel">
        <span>Monitors</span>
        <strong>{state.monitors.length}</strong>
      </article>
      <article class="stat-card panel">
        <span>Favorites</span>
        <strong>{state.favorites.length}</strong>
      </article>
      <article class="stat-card panel">
        <span>Collections</span>
        <strong>{state.collections.length}</strong>
      </article>
    </section>

    <section class="panel library-panel">
      <div class="panel-head">
        <h3>Wallpaper Library</h3>
        <span class="page-info">{pageIndex * pageSize + 1}&ndash;{Math.min((pageIndex + 1) * pageSize, filteredLibrary().length)} of {filteredLibrary().length}</span>
      </div>

      {#if filteredLibrary().length > 0}
        <div class="library-grid">
          {#each filteredLibrary().slice(pageIndex * pageSize, (pageIndex + 1) * pageSize) as item}
            <article class="library-card">
              <div class="thumbnail" style={`background-image: linear-gradient(135deg, rgba(255,255,255,0.16), rgba(255,255,255,0.04)), url('${toAssetUrl(item.thumbnailPath) ?? ''}')`}>
                {#if !item.thumbnailPath}
                  <span>No preview</span>
                {/if}
              </div>
              <div class="card-body">
                <div>
                  <h4>{item.name}</h4>
                  <p>{item.author}</p>
                </div>
                <div class="meta-row">
                  <span>{item.type}</span>
                  <span>{item.resolution}</span>
                </div>
                <div class="tag-row">
                  {#each item.tags.slice(0, 4) as tag}
                    <span>{tag}</span>
                  {/each}
                </div>
                <div class="card-actions">
                  <button on:click={() => previewItem(item)}>Preview</button>
                  <button on:click={() => applyWallpaper(item)}>Apply</button>
                </div>
              </div>
            </article>
          {/each}
        </div>

        <div class="pagination">
          <button class="btn-sm" on:click={() => goToPage(pageIndex - 1)} disabled={pageIndex <= 0}>Previous</button>
          <span class="page-dots">
            {#each Array(Math.ceil(filteredLibrary().length / pageSize)) as _, i}
              <button class="page-btn" class:active={i === pageIndex} on:click={() => goToPage(i)}>{i + 1}</button>
            {/each}
          </span>
          <button class="btn-sm" on:click={() => goToPage(pageIndex + 1)} disabled={pageIndex >= Math.ceil(filteredLibrary().length / pageSize) - 1}>Next</button>
        </div>
      {:else}
        <div class="empty-state">
          <h4>No wallpapers indexed yet</h4>
          <p>Steam Workshop scanning will populate this view automatically once the backend detects content.</p>
        </div>
      {/if}
    </section>
  </section>
</main>