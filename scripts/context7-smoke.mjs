import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { context7 } = JSON.parse(readFileSync(new URL('../.mcp.json', import.meta.url))).mcpServers;
const headers = {
  Accept: 'application/json, text/event-stream',
  'Content-Type': 'application/json',
};

async function request(message) {
  const response = await fetch(context7.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', ...message }),
    signal: AbortSignal.timeout(20_000),
  });
  assert(response.ok, `Context7 ${message.method} returned HTTP ${response.status}`);
  if (message.id === undefined) {
    await response.body?.cancel();
    return;
  }
  const session = response.headers.get('mcp-session-id');
  if (session) headers['Mcp-Session-Id'] = session;
  const content = await response.text();
  const replies = response.headers.get('content-type')?.includes('text/event-stream')
    ? content.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => JSON.parse(line.slice(5)))
    : [JSON.parse(content)];
  const reply = replies.find(candidate => candidate.id === message.id);
  assert(reply?.result, `No successful response from Context7 for ${message.method}`);
  return reply.result;
}

async function call(id, name, args) {
  const result = await request({ id, method: 'tools/call', params: { name, arguments: args } });
  assert(!result.isError, `Context7 tool ${name} failed`);
  return result.content.filter(item => item.type === 'text').map(item => item.text).join('\n');
}

try {
  const server = await request({
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'hop-setup-smoke', version: '1' },
    },
  });
  headers['MCP-Protocol-Version'] = server.protocolVersion;
  await request({ method: 'notifications/initialized' });
  const query = 'How do I create a PerspectiveCamera in Three.js and update its aspect ratio?';
  const libraries = await call(2, 'resolve-library-id', { libraryName: 'three.js', query });
  const match = libraries.match(/\/(?:mrdoob\/three\.js|websites\/threejs(?:_[\w-]+)?)(?![\w.-])/i);
  assert(match, 'Context7 did not resolve a Three.js library');
  const docs = await call(3, 'query-docs', { libraryId: match[0], query });
  assert.match(docs, /PerspectiveCamera/);
  assert.match(docs, /updateProjectionMatrix|camera\.aspect|field of view/i);
  console.log(`Context7 ${server.serverInfo.version} returned PerspectiveCamera documentation for ${match[0]}.`);
} catch (error) {
  console.error(`Context7 smoke failed: ${error.message}`);
  process.exitCode = 1;
}
