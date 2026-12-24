const test = require('node:test');
const assert = require('node:assert/strict');
const { dataTablesVersions, dataTablesScripts, runFixture } = require('./support/browser.cjs');

const pluginScripts = ['columnHighlighter', 'searchHighlighter', 'toggleView']
  .map(name => `<script src="/dist/datatables.${name}.js"></script>`)
  .join('\n    ');

const htmlTable = id => `<table id="${id}" style="width: 100%">
      <thead><tr><th>Name</th><th>Score</th><th>Status</th></tr></thead>
      <tbody>
        <tr><td>alpha</td><td>10</td><td>Healthy</td></tr>
        <tr><td>beta</td><td>95</td><td>Degraded</td></tr>
        <tr><td>gamma</td><td>20</td><td>Healthy</td></tr>
      </tbody>
    </table>`;

// Runs in the page before each scenario.
function pageHelpers() {
  window.HIT = 'rgb(250, 128, 114)';
  window.rows = [
    { Name: 'alpha', Score: 10, Status: 'Healthy' },
    { Name: 'beta', Score: 95, Status: 'Degraded' },
    { Name: 'gamma', Score: 20, Status: 'Healthy' }
  ];
  window.columns = [
    { data: 'Name', title: 'Name', name: 'nameColumn' },
    { data: 'Score', title: 'Score', name: 'scoreColumn' },
    { data: 'Status', title: 'Status', name: 'statusColumn' }
  ];
  // A fresh object each time: the highlighter normalizes rules in place.
  window.highlightRules = () => ({
    rules: [
      {
        conditionsContainer: [
          { logic: 'AND', conditions: [{ columnName: 'Score', operator: 'gt', type: 'number', value: 90 }] }
        ],
        targets: [{ column: 'Status', backgroundColor: window.HIT }]
      }
    ]
  });
  window.settle = () => new Promise(resolve => setTimeout(resolve, 150));
  // Names of the rows whose Status cell carries the highlight color.
  window.highlightedRows = id =>
    $('#' + id + ' > tbody > tr:not(.child)')
      .filter((_, tr) => tr.cells[2] && tr.cells[2].style.backgroundColor === window.HIT)
      .map((_, tr) => tr.cells[0].textContent)
      .get();
  window.searchHits = id =>
    $('#' + id + ' mark')
      .map((_, mark) => mark.getAttribute('data-hfx-dt-search-source') + ':' + mark.textContent)
      .get();
  window.runScenario = scenario =>
    $(async () => {
      const metrics = { error: null, done: false };
      window.__hfxMetrics = metrics;
      try {
        await scenario(metrics);
      } catch (error) {
        metrics.error = String((error && error.stack) || error);
      } finally {
        metrics.done = true;
      }
    });
}

function createPage({ version, extensions = [], body, scenario, beforePlugins }) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>DataTables compatibility</title>
    ${dataTablesScripts(version, extensions)}
    <script>(${pageHelpers})();</script>
  </head>
  <body>
    ${body}
    ${beforePlugins ? `<script>(${beforePlugins})();</script>` : ''}
    ${pluginScripts}
    <script>runScenario(${scenario});</script>
  </body>
</html>`;
}

async function runPage(name, options, viewport = { width: 1280, height: 800 }) {
  const { metrics, pageErrors, consoleErrors } = await runFixture(createPage(options), {
    name: `${name}-${options.version.core}`,
    ...viewport
  });
  assert.equal(metrics.error, null);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  return metrics;
}

for (const version of dataTablesVersions) {
  test(`DataTables ${version.core}: highlighters auto-initialize from table options`, async () => {
    const metrics = await runPage('highlighters', {
      version,
      body: `${htmlTable('tblHtml')}<table id="tblJs" style="width: 100%"></table>`,
      scenario: async metrics => {
        metrics.version = $.fn.dataTable.version;
        const options = () => ({
          columnHighlighter: window.highlightRules(),
          searchHighlighter: { columnHitStyles: { statusColumn: { backgroundColor: 'rgb(1, 2, 3)' } } }
        });
        const html = $('#tblHtml').DataTable({
          ...options(),
          columns: window.columns.map(column => ({ name: column.name }))
        });
        // The constructor form is the documented entry point from DataTables 2 on.
        const js = new DataTable('#tblJs', { ...options(), data: window.rows, columns: window.columns });
        await window.settle();
        metrics.initial = { html: window.highlightedRows('tblHtml'), js: window.highlightedRows('tblJs') };

        html.search('bet').draw();
        js.search('bet').draw();
        await window.settle();
        metrics.globalHits = { html: window.searchHits('tblHtml'), js: window.searchHits('tblJs') };
        metrics.afterSearch = { html: window.highlightedRows('tblHtml'), js: window.highlightedRows('tblJs') };

        html.search('').column(2).search('Degr').draw();
        js.search('').column(2).search('Degr').draw();
        await window.settle();
        metrics.columnHits = { html: window.searchHits('tblHtml'), js: window.searchHits('tblJs') };
        metrics.columnHitColors = $('mark').map((_, mark) => mark.style.backgroundColor).get();

        html.column(2).search('').draw();
        await window.settle();
        metrics.clearedHits = window.searchHits('tblHtml');
      }
    });

    assert.equal(metrics.version, version.core);
    assert.deepEqual(metrics.initial, { html: ['beta'], js: ['beta'] });
    assert.deepEqual(metrics.globalHits, { html: ['global:bet'], js: ['global:bet'] });
    assert.deepEqual(metrics.afterSearch, { html: ['beta'], js: ['beta'] });
    assert.deepEqual(metrics.columnHits, { html: ['column:Degr'], js: ['column:Degr'] });
    assert.deepEqual(metrics.columnHitColors, ['rgb(1, 2, 3)', 'rgb(1, 2, 3)']);
    assert.deepEqual(metrics.clearedHits, []);
  });

  test(`DataTables ${version.core}: highlighters pick up tables created before the plugins load`, async () => {
    const metrics = await runPage('late-load', {
      version,
      body: htmlTable('tblLate'),
      beforePlugins: () => {
        $('#tblLate').DataTable({
          search: { search: 'bet' },
          columnHighlighter: window.highlightRules(),
          searchHighlighter: true
        });
      },
      scenario: async metrics => {
        await window.settle();
        metrics.highlighted = window.highlightedRows('tblLate');
        metrics.hits = window.searchHits('tblLate');
      }
    });

    assert.deepEqual(metrics.highlighted, ['beta']);
    assert.deepEqual(metrics.hits, ['global:bet']);
  });

  test(`DataTables ${version.core}: highlighters style expanded Responsive rows`, async () => {
    const metrics = await runPage('responsive', {
      version,
      extensions: ['responsive'],
      body: '<table id="tblResponsive" style="width: 100%"></table>',
      scenario: async metrics => {
        const columns = window.columns.map((column, i) => ({ ...column, className: i === 2 ? 'none' : 'all' }));
        const api = $('#tblResponsive').DataTable({
          data: window.rows,
          columns,
          responsive: true,
          columnHighlighter: window.highlightRules(),
          searchHighlighter: true
        });
        api.search('Degr').draw();
        await window.settle();
        $('#tblResponsive > tbody > tr:first > td:first').trigger('click');
        await window.settle();
        const $value = $('#tblResponsive tr.child .dtr-data');
        metrics.childText = $value.text();
        metrics.childColor = $value.get(0) && $value.get(0).style.backgroundColor;
        metrics.childHits = $value.find('mark').map((_, mark) => mark.textContent).get();
      }
    }, { width: 390, height: 640 });

    assert.equal(metrics.childText, 'Degraded');
    assert.equal(metrics.childColor, 'rgb(250, 128, 114)');
    assert.deepEqual(metrics.childHits, ['Degr']);
  });

  test(`DataTables ${version.core}: toggleView button switches modes and keeps state`, async () => {
    const metrics = await runPage('toggle-button', {
      version,
      extensions: ['responsive', 'buttons', 'select'],
      body: '<table id="tblToggle" style="width: 100%"></table>',
      scenario: async metrics => {
        $('#tblToggle').DataTable({
          dom: 'Bfrtip',
          buttons: ['toggleView'],
          data: window.rows,
          columns: window.columns,
          rowId: 'Name',
          select: true,
          responsive: true,
          columnHighlighter: window.highlightRules(),
          searchHighlighter: true
        });
        const current = () => $('#tblToggle').DataTable();
        const snapshot = () => ({
          mode: window.hfxToggleViewMode(current(), current().init()),
          label: $('.buttons-toggle-view').text(),
          buttons: $('.buttons-toggle-view').length,
          scrollBodies: $('div.dt-scroll-body, div.dataTables_scrollBody').length,
          search: current().search(),
          order: current().order()[0].slice(0, 2),
          statusVisible: current().column(2).visible(),
          selected: current().rows({ selected: true }).ids().toArray(),
          highlighted: window.highlightedRows('tblToggle'),
          hits: window.searchHits('tblToggle')
        });

        current().search('a').order([[1, 'desc']]).draw();
        current().row('#beta').select();
        await window.settle();
        metrics.snapshots = [snapshot()];
        for (let i = 0; i < 3; i++) {
          $('.buttons-toggle-view').trigger('click');
          await window.settle();
          metrics.snapshots.push(snapshot());
        }
      }
    });

    const state = {
      buttons: 1,
      search: 'a',
      order: [1, 'desc'],
      statusVisible: true,
      selected: ['beta'],
      highlighted: ['beta'],
      // beta, Degraded, gamma, Healthy, alpha, Healthy
      hits: Array(8).fill('global:a')
    };
    const responsive = { ...state, mode: 'Responsive', label: 'Switch to ScrollX', scrollBodies: 0 };
    const scrollX = { ...state, mode: 'ScrollX', label: 'Switch to Responsive', scrollBodies: 1 };
    assert.deepEqual(metrics.snapshots, [responsive, scrollX, responsive, scrollX]);
  });

  test(`DataTables ${version.core}: toggleView keeps global and column search flags`, async () => {
    const metrics = await runPage('toggle-search-flags', {
      version,
      extensions: ['responsive'],
      body: htmlTable('tblFilters'),
      scenario: async metrics => {
        let api = $('#tblFilters').DataTable({ responsive: true });
        const count = () => api.rows({ search: 'applied' }).count();
        const checkToggle = () => {
          const before = count();
          api = window.hfxToggleView(api);
          return [before, count()];
        };

        api.search('^b.ta', true, false).draw();
        metrics.regex = checkToggle();
        api.search('BETA', false, false, false).draw();
        metrics.caseSensitive = checkToggle();
        api.search('', false, true, true).column(2).search('^Heal.*$', true, false).draw();
        metrics.columnRegex = checkToggle();
      },
    });

    assert.deepEqual(metrics.regex, [1, 1]);
    assert.deepEqual(metrics.caseSensitive, [0, 0]);
    assert.deepEqual(metrics.columnRegex, [2, 2]);
  });
}
