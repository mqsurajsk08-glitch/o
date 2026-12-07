import serverless from 'serverless-http';
import type { Config, Context } from '@netlify/functions';
import { createApp } from '../../server/src/app.js';

process.env.NETLIFY = 'true';

const app = createApp();
const handler = serverless(app, {
  binary: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ],
});

interface LambdaResult {
  statusCode?: number;
  headers?: Record<string, string | number | boolean>;
  multiValueHeaders?: Record<string, Array<string | number | boolean>>;
  body?: string;
  isBase64Encoded?: boolean;
}

export default async (req: Request, context: Context): Promise<Response> => {
  const url = new URL(req.url);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const bodyBuf = hasBody ? Buffer.from(await req.arrayBuffer()) : null;

  const headers: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    headers[key] = value;
  });

  const event = {
    httpMethod: req.method,
    path: url.pathname,
    rawUrl: req.url,
    rawQuery: url.search.replace(/^\?/, ''),
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
    headers,
    body: bodyBuf && bodyBuf.length > 0 ? bodyBuf.toString('base64') : null,
    isBase64Encoded: Boolean(bodyBuf && bodyBuf.length > 0),
    requestContext: {
      http: { method: req.method, path: url.pathname },
      identity: { sourceIp: context.ip || '127.0.0.1' },
    },
  };

  const result = (await handler(event, context as unknown as Record<string, unknown>)) as LambdaResult;

  const outHeaders = new Headers();
  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      if (v !== undefined) outHeaders.set(k, String(v));
    }
  }
  if (result.multiValueHeaders) {
    for (const [k, arr] of Object.entries(result.multiValueHeaders)) {
      for (const v of arr || []) outHeaders.append(k, String(v));
    }
  }

  const responseBody = result.isBase64Encoded
    ? Buffer.from(result.body || '', 'base64')
    : (result.body ?? '');

  return new Response(responseBody, {
    status: result.statusCode || 200,
    headers: outHeaders,
  });
};

export const config: Config = {
  path: '/api/*',
};
