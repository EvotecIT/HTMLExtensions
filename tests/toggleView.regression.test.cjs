const test = require('node:test');
const assert = require('node:assert/strict');
const { dataTablesVersions, dataTablesScripts, runFixture } = require('./support/browser.cjs');

function createFixtureHtml(version) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>toggleView regression</title>
    ${dataTablesScripts(version, ['responsive'])}
    <script src="/dist/datatables.toggleView.js"></script>
  </head>
  <body>
    <table id="tblToggleRegression" style="width: 100%"></table>
    <script>
      window.__hfxMetrics = {
        selectedRowsCalls: 0,
        selectedColumnsCalls: 0,
        selectedCellsCalls: 0,
        toolbarApplyCalls: [],
        initialMode: null,
        afterFirstMode: null,
        afterSecondMode: null,
        searchAfterFirst: null,
        searchAfterSecond: null,
        columnSearchAfterFirst: null,
        columnSearchAfterSecond: null,
        orderAfterFirst: null,
        orderAfterSecond: null,
        toolbarStateAfterFirst: null,
        toolbarStateAfterSecond: null,
        hasSelectExtension: null,
        error: null,
        done: false
      };

      (function () {
        var targetTableId = 'tblToggleRegression';
        var apiPrototype = $.fn.dataTable.Api.prototype;

        function instrument(methodName, metricName) {
          var original = apiPrototype[methodName];
          if (!original || original.__hfxToggleRegressionWrapped) return;

          var wrapped = function () {
            try {
              var modifier = arguments[0];
              var touchesSelection = modifier && typeof modifier === 'object' && modifier.selected === true;
              var isTargetTable =
                this &&
                Array.isArray(this.context) &&
                this.context.some(function (context) {
                  return context && context.nTable && context.nTable.id === targetTableId;
                });

              if (touchesSelection && isTargetTable) {
                window.__hfxMetrics[metricName] += 1;
              }
            } catch (_) {}

            return original.apply(this, arguments);
          };

          wrapped.__hfxToggleRegressionWrapped = true;
          apiPrototype[methodName] = wrapped;
        }

        instrument('rows', 'selectedRowsCalls');
        instrument('columns', 'selectedColumnsCalls');
        instrument('cells', 'selectedCellsCalls');
      })();

      $(function () {
        try {
          window.hfxDt = {
            applyViewportAndToolbar: function (api, buttonsAlign, filterAlign, density) {
              var snapshot = {
                buttonsAlign: buttonsAlign || null,
                filterAlign: filterAlign || null,
                density: density || null
              };

              window.__hfxMetrics.toolbarApplyCalls.push(snapshot);

              try {
                var $wrap = $(api.table().container());
                var $table = $(api.table().node());
                $wrap.attr('data-hfx-toolbar-buttons-align', snapshot.buttonsAlign || '');
                $wrap.attr('data-hfx-toolbar-filter-align', snapshot.filterAlign || '');
                $wrap.attr('data-hfx-toolbar-density', snapshot.density || '');
                $table.attr('data-hfx-toolbar-buttons-align', snapshot.buttonsAlign || '');
                $table.attr('data-hfx-toolbar-filter-align', snapshot.filterAlign || '');
                $table.attr('data-hfx-toolbar-density', snapshot.density || '');
              } catch (_) {}
            }
          };

          var rows = [];
          for (var index = 0; index < 600; index++) {
            rows.push({
              Server: 'srv-' + index,
              Domain: index % 2 === 0 ? 'ad.evotec.xyz' : 'example.local',
              Site: index % 3 === 0 ? 'Warsaw' : 'Berlin',
              Score: index,
              Status: index % 5 === 0 ? 'Degraded' : 'Healthy'
            });
          }

          var api = $('#tblToggleRegression').DataTable({
            data: rows,
            columns: [
              { data: 'Server', title: 'Server' },
              { data: 'Domain', title: 'Domain' },
              { data: 'Site', title: 'Site' },
              { data: 'Score', title: 'Score' },
              { data: 'Status', title: 'Status' }
            ],
            paging: true,
            pageLength: 25,
            autoWidth: true,
            responsive: false,
            scrollX: '100%'
          });

          window.__hfxMetrics.initialMode = window.hfxToggleViewMode(api, api.init());

          var $initialWrap = $(api.table().container());
          var $initialTable = $(api.table().node());
          $initialWrap.attr('data-hfx-toolbar-buttons-align', 'Left');
          $initialWrap.attr('data-hfx-toolbar-filter-align', 'Right');
          $initialWrap.attr('data-hfx-toolbar-density', 'Dense');
          $initialTable.attr('data-hfx-toolbar-buttons-align', 'Left');
          $initialTable.attr('data-hfx-toolbar-filter-align', 'Right');
          $initialTable.attr('data-hfx-toolbar-density', 'Dense');

          api.search('srv-1');
          api.column(2).search('Berlin');
          api.order([[3, 'desc']]).draw();

          var firstToggle = window.hfxToggleView(api);
          window.__hfxMetrics.afterFirstMode = window.hfxToggleViewMode(firstToggle, firstToggle.init());
          window.__hfxMetrics.searchAfterFirst = firstToggle.search();
          window.__hfxMetrics.columnSearchAfterFirst = firstToggle.column(2).search();
          window.__hfxMetrics.orderAfterFirst = firstToggle.order();
          window.__hfxMetrics.toolbarStateAfterFirst = {
            buttonsAlign: $(firstToggle.table().container()).attr('data-hfx-toolbar-buttons-align') || null,
            filterAlign: $(firstToggle.table().container()).attr('data-hfx-toolbar-filter-align') || null,
            density: $(firstToggle.table().container()).attr('data-hfx-toolbar-density') || null
          };

          var secondToggle = window.hfxToggleView(firstToggle);
          window.__hfxMetrics.afterSecondMode = window.hfxToggleViewMode(secondToggle, secondToggle.init());
          window.__hfxMetrics.searchAfterSecond = secondToggle.search();
          window.__hfxMetrics.columnSearchAfterSecond = secondToggle.column(2).search();
          window.__hfxMetrics.orderAfterSecond = secondToggle.order();
          window.__hfxMetrics.toolbarStateAfterSecond = {
            buttonsAlign: $(secondToggle.table().container()).attr('data-hfx-toolbar-buttons-align') || null,
            filterAlign: $(secondToggle.table().container()).attr('data-hfx-toolbar-filter-align') || null,
            density: $(secondToggle.table().container()).attr('data-hfx-toolbar-density') || null
          };
          window.__hfxMetrics.hasSelectExtension = !!(
            secondToggle.settings &&
            secondToggle.settings()[0] &&
            secondToggle.settings()[0]._select
          );
        } catch (error) {
          window.__hfxMetrics.error = String((error && error.stack) || error);
        } finally {
          window.__hfxMetrics.done = true;
        }
      });
    </script>
  </body>
</html>`;
}

for (const version of dataTablesVersions) {
  for (const [width, height] of [[1280, 800], [390, 640]]) {
    test(`toggleView skips selection preservation work for non-select tables on DataTables ${version.core} at ${width}x${height}`, async () => {
      const { metrics, pageErrors, consoleErrors } = await runFixture(createFixtureHtml(version), {
        name: `toggleView-${version.core}`,
        width,
        height
      });

      assert.equal(metrics.error, null);
      assert.equal(metrics.hasSelectExtension, false);

      assert.equal(metrics.initialMode, 'ScrollX');
      assert.equal(metrics.afterFirstMode, 'Responsive');
      assert.equal(metrics.afterSecondMode, 'ScrollX');

      assert.equal(metrics.searchAfterFirst, 'srv-1');
      assert.equal(metrics.searchAfterSecond, 'srv-1');
      assert.equal(metrics.columnSearchAfterFirst, 'Berlin');
      assert.equal(metrics.columnSearchAfterSecond, 'Berlin');
      assert.deepEqual(metrics.orderAfterFirst, [[3, 'desc']]);
      assert.deepEqual(metrics.orderAfterSecond, [[3, 'desc']]);

      assert.equal(metrics.selectedRowsCalls, 0);
      assert.equal(metrics.selectedColumnsCalls, 0);
      assert.equal(metrics.selectedCellsCalls, 0);
      assert.deepEqual(metrics.toolbarApplyCalls, [
        { buttonsAlign: 'Left', filterAlign: 'Right', density: 'Dense' },
        { buttonsAlign: 'Left', filterAlign: 'Right', density: 'Dense' }
      ]);
      assert.deepEqual(metrics.toolbarStateAfterFirst, {
        buttonsAlign: 'Left',
        filterAlign: 'Right',
        density: 'Dense'
      });
      assert.deepEqual(metrics.toolbarStateAfterSecond, {
        buttonsAlign: 'Left',
        filterAlign: 'Right',
        density: 'Dense'
      });

      assert.deepEqual(pageErrors, []);
      assert.deepEqual(consoleErrors, []);
    });
  }
}
