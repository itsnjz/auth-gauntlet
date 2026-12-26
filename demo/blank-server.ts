/** Has no auth at all and gives every request the same answer. `pnpm prove` checks who is fooled. */
import { createServer } from 'node:http';

const status = Number(process.env['BLANK_STATUS'] ?? 404);

createServer((request, response) => {
  request.resume();
  response.writeHead(status, { 'content-type': 'application/json' }).end('{}');
}).listen(Number(process.env['PORT']));
