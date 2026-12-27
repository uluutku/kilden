/**
 * Command line client for the studio's API.
 *   node scripts/request.ts GET "assets?q=sofa"
 *   node scripts/request.ts POST generate '{"text":"red sofa","kind":"prop"}'
 */
import { config } from '../server/config.ts';

const [method = 'GET', route = 'status', body = '{}'] = process.argv.slice(2);

const response = await fetch(`http://127.0.0.1:${config.port}/api/${route}`, {
  method,
  headers: { 'content-type': 'application/json', 'x-kilden': 'cli' },
  body: method === 'GET' ? undefined : body,
});
console.log(JSON.stringify(await response.json(), null, 2));
process.exitCode = response.ok ? 0 : 1;
