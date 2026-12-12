import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server.js';

const app = createApp(true);

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const incoming = new URL(req.url ?? '/', 'http://localhost');
  if (incoming.pathname === '/api/index' || incoming.pathname === '/api/index.ts') {
    const apiPath = incoming.searchParams.get('__dabup_api');
    const uploadName = incoming.searchParams.get('__dabup_upload');
    incoming.searchParams.delete('__dabup_api');
    incoming.searchParams.delete('__dabup_upload');
    if (uploadName && /^media_[a-f0-9]{12}\.[a-z0-9]+$/.test(uploadName)) {
      incoming.pathname = '/uploads/' + uploadName;
    } else if (apiPath && /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(apiPath)) {
      incoming.pathname = '/api/' + apiPath;
    }
    req.url = incoming.pathname + incoming.search;
  }
  return app(req, res);
}
