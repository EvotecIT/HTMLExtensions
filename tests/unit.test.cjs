const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');
const pluginSources = ['columnHighlighter', 'searchHighlighter', 'toggleView'].map((name) =>
  read('sources', 'datatables', name, `datatables.${name}.js`)
);
const dataTablesVersions = {
  'DataTables 1.x': {
    jquery: read('node_modules', 'jquery-v3', 'dist', 'jquery.js'),
    dataTables: read('node_modules', 'datatables.net-v1', 'js', 'jquery.dataTables.js'),
  },
  'DataTables 2.x': {
    jquery: read('node_modules', 'jquery', 'dist', 'jquery.js'),
    dataTables: read('node_modules', 'datatables.net-v2', 'js', 'dataTables.js'),
  },
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const columns = ['A', 'B', 'C'].map((title) => ({ title }));

for (const [versionName, { jquery, dataTables }] of Object.entries(dataTablesVersions)) {
  test(versionName, async (t) => {
    function createWindow(ctx, html = '<table id="t"></table>') {
      const { window } = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost/' });
      ctx.after(() => window.close());
      [jquery, dataTables, ...pluginSources].forEach((source) => window.eval(source));
      return window;
    }

    async function createTable(ctx, data, rules, options = {}) {
      const window = createWindow(ctx);
      const api = window.$('#t').DataTable({ data, columns, columnHighlighter: { rules }, ...options });
      await settle();
      return { window, api };
    }

    const rule = (condition, target = {}) => ({
      conditionsContainer: [
        { logic: 'AND', conditions: [{ columnName: 'A', type: 'string', ...condition }] },
      ],
      targets: [{ column: 'A', backgroundColor: 'red', ...target }],
    });

    const highlighted = (window) =>
      [...window.document.querySelectorAll('#t tbody td')]
        .filter((cell) => cell.style.backgroundColor === 'red')
        .map((cell) => cell.textContent);

    const marks = (window) => [...window.document.querySelectorAll('#t mark')].map((el) => el.textContent);

    async function matches(ctx, value, condition) {
      const { window } = await createTable(ctx, [[value, 'b', 'c']], [rule(condition)]);
      return highlighted(window).length === 1;
    }

    await t.test('escaped cell data never becomes live DOM', async (ctx) => {
      const window = createWindow(ctx);
      const payload = '<img src="x" onerror="window.pwned = true">text';
      const live = [];
      const proto = window.Element.prototype;
      const { get, set } = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
      Object.defineProperty(proto, 'innerHTML', {
        configurable: true,
        get,
        set(html) {
          set.call(this, html);
          if (this.ownerDocument === window.document) live.push(...this.querySelectorAll('img[onerror]'));
        },
      });
      window.$('#t').DataTable({
        data: [[payload, 'b', 'c']],
        columns: [{ title: 'A', render: window.$.fn.dataTable.render.text() }, columns[1], columns[2]],
        columnHighlighter: { rules: [rule({ operator: 'eq', value: 'text' }, { column: 'B' })] },
      });
      await settle();
      live.forEach((img) => img.dispatchEvent(new window.Event('error')));
      assert.equal(live.length, 0);
      assert.equal(window.pwned, undefined);
      assert.deepEqual(highlighted(window), ['b']);
    });

    await t.test('HTML cells are compared by their decoded text', async (ctx) => {
      assert.equal(await matches(ctx, '<b>x</b> &amp; y', { operator: 'eq', value: 'x & y' }), true);
      assert.equal(await matches(ctx, '<div>x</div>', { operator: 'eq', value: 'x' }), true);
    });

    await t.test('hidden columns do not shift highlights', async (ctx) => {
      const { window, api } = await createTable(
        ctx,
        [['a', 'b', 'c']],
        [rule({ operator: 'eq', value: 'a' }, { column: 'B' })],
        { columnDefs: [{ targets: 0, visible: false }] }
      );
      assert.deepEqual(highlighted(window), ['b']);
      api.column(0).visible(true);
      api.draw();
      assert.deepEqual(highlighted(window), ['b']);
    });

    await t.test('highlights clear when a row stops matching and keep foreign styles', async (ctx) => {
      const css = { fontWeight: 'bold', background: 'red' };
      const { window, api } = await createTable(
        ctx,
        [['x', 'b', 'c']],
        [rule({ operator: 'eq', value: 'x' }, { textColor: 'white', css })],
        {
          createdRow(row) {
            row.cells[0].style.cssText = 'background-color: green; color: blue;';
          },
        }
      );
      const cell = api.cell(0, 0).node();
      assert.equal(cell.style.backgroundColor, 'red');
      assert.equal(cell.style.color, 'white');
      assert.equal(cell.style.fontWeight, 'bold');

      cell.style.display = 'none';
      api.cell(0, 0).data('y').draw();
      assert.equal(cell.style.backgroundColor, 'green');
      assert.equal(cell.style.color, 'blue');
      assert.equal(cell.style.fontWeight, '');
      assert.equal(cell.style.boxShadow, '');
      assert.equal(cell.style.getPropertyValue('--bs-table-accent-bg'), '');
      assert.equal(cell.style.display, 'none');

      api.cell(0, 0).data('x').draw();
      assert.deepEqual(highlighted(window), ['x']);
    });

    await t.test('clearing shorthand styles restores inline longhands and priority', async (ctx) => {
      const { api } = await createTable(
        ctx,
        [['x', 'b', 'c']],
        [rule({ operator: 'eq', value: 'x' }, { css: { margin: '12px', border: '1px solid red', paddingLeft: '12px' } })],
        {
          createdRow(row) {
            row.cells[0].style.cssText =
              'margin-left: 7px; border-left-color: green !important; padding-left: 7px; padding-inline-start: 5px;';
          },
        }
      );
      const { style } = api.cell(0, 0).node();
      assert.equal(style.marginLeft, '12px');
      api.cell(0, 0).data('y').draw();
      assert.equal(style.marginLeft, '7px');
      assert.equal(style.marginTop, '');
      assert.equal(style.borderLeftColor, 'green');
      assert.equal(style.getPropertyPriority('border-left-color'), 'important');
      assert.equal(style.paddingLeft, '7px');
      assert.equal(style.paddingInlineStart, '5px');
      assert.ok(Array.from(style).indexOf('padding-left') < Array.from(style).indexOf('padding-inline-start'));
    });

    await t.test('responsive child rows are highlighted and cleared', async (ctx) => {
      const { window, api } = await createTable(
        ctx,
        [['x', 'b', 'c']],
        [rule({ operator: 'eq', value: 'x' })]
      );
      const $row = window.$(api.row(0).node());
      $row.after(
        '<tr class="child"><td><ul><li><span class="dtr-title">A</span><span class="dtr-data">x</span></li></ul></td></tr>'
      );
      const data = window.document.querySelector('.dtr-data');
      const highlighter = window.DataTablesColumnHighlighter;
      highlighter.applyHighlighting('t', $row, ['x', 'b', 'c']);
      assert.equal(data.style.backgroundColor, 'red');
      highlighter.applyHighlighting('t', $row, ['y', 'b', 'c']);
      assert.equal(data.style.backgroundColor, '');
    });

    await t.test('dates compare by value', async (ctx) => {
      const day = (d) => ({ year: 2024, month: 1, day: d, hours: 0, minutes: 0, seconds: 0 });
      const check = (operator, valueDate) =>
        matches(ctx, '2024-01-02 00:00:00', {
          type: 'date',
          dateTimeFormat: 'yyyy-MM-dd HH:mm:ss',
          operator,
          valueDate,
        });
      assert.equal(await check('eq', day(2)), true);
      assert.equal(await check('eq', day(3)), false);
      assert.equal(await check('ne', day(2)), false);
      assert.equal(await check('ne', day(3)), true);
      assert.equal(await check('in', [day(1), day(2)]), true);
      assert.equal(await check('notin', [day(1), day(2)]), false);
      assert.equal(await check('gt', day(1)), true);
      assert.equal(await check('between', [day(1), day(3)]), true);
    });

    await t.test('contains is literal and like is a regular expression', async (ctx) => {
      assert.equal(await matches(ctx, 'C++ dev', { operator: 'contains', value: 'C++' }), true);
      assert.equal(await matches(ctx, '105', { operator: 'contains', value: '1.5' }), false);
      assert.equal(await matches(ctx, '105', { operator: 'notcontains', value: '1.5' }), true);
      assert.equal(await matches(ctx, '105', { operator: 'like', value: '^1.5$' }), true);
      assert.equal(await matches(ctx, '105', { operator: 'notlike', value: '^1.5$' }), false);
    });

    await t.test('in and notin search text lists', async (ctx) => {
      const check = (text, operator, caseSensitive) =>
        matches(ctx, text, { operator, value: ['Xa', 'Yb'], caseSensitive });
      assert.equal(await check('xA', 'in'), true);
      assert.equal(await check('z', 'in'), false);
      assert.equal(await check('xA', 'notin'), false);
      assert.equal(await check('z', 'notin'), true);
      assert.equal(await check('xA', 'in', true), false);
      assert.equal(await check('Xa', 'in', true), true);
    });

    await t.test('numbers accept repeated group separators', async (ctx) => {
      const eq = (text, value) => matches(ctx, text, { type: 'number', operator: 'eq', value });
      assert.equal(await eq('1,234,567', 1234567), true);
      assert.equal(await eq('-1.234.567', -1234567), true);
      assert.equal(await eq('1,234,567.5', 1234567.5), true);
      assert.equal(await eq('1.234.567,5', 1234567.5), true);
      assert.equal(await eq('1,5', 1.5), true);
      assert.equal(await eq('1,23,4', 1234), false);
    });

    await t.test('createConfig conditions are honoured', async (ctx) => {
      const x = { columnName: 'A', operator: 'eq', type: 'string', value: 'x' };
      const y = { ...x, value: 'y' };
      const run = async (conditions) => {
        const window = createWindow(ctx);
        const api = window.$('#t').DataTable({ data: [['x'], ['y'], ['z']], columns: [{ title: 'A' }] });
        const target = { column: 'A', backgroundColor: 'red' };
        const config = window.DataTablesColumnHighlighter.createConfig(conditions, target);
        window.setupColumnHighlighting('t', config, api);
        await settle();
        return highlighted(window);
      };
      assert.deepEqual(await run(x), ['x']);
      assert.deepEqual(await run([x]), ['x']);
      assert.deepEqual(await run([x, y]), []);
      assert.deepEqual(await run([{ logic: 'OR', conditions: [x, y] }]), ['x', 'y']);
    });

    await t.test('toggling preserves global and column search flags', async (ctx) => {
      let { window, api } = await createTable(
        ctx,
        [
          ['foo bar', 'b1', 'c'],
          ['zed', 'b2', 'c'],
        ],
        []
      );
      const count = () => api.rows({ search: 'applied' }).count();
      const toggle = () => {
        api = window.hfxToggleView(api);
      };

      api.search('bar foo').draw();
      assert.equal(count(), 1);
      toggle();
      assert.equal(count(), 1);

      api.search('^z.d', true, false).draw();
      assert.equal(count(), 1);
      toggle();
      assert.equal(count(), 1);

      api.search('ZED', false, true, false).draw();
      toggle();
      assert.equal(count(), 0);

      api.search('', false, true, true).column(1).search('^b[12]$', true, false).draw();
      assert.equal(count(), 2);
      toggle();
      assert.equal(count(), 2);
    });

    await t.test('search highlighting follows the table across toggles', async (ctx) => {
      let { window, api } = await createTable(
        ctx,
        [
          ['foo bar', 'b', 'c'],
          ['zed', 'b', 'c'],
        ],
        [],
        {
          searchHighlighter: true,
        }
      );
      api.search('foo').draw();
      assert.deepEqual(marks(window), ['foo']);
      api = window.hfxToggleView(api);
      await settle();
      assert.deepEqual(marks(window), ['foo']);
      api.search('zed').draw();
      assert.deepEqual(marks(window), ['zed']);
    });

    await t.test('search marks do not leak into DOM-sourced data', async (ctx) => {
      const window = createWindow(
        ctx,
        '<table id="t"><thead><tr><th>A</th></tr></thead><tbody><tr><td>foo</td></tr></tbody></table>'
      );
      let api = window.$('#t').DataTable({ searchHighlighter: true });
      api.search('foo').draw();
      assert.deepEqual(marks(window), ['foo']);
      api = window.hfxToggleView(api);
      assert.equal(api.cell(0, 0).data(), 'foo');
    });

    await t.test('toggling clears marks from detached rows and hidden cells', (ctx) => {
      const window = createWindow(ctx, [
        '<table id="t"><thead><tr><th>A</th><th>B</th></tr></thead><tbody>',
        '<tr><td>foo first</td><td>foo hidden</td></tr><tr><td>foo second</td><td>other</td></tr>',
        '</tbody></table>',
      ].join(''));
      let api = window.$('#t').DataTable({ searchHighlighter: true, pageLength: 1 });
      api.search('foo').draw();
      assert.deepEqual(marks(window), ['foo', 'foo']);
      api.page(1).draw('page');
      api.column(1).visible(false);
      assert.equal(api.cell(0, 0).node().querySelector('mark').textContent, 'foo');
      assert.equal(api.cell(0, 1).node().querySelector('mark').textContent, 'foo');
      api = window.hfxToggleView(api);
      assert.deepEqual(Array.from(api.row(0).data()), ['foo first', 'foo hidden']);
    });

    await t.test('toggling keeps author markup that shares the highlight class', (ctx) => {
      const window = createWindow(ctx,
        '<table id="t"><thead><tr><th>A</th></tr></thead><tbody><tr><td><span class="shared">foo</span></td></tr></tbody></table>'
      );
      let api = window.$('#t').DataTable({ searchHighlighter: { enabled: false, className: 'shared' } });
      api = window.hfxToggleView(api);
      assert.equal(api.cell(0, 0).data(), '<span class="shared">foo</span>');
    });

    await t.test('toggling does not accumulate event handlers', async (ctx) => {
      let { window, api } = await createTable(
        ctx,
        [['x', 'b', 'c']],
        [rule({ operator: 'eq', value: 'x' })],
        {
          searchHighlighter: true,
        }
      );
      const count = () => {
        const events = window.$._data(window.document.getElementById('t'), 'events') || {};
        return Object.values(events)
          .flat()
          .filter((handler) => /hfx(Column|Search)Highlighter/.test(handler.namespace)).length;
      };
      const before = count();
      assert.equal(before, 6);
      for (let i = 0; i < 4; i++) {
        api = window.hfxToggleView(api);
        await settle();
      }
      assert.equal(count(), before);
      assert.deepEqual(highlighted(window), ['x']);
    });
  });
}
