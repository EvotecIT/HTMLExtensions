const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const runFile = promisify(execFile);
const browserProject = path.join(__dirname, '..', 'browser', 'HTMLExtensions.Browser.csproj');
const distRoot = path.join(__dirname, '..', '..', 'dist');

// Every supported DataTables major, with the extension releases built for it.
const dataTablesVersions = [
  { core: '1.13.8', coreFile: 'jquery.dataTables.min.js', responsive: '2.5.0', buttons: '2.4.2', select: '1.7.0' },
  { core: '2.3.8', coreFile: 'dataTables.min.js', responsive: '3.0.8', buttons: '3.2.6', select: '3.1.3' },
  { core: '3.1.8', coreFile: 'dataTables.min.js', responsive: '4.1.1', buttons: '4.1.4', select: '4.1.1' }
];

function dataTablesScripts(version, extensions) {
  const cdn = 'https://cdn.datatables.net';
  return [
    'https://code.jquery.com/jquery-3.7.1.min.js',
    `${cdn}/${version.core}/js/${version.coreFile}`,
    ...extensions.map(name => `${cdn}/${name}/${version[name]}/js/dataTables.${name}.min.js`)
  ]
    .map(src => `<script src="${src}"></script>`)
    .join('\n    ');
}

async function startServer(fixtureHtml) {
  const server = http.createServer(async (request, response) => {
    try {
      if (request.url === '/') {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(fixtureHtml);
        return;
      }

      const script = /^\/dist\/(datatables\.\w+\.js)$/.exec(request.url || '');
      if (script) {
        const content = await fs.readFile(path.join(distRoot, script[1]), 'utf8');
        response.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        response.end(content);
        return;
      }

      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
    } catch (error) {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(String(error));
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close(error => {
          if (error) reject(error);
          else resolve();
        });
      })
  };
}

// Serves the fixture, opens it in the browser runner, and returns what the page reported in
// window.__hfxMetrics. `name` identifies the optional screenshot.
async function runFixture(fixtureHtml, { name, width, height }) {
  const server = await startServer(fixtureHtml);
  try {
    const { stdout } = await runFile('dotnet', [
      'run', '--project', browserProject, '--configuration', 'Release', '--verbosity', 'quiet', '--',
      server.baseUrl, String(width), String(height), name
    ], {
      timeout: 120000,
      maxBuffer: 10 * 1024 * 1024
    });
    const resultLine = stdout.split(/\r?\n/).find(line => line.startsWith('HTMLEXTENSIONS_RESULT:'));
    if (!resultLine) throw new Error(`Browser runner did not return metrics: ${stdout}`);
    return JSON.parse(resultLine.slice('HTMLEXTENSIONS_RESULT:'.length));
  } finally {
    await server.close();
  }
}

module.exports = { dataTablesVersions, dataTablesScripts, runFixture };
