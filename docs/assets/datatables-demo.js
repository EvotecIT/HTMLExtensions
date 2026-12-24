(() => {
  const script = document.currentScript;
  const versions = {
    1: { core: '1.13.8', responsive: '2.5.0', buttons: '2.4.2' },
    2: { core: '2.3.8', responsive: '3.0.8', buttons: '3.2.6' },
    3: { core: '3.1.8', responsive: '4.1.1', buttons: '4.1.4' },
  };
  const pageUrl = new URL(location.href);
  const requestedVersion = pageUrl.searchParams.get('dt');
  const major = Object.hasOwn(versions, requestedVersion) ? requestedVersion : '3';
  const version = versions[major];
  const cdn = 'https://cdn.datatables.net/';
  const dist = new URL('../dist/', script.src);
  const hfx = script.dataset.hfx.split(',');
  const buttons = script.dataset.buttons?.split(',') ?? [];
  const bootstrapButtons = script.dataset.buttonsTheme === 'bootstrap5';

  function loadAsset(tag, url) {
    return new Promise((resolve, reject) => {
      const element = document.createElement(tag);
      element.onload = resolve;
      element.onerror = () => reject(new Error('Could not load ' + url));
      if (tag === 'link') {
        element.rel = 'stylesheet';
        element.href = url;
      } else {
        element.src = url;
      }
      script.before(element);
    });
  }

  function addVersionSelector() {
    const row = document.createElement('p');
    const label = document.createElement('label');
    const select = document.createElement('select');
    label.append('DataTables version ', select);
    row.append(label);
    for (const [value, assets] of Object.entries(versions)) {
      select.add(new Option('DataTables ' + assets.core, value, false, value === major));
    }
    select.addEventListener('change', () => {
      pageUrl.searchParams.set('dt', select.value);
      location.assign(pageUrl);
    });

    const heading = document.querySelector('main h1, body h1, body h2');
    if (heading) heading.after(row);
    else document.body.prepend(row);
    return row;
  }

  const pageReady = new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(addVersionSelector()), { once: true });
  });

  async function loadDataTables() {
    const legacy = major === '1';
    const styles = [
      cdn + version.core + '/css/' + (legacy ? 'jquery.dataTables' : 'dataTables.dataTables') + '.min.css',
      cdn + 'responsive/' + version.responsive + '/css/responsive.dataTables.min.css',
    ];
    const scripts = [
      'https://code.jquery.com/jquery-3.7.1.min.js',
      cdn + version.core + '/js/' + (legacy ? 'jquery.dataTables' : 'dataTables') + '.min.js',
      cdn + 'responsive/' + version.responsive + '/js/dataTables.responsive.min.js',
    ];
    if (buttons.length) {
      const base = cdn + 'buttons/' + version.buttons + '/';
      styles.push(base + 'css/buttons.' + (bootstrapButtons ? 'bootstrap5' : 'dataTables') + '.min.css');
      scripts.push(base + 'js/dataTables.buttons.min.js');
      if (bootstrapButtons) scripts.push(base + 'js/buttons.bootstrap5.min.js');
      for (const button of buttons) scripts.push(base + 'js/buttons.' + button + '.min.js');
    }
    if (hfx.includes('searchHighlighter')) {
      styles.push(new URL('datatables.searchHighlighter.css', dist).href);
    }
    for (const extension of hfx) {
      scripts.push(new URL('datatables.' + extension + '.js', dist).href);
    }

    const stylesReady = Promise.all(styles.map((url) => loadAsset('link', url)));
    const scriptsReady = (async () => {
      for (const url of scripts) await loadAsset('script', url);
    })();
    await Promise.all([stylesReady, scriptsReady]);
  }

  const stateKey = 'hfx-demo:' + pageUrl.pathname + ':' + major;

  // DataTables state formats can differ between majors; keep each demo's saved view independent.
  const stateOptions = {
    stateSaveCallback(_settings, data) {
      try {
        localStorage.setItem(stateKey, JSON.stringify(data));
      } catch {
        // The demo still runs when the browser blocks storage.
      }
    },
    stateLoadCallback() {
      try {
        return JSON.parse(localStorage.getItem(stateKey));
      } catch {
        return null;
      }
    },
  };

  const assetsReady = loadDataTables();
  window.hfxDemoReady = (initialize) => {
    Promise.all([pageReady, assetsReady])
      .then(() => initialize(stateOptions))
      .catch(async (error) => {
        const selector = await pageReady;
        const message = document.createElement('p');
        message.setAttribute('role', 'alert');
        message.textContent = 'The DataTables example could not start. Reload the page or choose another version.';
        selector.after(message);
        console.error(error);
      });
  };
})();
